import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import Community from "../models/Community.js";
import CommunityInvitation from "../models/CommunityInvitation.js";
import CommunityJoinRequest from "../models/CommunityJoinRequest.js";
import CommunityNotification from "../models/CommunityNotification.js";
import GroupChat from "../models/GroupChat.js";
import GroupMessage from "../models/GroupMessage.js";
import User from "../models/User.js";
import { saveAttachment, deleteAttachmentFile } from "../services/messageMediaService.js";
import { messagePayload, populateMessage } from "../utils/messagePayload.js";

const userRoom = (userId) => `user:${userId}`;
const groupRoom = (groupId) => `group-chat:${groupId}`;
const allowedSettings = [
  "announcementEnabled",
  "joinApprovalRequired",
  "allowMemberInvites",
  "allowMemberReactions",
  "allowAdminsToManageSettings",
];
const allowedReactions = new Set(["👍", "❤️", "😂", "😮", "😢", "🙏"]);

class CommunityError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

const sameId = (left, right) => String(left?._id || left) === String(right?._id || right);
const userRoomId = (user) => String(user?._id || user);

const userSummary = (user) => {
  if (!user?._id) return null;
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    phoneNumber: user.phoneNumber || "",
    bio: user.bio || "",
    profilePicture: user.profilePicture || "",
    isOnline: user.isOnline === true,
  };
};

const requireValidId = (id, label) => {
  if (!mongoose.isValidObjectId(id)) throw new CommunityError(`Invalid ${label}.`);
};

const requireText = (value, label, maximum, { required = false } = {}) => {
  if (value === undefined && !required) return undefined;
  if (typeof value !== "string") throw new CommunityError(`${label} must be text.`);
  const text = value.trim();
  if ((required && !text) || text.length > maximum) {
    throw new CommunityError(`${label} must be ${required ? "between 1 and " : "at most "}${maximum} characters.`);
  }
  return text;
};

const validateImage = (value) => {
  if (value === undefined || value === "") return "";
  if (typeof value !== "string" || value.length > 2200000 || !/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+=*$/.test(value)) {
    throw new CommunityError("Choose a PNG, JPG, WEBP, or GIF image under 1.5 MB.");
  }
  return value;
};

const parseSettings = (value, current = {}) => {
  if (value === undefined) return current;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new CommunityError("Choose valid community settings.");
  }
  const settings = { ...current };
  for (const [key, item] of Object.entries(value)) {
    if (!allowedSettings.includes(key) || typeof item !== "boolean") {
      throw new CommunityError("Choose valid community settings.");
    }
    settings[key] = item;
  }
  return settings;
};

const populateCommunity = (query) =>
  query
    .populate("owner", "name email phoneNumber bio profilePicture isOnline")
    .populate("createdBy", "name email phoneNumber bio profilePicture isOnline")
    .populate("admins", "name email phoneNumber bio profilePicture isOnline")
    .populate("members", "name email phoneNumber bio profilePicture isOnline")
    .populate({
      path: "groups",
      populate: [
        { path: "createdBy", select: "name email phoneNumber bio profilePicture isOnline" },
        { path: "admins", select: "name email phoneNumber bio profilePicture isOnline" },
        { path: "members", select: "name email phoneNumber bio profilePicture isOnline" },
      ],
    })
    .populate({
      path: "announcementGroup",
      populate: [
        { path: "createdBy", select: "name email phoneNumber bio profilePicture isOnline" },
        { path: "admins", select: "name email phoneNumber bio profilePicture isOnline" },
        { path: "members", select: "name email phoneNumber bio profilePicture isOnline" },
      ],
    });

const notificationPayload = (notification) => ({
  id: notification._id.toString(),
  type: notification.type,
  text: notification.text,
  readAt: notification.readAt,
  createdAt: notification.createdAt,
  community: notification.community?._id ? {
    id: notification.community._id.toString(),
    name: notification.community.name,
    communityImage: notification.community.communityImage || "",
  } : null,
  group: notification.group?._id ? {
    id: notification.group._id.toString(),
    name: notification.group.name,
  } : null,
  actor: userSummary(notification.actor),
});

const latestGroupData = async (groups, userId) => {
  const ids = groups.map((group) => group?._id).filter(Boolean);
  if (!ids.length) return new Map();
  const [messages, unread] = await Promise.all([
    GroupMessage.find({ groupChat: { $in: ids }, deletedForEveryone: { $ne: true } })
      .sort({ createdAt: -1 })
      .populate("sender", "name profilePicture")
      .select("groupChat text attachment sender createdAt")
      .lean(),
    GroupMessage.aggregate([
      {
        $match: {
          groupChat: { $in: ids },
          sender: { $ne: new mongoose.Types.ObjectId(userId) },
          readBy: { $ne: new mongoose.Types.ObjectId(userId) },
          deletedForEveryone: { $ne: true },
          deletedFor: { $ne: new mongoose.Types.ObjectId(userId) },
        },
      },
      { $group: { _id: "$groupChat", count: { $sum: 1 } } },
    ]),
  ]);
  const data = new Map();
  for (const message of messages) {
    const key = String(message.groupChat);
    if (!data.has(key)) data.set(key, { latest: message, unreadCount: 0 });
  }
  for (const item of unread) {
    const key = String(item._id);
    data.set(key, { ...(data.get(key) || {}), unreadCount: item.count });
  }
  return data;
};

const groupSummary = (group, currentUserId, meta, community) => {
  if (!group?._id) return null;
  const latest = meta?.latest;
  return {
    id: group._id.toString(),
    name: group.name,
    description: group.description || "",
    profilePicture: group.profilePicture || "",
    memberCount: group.members?.length || 0,
    admins: (group.admins || []).map(userSummary).filter(Boolean),
    members: (group.members || []).map(userSummary).filter(Boolean),
    createdBy: userSummary(group.createdBy),
    lastActivityAt: latest?.createdAt || group.updatedAt,
    lastMessage: latest ? {
      text: latest.text || latest.attachment?.fileName || "Shared an attachment",
      author: latest.sender?.name || "A member",
      createdAt: latest.createdAt,
    } : null,
    unreadCount: meta?.unreadCount || 0,
    isMember: (group.members || []).some((member) => sameId(member, currentUserId)),
    isAdmin: (group.admins || []).some((admin) => sameId(admin, currentUserId)),
    isAnnouncement: sameId(group, community.announcementGroup),
    pinned: (community.pinnedGroups || []).some((id) => sameId(id, group)),
  };
};

