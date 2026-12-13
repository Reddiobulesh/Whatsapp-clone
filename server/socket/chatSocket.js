import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import GroupChat from "../models/GroupChat.js";
import User from "../models/User.js";
import {
  createDirectMessage,
  markConversationRead,
  MessageServiceError,
} from "../services/messageService.js";

const roomForUser = (userId) => `user:${userId}`;
const roomForGroupChat = (groupId) => `group-chat:${groupId}`;

const sendError = (acknowledge, message) => {
  if (typeof acknowledge === "function") {
    acknowledge({ ok: false, error: message });
  }
};

const initializeChatSocket = (io) => {
  const connectionsByUser = new Map();
  const conferences = new Map();

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) {
        return next(new Error("Authentication required"));
      }

      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findById(decoded.id).select("_id");
      if (!user) {
        return next(new Error("User not found"));
      }

      socket.data.userId = user._id.toString();
      next();
    } catch {
      next(new Error("Invalid or expired token"));
    }
  });

  io.on("connection", (socket) => {
    const userId = socket.data.userId;
    socket.join(roomForUser(userId));

    const relayCallEvent = async (incomingEvent, outgoingEvent, payload, acknowledge) => {
      const recipientId = String(payload?.to || "");
      const callId = String(payload?.callId || "");
      if (!mongoose.isValidObjectId(recipientId) || recipientId === userId || !callId || callId.length > 100) {
        return sendError(acknowledge, "Invalid call recipient.");
      }
      try {
        const recipient = await User.findById(recipientId).select("_id name");
        if (!recipient) return sendError(acknowledge, "That contact could not be found.");
        if (incomingEvent === "call:invite" && (await io.in(roomForUser(recipientId)).fetchSockets()).length === 0) {
          return sendError(acknowledge, "This contact is offline right now.");
        }
        const relay = { ...payload, from: userId };
        delete relay.to;
        if (incomingEvent === "call:invite") relay.fromName = (await User.findById(userId).select("name"))?.name || "Contact";
        io.to(roomForUser(recipientId)).emit(outgoingEvent, relay);
        if (typeof acknowledge === "function") acknowledge({ ok: true });
      } catch (error) {
        console.error("Failed to relay call event:", error.message);
        sendError(acknowledge, "Call could not be connected.");
      }
    };

    socket.on("call:invite", (payload, acknowledge) => relayCallEvent("call:invite", "call:invite", payload, acknowledge));
    socket.on("call:accept", (payload, acknowledge) => relayCallEvent("call:accept", "call:accepted", payload, acknowledge));
    socket.on("call:reject", (payload, acknowledge) => relayCallEvent("call:reject", "call:rejected", payload, acknowledge));
    socket.on("call:end", (payload, acknowledge) => relayCallEvent("call:end", "call:ended", payload, acknowledge));
    socket.on("call:signal", (payload, acknowledge) => relayCallEvent("call:signal", "call:signal", payload, acknowledge));

    socket.on("call:conference:create", async (payload, acknowledge) => {
      const conferenceId = String(payload?.conferenceId || "");
      const invitees = [...new Set((Array.isArray(payload?.to) ? payload.to : []).map(String))];
      if (!conferenceId || conferenceId.length > 100 || invitees.length < 1 || invitees.length > 8 || invitees.includes(userId) || invitees.some((id) => !mongoose.isValidObjectId(id))) {
        return sendError(acknowledge, "Choose one to eight valid contacts for the conference call.");
      }
      try {
        const inviteeUsers = await User.find({ _id: { $in: invitees } }).select("_id name");
        if (inviteeUsers.length !== invitees.length) return sendError(acknowledge, "One or more contacts could not be found.");
        const offline = invitees.filter((id) => !io.sockets.adapter.rooms.get(roomForUser(id))?.size);
        if (offline.length) return sendError(acknowledge, "Conference calls can only invite contacts who are online.");
        const creator = await User.findById(userId).select("name");
        const room = { host: userId, members: new Set([userId]), invited: new Set(invitees), video: payload?.video === true };
        conferences.set(conferenceId, room);
        inviteeUsers.forEach((user) => io.to(roomForUser(user._id.toString())).emit("call:conference:invite", {
          conferenceId, from: userId, fromName: creator?.name || "Contact", video: room.video,
        }));
        if (typeof acknowledge === "function") acknowledge({ ok: true });
      } catch (error) {
        console.error("Failed to start conference call:", error.message);
        sendError(acknowledge, "Conference call could not be started.");
      }
    });

    socket.on("call:conference:invite-member", async (payload, acknowledge) => {
      const conferenceId = String(payload?.conferenceId || "");
      const inviteeId = String(payload?.to || "");
      const room = conferences.get(conferenceId);
      if (!room || !room.members.has(userId) || !mongoose.isValidObjectId(inviteeId) || inviteeId === userId || room.members.size + room.invited.size >= 9) {
        return sendError(acknowledge, "This conference cannot invite that contact.");
      }
      try {
        const invitee = await User.findById(inviteeId).select("_id");
        if (!invitee) return sendError(acknowledge, "That contact could not be found.");
        if (!io.sockets.adapter.rooms.get(roomForUser(inviteeId))?.size) return sendError(acknowledge, "This contact is offline right now.");
        if (room.members.has(inviteeId) || room.invited.has(inviteeId)) return sendError(acknowledge, "That contact is already in the conference.");
        room.invited.add(inviteeId);
        const sender = await User.findById(userId).select("name");
        io.to(roomForUser(inviteeId)).emit("call:conference:invite", { conferenceId, from: userId, fromName: sender?.name || "Contact", video: room.video });
        if (typeof acknowledge === "function") acknowledge({ ok: true });
      } catch (error) {
        console.error("Failed to invite to conference:", error.message);
        sendError(acknowledge, "Could not invite that contact.");
      }
    });

    socket.on("call:conference:join", async (payload, acknowledge) => {
      const conferenceId = String(payload?.conferenceId || "");
      const room = conferences.get(conferenceId);
      if (!room || !room.invited.has(userId)) return sendError(acknowledge, "This conference invitation has expired.");
      room.invited.delete(userId);
      room.members.add(userId);
      const participant = await User.findById(userId).select("name");
      const joined = { conferenceId, userId, name: participant?.name || "Contact" };
      room.members.forEach((memberId) => {
        if (memberId !== userId) io.to(roomForUser(memberId)).emit("call:conference:joined", joined);
      });
      const otherParticipants = await User.find({ _id: { $in: [...room.members].filter((id) => id !== userId) } }).select("_id name");
      if (typeof acknowledge === "function") acknowledge({ ok: true, participants: otherParticipants.map((user) => ({ id: user._id.toString(), name: user.name || "Contact" })) });
    });

    socket.on("call:conference:decline", (payload, acknowledge) => {
      const conferenceId = String(payload?.conferenceId || "");
      const room = conferences.get(conferenceId);
      if (!room || !room.invited.delete(userId)) return sendError(acknowledge, "This conference invitation has expired.");
      room.members.forEach((memberId) => io.to(roomForUser(memberId)).emit("call:conference:declined", { conferenceId, userId }));
      if (typeof acknowledge === "function") acknowledge({ ok: true });
    });

    socket.on("call:conference:signal", (payload, acknowledge) => {
      const conferenceId = String(payload?.conferenceId || "");
      const recipientId = String(payload?.to || "");
      const room = conferences.get(conferenceId);
      if (!room || !room.members.has(userId) || !room.members.has(recipientId) || !payload?.description && !payload?.candidate) {
        return sendError(acknowledge, "Invalid conference signal.");
      }
      const { to: _to, ...signal } = payload;
      io.to(roomForUser(recipientId)).emit("call:conference:signal", { ...signal, from: userId });
      if (typeof acknowledge === "function") acknowledge({ ok: true });
    });

    socket.on("call:conference:leave", (payload, acknowledge) => {
      const conferenceId = String(payload?.conferenceId || "");
      const room = conferences.get(conferenceId);
      if (!room || !room.members.has(userId)) return sendError(acknowledge, "You are not in this conference.");
      room.members.delete(userId);
      if (room.host === userId) {
        room.members.forEach((memberId) => io.to(roomForUser(memberId)).emit("call:conference:ended", { conferenceId }));
        conferences.delete(conferenceId);
        if (typeof acknowledge === "function") acknowledge({ ok: true });
        return;
      }
      room.members.forEach((memberId) => io.to(roomForUser(memberId)).emit("call:conference:left", { conferenceId, userId }));
      if (!room.members.size) conferences.delete(conferenceId);
      if (typeof acknowledge === "function") acknowledge({ ok: true });
    });

    socket.on("call:conference:end", (payload, acknowledge) => {
      const conferenceId = String(payload?.conferenceId || "");
      const room = conferences.get(conferenceId);
      if (!room || room.host !== userId) return sendError(acknowledge, "Only the conference host can end the call for everyone.");
      room.members.forEach((memberId) => {
        if (memberId !== userId) io.to(roomForUser(memberId)).emit("call:conference:ended", { conferenceId });
      });
      conferences.delete(conferenceId);
      if (typeof acknowledge === "function") acknowledge({ ok: true });
    });

    socket.on("group-chat:join", async (payload, acknowledge) => {
      try {
        const groupId = String(payload?.groupId || "");
        if (!mongoose.isValidObjectId(groupId)) {
          return sendError(acknowledge, "Invalid group.");
        }

        const group = await GroupChat.findOne({
          _id: groupId,
          members: userId,
        }).select("_id");
        if (!group) {
          return sendError(acknowledge, "You are not a member of this group.");
        }

        await socket.join(roomForGroupChat(groupId));
        if (typeof acknowledge === "function") acknowledge({ ok: true });
      } catch (error) {
        console.error("Failed to join group chat:", error.message);
        sendError(acknowledge, "Could not join this group.");
      }
    });

    socket.on("group-chat:leave", (payload, acknowledge) => {
      const groupId = String(payload?.groupId || "");
      if (!mongoose.isValidObjectId(groupId)) {
        return sendError(acknowledge, "Invalid group.");
      }

      socket.leave(roomForGroupChat(groupId));
      if (typeof acknowledge === "function") acknowledge({ ok: true });
    });

    socket.on("group-chat:typing", async (payload) => {
      const groupId = String(payload?.groupId || "");
      if (!mongoose.isValidObjectId(groupId)) return;
      if (!socket.rooms.has(roomForGroupChat(groupId))) return;
      socket.to(roomForGroupChat(groupId)).emit("group-chat:typing", {
        groupId,
        userId,
        isTyping: payload?.isTyping === true,
      });
    });

    const connectionCount = (connectionsByUser.get(userId) || 0) + 1;
    connectionsByUser.set(userId, connectionCount);

    if (connectionCount === 1) {
      User.findByIdAndUpdate(userId, { isOnline: true })
        .then(() => io.emit("presence:update", { userId, isOnline: true }))
        .catch((error) =>
          console.error("Failed to update online status:", error.message),
        );
    }

    socket.on("message:send", async (payload, acknowledge) => {
      try {
        const message = await createDirectMessage({
          io,
          senderId: userId,
          recipientId: String(payload?.recipientId || ""),
          text: payload?.text,
        });

        if (typeof acknowledge === "function") {
          acknowledge({ ok: true, message });
        }
      } catch (error) {
        console.error("Failed to send message:", error.message);
        sendError(
          acknowledge,
          error instanceof MessageServiceError
            ? error.message
            : "Message could not be sent",
        );
      }
    });

    socket.on("messages:read", async (payload, acknowledge) => {
      try {
        const senderId = String(payload?.senderId || "");
        await markConversationRead({ io, readerId: userId, senderId });

        if (typeof acknowledge === "function") {
          acknowledge({ ok: true });
        }
      } catch (error) {
        console.error("Failed to mark messages as read:", error.message);
        sendError(
          acknowledge,
          error instanceof MessageServiceError
            ? error.message
            : "Messages could not be marked as read",
        );
      }
    });

    socket.on("disconnect", () => {
      const remainingConnections = (connectionsByUser.get(userId) || 1) - 1;

      if (remainingConnections > 0) {
        connectionsByUser.set(userId, remainingConnections);
        return;
      }

      connectionsByUser.delete(userId);
      conferences.forEach((room, conferenceId) => {
        room.invited.delete(userId);
        if (!room.members.delete(userId)) return;
        if (room.host === userId) {
          room.members.forEach((memberId) => io.to(roomForUser(memberId)).emit("call:conference:ended", { conferenceId }));
          conferences.delete(conferenceId);
          return;
        }
        room.members.forEach((memberId) => io.to(roomForUser(memberId)).emit("call:conference:left", { conferenceId, userId }));
        if (!room.members.size) conferences.delete(conferenceId);
      });
      User.findByIdAndUpdate(userId, { isOnline: false })
        .then(() => io.emit("presence:update", { userId, isOnline: false }))
        .catch((error) =>
          console.error("Failed to update offline status:", error.message),
        );
    });
  });
};

export default initializeChatSocket;
