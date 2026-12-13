import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import GroupChat from "../models/GroupChat.js";
import GroupInvitation from "../models/GroupInvitation.js";
import GroupMessage from "../models/GroupMessage.js";
import Community from "../models/Community.js";
import User from "../models/User.js";
import { saveAttachment, deleteAttachmentFile } from "../services/messageMediaService.js";
import { messagePayload, populateMessage } from "../utils/messagePayload.js";

const userRoom = (userId) => `user:${userId}`;
const groupRoom = (groupId) => `group-chat:${groupId}`;

class GroupChatError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.statusCode = statusCode;
  }
}

const userSummary = (user) => {
  if (!user?._id) return null;
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    phoneNumber: user.phoneNumber || "",
    bio: user.bio || "",
    profilePicture: user.profilePicture,
  };
};

const populateGroup = (query) =>
  query
    .populate("createdBy", "name email phoneNumber bio profilePicture")
    .populate("admins", "name email phoneNumber bio profilePicture")
    .populate("members", "name email phoneNumber bio profilePicture");

const groupPayload = (group, currentUserId, unreadCount) => ({
  id: group._id.toString(),
  name: group.name,
  description: group.description,
  profilePicture: group.profilePicture || "",
  settings: {
    allowMemberMessages: group.settings?.allowMemberMessages !== false,
    allowMemberInfoEdits: group.settings?.allowMemberInfoEdits === true,
    allowMemberInvites: group.settings?.allowMemberInvites === true,
    approvalRequired: group.settings?.approvalRequired === true,
  },
  createdBy: userSummary(group.createdBy),
  admins: group.admins.map(userSummary).filter(Boolean),
  members: group.members.map(userSummary).filter(Boolean),
  ...(unreadCount === undefined ? {} : { unreadCount }),
  isAdmin: group.admins.some(
    (admin) => admin._id.toString() === currentUserId,
  ),
});

const notifyMembers = (io, members) => {
  for (const member of members) {
    io.to(userRoom(member?._id || member)).emit("group-chats:updated");
  }
};

const notifyGroupMessage = (io, group, message, senderId) => {
  const preview = message.text || message.attachment?.fileName || "Shared an attachment";
  for (const member of group.members) {
    if (member.toString() === senderId.toString()) continue;
    io.to(userRoom(member)).emit("group-chat:notification", {
      groupId: group._id.toString(),
      groupName: group.name,
      senderName: message.sender?.name || "A group member",
      preview: preview.slice(0, 120),
    });
  }
};

const requireValidId = (id, label) => {
  if (!mongoose.isValidObjectId(id)) {
    throw new GroupChatError(`Invalid ${label}.`, 400);
  }
};

const requireAdmin = (group, userId) => {
  if (!group.admins.some((admin) => admin.toString() === userId.toString())) {
    throw new GroupChatError("Only a group admin can do that.", 403);
  }
};

const isAdmin = (group, userId) => group.admins.some((admin) => admin.toString() === userId.toString());

const validateGroupPicture = (picture) => {
  if (picture === undefined || picture === "") return "";
  if (typeof picture !== "string" || picture.length > 2200000 || !/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+=*$/.test(picture)) {
    throw new GroupChatError("Choose a PNG, JPG, WEBP, or GIF image under 1.5 MB.", 400);
  }
  return picture;
};

const resolveMemberIds = async (memberIds, currentUserId) => {
  if (memberIds === undefined) return [];
  if (!Array.isArray(memberIds) || memberIds.length > 50) {
    throw new GroupChatError("Choose up to 50 members.", 400);
  }

  const ids = [...new Set(memberIds.map((id) => String(id)))].filter(
    (id) => id !== currentUserId.toString(),
  );
  if (ids.some((id) => !mongoose.isValidObjectId(id))) {
    throw new GroupChatError("One or more selected users are invalid.", 400);
  }
  if (!ids.length) return [];

  const users = await User.find({ _id: { $in: ids } }).select("_id");
  if (users.length !== ids.length) {
    throw new GroupChatError("One or more selected users were not found.", 400);
  }
  return users.map((user) => user._id);
};

const handleError = (res, error, fallbackMessage) => {
  if (error instanceof GroupChatError) {
    return res.status(error.statusCode).json({ message: error.message });
  }

  console.error(fallbackMessage, error.message);
  return res.status(500).json({ message: fallbackMessage });
};