const communityPayload = async (community, currentUserId, { detail = false } = {}) => {
  const groups = (community.groups || []).filter((group) => group?._id);
  const allGroups = [
    ...(community.announcementGroup?._id ? [community.announcementGroup] : []),
    ...groups,
  ];
  const meta = await latestGroupData(allGroups, currentUserId);
  const announcement = community.announcementGroup?._id
    ? groupSummary(community.announcementGroup, currentUserId, meta.get(String(community.announcementGroup._id)), community)
    : null;
  const owner = community.owner?._id ? community.owner : community.createdBy;
  const role = sameId(owner, currentUserId)
    ? "owner"
    : (community.admins || []).some((admin) => sameId(admin, currentUserId))
      ? "admin"
      : "member";
  const payload = {
    id: community._id.toString(),
    name: community.name,
    description: community.description || "",
    communityImage: community.communityImage || "",
    category: community.category || "General",
    privacy: community.privacy || "private",
    settings: {
      announcementEnabled: community.settings?.announcementEnabled !== false,
      joinApprovalRequired: community.settings?.joinApprovalRequired === true,
      allowMemberInvites: community.settings?.allowMemberInvites === true,
      allowMemberReactions: community.settings?.allowMemberReactions !== false,
      allowAdminsToManageSettings: community.settings?.allowAdminsToManageSettings !== false,
    },
    owner: userSummary(owner),
    createdBy: userSummary(owner),
    memberCount: community.members?.length || 0,
    groupCount: groups.length,
    lastActivityAt: community.lastActivityAt || community.updatedAt,
    role,
    isOwner: role === "owner",
    isAdmin: role === "owner" || role === "admin",
    announcementGroup: announcement,
    lastAnnouncement: announcement?.lastMessage || null,
    groups: groups
      .map((group) => groupSummary(group, currentUserId, meta.get(String(group._id)), community))
      .filter(Boolean)
      .sort((left, right) => Number(right.pinned) - Number(left.pinned) || new Date(right.lastActivityAt || 0) - new Date(left.lastActivityAt || 0)),
    unreadCount: allGroups.reduce((total, group) => total + (meta.get(String(group._id))?.unreadCount || 0), 0),
  };
  if (detail) {
    payload.members = (community.members || []).map(userSummary).filter(Boolean);
    payload.admins = (community.admins || []).map(userSummary).filter(Boolean);
    payload.createdAt = community.createdAt;
  }
  return payload;
};

const loadCommunity = async (communityId) => {
  requireValidId(communityId, "community");
  return populateCommunity(Community.findById(communityId));
};

const loadMemberCommunity = async (communityId, userId) => {
  const community = await loadCommunity(communityId);
  if (!community || !(community.members || []).some((member) => sameId(member, userId))) {
    throw new CommunityError("Community not found.", 404);
  }
  return community;
};

const roleOf = (community, userId) => {
  const owner = community.owner?._id || community.owner || community.createdBy?._id || community.createdBy;
  if (sameId(owner, userId)) return "owner";
  if ((community.admins || []).some((admin) => sameId(admin, userId))) return "admin";
  return "member";
};

const requireAdmin = (community, userId) => {
  if (!["owner", "admin"].includes(roleOf(community, userId))) {
    throw new CommunityError("Only a community admin can do that.", 403);
  }
};

const requireOwner = (community, userId) => {
  if (roleOf(community, userId) !== "owner") {
    throw new CommunityError("Only the community owner can do that.", 403);
  }
};

const emitCommunityUpdated = (io, community, event = "community:updated") => {
  const recipients = new Set((community.members || []).map(userRoomId));
  for (const recipient of recipients) {
    io?.to(userRoom(recipient)).emit("communities:updated", { communityId: String(community._id) });
    io?.to(userRoom(recipient)).emit(event, { communityId: String(community._id) });
  }
};

const emitAnnouncementUpdated = (io, community, message) => {
  for (const member of community.members || []) {
    io?.to(userRoom(userRoomId(member))).emit("community:announcement", {
      communityId: String(community._id),
      message,
    });
  }
};

const createNotifications = async (io, { recipients, community, actor, type, text, group = null }) => {
  const ids = [...new Set(recipients.map(userRoomId).filter((id) => mongoose.isValidObjectId(id)))];
  if (!ids.length) return;
  await CommunityNotification.insertMany(ids.map((user) => ({
    user,
    community: community._id || community,
    group: group?._id || group || null,
    actor: actor?._id || actor || null,
    type,
    text,
  })));
  for (const id of ids) io?.to(userRoom(id)).emit("community:notifications", { communityId: String(community._id || community) });
};

const resolveUserIds = async (value, { maximum = 50 } = {}) => {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > maximum) throw new CommunityError(`Choose up to ${maximum} people.`);
  const ids = [...new Set(value.map(String))];
  if (ids.some((id) => !mongoose.isValidObjectId(id))) throw new CommunityError("One or more selected users are invalid.");
  const users = await User.find({ _id: { $in: ids } }).select("_id");
  if (users.length !== ids.length) throw new CommunityError("One or more selected users were not found.");
  return users.map((user) => user._id);
};

const resolveGroupIds = async (value, currentUserId) => {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 20) throw new CommunityError("Choose up to 20 existing groups.");
  const ids = [...new Set(value.map(String))];
  if (ids.some((id) => !mongoose.isValidObjectId(id))) throw new CommunityError("One or more selected groups are invalid.");
  const groups = await GroupChat.find({ _id: { $in: ids } });
  if (groups.length !== ids.length) throw new CommunityError("One or more selected groups were not found.");
  if (groups.some((group) => !(group.admins || []).some((admin) => sameId(admin, currentUserId)))) {
    throw new CommunityError("You can only link groups you administer.", 403);
  }
  return groups;
};

const addToAnnouncementGroup = async (community, memberIds) => {
  if (!community.announcementGroup || !memberIds.length) return;
  const group = await GroupChat.findById(community.announcementGroup);
  if (!group) return;
  for (const id of memberIds) group.members.addToSet(id);
  await group.save();
};

