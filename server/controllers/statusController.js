import mongoose from "mongoose";
import Status from "../models/Status.js";
import User from "../models/User.js";
import { createDirectMessage, MessageServiceError } from "../services/messageService.js";
import { deleteAttachmentIfUnreferenced, saveAttachment, streamAttachment } from "../services/messageMediaService.js";

const STATUS_TTL_MS = 24 * 60 * 60 * 1000;
const VIDEO_MAX_BYTES = 16 * 1024 * 1024;
const STATUS_REACTIONS = new Set(["\u2764\ufe0f", "\u{1F602}", "\u{1F62E}", "\u{1F622}", "\u{1F44D}", "\u{1F64F}"]);
const userRoom = (userId) => `user:${userId}`;
const userFields = "name email phoneNumber bio profilePicture contacts blockedUsers mutedStatusContacts statusPrivacy";
const idOf = (value) => value?._id?.toString() || value?.toString();
const hasId = (values, id) => (values || []).some((value) => idOf(value) === id.toString());

function canSeeStatus(owner, viewer, status) {
  const ownerId = idOf(owner);
  const viewerId = idOf(viewer);
  if (ownerId === viewerId) return true;
  if (!hasId(owner.contacts, viewerId) || !hasId(viewer.contacts, ownerId)) return false;
  if (hasId(owner.blockedUsers, viewerId) || hasId(viewer.blockedUsers, ownerId)) return false;
  const privacy = status?.privacy || "contacts";
  if (privacy === "only") return hasId(status.allowedViewers, viewerId);
  if (privacy === "except") return !hasId(status.excludedViewers, viewerId);
  return true;
}

function validIdList(value) {
  return Array.isArray(value) && value.every((id) => mongoose.isValidObjectId(id));
}

function statusPayload(status, currentUserId) {
  const ownerId = idOf(status.user);
  const isOwner = ownerId === currentUserId;
  const reactionCounts = new Map();
  for (const reaction of status.reactions || []) reactionCounts.set(reaction.emoji, (reactionCounts.get(reaction.emoji) || 0) + 1);
  const records = status.viewRecords || [];
  const viewers = records.map((record) => ({
    id: idOf(record.user),
    name: record.user?.name || "Contact",
    profilePicture: record.user?.profilePicture || "",
    viewedAt: record.viewedAt,
  }));
  // Preserve viewer counts for statuses created before timestamped view records existed.
  const viewerIds = (status.viewers || []).map(idOf);
  const knownViewers = new Set(viewers.map((viewer) => viewer.id));
  for (const viewer of status.viewers || []) {
    const id = idOf(viewer);
    if (!knownViewers.has(id) && viewer?.name) viewers.push({ id, name: viewer.name, profilePicture: viewer.profilePicture || "", viewedAt: null });
  }
  return {
    id: status._id.toString(),
    user: { id: ownerId, name: status.user.name, email: status.user.email, phoneNumber: status.user.phoneNumber || "", bio: status.user.bio || "", profilePicture: status.user.profilePicture || "" },
    type: status.type || (status.attachment?.mimeType?.startsWith("video/") ? "video" : status.attachment ? "image" : "text"),
    text: status.text || "",
    backgroundColor: status.backgroundColor || "#128c63",
    backgroundGradient: status.backgroundGradient || "forest",
    textColor: status.textColor || "#ffffff",
    textAlign: status.textAlign || "center",
    fontStyle: status.fontStyle || "sans",
    mediaPosition: Number.isFinite(status.mediaPosition) ? status.mediaPosition : 50,
    attachment: status.attachment?.fileId ? { fileName: status.attachment.fileName, mimeType: status.attachment.mimeType, size: status.attachment.size, url: `/api/statuses/${status._id}/media` } : null,
    createdAt: status.createdAt,
    expiresAt: status.expiresAt,
    viewCount: Math.max(viewerIds.length, viewers.length),
    ...(isOwner ? { viewers } : {}),
    viewedByMe: viewerIds.includes(currentUserId),
    reactions: [...reactionCounts].map(([emoji, count]) => ({ emoji, count })),
    myReaction: status.reactions?.find((reaction) => idOf(reaction.user) === currentUserId)?.emoji || null,
  };
}

async function populateStatus(query) {
  return query.populate("user", userFields).populate("viewRecords.user", "name profilePicture").populate("viewers", "name profilePicture");
}

export async function pruneExpiredStatuses() {
  const expired = await Status.find({ expiresAt: { $lte: new Date() } }).select("_id attachment.fileId").limit(200).lean();
  if (!expired.length) return 0;
  await Status.deleteMany({ _id: { $in: expired.map((status) => status._id) } });
  for (const status of expired) await deleteAttachmentIfUnreferenced(status.attachment?.fileId);
  return expired.length;
}

