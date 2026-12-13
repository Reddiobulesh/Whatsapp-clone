import mongoose from "mongoose";

const groupInvitationSchema = new mongoose.Schema({
  group: { type: mongoose.Schema.Types.ObjectId, ref: "GroupChat", required: true, index: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  kind: { type: String, enum: ["direct", "request", "link"], required: true },
  status: { type: String, enum: ["pending", "accepted", "declined", "active"], default: "pending" },
  code: { type: String, default: "", index: true },
  expiresAt: { type: Date, default: null },
}, { timestamps: true });

groupInvitationSchema.index({ group: 1, user: 1, kind: 1, status: 1 });

const GroupInvitation = mongoose.models.GroupInvitation || mongoose.model("GroupInvitation", groupInvitationSchema);
export default GroupInvitation;
