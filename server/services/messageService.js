import mongoose from "mongoose";
import Message from "../models/Message.js";
import User from "../models/User.js";
import {
  deleteAttachmentFile,
  deleteAttachmentIfUnreferenced,
  saveAttachment,
} from "./messageMediaService.js";
import {
  messagePayload,
  populateMessage,
} from "../utils/messagePayload.js";

export class MessageServiceError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.statusCode = statusCode;
  }
}

const roomForUser = (userId) => `user:${userId}`;

export async function createDirectMessage({
  io,
  senderId,
  recipientId,
  text,
  file,
  replyTo,
  statusReference,
}) {
  const normalizedText = typeof text === "string" ? text.trim() : "";

  if (!mongoose.isValidObjectId(recipientId)) {
    throw new MessageServiceError("Invalid message", 400);
  }

  const normalizedRecipientId = new mongoose.Types.ObjectId(
    recipientId,
  ).toString();

  if (
    normalizedRecipientId === senderId ||
    (!normalizedText && !file) ||
    normalizedText.length > 5000
  ) {
    throw new MessageServiceError("Invalid message", 400);
  }

  const [sender, recipient] = await Promise.all([
    User.findById(senderId).select("blockedUsers chatSettings"),
    User.findById(normalizedRecipientId).select("_id blockedUsers chatSettings"),
  ]);
  if (!recipient) {
    throw new MessageServiceError("Recipient not found", 404);
  }
  const senderBlockedRecipient = sender?.blockedUsers?.some(
    (id) => id.toString() === normalizedRecipientId,
  );
  const recipientBlockedSender = recipient.blockedUsers?.some(
    (id) => id.toString() === senderId,
  );
  if (senderBlockedRecipient || recipientBlockedSender) {
    throw new MessageServiceError("This contact is blocked.", 403);
  }

  const senderDuration = sender?.chatSettings?.find((item) => item.user.toString() === normalizedRecipientId)?.disappearingSeconds || 0;
  const recipientDuration = recipient.chatSettings?.find((item) => item.user.toString() === senderId)?.disappearingSeconds || 0;
  const disappearingSeconds = Math.max(senderDuration, recipientDuration);
  const expiresAt = disappearingSeconds ? new Date(Date.now() + disappearingSeconds * 1000) : null;

  let replyId = null;
  if (replyTo) {
    if (!mongoose.isValidObjectId(replyTo)) {
      throw new MessageServiceError("Invalid reply target", 400);
    }
    const reply = await Message.findOne({
      _id: replyTo,
      deletedFor: { $ne: senderId },
      $or: [
        { sender: senderId, recipient: normalizedRecipientId },
        { sender: normalizedRecipientId, recipient: senderId },
      ],
    }).select("deletedForEveryone");
    if (!reply || reply.deletedForEveryone) {
      throw new MessageServiceError("Reply target not found", 404);
    }
    replyId = reply._id;
  }

  const attachment = await saveAttachment(file, senderId);
  let createdMessage;
  try {
    createdMessage = await Message.create({
      sender: senderId,
      recipient: normalizedRecipientId,
      text: normalizedText,
      attachment,
      replyTo: replyId,
      ...(statusReference ? { statusReference } : {}),
      expiresAt,
    });
  } catch (error) {
    await deleteAttachmentFile(attachment?.fileId);
    throw error;
  }
  const populated = await populateMessage(
    Message.findById(createdMessage._id),
    "direct",
  );
  const result = messagePayload(populated, "direct");

  io.to(roomForUser(senderId))
    .to(roomForUser(normalizedRecipientId))
    .emit("message:new", result);

  return result;
}

export async function markConversationRead({ io, readerId, senderId }) {
  if (!mongoose.isValidObjectId(senderId)) {
    throw new MessageServiceError("Invalid sender", 400);
  }
  const normalizedSenderId = new mongoose.Types.ObjectId(senderId).toString();
  if (normalizedSenderId === readerId) {
    throw new MessageServiceError("Invalid sender", 400);
  }

  const unreadMessages = await Message.find({
    sender: normalizedSenderId,
    recipient: readerId,
    readAt: null,
    $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
  }).select("_id");

  if (unreadMessages.length) {
    const messageIds = unreadMessages.map((message) => message._id.toString());
    await Message.updateMany(
      { _id: { $in: unreadMessages.map((message) => message._id) } },
      { $set: { readAt: new Date() } },
    );
    io.to(roomForUser(normalizedSenderId)).emit("messages:read", {
      readerId,
      messageIds,
    });
  }

  return unreadMessages.length;
}

export async function purgeExpiredMessages(io) {
  const expired = await Message.find({ expiresAt: { $lte: new Date() } })
    .select("_id sender recipient attachment.fileId")
    .limit(100);
  if (!expired.length) return 0;

  await Message.deleteMany({ _id: { $in: expired.map((message) => message._id) } });
  for (const fileId of new Set(expired.map((message) => message.attachment?.fileId).filter(Boolean))) {
    await deleteAttachmentIfUnreferenced(fileId);
  }
  for (const message of expired) {
    io.to(roomForUser(message.sender.toString()))
      .to(roomForUser(message.recipient.toString()))
      .emit("message:expired", { messageId: message._id.toString() });
  }
  return expired.length;
}