const loadMemberGroup = async (groupId, userId) => {
  requireValidId(groupId, "group");
  const group = await GroupChat.findOne({
    _id: groupId,
    members: userId,
  });
  if (!group) {
    throw new GroupChatError("Group not found.", 404);
  }
  return group;
};

export const getGroupChats = async (req, res) => {
  try {
    // Community announcements are delivered in the Communities workspace only,
    // even though their messages use the shared GroupMessage storage internally.
    const announcementGroupIds = await Community.distinct("announcementGroup", {
      announcementGroup: { $ne: null },
    });
    const groups = await populateGroup(
      GroupChat.find({
        members: req.user._id,
        ...(announcementGroupIds.length ? { _id: { $nin: announcementGroupIds } } : {}),
      }).sort({ updatedAt: -1 }),
    );
    const unreadCounts = groups.length
      ? await GroupMessage.aggregate([
          {
            $match: {
              groupChat: { $in: groups.map((group) => group._id) },
              sender: { $ne: req.user._id },
              readBy: { $ne: req.user._id },
              deletedForEveryone: { $ne: true },
              deletedFor: { $ne: req.user._id },
            },
          },
          { $group: { _id: "$groupChat", count: { $sum: 1 } } },
        ])
      : [];
    const unreadByGroup = new Map(
      unreadCounts.map((item) => [item._id.toString(), item.count]),
    );
    res.json({
      groups: groups.map((group) => groupPayload(
        group,
        req.user._id.toString(),
        unreadByGroup.get(group._id.toString()) || 0,
      )),
    });
  } catch (error) {
    handleError(res, error, "Could not load groups");
  }
};

export const createGroupChat = async (req, res) => {
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const description =
    typeof req.body?.description === "string"
      ? req.body.description.trim()
      : "";
  if (!name || name.length > 80 || description.length > 300) {
    return res.status(400).json({
      message: "Enter a group name (up to 80 characters) and a description up to 300 characters.",
    });
  }

  try {
    const memberIds = await resolveMemberIds(req.body?.memberIds, req.user._id);
    const profilePicture = validateGroupPicture(req.body?.profilePicture);
    const members = [req.user._id, ...memberIds];
    const group = await GroupChat.create({
      name,
      description,
      profilePicture,
      createdBy: req.user._id,
      admins: [req.user._id],
      members,
    });
    const populated = await populateGroup(GroupChat.findById(group._id));
    const payload = groupPayload(populated, req.user._id.toString());

    notifyMembers(req.app.get("io"), members);
    res.status(201).json({ group: payload });
  } catch (error) {
    handleError(res, error, "Group could not be created");
  }
};

export const getGroupChat = async (req, res) => {
  try {
    const group = await loadMemberGroup(req.params.groupId, req.user._id);
    const populated = await populateGroup(GroupChat.findById(group._id));
    res.json({ group: groupPayload(populated, req.user._id.toString()) });
  } catch (error) {
    handleError(res, error, "Could not load group details");
  }
};

export const updateGroupChat = async (req, res) => {
  try {
    requireValidId(req.params.groupId, "group");
    const group = await GroupChat.findOne({ _id: req.params.groupId, members: req.user._id });
    if (!group) return res.status(404).json({ message: "Group not found." });
    const admin = isAdmin(group, req.user._id);
    const canEditInfo = admin || group.settings?.allowMemberInfoEdits === true;
    const hasInfo = ["name", "description", "profilePicture"].some((key) => req.body?.[key] !== undefined);
    const hasSettings = req.body?.settings !== undefined;
    if ((hasInfo && !canEditInfo) || hasSettings) requireAdmin(group, req.user._id);

    if (req.body?.name !== undefined) {
      const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
      if (!name || name.length > 80) throw new GroupChatError("Group name must be 1–80 characters.", 400);
      group.name = name;
    }
    if (req.body?.description !== undefined) {
      if (typeof req.body.description !== "string" || req.body.description.trim().length > 300) throw new GroupChatError("Description must be at most 300 characters.", 400);
      group.description = req.body.description.trim();
    }
    if (req.body?.profilePicture !== undefined) group.profilePicture = validateGroupPicture(req.body.profilePicture);
    if (hasSettings) {
      const allowed = ["allowMemberMessages", "allowMemberInfoEdits", "allowMemberInvites", "approvalRequired"];
      if (!req.body.settings || typeof req.body.settings !== "object" || allowed.some((key) => typeof req.body.settings[key] !== "boolean")) {
        throw new GroupChatError("Choose valid group permissions.", 400);
      }
      for (const key of allowed) group.settings[key] = req.body.settings[key];
    }
    await group.save();
    const populated = await populateGroup(GroupChat.findById(group._id));
    const payload = groupPayload(populated, req.user._id.toString());
    notifyMembers(req.app.get("io"), group.members);
    res.json({ group: payload });
  } catch (error) {
    handleError(res, error, "Group could not be updated");
  }
};

