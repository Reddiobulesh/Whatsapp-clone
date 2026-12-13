import mongoose from "mongoose";
import { messageFields } from "./messageFields.js";

const groupMessageSchema = new mongoose.Schema(
  {
    groupChat: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "GroupChat",
      required: true,
    },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    ...messageFields("GroupMessage"),
    readBy: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    pinned: { type: Boolean, default: false },
    pinnedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    pinnedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

groupMessageSchema.index({ groupChat: 1, createdAt: -1 });

const GroupMessage =
  mongoose.models.GroupMessage ||
  mongoose.model("GroupMessage", groupMessageSchema);

export default GroupMessage;
