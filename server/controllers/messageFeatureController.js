import mongoose from "mongoose";
import Community from "../models/Community.js";
import CommunityMessage from "../models/CommunityMessage.js";
import GroupChat from "../models/GroupChat.js";
import GroupMessage from "../models/GroupMessage.js";
import Message from "../models/Message.js";
import User from "../models/User.js";
import {
  deleteAttachmentIfUnreferenced,
  streamAttachment,
} from "../services/messageMediaService.js";
import {
  messagePayload,
  populateMessage,
} from "../utils/messagePayload.js";

const messageModels = {
  direct: Message,
  group: GroupMessage,
  community: CommunityMessage,
};
const allowedReactions = new Set(["👍", "❤️", "😂", "😮", "😢", "🙏", "🔥", "👏"]);
const userRoom = (userId) => `user:${userId}`;
const groupRoom = (groupId) => `group-chat:${groupId}`;
const communityRoom = (communityId, groupId) =>
  `community:${communityId}:group:${groupId}`;

class MessageFeatureError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.statusCode = statusCode;
  }
}

const fail = (res, error, fallback) => {
  if (error instanceof MessageFeatureError) {
    return res.status(error.statusCode).json({ message: error.message });
  }
  console.error(fallback, error.message);
  return res.status(500).json({ message: fallback });
};

async function findAccessibleMessage(type, messageId, userId) {
  if (!messageModels[type] || !mongoose.isValidObjectId(messageId)) {
    throw new MessageFeatureError("Invalid message.", 400);
  }

  const message = await messageModels[type].findById(messageId);
  if (!message) throw new MessageFeatureError("Message not found.", 404);

  if (type === "direct") {
    if (
      message.sender.toString() !== userId.toString() &&
      message.recipient.toString() !== userId.toString()
    ) {
      throw new MessageFeatureError("Message not found.", 404);
    }
  } else if (type === "group") {
    const group = await GroupChat.exists({
      _id: message.groupChat,
      members: userId,
    });
    if (!group) throw new MessageFeatureError("Message not found.", 404);
  } else {
    const group = await Community.findOne({
      _id: message.community,
      members: userId,
      groups: {
        $elemMatch: { _id: message.group, members: userId },
      },
    }).select("_id");
    if (!group) throw new MessageFeatureError("Message not found.", 404);
  }

  if (message.deletedFor.some((id) => id.toString() === userId.toString())) {
    throw new MessageFeatureError("Message not found.", 404);
  }
  return message;
}

async function populatedPayload(type, messageId) {
  const message = await populateMessage(
    messageModels[type].findById(messageId),
    type,
  );
  return messagePayload(message, type);
}

function emitMessage(io, type, message, eventName) {
  if (type === "direct") {
    io.to(userRoom(message.sender._id))
      .to(userRoom(message.recipient._id))
      .emit(eventName, message);
  } else if (type === "group") {
    io.to(groupRoom(message.groupChat)).emit(
      eventName === "message:new" ? "group-chat:message" : eventName,
      message,
    );
  } else {
    io.to(communityRoom(message.community, message.group)).emit(
      eventName === "message:new" ? "group:message" : eventName,
      message,
    );
  }
}

export const updateMessageReaction = async (req, res) => {
  const { type, messageId } = req.params;
  const emoji = req.body?.emoji;
  if (emoji !== null && !allowedReactions.has(emoji)) {
    return res.status(400).json({ message: "Choose a supported reaction." });
  }

  try {
    const message = await findAccessibleMessage(
      type,
      messageId,
      req.user._id,
    );
    if (message.deletedForEveryone) {
      return res.status(400).json({ message: "This message was deleted." });
    }

    const userId = req.user._id.toString();
    const existing = message.reactions.find(
      (reaction) => reaction.user.toString() === userId,
    );
    if (emoji === null || existing?.emoji === emoji) {
      if (existing) message.reactions.pull({ user: req.user._id });
    } else if (existing) {
      existing.emoji = emoji;
    } else {
      message.reactions.push({ user: req.user._id, emoji });
    }
    await message.save();

    const payload = await populatedPayload(type, message._id);
    emitMessage(req.app.get("io"), type, payload, "message:updated");
    res.json({ message: payload });
  } catch (error) {
    fail(res, error, "Could not update the reaction.");
  }
};

export const updateMessagePin = async (req, res) => {
  const { type, messageId } = req.params;
  if (type !== "group" || typeof req.body?.pinned !== "boolean") {
    return res.status(400).json({ message: "Choose a valid group pin action." });
  }
  try {
    const message = await findAccessibleMessage(type, messageId, req.user._id);
    const group = await GroupChat.findById(message.groupChat);
    const isAdmin = group?.admins.some((id) => id.toString() === req.user._id.toString());
    if (!isAdmin && group?.settings?.allowMemberInfoEdits !== true) {
      return res.status(403).json({ message: "Only group admins can pin messages." });
    }
    message.pinned = req.body.pinned;
    message.pinnedBy = req.body.pinned ? req.user._id : null;
    message.pinnedAt = req.body.pinned ? new Date() : null;
    await message.save();
    const payload = await populatedPayload(type, message._id);
    emitMessage(req.app.get("io"), type, payload, "message:updated");
    res.json({ message: payload });
  } catch (error) {
    fail(res, error, "Could not update the pinned message.");
  }
};