const removeFromAnnouncementGroup = async (community, memberId) => {
  if (!community.announcementGroup) return;
  const group = await GroupChat.findById(community.announcementGroup);
  if (!group) return;
  group.members.pull(memberId);
  group.admins.pull(memberId);
  await group.save();
};

const handleError = (res, error, fallback) => {
  if (error instanceof CommunityError) return res.status(error.statusCode).json({ message: error.message });
  console.error(fallback, error.message);
  return res.status(500).json({ message: fallback });
};

export const getCommunities = async (req, res) => {
  try {
    const filter = { members: req.user._id };
    const search = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 80) : "";
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [{ name: { $regex: escaped, $options: "i" } }, { description: { $regex: escaped, $options: "i" } }];
    }
    const communities = await populateCommunity(Community.find(filter).sort({ lastActivityAt: -1, updatedAt: -1 }));
    const items = await Promise.all(communities.map((community) => communityPayload(community, req.user._id.toString())));
    const mode = String(req.query.filter || "all");
    res.json({
      communities: items.filter((item) => mode === "admin" ? item.isAdmin : mode === "member" ? !item.isAdmin : true),
    });
  } catch (error) {
    handleError(res, error, "Could not load communities.");
  }
};

export const getCommunity = async (req, res) => {
  try {
    const community = await loadMemberCommunity(req.params.communityId, req.user._id);
    res.json({ community: await communityPayload(community, req.user._id.toString(), { detail: true }) });
  } catch (error) {
    handleError(res, error, "Could not load community details.");
  }
};

export const getAvailableGroups = async (req, res) => {
  try {
    const groups = await GroupChat.find({ admins: req.user._id })
      .select("name description profilePicture members admins updatedAt")
      .sort({ updatedAt: -1 })
      .limit(100);
    res.json({ groups: groups.map((group) => ({
      id: group._id.toString(), name: group.name, description: group.description || "",
      profilePicture: group.profilePicture || "", memberCount: group.members.length,
    })) });
  } catch (error) {
    handleError(res, error, "Could not load available groups.");
  }
};

export const createCommunity = async (req, res) => {
  try {
    const name = requireText(req.body?.name, "Community name", 80, { required: true });
    const description = requireText(req.body?.description ?? "", "Description", 300);
    const category = requireText(req.body?.category ?? "General", "Category", 40);
    const privacy = req.body?.privacy ?? "private";
    if (!["private", "invite_only", "public"].includes(privacy)) throw new CommunityError("Choose a valid privacy setting.");
    const settings = parseSettings(req.body?.settings, {});
    const memberIds = await resolveUserIds(req.body?.memberIds);
    const members = [req.user._id, ...memberIds.filter((id) => !sameId(id, req.user._id))];
    const existingGroups = await resolveGroupIds(req.body?.groupIds, req.user._id);
    const newGroups = Array.isArray(req.body?.newGroups) ? req.body.newGroups : [];
    if (newGroups.length > 10) throw new CommunityError("Create up to 10 groups at a time.");
    const names = new Set();
    for (const group of newGroups) {
      const groupName = requireText(group?.name, "Group name", 80, { required: true }).toLowerCase();
      if (names.has(groupName)) throw new CommunityError("New group names must be unique.");
      names.add(groupName);
      requireText(group?.description ?? "", "Group description", 300);
    }

    const community = await Community.create({
      name, description, category, privacy, settings,
      communityImage: validateImage(req.body?.communityImage),
      owner: req.user._id, createdBy: req.user._id, admins: [req.user._id], members,
      groups: existingGroups.map((group) => group._id), lastActivityAt: new Date(),
    });
    const createdGroups = [];
    try {
      for (const group of newGroups) {
        createdGroups.push(await GroupChat.create({
          name: group.name.trim(), description: (group.description || "").trim(),
          profilePicture: validateImage(group.profilePicture), createdBy: req.user._id,
          admins: [req.user._id], members,
        }));
      }
      if (req.body?.createAnnouncement !== false && settings.announcementEnabled !== false) {
        const announcement = await GroupChat.create({
          name: `${name} Announcements`, description: `Official updates from ${name}`,
          profilePicture: validateImage(req.body?.communityImage), createdBy: req.user._id,
          admins: [req.user._id], members,
          settings: { allowMemberMessages: false, allowMemberInfoEdits: false, allowMemberInvites: false, approvalRequired: false },
        });
        community.announcementGroup = announcement._id;
      } else {
        community.settings.announcementEnabled = false;
      }
      for (const group of createdGroups) community.groups.addToSet(group._id);
      await community.save();
    } catch (error) {
      await Promise.all(createdGroups.map((group) => GroupChat.deleteOne({ _id: group._id })));
      if (community.announcementGroup) await GroupChat.deleteOne({ _id: community.announcementGroup });
      await Community.deleteOne({ _id: community._id });
      throw error;
    }
    const populated = await loadCommunity(community._id);
    emitCommunityUpdated(req.app.get("io"), populated, "community:created");
    res.status(201).json({ community: await communityPayload(populated, req.user._id.toString(), { detail: true }) });
  } catch (error) {
    handleError(res, error, "Community could not be created.");
  }
};

export const updateCommunity = async (req, res) => {
  try {
    const community = await loadMemberCommunity(req.params.communityId, req.user._id);
    requireAdmin(community, req.user._id);
    const hasSettings = req.body?.settings !== undefined;
    if (hasSettings && roleOf(community, req.user._id) !== "owner" && community.settings?.allowAdminsToManageSettings === false) {
      throw new CommunityError("Only the owner can change community settings.", 403);
    }
    if (req.body?.name !== undefined) community.name = requireText(req.body.name, "Community name", 80, { required: true });
    if (req.body?.description !== undefined) community.description = requireText(req.body.description, "Description", 300);
    if (req.body?.category !== undefined) community.category = requireText(req.body.category, "Category", 40, { required: true });
    if (req.body?.communityImage !== undefined) community.communityImage = validateImage(req.body.communityImage);
    if (req.body?.privacy !== undefined) {
      if (!["private", "invite_only", "public"].includes(req.body.privacy)) throw new CommunityError("Choose a valid privacy setting.");
      community.privacy = req.body.privacy;
    }
    if (hasSettings) community.settings = parseSettings(req.body.settings, community.settings?.toObject?.() || community.settings);
    community.lastActivityAt = new Date();
    await community.save();
    const populated = await loadCommunity(community._id);
    emitCommunityUpdated(req.app.get("io"), populated);
    await createNotifications(req.app.get("io"), {
      recipients: populated.members.filter((member) => !sameId(member, req.user._id)), community: populated,
      actor: req.user._id, type: "updated", text: "Community details were updated.",
    });
    res.json({ community: await communityPayload(populated, req.user._id.toString(), { detail: true }) });
  } catch (error) {
    handleError(res, error, "Community could not be updated.");
  }
};

