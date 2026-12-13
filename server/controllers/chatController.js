import mongoose from "mongoose";
import Message from "../models/Message.js";
import User from "../models/User.js";
import {
  createDirectMessage,
  markConversationRead,
} from "../services/messageService.js";
import {
  messagePayload,
  populateMessage,
} from "../utils/messagePayload.js";

const userSummary = (user) => ({
  id: user._id.toString(),
  name: user.name,
  email: user.email,
  phoneNumber: user.phoneNumber || "",
  bio: user.bio || "",
  profilePicture: user.profilePicture,
  isOnline: user.isOnline,
});

export const getUsers = async (req, res) => {
  try {
    const search =
      typeof req.query.search === "string"
        ? req.query.search.trim().slice(0, 100)
        : "";
    const escapedSearch = search?.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const filter = { _id: { $ne: req.user._id } };

    if (escapedSearch) {
      filter.$or = [
        { name: { $regex: escapedSearch, $options: "i" } },
        { email: { $regex: escapedSearch, $options: "i" } },
      ];
    }

    const users = await User.find(filter)
      .select("name email phoneNumber bio profilePicture isOnline")
      .sort({ name: 1 })
      .limit(100);

    const blockedIds = new Set((req.user.blockedUsers || []).map((id) => id.toString()));
    res.json({ users: users.map((user) => ({ ...userSummary(user), blocked: blockedIds.has(user._id.toString()) })) });
  } catch (error) {
    console.error("Failed to load users:", error.message);
    res.status(500).json({ message: "Failed to load users" });
  }
};

export const getChats = async (req, res) => {
  try {
    const currentUserId = req.user._id.toString();
    const messages = await populateMessage(
      Message.find({
        deletedFor: { $ne: req.user._id },
        $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
        $and: [{ $or: [{ sender: req.user._id }, { recipient: req.user._id }] }],
      })
        .sort({ createdAt: -1 })
        .limit(500),
      "direct",
    );

    const chatsByUser = new Map();

    const deletedBeforeByUser = new Map(
      (req.user.chatSettings || [])
        .filter((setting) => setting.deletedBefore)
        .map((setting) => [setting.user.toString(), setting.deletedBefore]),
    );

    for (const message of messages) {
      if (!message.sender || !message.recipient) continue;

      const senderId = message.sender._id.toString();
      const otherUser =
        senderId === currentUserId ? message.recipient : message.sender;
      const otherUserId = otherUser._id.toString();
      const deletedBefore = deletedBeforeByUser.get(otherUserId);
      if (deletedBefore && message.createdAt <= deletedBefore) continue;
      let chat = chatsByUser.get(otherUserId);

      if (!chat) {
        chat = {
          user: userSummary(otherUser),
          lastMessage: messagePayload(message, "direct"),
          unreadCount: 0,
        };
        chatsByUser.set(otherUserId, chat);
      }

      if (
        message.recipient._id.toString() === currentUserId &&
        !message.readAt
      ) {
        chat.unreadCount += 1;
      }
    }

    const chats = [...chatsByUser.values()].sort(
      (a, b) =>
        new Date(b.lastMessage.createdAt).getTime() -
        new Date(a.lastMessage.createdAt).getTime(),
    );

    res.json({
      chats,
      chatSettings: Object.fromEntries(
        (req.user.chatSettings || []).map((setting) => [
          setting.user.toString(),
          {
            archived: setting.archived,
            hidden: setting.hidden,
            deletedBefore: setting.deletedBefore,
            muted: setting.muted,
            disappearingSeconds: setting.disappearingSeconds,
          },
        ]),
      ),
      blockedUsers: (req.user.blockedUsers || []).map((id) => id.toString()),
    });
  } catch (error) {
    console.error("Failed to load chats:", error.message);
    res.status(500).json({ message: "Failed to load chats" });
  }
};

export const getMessages = async (req, res) => {
  try {
    const { userId } = req.params;

    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({ message: "Invalid chat user" });
    }
    const normalizedUserId = new mongoose.Types.ObjectId(userId).toString();
    if (normalizedUserId === req.user._id.toString()) {
      return res.status(400).json({ message: "Invalid chat user" });
    }

    const otherUser = await User.findById(normalizedUserId).select("_id");
    if (!otherUser) {
      return res.status(404).json({ message: "User not found" });
    }

    const limitValue = Number.parseInt(req.query.limit, 10);
    const limit = Number.isNaN(limitValue)
      ? 50
      : Math.min(Math.max(limitValue, 1), 100);
    const before = typeof req.query.before === "string" ? req.query.before : "";

    if (before && !mongoose.isValidObjectId(before)) {
      return res.status(400).json({ message: "Invalid message cursor" });
    }

    const participantFilter = {
      deletedFor: { $ne: req.user._id },
      $and: [
        { $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] },
        { $or: [
        { sender: req.user._id, recipient: otherUser._id },
        { sender: otherUser._id, recipient: req.user._id },
        ] },
      ],
    };
    const chatSetting = req.user.chatSettings?.find(
      (setting) => setting.user.toString() === normalizedUserId,
    );
    if (chatSetting?.deletedBefore) {
      participantFilter.createdAt = { $gt: chatSetting.deletedBefore };
    }
    let conversation = participantFilter;

    if (before) {
      const cursorMessage = await Message.findOne({
        _id: before,
        ...participantFilter,
      }).select("createdAt");

      if (!cursorMessage) {
        return res.status(400).json({ message: "Invalid message cursor" });
      }

      conversation = {
        $and: [
          participantFilter,
          {
            $or: [
              { createdAt: { $lt: cursorMessage.createdAt } },
              {
                createdAt: cursorMessage.createdAt,
                _id: { $lt: cursorMessage._id },
              },
            ],
          },
        ],
      };
    }

    await markConversationRead({
      io: req.app.get("io"),
      readerId: req.user._id.toString(),
      senderId: normalizedUserId,
    });

    const newestFirst = await populateMessage(
      Message.find(conversation)
        .sort({ createdAt: -1, _id: -1 })
        .limit(limit + 1),
      "direct",
    );
    const hasMore = newestFirst.length > limit;
    const messages = newestFirst.slice(0, limit).reverse();

    res.json({
      messages: messages.map((message) => messagePayload(message, "direct")),
      hasMore,
      nextBefore: hasMore ? messages[0]?._id : null,
    });
  } catch (error) {
    console.error("Failed to load messages:", error.message);
    res.status(500).json({ message: "Failed to load messages" });
  }
};