export const promoteGroupAdmin = async (req, res) => {
  try {
    requireValidId(req.params.groupId, "group");
    requireValidId(req.body?.memberId, "member");
    const group = await GroupChat.findById(req.params.groupId);
    if (!group) return res.status(404).json({ message: "Group not found." });
    requireAdmin(group, req.user._id);
    if (!group.members.some((id) => id.toString() === req.body.memberId)) throw new GroupChatError("That user is not a group member.", 404);
    group.admins.addToSet(req.body.memberId);
    await group.save();
    const populated = await populateGroup(GroupChat.findById(group._id));
    const payload = groupPayload(populated, req.user._id.toString());
    notifyMembers(req.app.get("io"), group.members);
    res.json({ group: payload });
  } catch (error) {
    handleError(res, error, "Could not promote group admin");
  }
};

export const addGroupMembers = async (req, res) => {
  try {
    requireValidId(req.params.groupId, "group");
    const group = await GroupChat.findById(req.params.groupId);
    if (!group) return res.status(404).json({ message: "Group not found." });
    const admin = isAdmin(group, req.user._id);
    if (!admin && group.settings?.allowMemberInvites !== true) {
      requireAdmin(group, req.user._id);
    }

    const selectedIds = await resolveMemberIds(
      req.body?.memberIds,
      req.user._id,
    );
    if (!admin && group.settings?.approvalRequired) {
      for (const id of selectedIds) {
        const pending = await GroupInvitation.exists({ group: group._id, user: id, kind: "request", status: "pending" });
        if (!pending) await GroupInvitation.create({ group: group._id, user: id, invitedBy: req.user._id, kind: "request" });
      }
      for (const groupAdmin of group.admins) req.app.get("io").to(userRoom(groupAdmin)).emit("group-invitations:updated");
    } else {
      for (const id of selectedIds) group.members.addToSet(id);
      await group.save();
    }

    const populated = await populateGroup(GroupChat.findById(group._id));
    const payload = groupPayload(populated, req.user._id.toString());
    notifyMembers(req.app.get("io"), group.members);
    res.json({ group: payload, pendingApproval: !admin && group.settings?.approvalRequired });
  } catch (error) {
    handleError(res, error, "Group members could not be updated");
  }
};

export const removeGroupMember = async (req, res) => {
  try {
    requireValidId(req.params.groupId, "group");
    requireValidId(req.params.memberId, "member");
    const group = await GroupChat.findById(req.params.groupId);
    if (!group) return res.status(404).json({ message: "Group not found." });
    requireAdmin(group, req.user._id);
    if (req.params.memberId === req.user._id.toString()) {
      return res.status(400).json({ message: "Use the leave-group action to remove yourself." });
    }

    const wasMember = group.members.some(
      (memberId) => memberId.toString() === req.params.memberId,
    );
    if (!wasMember) {
      return res.status(404).json({ message: "Group member not found." });
    }

    group.members.pull(req.params.memberId);
    group.admins.pull(req.params.memberId);
    if (!group.admins.length && group.members.length) {
      group.admins.addToSet(group.members[0]);
    }
    await group.save();

    const populated = await populateGroup(GroupChat.findById(group._id));
    const payload = groupPayload(populated, req.user._id.toString());
    notifyMembers(req.app.get("io"), group.members);
    req.app
      .get("io")
      .to(userRoom(req.params.memberId))
      .emit("group-chats:updated");
    req.app
      .get("io")
      .in(userRoom(req.params.memberId))
      .socketsLeave(groupRoom(group._id.toString()));
    res.json({ group: payload });
  } catch (error) {
    handleError(res, error, "Group member could not be removed");
  }
};