export const deleteCommunity = async (req, res) => {
  try {
    const community = await loadMemberCommunity(req.params.communityId, req.user._id);
    requireOwner(community, req.user._id);
    await Promise.all([
      CommunityInvitation.deleteMany({ community: community._id }),
      CommunityJoinRequest.deleteMany({ community: community._id }),
      CommunityNotification.deleteMany({ community: community._id }),
      Community.deleteOne({ _id: community._id }),
    ]);
    emitCommunityUpdated(req.app.get("io"), community, "community:deleted");
    res.json({ message: "Community deleted. Linked groups and their messages were kept." });
  } catch (error) {
    handleError(res, error, "Community could not be deleted.");
  }
};

export const addCommunityMembers = async (req, res) => {
  try {
    const community = await loadMemberCommunity(req.params.communityId, req.user._id);
    requireAdmin(community, req.user._id);
    const selected = await resolveUserIds(req.body?.memberIds);
    const added = selected.filter((id) => !(community.members || []).some((member) => sameId(member, id)));
    for (const member of added) community.members.addToSet(member);
    if (added.length) {
      community.lastActivityAt = new Date();
      await community.save();
      await addToAnnouncementGroup(community, added);
    }
    const populated = await loadCommunity(community._id);
    emitCommunityUpdated(req.app.get("io"), populated, "community:member-joined");
    if (added.length) await createNotifications(req.app.get("io"), {
      recipients: added, community: populated, actor: req.user._id, type: "member_joined",
      text: `You were added to ${populated.name}.`,
    });
    res.json({ community: await communityPayload(populated, req.user._id.toString(), { detail: true }), added: added.map(String) });
  } catch (error) {
    handleError(res, error, "Community members could not be updated.");
  }
};

export const removeCommunityMember = async (req, res) => {
  try {
    requireValidId(req.params.memberId, "member");
    const community = await loadMemberCommunity(req.params.communityId, req.user._id);
    requireAdmin(community, req.user._id);
    if (roleOf(community, req.params.memberId) === "owner") throw new CommunityError("Transfer ownership before removing the owner.");
    if (sameId(req.params.memberId, req.user._id)) throw new CommunityError("Use the leave action to remove yourself.");
    if (!(community.members || []).some((member) => sameId(member, req.params.memberId))) throw new CommunityError("Member not found.", 404);
    community.members.pull(req.params.memberId);
    community.admins.pull(req.params.memberId);
    community.lastActivityAt = new Date();
    await community.save();
    await removeFromAnnouncementGroup(community, req.params.memberId);
    const populated = await loadCommunity(community._id);
    emitCommunityUpdated(req.app.get("io"), populated, "community:member-removed");
    const io = req.app.get("io");
    io?.to(userRoom(req.params.memberId)).emit("communities:updated", { communityId: String(community._id), removed: true });
    io?.in(userRoom(req.params.memberId)).socketsLeave(groupRoom(String(community.announcementGroup?._id || community.announcementGroup)));
    res.json({ community: await communityPayload(populated, req.user._id.toString(), { detail: true }) });
  } catch (error) {
    handleError(res, error, "Community member could not be removed.");
  }
};

export const promoteCommunityAdmin = async (req, res) => {
  try {
    requireValidId(req.body?.memberId, "member");
    const community = await loadMemberCommunity(req.params.communityId, req.user._id);
    requireOwner(community, req.user._id);
    if (!(community.members || []).some((member) => sameId(member, req.body.memberId))) throw new CommunityError("That user is not a community member.", 404);
    community.admins.addToSet(req.body.memberId);
    await community.save();
    if (community.announcementGroup) await GroupChat.findByIdAndUpdate(community.announcementGroup, { $addToSet: { admins: req.body.memberId } });
    const populated = await loadCommunity(community._id);
    emitCommunityUpdated(req.app.get("io"), populated, "community:admin-promoted");
    res.json({ community: await communityPayload(populated, req.user._id.toString(), { detail: true }) });
  } catch (error) {
    handleError(res, error, "Could not promote community admin.");
  }
};

export const demoteCommunityAdmin = async (req, res) => {
  try {
    requireValidId(req.params.memberId, "member");
    const community = await loadMemberCommunity(req.params.communityId, req.user._id);
    requireOwner(community, req.user._id);
    if (sameId(community.owner, req.params.memberId)) throw new CommunityError("Transfer ownership before demoting the owner.");
    community.admins.pull(req.params.memberId);
    await community.save();
    if (community.announcementGroup) await GroupChat.findByIdAndUpdate(community.announcementGroup, { $pull: { admins: req.params.memberId } });
    const populated = await loadCommunity(community._id);
    emitCommunityUpdated(req.app.get("io"), populated, "community:admin-demoted");
    res.json({ community: await communityPayload(populated, req.user._id.toString(), { detail: true }) });
  } catch (error) {
    handleError(res, error, "Could not demote community admin.");
  }
};

export const transferCommunityOwnership = async (req, res) => {
  try {
    requireValidId(req.body?.memberId, "member");
    const community = await loadMemberCommunity(req.params.communityId, req.user._id);
    requireOwner(community, req.user._id);
    if (!(community.members || []).some((member) => sameId(member, req.body.memberId))) throw new CommunityError("The new owner must be a community member.", 404);
    community.owner = req.body.memberId;
    community.createdBy = req.body.memberId;
    community.admins.addToSet(req.body.memberId);
    await community.save();
    if (community.announcementGroup) await GroupChat.findByIdAndUpdate(community.announcementGroup, { $addToSet: { admins: req.body.memberId } });
    const populated = await loadCommunity(community._id);
    emitCommunityUpdated(req.app.get("io"), populated);
    res.json({ community: await communityPayload(populated, req.user._id.toString(), { detail: true }) });
  } catch (error) {
    handleError(res, error, "Could not transfer community ownership.");
  }
};

