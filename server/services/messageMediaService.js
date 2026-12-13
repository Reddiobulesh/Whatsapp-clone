import mongoose from "mongoose";
import CommunityMessage from "../models/CommunityMessage.js";
import GroupMessage from "../models/GroupMessage.js";
import Message from "../models/Message.js";
import Status from "../models/Status.js";

export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;

const blockedExtensions = new Set([
  ".bat",
  ".cmd",
  ".com",
  ".dll",
  ".exe",
  ".hta",
  ".htm",
  ".html",
  ".jar",
  ".js",
  ".msi",
  ".ps1",
  ".scr",
  ".sh",
  ".svg",
  ".vbs",
]);

const inlineTypes = new Set([
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/webp",
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "audio/webm",
  "audio/ogg",
  "audio/mpeg",
  "audio/wav",
  "audio/mp4",
]);

function getBucket() {
  if (!mongoose.connection.db) {
    throw new Error("The message media database is not connected.");
  }
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
    bucketName: "messageMedia",
  });
}

function safeFileName(name) {
  const cleaned = String(name || "attachment")
    .replace(/[\\/\u0000-\u001f\u007f]/g, "_")
    .trim()
    .slice(0, 180);
  return cleaned || "attachment";
}

export async function saveAttachment(file, ownerId) {
  if (!file) return null;
  if (!Buffer.isBuffer(file.buffer) || file.size > MAX_ATTACHMENT_BYTES) {
    throw new Error("Attachment is larger than 25 MB.");
  }

  const fileName = safeFileName(file.originalname);
  const extension = fileName.slice(fileName.lastIndexOf(".")).toLowerCase();
  if (blockedExtensions.has(extension)) {
    throw new Error("This file type cannot be sent.");
  }
  const mimeType =
    typeof file.mimetype === "string" && file.mimetype.length <= 120
      ? file.mimetype.toLowerCase()
      : "application/octet-stream";

  const bucket = getBucket();
  const upload = bucket.openUploadStream(fileName, {
    contentType: mimeType,
    metadata: { uploadedBy: new mongoose.Types.ObjectId(ownerId) },
  });

  await new Promise((resolve, reject) => {
    upload.once("error", reject);
    upload.once("finish", resolve);
    upload.end(file.buffer);
  });

  return {
    fileId: upload.id,
    fileName,
    mimeType,
    size: file.size,
  };
}

export async function deleteAttachmentFile(fileId) {
  if (!fileId) return;
  await getBucket().delete(fileId);
}

export async function deleteAttachmentIfUnreferenced(fileId) {
  if (!fileId) return;
  const references = await Promise.all([
    Message.exists({ "attachment.fileId": fileId }),
    GroupMessage.exists({ "attachment.fileId": fileId }),
    CommunityMessage.exists({ "attachment.fileId": fileId }),
    Status.exists({ "attachment.fileId": fileId }),
  ]);
  if (!references.some(Boolean)) {
    await deleteAttachmentFile(fileId);
  }
}

export function streamAttachment(fileId, attachment, res) {
  const bucket = getBucket();
  const baseMimeType = String(attachment.mimeType || "").split(";")[0].trim();
  const contentType = inlineTypes.has(baseMimeType)
    ? baseMimeType
    : "application/octet-stream";
  const disposition = inlineTypes.has(baseMimeType)
    ? "inline"
    : "attachment";

  res.set({
    "Cache-Control": "private, no-store",
    "Content-Disposition": `${disposition}; filename*=UTF-8''${encodeURIComponent(attachment.fileName)}`,
    "Content-Length": attachment.size,
    "Content-Type": contentType,
    "X-Content-Type-Options": "nosniff",
  });

  const download = bucket.openDownloadStream(fileId);
  download.once("error", (error) => {
    if (res.headersSent) {
      res.destroy(error);
    } else if (error.code === "ENOENT") {
      res.status(404).json({ message: "Attachment not found." });
    } else {
      console.error("Failed to stream attachment:", error.message);
      res.status(500).json({ message: "Could not load attachment." });
    }
  });
  download.pipe(res);
}