export const leaveGroupChat = async (req, res) => {
  try {
    requireValidId(req.params.groupId, "group");
    const group = await GroupChat.findById(req.params.groupId);
    if (!group) return res.status(404).json({ message: "Group not found." });
    const wasMember = group.members.some(
      (memberId) => memberId.toString() === req.user._id.toString(),
    );
    if (!wasMember) {
      return res.status(404).json({ message: "Group not found." });
    }

    const previousMembers = [...group.members];
    group.members.pull(req.user._id);
    group.admins.pull(req.user._id);
    if (!group.members.length) {
      await GroupMessage.deleteMany({ groupChat: group._id });
      await GroupInvitation.deleteMany({ group: group._id });
      await GroupChat.deleteOne({ _id: group._id });
    } else {
      if (!group.admins.length) group.admins.addToSet(group.members[0]);
      if (group.createdBy.toString() === req.user._id.toString()) {
        group.createdBy = group.admins[0] || group.members[0];
      }
      await group.save();
    }

    const io = req.app.get("io");
    notifyMembers(io, previousMembers);
    io.in(userRoom(req.user._id)).socketsLeave(groupRoom(group._id.toString()));
    res.json({ message: "You left the group." });
  } catch (error) {
    handleError(res, error, "Could not leave the group");
  }
};

export const deleteGroupChat = async (req, res) => {
  try {
    requireValidId(req.params.groupId, "group");
    const group = await GroupChat.findById(req.params.groupId);
    if (!group) return res.status(404).json({ message: "Group not found." });
    requireAdmin(group, req.user._id);

    await GroupMessage.deleteMany({ groupChat: group._id });
    await GroupInvitation.deleteMany({ group: group._id });
    await GroupChat.deleteOne({ _id: group._id });
    const io = req.app.get("io");
    notifyMembers(io, group.members);
    for (const member of group.members) {
      io.in(userRoom(member)).socketsLeave(groupRoom(group._id.toString()));
    }
    res.json({ message: "Group deleted." });
  } catch (error) {
    handleError(res, error, "Group could not be deleted");
  }
};

export const getGroupChatMessages = async (req, res) => {
  try {
    const group = await loadMemberGroup(req.params.groupId, req.user._id);
    const limitValue = Number.parseInt(req.query.limit, 10);
    const limit = Number.isNaN(limitValue)
      ? 50
      : Math.min(Math.max(limitValue, 1), 100);
    const before =
      typeof req.query.before === "string" ? req.query.before : "";
    const filter = { groupChat: group._id, deletedFor: { $ne: req.user._id } };
    const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 100) : "";
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$and = [{ $or: [{ text: { $regex: escaped, $options: "i" } }, { "attachment.fileName": { $regex: escaped, $options: "i" } }] }];
    }

    if (before) {
      requireValidId(before, "message cursor");
      const cursor = await GroupMessage.findOne({
        ...filter,
        _id: before,
      }).select("createdAt");
      if (!cursor) {
        return res.status(400).json({ message: "Invalid message cursor." });
      }
      filter.$or = [
        { createdAt: { $lt: cursor.createdAt } },
        { createdAt: cursor.createdAt, _id: { $lt: cursor._id } },
      ];
    }

    const newestFirst = await populateMessage(GroupMessage.find(filter), "group")
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1);
    const hasMore = newestFirst.length > limit;
    const messages = newestFirst.slice(0, limit).reverse();
    const pinnedMessages = await populateMessage(GroupMessage.find({
      groupChat: group._id,
      pinned: true,
      deletedFor: { $ne: req.user._id },
      deletedForEveryone: false,
    }), "group").sort({ pinnedAt: -1 }).limit(20);
    res.json({
      messages: messages.map((message) => messagePayload(message, "group")),
      pinnedMessages: pinnedMessages.map((message) => messagePayload(message, "group")),
      hasMore,
      nextBefore: hasMore ? messages[0]?._id : null,
    });
  } catch (error) {
    handleError(res, error, "Could not load group messages");
  }
};