export const leaveCommunity = async (req, res) => {
  try {
    const community = await loadMemberCommunity(req.params.communityId, req.user._id);
    if (roleOf(community, req.user._id) === "owner") throw new CommunityError("Transfer ownership or delete the community before leaving.");
    community.members.pull(req.user._id);
    community.admins.pull(req.user._id);
    await community.save();
    await removeFromAnnouncementGroup(community, req.user._id);
    const populated = await loadCommunity(community._id);
    emitCommunityUpdated(req.app.get("io"), populated, "community:member-left");
    const io = req.app.get("io");
    io?.to(userRoom(req.user._id)).emit("communities:updated", { communityId: String(community._id), removed: true });
    io?.in(userRoom(req.user._id)).socketsLeave(groupRoom(String(community.announcementGroup?._id || community.announcementGroup)));
    res.json({ message: "You left the community." });
  } catch (error) {
    handleError(res, error, "Could not leave the community.");
  }
};

export const getCommunityGroups = async (req, res) => {
  try {
    const community = await loadMemberCommunity(req.params.communityId, req.user._id);
    const payload = await communityPayload(community, req.user._id.toString());
    res.json({ groups: payload.groups, announcementGroup: payload.announcementGroup });
  } catch (error) {
    handleError(res, error, "Could not load community groups.");
  }
};

export const linkCommunityGroup = async (req, res) => {
  try {
    requireValidId(req.body?.groupId, "group");
    const community = await loadMemberCommunity(req.params.communityId, req.user._id);
    requireAdmin(community, req.user._id);
    const group = await GroupChat.findById(req.body.groupId);
    if (!group) throw new CommunityError("Group not found.", 404);
    if (!(group.admins || []).some((admin) => sameId(admin, req.user._id))) throw new CommunityError("You can only link groups you administer.", 403);
    if ((community.groups || []).some((item) => sameId(item, group))) throw new CommunityError("That group is already linked.", 409);
    if (sameId(community.announcementGroup, group)) throw new CommunityError("The announcement group is already attached.", 409);
    community.groups.addToSet(group._id);
    community.lastActivityAt = new Date();
    await community.save();
    const populated = await loadCommunity(community._id);
    emitCommunityUpdated(req.app.get("io"), populated, "community:group-added");
    await createNotifications(req.app.get("io"), {
      recipients: populated.members.filter((member) => !sameId(member, req.user._id)), community: populated,
      group, actor: req.user._id, type: "group_added", text: `${group.name} was added to ${populated.name}.`,
    });
    res.status(201).json({ community: await communityPayload(populated, req.user._id.toString(), { detail: true }) });
  } catch (error) {
    handleError(res, error, "Group could not be linked.");
  }
};

export const createCommunityGroup = async (req, res) => {
  try {
    const community = await loadMemberCommunity(req.params.communityId, req.user._id);
    requireAdmin(community, req.user._id);
    const name = requireText(req.body?.name, "Group name", 80, { required: true });
    const description = requireText(req.body?.description ?? "", "Group description", 300);
    const requested = await resolveUserIds(req.body?.memberIds);
    const invalidMember = requested.find((id) => !(community.members || []).some((member) => sameId(member, id)));
    if (invalidMember) throw new CommunityError("New group members must belong to the community.");
    const members = [req.user._id, ...requested.filter((id) => !sameId(id, req.user._id))];
    const group = await GroupChat.create({
      name, description, profilePicture: validateImage(req.body?.profilePicture), createdBy: req.user._id,
      admins: [req.user._id], members,
      settings: {
        allowMemberMessages: req.body?.settings?.allowMemberMessages !== false,
        allowMemberInfoEdits: req.body?.settings?.allowMemberInfoEdits === true,
        allowMemberInvites: req.body?.settings?.allowMemberInvites === true,
        approvalRequired: req.body?.settings?.approvalRequired === true,
      },
    });
    community.groups.addToSet(group._id);
    community.lastActivityAt = new Date();
    await community.save();
    const populated = await loadCommunity(community._id);
    emitCommunityUpdated(req.app.get("io"), populated, "community:group-added");
    res.status(201).json({ community: await communityPayload(populated, req.user._id.toString(), { detail: true }), groupId: group._id.toString() });
  } catch (error) {
    handleError(res, error, "Group could not be created.");
  }
};

export const unlinkCommunityGroup = async (req, res) => {
  try {
    requireValidId(req.params.groupId, "group");
    const community = await loadMemberCommunity(req.params.communityId, req.user._id);
    requireAdmin(community, req.user._id);
    if (sameId(community.announcementGroup, req.params.groupId)) throw new CommunityError("Disable announcements in settings before removing the announcement group.");
    if (!(community.groups || []).some((group) => sameId(group, req.params.groupId))) throw new CommunityError("Linked group not found.", 404);
    community.groups.pull(req.params.groupId);
    community.pinnedGroups.pull(req.params.groupId);
    community.lastActivityAt = new Date();
    await community.save();
    const populated = await loadCommunity(community._id);
    emitCommunityUpdated(req.app.get("io"), populated, "community:group-removed");
    res.json({ community: await communityPayload(populated, req.user._id.toString(), { detail: true }) });
  } catch (error) {
    handleError(res, error, "Group could not be unlinked.");
  }
};

export const pinCommunityGroup = async (req, res) => {
  try {
    requireValidId(req.params.groupId, "group");
    if (typeof req.body?.pinned !== "boolean") throw new CommunityError("Choose a valid pin setting.");
    const community = await loadMemberCommunity(req.params.communityId, req.user._id);
    requireAdmin(community, req.user._id);
    if (!(community.groups || []).some((group) => sameId(group, req.params.groupId))) throw new CommunityError("Linked group not found.", 404);
    if (req.body.pinned) community.pinnedGroups.addToSet(req.params.groupId);
    else community.pinnedGroups.pull(req.params.groupId);
    await community.save();
    const populated = await loadCommunity(community._id);
    emitCommunityUpdated(req.app.get("io"), populated);
    res.json({ community: await communityPayload(populated, req.user._id.toString(), { detail: true }) });
  } catch (error) {
    handleError(res, error, "Group pin could not be updated.");
  }
};

