import mongoose from "mongoose";

export const attachmentSchema = new mongoose.Schema(
  {
    fileId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    fileName: {
      type: String,
      required: true,
      maxlength: 180,
    },
    mimeType: {
      type: String,
      required: true,
      maxlength: 120,
    },
    size: {
      type: Number,
      required: true,
      max: 25 * 1024 * 1024,
    },
  },
  { _id: false },
);

const reactionSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    emoji: {
      type: String,
      required: true,
      maxlength: 8,
    },
  },
  { _id: false, timestamps: true },
);

export const messageFields = (modelName) => ({
  text: {
    type: String,
    trim: true,
    maxlength: 5000,
    default: "",
  },
  attachment: {
    type: attachmentSchema,
    default: null,
  },
  replyTo: {
    type: mongoose.Schema.Types.ObjectId,
    ref: modelName,
    default: null,
  },
  statusReference: {
    status: { type: mongoose.Schema.Types.ObjectId, ref: "Status", default: null },
    preview: { type: String, default: "", maxlength: 280 },
    type: { type: String, enum: ["text", "image", "video"], default: "text" },
  },
  reactions: {
    type: [reactionSchema],
    default: [],
  },
  deletedFor: [
    {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
  ],
  deletedForEveryone: {
    type: Boolean,
    default: false,
  },
  forwarded: {
    type: Boolean,
    default: false,
  },
  forwardedFrom: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    default: null,
  },
});