async function emitStatusUpdate(io, status, event = "status:updated") {
  const owner = status.user;
  const payload = statusPayload(status, idOf(owner));
  io.to(userRoom(owner._id)).emit(event, payload);
  const contacts = await User.find({ _id: { $in: owner.contacts || [] } }).select(userFields);
  for (const contact of contacts) {
    if (canSeeStatus(owner, contact, status)) io.to(userRoom(contact._id)).emit(event, { ...payload, viewers: undefined, viewedByMe: undefined, myReaction: undefined });
  }
}

export const getStatuses = async (req, res) => {
  try {
    await pruneExpiredStatuses();
    const currentUserId = req.user._id.toString();
    const ids = [req.user._id, ...(req.user.contacts || [])];
    const requestedLimit = Number.parseInt(req.query.limit, 10);
    const limit = Number.isInteger(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 250) : 150;
    const statuses = await populateStatus(Status.find({ expiresAt: { $gt: new Date() }, user: { $in: ids } }).sort({ createdAt: 1 }).limit(limit).select("user type text backgroundColor backgroundGradient textColor textAlign fontStyle mediaPosition privacy allowedViewers excludedViewers attachment expiresAt viewers viewRecords reactions createdAt"));
    const viewing = req.query.viewed === "viewed" || req.query.viewed === "unseen" ? req.query.viewed : null;
    const visible = statuses.filter((status) => {
      if (!canSeeStatus(status.user, req.user, status)) return false;
      if (!viewing || idOf(status.user) === currentUserId) return true;
      const hasViewed = hasId(status.viewers, currentUserId);
      return viewing === "viewed" ? hasViewed : !hasViewed;
    });
    res.json({ statuses: visible.map((status) => statusPayload(status, currentUserId)), privacy: req.user.statusPrivacy || { mode: "contacts", selectedContacts: [] }, mutedContacts: (req.user.mutedStatusContacts || []).map(idOf) });
  } catch (error) {
    console.error("Failed to load statuses:", error.message);
    res.status(500).json({ message: "Failed to load statuses" });
  }
};

export const createStatus = async (req, res) => {
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  const backgroundColor = typeof req.body?.backgroundColor === "string" && /^#[\da-f]{6}$/i.test(req.body.backgroundColor) ? req.body.backgroundColor : "#128c63";
  const textColor = typeof req.body?.textColor === "string" && /^#[\da-f]{6}$/i.test(req.body.textColor) ? req.body.textColor : "#ffffff";
  const textAlign = ["left", "center", "right"].includes(req.body?.textAlign) ? req.body.textAlign : "center";
  const backgroundGradient = ["forest", "ocean", "sunset", "plum", "midnight"].includes(req.body?.backgroundGradient) ? req.body.backgroundGradient : "forest";
  const fontStyle = ["sans", "serif", "mono", "display"].includes(req.body?.fontStyle) ? req.body.fontStyle : "sans";
  const rawMediaPosition = Number(req.body?.mediaPosition);
  const mediaPosition = Number.isFinite(rawMediaPosition) ? Math.min(100, Math.max(0, rawMediaPosition)) : 50;
  if ((!text && !req.file) || text.length > 280) return res.status(400).json({ message: "Add status text (up to 280 characters) or a photo/video." });
  if (req.file) {
    const mime = String(req.file.mimetype || "").toLowerCase();
    const validImage = ["image/jpeg", "image/png", "image/webp"].includes(mime);
    const validVideo = ["video/mp4", "video/webm", "video/quicktime"].includes(mime);
    if (!validImage && !validVideo) return res.status(400).json({ message: "Choose a JPG, PNG, WebP, MP4, WebM, or MOV file." });
    if (validVideo && req.file.size > VIDEO_MAX_BYTES) return res.status(413).json({ message: "Videos must be 16 MB or smaller." });
  }
  try {
    await pruneExpiredStatuses();
    const attachment = await saveAttachment(req.file, req.user._id);
    const type = req.file ? (req.file.mimetype.startsWith("video/") ? "video" : "image") : "text";
    let status;
    try {
      const privacy = req.user.statusPrivacy || { mode: "contacts", selectedContacts: [] };
      status = await Status.create({ user: req.user._id, text, type, attachment, backgroundColor, backgroundGradient, textColor, textAlign, fontStyle, mediaPosition, privacy: privacy.mode, allowedViewers: privacy.mode === "only" ? privacy.selectedContacts : [], excludedViewers: privacy.mode === "except" ? privacy.selectedContacts : [], expiresAt: new Date(Date.now() + STATUS_TTL_MS) });
    } catch (error) {
      await deleteAttachmentIfUnreferenced(attachment?.fileId);
      throw error;
    }
    status = await populateStatus(Status.findById(status._id));
    const payload = statusPayload(status, req.user._id.toString());
    await emitStatusUpdate(req.app.get("io"), status, "status:new");
    res.status(201).json({ status: payload });
  } catch (error) {
    console.error("Failed to create status:", error.message);
    res.status(500).json({ message: "Status could not be created" });
  }
};