const invitationPayload = (invitation) => ({
  id: invitation._id.toString(),
  kind: invitation.kind,
  status: invitation.status,
  code: invitation.code || null,
  expiresAt: invitation.expiresAt,
  maxUses: invitation.maxUses,
  usedCount: invitation.usedCount,
  createdAt: invitation.createdAt,
  community: invitation.community?._id ? {
    id: invitation.community._id.toString(),
    name: invitation.community.name,
    communityImage: invitation.community.communityImage || "",
  } : null,
  user: userSummary(invitation.user),
  invitedBy: userSummary(invitation.invitedBy),
});

export const getCommunityInvitations = async (req, res) => {
  try {
    const managedCommunities = await Community.find({ admins: req.user._id }).select("_id");
    const invitations = await CommunityInvitation.find({
      $or: [
        { user: req.user._id, kind: "direct", status: "pending" },
        { community: { $in: managedCommunities.map((community) => community._id) } },
      ],
    })
      .populate("community", "name communityImage")
      .populate("user", "name email phoneNumber bio profilePicture isOnline")
      .populate("invitedBy", "name email phoneNumber bio profilePicture isOnline")
      .sort({ createdAt: -1 })
      .limit(200);
    const received = invitations.filter((item) => item.kind === "direct" && sameId(item.user, req.user._id));
    const managed = invitations.filter((item) => !sameId(item.user, req.user._id));
    res.json({ received: received.map(invitationPayload), managed: managed.map(invitationPayload) });
  } catch (error) {
    handleError(res, error, "Could not load community invitations.");
  }
};

export const createCommunityInvitation = async (req, res) => {
  try {
    const community = await loadMemberCommunity(req.params.communityId, req.user._id);
    const role = roleOf(community, req.user._id);
    if (role === "member" && community.settings?.allowMemberInvites !== true) {
      throw new CommunityError("Only community admins can invite people.", 403);
    }
    if (req.body?.memberId) {
      requireValidId(req.body.memberId, "member");
      if (sameId(req.body.memberId, req.user._id)) throw new CommunityError("You are already in this community.");
      if ((community.members || []).some((member) => sameId(member, req.body.memberId))) throw new CommunityError("That user is already a community member.", 409);
      if (!(await User.exists({ _id: req.body.memberId }))) throw new CommunityError("User not found.", 404);
      const existing = await CommunityInvitation.findOne({
        community: community._id, user: req.body.memberId, kind: "direct", status: "pending",
      });
      const invitation = existing || await CommunityInvitation.create({
        community: community._id, user: req.body.memberId, invitedBy: req.user._id, kind: "direct", status: "pending",
      });
      await createNotifications(req.app.get("io"), {
        recipients: [req.body.memberId], community, actor: req.user._id, type: "invitation",
        text: `You were invited to join ${community.name}.`,
      });
      req.app.get("io")?.to(userRoom(req.body.memberId)).emit("community:invitations", { communityId: String(community._id) });
      return res.status(existing ? 200 : 201).json({ invitation: invitationPayload(invitation) });
    }
    const expiryHours = Number(req.body?.expiryHours ?? 168);
    const maxUses = req.body?.maxUses === undefined || req.body?.maxUses === null || req.body?.maxUses === ""
      ? null : Number(req.body.maxUses);
    if (!Number.isInteger(expiryHours) || expiryHours < 1 || expiryHours > 24 * 90) throw new CommunityError("Invitation expiry must be between 1 hour and 90 days.");
    if (maxUses !== null && (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 10000)) throw new CommunityError("Invitation limit must be between 1 and 10,000.");
    const code = randomBytes(20).toString("hex");
    const invitation = await CommunityInvitation.create({
      community: community._id, invitedBy: req.user._id, kind: "link", code, status: "active",
      expiresAt: new Date(Date.now() + expiryHours * 60 * 60 * 1000), maxUses,
    });
    res.status(201).json({
      invitation: {
        ...invitationPayload(invitation),
        url: process.env.CLIENT_URL
          ? `${process.env.CLIENT_URL.replace(/\/$/, "")}/?communityInvite=${code}`
          : null,
      },
    });
  } catch (error) {
    handleError(res, error, "Community invitation could not be created.");
  }
};

const addJoinedMember = async ({ community, userId, actorId, io, notificationType = "member_joined" }) => {
  if (!(community.members || []).some((member) => sameId(member, userId))) {
    community.members.addToSet(userId);
    community.lastActivityAt = new Date();
    await community.save();
    await addToAnnouncementGroup(community, [userId]);
  }
  const populated = await loadCommunity(community._id);
  emitCommunityUpdated(io, populated, "community:member-joined");
  await createNotifications(io, {
    recipients: [userId], community: populated, actor: actorId, type: notificationType,
    text: notificationType === "join_approved" ? `Your request to join ${populated.name} was approved.` : `You joined ${populated.name}.`,
  });
  return populated;
};

export const respondToCommunityInvitation = async (req, res) => {
  try {
    requireValidId(req.params.invitationId, "invitation");
    const action = req.body?.action;
    if (!["accept", "decline"].includes(action)) throw new CommunityError("Choose a valid invitation action.");
    const invitation = await CommunityInvitation.findById(req.params.invitationId);
    if (!invitation || invitation.kind !== "direct" || invitation.status !== "pending") throw new CommunityError("Invitation not found.", 404);
    if (!sameId(invitation.user, req.user._id)) throw new CommunityError("This invitation is not for you.", 403);
    const community = await loadCommunity(invitation.community);
    if (!community) throw new CommunityError("Community not found.", 404);
    invitation.status = action === "accept" ? "accepted" : "declined";
    await invitation.save();
    if (action === "accept") {
      const populated = await addJoinedMember({ community, userId: req.user._id, actorId: invitation.invitedBy, io: req.app.get("io") });
      return res.json({ status: invitation.status, community: await communityPayload(populated, req.user._id.toString(), { detail: true }) });
    }
    req.app.get("io")?.to(userRoom(String(invitation.invitedBy))).emit("community:invitations", { communityId: String(community._id) });
    res.json({ status: invitation.status });
  } catch (error) {
    handleError(res, error, "Could not respond to invitation.");
  }
};