export const createGroupInvitation = async (req, res) => {
  try {
    const group = await loadMemberGroup(req.params.groupId, req.user._id);
    if (!isAdmin(group, req.user._id) && group.settings?.allowMemberInvites !== true) requireAdmin(group, req.user._id);
    const io = req.app.get("io");
    if (req.body?.memberId) {
      requireValidId(req.body.memberId, "member");
      if (group.members.some((id) => id.toString() === req.body.memberId)) throw new GroupChatError("That user is already a member.", 409);
      if (!(await User.exists({ _id: req.body.memberId }))) throw new GroupChatError("User not found.", 404);
      const existing = await GroupInvitation.findOne({ group: group._id, user: req.body.memberId, kind: "direct", status: "pending" });
      const invitation = existing || await GroupInvitation.create({ group: group._id, user: req.body.memberId, invitedBy: req.user._id, kind: "direct" });
      io.to(userRoom(req.body.memberId)).emit("group-invitations:updated");
      return res.status(existing ? 200 : 201).json({ invitation: { id: invitation._id.toString(), status: invitation.status } });
    }
    const code = randomBytes(20).toString("hex");
    const invitation = await GroupInvitation.create({
      group: group._id,
      user: req.user._id,
      invitedBy: req.user._id,
      kind: "link",
      status: "active",
      code,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });
    res.status(201).json({ invitation: { id: invitation._id.toString(), code, url: `${process.env.CLIENT_URL || ""}/?groupInvite=${code}`, expiresAt: invitation.expiresAt } });
  } catch (error) {
    handleError(res, error, "Could not create the group invitation");
  }
};

export const getGroupInvitations = async (req, res) => {
  try {
    const adminGroups = await GroupChat.find({ admins: req.user._id }).select("_id");
    const invitations = await GroupInvitation.find({
      status: "pending",
      $or: [
        { user: req.user._id, kind: "direct" },
        { group: { $in: adminGroups.map((group) => group._id) }, kind: "request" },
      ],
    }).populate("group", "name profilePicture").populate("user", "name email profilePicture").populate("invitedBy", "name").sort({ createdAt: -1 });
    res.json({ invitations: invitations.filter((item) => item.group).map((item) => ({
      id: item._id.toString(), kind: item.kind, status: item.status,
      group: { id: item.group._id.toString(), name: item.group.name, profilePicture: item.group.profilePicture || "" },
      user: item.user ? userSummary(item.user) : null,
      invitedBy: item.invitedBy ? userSummary(item.invitedBy) : null,
      createdAt: item.createdAt,
    })) });
  } catch (error) {
    handleError(res, error, "Could not load group invitations");
  }
};

export const respondToGroupInvitation = async (req, res) => {
  try {
    requireValidId(req.params.invitationId, "invitation");
    const action = req.body?.action;
    if (!["accept", "decline", "approve", "reject"].includes(action)) throw new GroupChatError("Choose a valid invitation action.", 400);
    const invitation = await GroupInvitation.findById(req.params.invitationId);
    if (!invitation || invitation.status !== "pending") throw new GroupChatError("Invitation not found.", 404);
    const group = await GroupChat.findById(invitation.group);
    if (!group) throw new GroupChatError("Group not found.", 404);
    if (invitation.kind === "direct") {
      if (invitation.user.toString() !== req.user._id.toString() || !["accept", "decline"].includes(action)) throw new GroupChatError("This invitation is not for you.", 403);
      invitation.status = action === "accept" ? "accepted" : "declined";
      if (action === "accept") group.members.addToSet(req.user._id);
    } else if (invitation.kind === "request") {
      requireAdmin(group, req.user._id);
      if (!["approve", "reject"].includes(action)) throw new GroupChatError("Admins must approve or reject a join request.", 400);
      invitation.status = action === "approve" ? "accepted" : "declined";
      if (action === "approve") group.members.addToSet(invitation.user);
    } else {
      throw new GroupChatError("This invitation cannot be changed.", 400);
    }
    await Promise.all([invitation.save(), group.save()]);
    const io = req.app.get("io");
    notifyMembers(io, group.members);
    io.to(userRoom(invitation.user)).emit("group-invitations:updated");
    res.json({ status: invitation.status });
  } catch (error) {
    handleError(res, error, "Could not update the invitation");
  }
};