export const getMyStatuses = async (req, res) => {
  try {
    await pruneExpiredStatuses();
    const statuses = await populateStatus(
      Status.find({ user: req.user._id, expiresAt: { $gt: new Date() } })
        .sort({ createdAt: -1 })
        .limit(250),
    );
    res.json({ statuses: statuses.map((status) => statusPayload(status, req.user._id.toString())) });
  } catch (error) {
    console.error("Failed to load your statuses:", error.message);
    res.status(500).json({ message: "Could not load your statuses." });
  }
};

export const getStatus = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.statusId)) return res.status(400).json({ message: "Invalid status." });
  try {
    const status = await populateStatus(
      Status.findOne({ _id: req.params.statusId, expiresAt: { $gt: new Date() } }),
    );
    if (!status || !canSeeStatus(status.user, req.user, status)) {
      return res.status(404).json({ message: "Status not found or expired." });
    }
    res.json({ status: statusPayload(status, req.user._id.toString()) });
  } catch (error) {
    console.error("Failed to load status:", error.message);
    res.status(500).json({ message: "Could not load status." });
  }
};

export const viewStatus = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.statusId)) return res.status(400).json({ message: "Invalid status" });
  try {
    let status = await populateStatus(Status.findOne({ _id: req.params.statusId, expiresAt: { $gt: new Date() } }));
    if (!status || !canSeeStatus(status.user, req.user, status)) return res.status(404).json({ message: "Status not found or expired" });
    const currentUserId = req.user._id.toString();
    const ownerId = idOf(status.user);
    if (ownerId !== currentUserId && !hasId(status.viewers, currentUserId)) {
      status = await Status.findOneAndUpdate({ _id: status._id, expiresAt: { $gt: new Date() }, viewers: { $ne: req.user._id } }, { $addToSet: { viewers: req.user._id }, $push: { viewRecords: { user: req.user._id, viewedAt: new Date() } } }, { new: true });
      if (!status) return res.status(404).json({ message: "Status not found or expired" });
      status = await populateStatus(Status.findById(status._id));
      await emitStatusUpdate(req.app.get("io"), status);
    }
    res.json({ status: statusPayload(status, currentUserId) });
  } catch (error) {
    console.error("Failed to view status:", error.message);
    res.status(500).json({ message: "Status could not be viewed" });
  }
};

export const deleteStatus = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.statusId)) return res.status(400).json({ message: "Invalid status" });
  try {
    const status = await Status.findOneAndDelete({ _id: req.params.statusId, user: req.user._id, expiresAt: { $gt: new Date() } });
    if (!status) return res.status(404).json({ message: "Status not found or expired" });
    await deleteAttachmentIfUnreferenced(status.attachment?.fileId);
    const event = { statusId: status._id.toString() };
    req.app.get("io").to(userRoom(req.user._id)).emit("status:deleted", event);
    const contacts = await User.find({ _id: { $in: req.user.contacts || [] } }).select(userFields);
    for (const contact of contacts) {
      if (canSeeStatus(req.user, contact, status)) req.app.get("io").to(userRoom(contact._id)).emit("status:deleted", event);
    }
    res.json({ message: "Status deleted" });
  } catch (error) {
    console.error("Failed to delete status:", error.message);
    res.status(500).json({ message: "Status could not be deleted" });
  }
};

export const setStatusReaction = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.statusId)) return res.status(400).json({ message: "Invalid status" });
  const emoji = req.body?.emoji;
  if (emoji !== null && !STATUS_REACTIONS.has(emoji)) return res.status(400).json({ message: "Choose a supported status reaction" });
  try {
    let status = await populateStatus(Status.findOne({ _id: req.params.statusId, expiresAt: { $gt: new Date() } }));
    if (!status || !canSeeStatus(status.user, req.user, status)) return res.status(404).json({ message: "Status not found or expired" });
    if (idOf(status.user) === req.user._id.toString()) return res.status(400).json({ message: "You cannot react to your own status" });
    const existing = status.reactions.find((reaction) => idOf(reaction.user) === req.user._id.toString());
    if (emoji === null) { if (existing) status.reactions.pull(existing._id); }
    else if (existing) { existing.emoji = emoji; existing.createdAt = new Date(); }
    else status.reactions.push({ user: req.user._id, emoji });
    await status.save();
    status = await populateStatus(Status.findById(status._id));
    await emitStatusUpdate(req.app.get("io"), status);
    res.json({ status: statusPayload(status, req.user._id.toString()) });
  } catch (error) {
    console.error("Failed to react to status:", error.message);
    res.status(500).json({ message: "Status reaction could not be saved" });
  }
};