export const revokeCommunityInvitation = async (req, res) => {
  try {
    requireValidId(req.params.invitationId, "invitation");
    const invitation = await CommunityInvitation.findById(req.params.invitationId);
    if (!invitation) throw new CommunityError("Invitation not found.", 404);
    const community = await loadMemberCommunity(invitation.community, req.user._id);
    requireAdmin(community, req.user._id);
    if (invitation.status === "accepted" || invitation.status === "declined") throw new CommunityError("This invitation is already closed.");
    invitation.status = "revoked";
    await invitation.save();
    res.json({ message: "Invitation revoked." });
  } catch (error) {
    handleError(res, error, "Invitation could not be revoked.");
  }
};

export const joinCommunityByInvite = async (req, res) => {
  try {
    const code = String(req.params.code || "");
    if (!/^[a-f0-9]{40}$/.test(code)) throw new CommunityError("Invitation link is invalid.");
    const invitation = await CommunityInvitation.findOne({ code, kind: "link", status: "active" });
    if (!invitation || (invitation.expiresAt && invitation.expiresAt <= new Date()) || (invitation.maxUses && invitation.usedCount >= invitation.maxUses)) {
      throw new CommunityError("Invitation link has expired or is invalid.", 404);
    }
    const community = await loadCommunity(invitation.community);
    if (!community) throw new CommunityError("Community not found.", 404);
    if ((community.members || []).some((member) => sameId(member, req.user._id))) {
      return res.json({ joined: true, community: await communityPayload(community, req.user._id.toString(), { detail: true }) });
    }
    invitation.usedCount += 1;
    if (invitation.maxUses && invitation.usedCount >= invitation.maxUses) invitation.status = "expired";
    await invitation.save();
    if (community.settings?.joinApprovalRequired) {
      const existing = await CommunityJoinRequest.findOne({ community: community._id, user: req.user._id, status: "pending" });
      if (!existing) {
        await CommunityJoinRequest.create({ community: community._id, user: req.user._id });
        await createNotifications(req.app.get("io"), {
          recipients: community.admins, community, actor: req.user._id, type: "join_request",
          text: `${req.user.name} requested to join ${community.name}.`,
        });
      }
      return res.json({ joined: false, pendingApproval: true, message: "Your request is waiting for a community admin." });
    }
    const populated = await addJoinedMember({ community, userId: req.user._id, actorId: invitation.invitedBy, io: req.app.get("io") });
    res.json({ joined: true, community: await communityPayload(populated, req.user._id.toString(), { detail: true }) });
  } catch (error) {
    handleError(res, error, "Could not join this community.");
  }
};

export const requestToJoinCommunity = async (req, res) => {
  try {
    const community = await loadCommunity(req.params.communityId);
    if (!community) throw new CommunityError("Community not found.", 404);
    if (community.privacy !== "public") throw new CommunityError("This community can only be joined with an invitation.", 403);
    if ((community.members || []).some((member) => sameId(member, req.user._id))) return res.json({ joined: true });
    if (!community.settings?.joinApprovalRequired) {
      const populated = await addJoinedMember({ community, userId: req.user._id, actorId: req.user._id, io: req.app.get("io") });
      return res.json({ joined: true, community: await communityPayload(populated, req.user._id.toString(), { detail: true }) });
    }
    const existing = await CommunityJoinRequest.findOne({ community: community._id, user: req.user._id, status: "pending" });
    if (!existing) {
      await CommunityJoinRequest.create({ community: community._id, user: req.user._id });
      await createNotifications(req.app.get("io"), {
        recipients: community.admins, community, actor: req.user._id, type: "join_request",
        text: `${req.user.name} requested to join ${community.name}.`,
      });
    }
    res.json({ joined: false, pendingApproval: true, message: "Your request is waiting for a community admin." });
  } catch (error) {
    handleError(res, error, "Could not request to join the community.");
  }
};

export const getCommunityJoinRequests = async (req, res) => {
  try {
    const community = await loadMemberCommunity(req.params.communityId, req.user._id);
    requireAdmin(community, req.user._id);
    const requests = await CommunityJoinRequest.find({ community: community._id, status: "pending" })
      .populate("user", "name email phoneNumber bio profilePicture isOnline")
      .sort({ createdAt: -1 })
      .limit(200);
    res.json({ requests: requests.map((request) => ({ id: request._id.toString(), user: userSummary(request.user), requestedAt: request.createdAt })) });
  } catch (error) {
    handleError(res, error, "Could not load join requests.");
  }
};

export const respondToCommunityJoinRequest = async (req, res) => {
  try {
    requireValidId(req.params.requestId, "join request");
    const action = req.body?.action;
    if (!["approve", "reject"].includes(action)) throw new CommunityError("Choose a valid join request action.");
    const community = await loadMemberCommunity(req.params.communityId, req.user._id);
    requireAdmin(community, req.user._id);
    const request = await CommunityJoinRequest.findOne({ _id: req.params.requestId, community: community._id, status: "pending" });
    if (!request) throw new CommunityError("Join request not found.", 404);
    request.status = action === "approve" ? "approved" : "rejected";
    request.reviewedBy = req.user._id;
    request.reviewedAt = new Date();
    await request.save();
    if (action === "approve") {
      await addJoinedMember({ community, userId: request.user, actorId: req.user._id, io: req.app.get("io"), notificationType: "join_approved" });
    } else {
      await createNotifications(req.app.get("io"), {
        recipients: [request.user], community, actor: req.user._id, type: "join_rejected",
        text: `Your request to join ${community.name} was not approved.`,
      });
    }
    res.json({ status: request.status });
  } catch (error) {
    handleError(res, error, "Could not update join request.");
  }
};

const loadAnnouncementGroup = async (communityId, userId, { admin = false } = {}) => {
  const community = await loadMemberCommunity(communityId, userId);
  if (!community.settings?.announcementEnabled || !community.announcementGroup) throw new CommunityError("Announcements are disabled for this community.", 404);
  if (admin) requireAdmin(community, userId);
  const group = await GroupChat.findById(community.announcementGroup);
  if (!group) throw new CommunityError("Announcement group not found.", 404);
  return { community, group };
};