export const joinGroupByInvite = async (req, res) => {
  try {
    const code = String(req.params.code || "");
    if (!/^[a-f0-9]{40}$/.test(code)) throw new GroupChatError("Invitation link is invalid.", 400);
    const invitation = await GroupInvitation.findOne({ code, kind: "link", status: "active", expiresAt: { $gt: new Date() } });
    if (!invitation) throw new GroupChatError("Invitation link has expired or is invalid.", 404);
    const group = await GroupChat.findById(invitation.group);
    if (!group) throw new GroupChatError("Group not found.", 404);
    if (group.members.some((id) => id.toString() === req.user._id.toString())) return res.json({ joined: true, group: groupPayload(await populateGroup(GroupChat.findById(group._id)), req.user._id.toString()) });
    if (group.settings?.approvalRequired) {
      const existing = await GroupInvitation.findOne({ group: group._id, user: req.user._id, kind: "request", status: "pending" });
      if (!existing) await GroupInvitation.create({ group: group._id, user: req.user._id, invitedBy: invitation.invitedBy, kind: "request" });
      for (const admin of group.admins) req.app.get("io").to(userRoom(admin)).emit("group-invitations:updated");
      return res.json({ joined: false, pendingApproval: true, message: "Your request is waiting for a group admin." });
    }
    group.members.addToSet(req.user._id);
    await group.save();
    notifyMembers(req.app.get("io"), group.members);
    res.json({ joined: true, group: groupPayload(await populateGroup(GroupChat.findById(group._id)), req.user._id.toString()) });
  } catch (error) {
    handleError(res, error, "Could not join the group");
  }
};

export const markGroupMessagesRead = async (req, res) => {
  try {
    const group = await loadMemberGroup(req.params.groupId, req.user._id);
    const unread = await GroupMessage.find({ groupChat: group._id, sender: { $ne: req.user._id }, readBy: { $ne: req.user._id }, deletedFor: { $ne: req.user._id }, deletedForEveryone: false }).select("_id");
    if (unread.length) {
      await GroupMessage.updateMany({ _id: { $in: unread.map((message) => message._id) } }, { $addToSet: { readBy: req.user._id } });
      req.app.get("io").to(groupRoom(group._id.toString())).emit("group-chat:read", { groupId: group._id.toString(), userId: req.user._id.toString(), messageIds: unread.map((message) => message._id.toString()) });
    }
    res.json({ read: unread.length });
  } catch (error) {
    handleError(res, error, "Could not mark group messages as read");
  }
};

export const sendGroupChatMessage = async (req, res) => {
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  const replyTo = req.body?.replyTo;
  if ((!text && !req.file) || text.length > 5000) {
    return res
      .status(400)
      .json({ message: "Message must be between 1 and 5000 characters." });
  }

  try {
    const group = await loadMemberGroup(req.params.groupId, req.user._id);
    if (group.settings?.allowMemberMessages === false && !isAdmin(group, req.user._id)) {
      throw new GroupChatError("Only group admins can send messages right now.", 403);
    }
    let replyId = null;
    if (replyTo) {
      if (!mongoose.isValidObjectId(replyTo)) throw new GroupChatError("Invalid reply target.", 400);
      const reply = await GroupMessage.findOne({ _id: replyTo, groupChat: group._id, deletedFor: { $ne: req.user._id }, deletedForEveryone: false }).select("_id");
      if (!reply) throw new GroupChatError("Reply target not found.", 404);
      replyId = reply._id;
    }
    const attachment = await saveAttachment(req.file, req.user._id);
    let created;
    try {
      created = await GroupMessage.create({
        groupChat: group._id,
        sender: req.user._id,
        text,
        attachment,
        replyTo: replyId,
        readBy: [req.user._id],
      });
    } catch (error) {
      await deleteAttachmentFile(attachment?.fileId);
      throw error;
    }
    group.updatedAt = new Date();
    await group.save();
    const message = await populateMessage(GroupMessage.findById(created._id), "group");
    const payload = messagePayload(message, "group");

    req.app
      .get("io")
      .to(groupRoom(group._id.toString()))
      .emit("group-chat:message", payload);
    notifyGroupMessage(req.app.get("io"), group, { ...payload, sender: userSummary(req.user) }, req.user._id);
    notifyMembers(req.app.get("io"), group.members);
    res.status(201).json({ message: payload });
  } catch (error) {
    handleError(res, error, "Group message could not be sent");
  }
};
