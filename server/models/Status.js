import mongoose from "mongoose";
import { attachmentSchema } from "./messageFields.js";

const viewRecordSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    viewedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const reactionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    emoji: { type: String, required: true, enum: ["\u2764\ufe0f", "\u{1F602}", "\u{1F62E}", "\u{1F622}", "\u{1F44D}", "\u{1F64F}"] },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true },
);

const statusSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: ["text", "image", "video"], default: "text", index: true },
    text: { type: String, default: "", trim: true, maxlength: 280 },
    backgroundColor: { type: String, default: "#128c63", maxlength: 32 },
    backgroundGradient: {
      type: String,
      enum: ["forest", "ocean", "sunset", "plum", "midnight"],
      default: "forest",
    },
    textColor: { type: String, default: "#ffffff", maxlength: 32 },
    textAlign: { type: String, enum: ["left", "center", "right"], default: "center" },
    fontStyle: {
      type: String,
      enum: ["sans", "serif", "mono", "display"],
      default: "sans",
    },
    mediaPosition: { type: Number, min: 0, max: 100, default: 50 },
    privacy: { type: String, enum: ["contacts", "except", "only"], default: "contacts" },
    allowedViewers: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    excludedViewers: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    attachment: { type: attachmentSchema, default: null },
    expiresAt: { type: Date, required: true },
    viewers: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    viewRecords: { type: [viewRecordSchema], default: [] },
    reactions: { type: [reactionSchema], default: [] },
  },
  { timestamps: true },
);

statusSchema.index({ user: 1, createdAt: -1 });
// MongoDB's TTL monitor is deliberately backed up by the application sweep:
// TTL deletion is best-effort and can run later than the expiry moment.
statusSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const Status = mongoose.models.Status || mongoose.model("Status", statusSchema);

export default Status;