export const getStatusMedia = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.statusId)) return res.status(400).json({ message: "Invalid status." });
  try {
    const status = await Status.findOne({ _id: req.params.statusId, expiresAt: { $gt: new Date() } }).populate("user", userFields);
    if (!status || !status.attachment || !canSeeStatus(status.user, req.user, status)) return res.status(404).json({ message: "Status media not found." });
    streamAttachment(status.attachment.fileId, status.attachment, res);
  } catch (error) {
    console.error("Failed to load status media:", error.message);
    res.status(500).json({ message: "Could not load status media." });
  }
};

export const getStatusViewers = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.statusId)) return res.status(400).json({ message: "Invalid status." });
  try {
    const status = await populateStatus(
      Status.findOne({ _id: req.params.statusId, user: req.user._id, expiresAt: { $gt: new Date() } }),
    );
    if (!status) return res.status(404).json({ message: "Status not found or expired." });
    const payload = statusPayload(status, req.user._id.toString());
    res.json({ viewCount: payload.viewCount, viewers: payload.viewers || [] });
  } catch (error) {
    console.error("Failed to load status viewers:", error.message);
    res.status(500).json({ message: "Could not load status viewers." });
  }
};

export const getStatusPrivacy = async (req, res) => {
  res.json({ privacy: req.user.statusPrivacy || { mode: "contacts", selectedContacts: [] } });
};

export const updateStatusPrivacy = async (req, res) => {
  const mode = req.body?.mode;
  const selectedContacts = req.body?.selectedContacts;
  if (!["contacts", "except", "only"].includes(mode) || !validIdList(selectedContacts)) return res.status(400).json({ message: "Choose a valid privacy setting and contact list." });
  const contacts = new Set((req.user.contacts || []).map(idOf));
  const selection = [...new Set(selectedContacts.map(String))];
  if (selection.some((id) => !contacts.has(id))) return res.status(400).json({ message: "Privacy settings can only include your contacts." });
  try {
    const privacy = { mode, selectedContacts: selection };
    await User.updateOne({ _id: req.user._id }, { $set: { statusPrivacy: privacy } });
    res.json({ privacy });
  } catch (error) {
    console.error("Failed to update status privacy:", error.message);
    res.status(500).json({ message: "Could not update status privacy." });
  }
};

export const setMutedContact = async (req, res) => {
  const contactId = req.params.contactId;
  const muted = req.body?.muted;
  if (!mongoose.isValidObjectId(contactId) || typeof muted !== "boolean") return res.status(400).json({ message: "Choose a valid contact and mute setting." });
  if (!hasId(req.user.contacts, contactId)) return res.status(404).json({ message: "Contact not found." });
  try {
    await User.updateOne({ _id: req.user._id }, muted ? { $addToSet: { mutedStatusContacts: contactId } } : { $pull: { mutedStatusContacts: contactId } });
    res.json({ contactId, muted });
  } catch (error) {
    console.error("Failed to update muted statuses:", error.message);
    res.status(500).json({ message: "Could not update muted statuses." });
  }
};

export const replyToStatus = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.statusId)) return res.status(400).json({ message: "Invalid status." });
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  if (!text || text.length > 5000) return res.status(400).json({ message: "Write a reply first." });
  try {
    const status = await Status.findOne({ _id: req.params.statusId, expiresAt: { $gt: new Date() } }).populate("user", userFields);
    if (!status || !canSeeStatus(status.user, req.user, status)) return res.status(404).json({ message: "Status not found or expired." });
    if (idOf(status.user) === req.user._id.toString()) return res.status(400).json({ message: "You cannot reply to your own status." });
    const message = await createDirectMessage({ io: req.app.get("io"), senderId: req.user._id.toString(), recipientId: idOf(status.user), text, statusReference: { status: status._id, preview: status.text || (status.type === "video" ? "Video status" : "Photo status"), type: status.type || "text" } });
    res.status(201).json({ message });
  } catch (error) {
    if (error instanceof MessageServiceError) return res.status(error.statusCode || 400).json({ message: error.message });
    console.error("Failed to reply to status:", error.message);
    res.status(500).json({ message: "Could not send status reply." });
  }
};