export const getSharedMedia = async (req, res) => {
  const { userId } = req.params;
  if (!mongoose.isValidObjectId(userId) || userId === req.user._id.toString()) {
    return res.status(400).json({ message: "Choose a valid contact." });
  }
  try {
    const setting = req.user.chatSettings?.find((item) => item.user.toString() === userId);
    const filter = {
      deletedFor: { $ne: req.user._id },
      deletedForEveryone: { $ne: true },
      $and: [
        { $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] },
        { $or: [{ sender: req.user._id, recipient: userId }, { sender: userId, recipient: req.user._id }] },
        { $or: [{ "attachment.fileId": { $exists: true } }, { text: /https?:\/\//i }] },
      ],
    };
    if (setting?.deletedBefore) filter.createdAt = { $gt: setting.deletedBefore };
    const messages = await populateMessage(Message.find(filter).sort({ createdAt: -1 }).limit(24), "direct");
    const payloads = messages.map((message) => messagePayload(message, "direct"));
    const links = [...new Set(payloads.flatMap((message) => (message.text?.match(/https?:\/\/[^\s<>()]+/gi) || [])))].slice(0, 12);
    res.json({ media: payloads.filter((message) => message.attachment), links });
  } catch (error) {
    console.error("Failed to load shared media:", error.message);
    res.status(500).json({ message: "Could not load shared media." });
  }
};

export const updateChatSettings = async (req, res) => {
  const { userId } = req.params;
  const action = req.body?.action;
  const actions = new Set(["archive", "unarchive", "hide", "unhide", "delete", "mute", "unmute", "disappearing"]);
  const disappearingSeconds = req.body?.disappearingSeconds;
  if (!mongoose.isValidObjectId(userId) || !actions.has(action)) {
    return res.status(400).json({ message: "Choose a valid chat action." });
  }
  if (action === "disappearing" && ![0, 86400, 604800, 7776000].includes(disappearingSeconds)) {
    return res.status(400).json({ message: "Choose a valid disappearing message duration." });
  }
  if (userId === req.user._id.toString()) {
    return res.status(400).json({ message: "You cannot change this chat." });
  }

  try {
    const otherUser = await User.findById(userId).select("_id chatSettings");
    if (!otherUser) return res.status(404).json({ message: "Chat not found." });

    let setting = req.user.chatSettings.find(
      (item) => item.user.toString() === userId,
    );
    if (!setting) {
      req.user.chatSettings.push({ user: otherUser._id });
      setting = req.user.chatSettings[req.user.chatSettings.length - 1];
    }

    if (action === "archive") {
      setting.archived = true;
      setting.hidden = false;
    } else if (action === "unarchive") {
      setting.archived = false;
    } else if (action === "hide") {
      setting.hidden = true;
      setting.archived = false;
    } else if (action === "unhide") {
      setting.hidden = false;
    } else if (action === "mute") {
      setting.muted = true;
    } else if (action === "unmute") {
      setting.muted = false;
    } else if (action === "disappearing") {
      setting.disappearingSeconds = disappearingSeconds;
      let otherSetting = otherUser.chatSettings.find((item) => item.user.toString() === req.user._id.toString());
      if (!otherSetting) {
        otherUser.chatSettings.push({ user: req.user._id });
        otherSetting = otherUser.chatSettings[otherUser.chatSettings.length - 1];
      }
      otherSetting.disappearingSeconds = disappearingSeconds;
      await otherUser.save();
    } else {
      setting.deletedBefore = new Date();
      setting.archived = false;
      setting.hidden = false;
    }

    await req.user.save();
    const chatSetting = {
      archived: setting.archived,
      hidden: setting.hidden,
      deletedBefore: setting.deletedBefore,
      muted: setting.muted,
      disappearingSeconds: setting.disappearingSeconds,
    };
    req.app.get("io").to(`user:${req.user._id}`).emit("chat:settings", {
      userId,
      chatSetting,
    });
    if (action === "disappearing") {
      req.app.get("io").to(`user:${userId}`).emit("chat:settings", {
        userId: req.user._id.toString(),
        chatSetting: { disappearingSeconds },
      });
    }
    res.json({ chatSetting });
  } catch (error) {
    console.error("Failed to update chat settings:", error.message);
    res.status(500).json({ message: "Could not update this chat." });
  }
};

export const sendMessage = async (req, res) => {
  try {
    const message = await createDirectMessage({
      io: req.app.get("io"),
      senderId: req.user._id.toString(),
      recipientId: req.params.userId,
      text: req.body?.text,
      file: req.file,
      replyTo: req.body?.replyTo,
    });

    res.status(201).json({ message });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }

    console.error("Failed to send message:", error.message);
    res.status(500).json({ message: "Message could not be sent" });
  }
};