export const deleteMessage = async (req, res) => {
  const { type, messageId } = req.params;
  const scope = req.body?.scope;
  if (!["me", "everyone"].includes(scope)) {
    return res.status(400).json({
      message: "Choose whether to delete this message for you or everyone.",
    });
  }

  try {
    const message = await findAccessibleMessage(
      type,
      messageId,
      req.user._id,
    );
    if (scope === "everyone") {
      if (message.sender.toString() !== req.user._id.toString()) {
        return res.status(403).json({
          message: "Only the sender can delete a message for everyone.",
        });
      }
      if (message.deletedForEveryone) {
        return res.status(404).json({ message: "Message was already deleted." });
      }

      const fileId = message.attachment?.fileId;
      message.text = "";
      message.attachment = null;
      message.deletedForEveryone = true;
      message.reactions = [];
      message.pinned = false;
      message.pinnedBy = null;
      message.pinnedAt = null;
      await message.save();
      await deleteAttachmentIfUnreferenced(fileId);
    } else if (
      !message.deletedFor.some(
        (id) => id.toString() === req.user._id.toString(),
      )
    ) {
      message.deletedFor.addToSet(req.user._id);
      await message.save();
    }

    const payload = await populatedPayload(type, message._id);
    emitMessage(req.app.get("io"), type, payload, "message:updated");
    res.json({ message: payload });
  } catch (error) {
    fail(res, error, "Could not delete the message.");
  }
};

async function createForwardTarget(target, userId, text, attachment, senderId) {
  if (target?.type === "direct" && mongoose.isValidObjectId(target.id)) {
    if (target.id.toString() === userId.toString()) {
      throw new MessageFeatureError("You cannot forward a message to yourself.", 400);
    }
    const recipient = await User.findById(target.id).select("_id");
    if (!recipient) throw new MessageFeatureError("Recipient not found.", 404);
    return {
      type: "direct",
      message: await Message.create({
        sender: senderId,
        recipient: recipient._id,
        text,
        attachment,
        forwarded: true,
        forwardedFrom: senderId,
      }),
    };
  }

  if (target?.type === "group" && mongoose.isValidObjectId(target.id)) {
    const group = await GroupChat.findOne({
      _id: target.id,
      members: userId,
    }).select("_id admins settings");
    if (!group) throw new MessageFeatureError("Group not found.", 404);
    const isAdmin = group.admins.some((id) => id.toString() === userId.toString());
    if (group.settings?.allowMemberMessages === false && !isAdmin) {
      throw new MessageFeatureError("Only group admins can send messages right now.", 403);
    }
    const message = await GroupMessage.create({
      groupChat: group._id,
      sender: senderId,
      text,
      attachment,
      forwarded: true,
      forwardedFrom: senderId,
      readBy: [senderId],
    });
    await GroupChat.updateOne(
      { _id: group._id },
      { $set: { updatedAt: new Date() } },
    );
    return { type: "group", message };
  }

  if (
    target?.type === "community" &&
    mongoose.isValidObjectId(target.communityId) &&
    mongoose.isValidObjectId(target.groupId)
  ) {
    const community = await Community.findOne({
      _id: target.communityId,
      members: userId,
      groups: {
        $elemMatch: { _id: target.groupId, members: userId },
      },
    }).select("_id");
    if (!community) {
      throw new MessageFeatureError("Community group not found.", 404);
    }
    return {
      type: "community",
      message: await CommunityMessage.create({
        community: community._id,
        group: target.groupId,
        sender: senderId,
        text,
        attachment,
        forwarded: true,
        forwardedFrom: senderId,
      }),
    };
  }

  throw new MessageFeatureError("Choose a valid destination.", 400);
}

export const forwardMessage = async (req, res) => {
  try {
    const source = req.body?.source;
    const target = req.body?.target;
    const message = await findAccessibleMessage(
      source?.type,
      source?.messageId,
      req.user._id,
    );
    if (message.deletedForEveryone) {
      return res.status(400).json({ message: "Deleted messages cannot be forwarded." });
    }

    const forwarded = await createForwardTarget(
      target,
      req.user._id,
      message.text,
      message.attachment,
      req.user._id,
    );
    const payload = await populatedPayload(
      forwarded.type,
      forwarded.message._id,
    );
    emitMessage(req.app.get("io"), forwarded.type, payload, "message:new");
    if (forwarded.type === "group") {
      const group = await GroupChat.findById(forwarded.message.groupChat).select("name members");
      if (group) for (const member of group.members) {
        req.app.get("io").to(userRoom(member)).emit("group-chats:updated");
        if (member.toString() !== req.user._id.toString()) req.app.get("io").to(userRoom(member)).emit("group-chat:notification", {
          groupId: group._id.toString(), groupName: group.name,
          senderName: req.user.name || "A group member",
          preview: (message.text || message.attachment?.fileName || "Forwarded an attachment").slice(0, 120),
        });
      }
    }
    res.status(201).json({ message: payload });
  } catch (error) {
    fail(res, error, "Could not forward the message.");
  }
};

export const getMessageMedia = async (req, res) => {
  try {
    const message = await findAccessibleMessage(
      req.params.type,
      req.params.messageId,
      req.user._id,
    );
    if (message.deletedForEveryone || !message.attachment) {
      return res.status(404).json({ message: "Attachment not found." });
    }
    streamAttachment(
      message.attachment.fileId,
      message.attachment,
      res,
    );
  } catch (error) {
    fail(res, error, "Could not load attachment.");
  }
};