export const getAnnouncements = async (req, res) => {
  try {
    const { group } = await loadAnnouncementGroup(req.params.communityId, req.user._id);
    const limitValue = Number.parseInt(req.query.limit, 10);
    const limit = Number.isNaN(limitValue) ? 50 : Math.min(Math.max(limitValue, 1), 100);
    const filter = { groupChat: group._id, deletedFor: { $ne: req.user._id }, deletedForEveryone: { $ne: true } };
    const search = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [{ text: { $regex: escaped, $options: "i" } }, { "attachment.fileName": { $regex: escaped, $options: "i" } }];
    }
    const messages = await populateMessage(GroupMessage.find(filter), "group").sort({ createdAt: -1 }).limit(limit);
    res.json({ messages: messages.reverse().map((message) => messagePayload(message, "group")) });
  } catch (error) {
    handleError(res, error, "Could not load announcements.");
  }
};

export const sendAnnouncement = async (req, res) => {
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  if ((!text && !req.file) || text.length > 5000) return res.status(400).json({ message: "Announcement must be between 1 and 5000 characters." });
  try {
    const { community, group } = await loadAnnouncementGroup(req.params.communityId, req.user._id, { admin: true });
    const attachment = await saveAttachment(req.file, req.user._id);
    let created;
    try {
      created = await GroupMessage.create({ groupChat: group._id, sender: req.user._id, text, attachment, readBy: [req.user._id] });
    } catch (error) {
      await deleteAttachmentFile(attachment?.fileId);
      throw error;
    }
    group.updatedAt = new Date();
    community.lastActivityAt = new Date();
    await Promise.all([group.save(), community.save()]);
    const message = await populateMessage(GroupMessage.findById(created._id), "group");
    const payload = messagePayload(message, "group");
    emitAnnouncementUpdated(req.app.get("io"), community, payload);
    await createNotifications(req.app.get("io"), {
      recipients: community.members.filter((member) => !sameId(member, req.user._id)), community, group,
      actor: req.user._id, type: "announcement", text: `${req.user.name} posted an announcement in ${community.name}.`,
    });
    emitCommunityUpdated(req.app.get("io"), community);
    res.status(201).json({ message: payload });
  } catch (error) {
    handleError(res, error, "Announcement could not be sent.");
  }
};

export const pinAnnouncement = async (req, res) => {
  try {
    requireValidId(req.params.messageId, "announcement");
    if (typeof req.body?.pinned !== "boolean") throw new CommunityError("Choose a valid pin setting.");
    const { community, group } = await loadAnnouncementGroup(req.params.communityId, req.user._id, { admin: true });
    const message = await GroupMessage.findOne({ _id: req.params.messageId, groupChat: group._id, deletedForEveryone: { $ne: true } });
    if (!message) throw new CommunityError("Announcement not found.", 404);
    message.pinned = req.body.pinned;
    message.pinnedBy = req.body.pinned ? req.user._id : null;
    message.pinnedAt = req.body.pinned ? new Date() : null;
    await message.save();
    const payload = messagePayload(await populateMessage(GroupMessage.findById(message._id), "group"), "group");
    emitAnnouncementUpdated(req.app.get("io"), community, payload);
    if (req.body.pinned) await createNotifications(req.app.get("io"), {
      recipients: community.members.filter((member) => !sameId(member, req.user._id)), community, group,
      actor: req.user._id, type: "pinned_announcement", text: "An announcement was pinned.",
    });
    res.json({ message: payload });
  } catch (error) {
    handleError(res, error, "Announcement pin could not be updated.");
  }
};

export const reactToAnnouncement = async (req, res) => {
  try {
    requireValidId(req.params.messageId, "announcement");
    const emoji = req.body?.emoji;
    if (emoji !== null && !allowedReactions.has(emoji)) throw new CommunityError("Choose a supported reaction.");
    const { community, group } = await loadAnnouncementGroup(req.params.communityId, req.user._id);
    if (community.settings?.allowMemberReactions === false && !["owner", "admin"].includes(roleOf(community, req.user._id))) {
      throw new CommunityError("Reactions are disabled in this community.", 403);
    }
    const message = await GroupMessage.findOne({ _id: req.params.messageId, groupChat: group._id, deletedForEveryone: { $ne: true } });
    if (!message) throw new CommunityError("Announcement not found.", 404);
    const existing = message.reactions.find((reaction) => sameId(reaction.user, req.user._id));
    if (emoji === null || existing?.emoji === emoji) {
      if (existing) message.reactions.pull({ user: req.user._id });
    } else if (existing) existing.emoji = emoji;
    else message.reactions.push({ user: req.user._id, emoji });
    await message.save();
    const payload = messagePayload(await populateMessage(GroupMessage.findById(message._id), "group"), "group");
    emitAnnouncementUpdated(req.app.get("io"), community, payload);
    res.json({ message: payload });
  } catch (error) {
    handleError(res, error, "Reaction could not be updated.");
  }
};

export const getCommunityNotifications = async (req, res) => {
  try {
    const notifications = await CommunityNotification.find({ user: req.user._id })
      .populate("community", "name communityImage")
      .populate("group", "name")
      .populate("actor", "name email phoneNumber bio profilePicture isOnline")
      .sort({ createdAt: -1 })
      .limit(100);
    res.json({ notifications: notifications.map(notificationPayload), unreadCount: notifications.filter((item) => !item.readAt).length });
  } catch (error) {
    handleError(res, error, "Could not load community notifications.");
  }
};

export const markCommunityNotificationsRead = async (req, res) => {
  try {
    const ids = req.body?.notificationIds;
    const filter = { user: req.user._id, readAt: null };
    if (ids !== undefined) {
      if (!Array.isArray(ids) || ids.some((id) => !mongoose.isValidObjectId(id))) throw new CommunityError("Choose valid notifications.");
      filter._id = { $in: ids };
    }
    const result = await CommunityNotification.updateMany(filter, { $set: { readAt: new Date() } });
    res.json({ read: result.modifiedCount });
  } catch (error) {
    handleError(res, error, "Could not mark notifications as read.");
  }
};
