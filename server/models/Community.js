import mongoose from "mongoose";

const communitySettingsSchema = new mongoose.Schema(
  {
    announcementEnabled: { type: Boolean, default: true },
    joinApprovalRequired: { type: Boolean, default: false },
    allowMemberInvites: { type: Boolean, default: false },
    allowMemberReactions: { type: Boolean, default: true },
    allowAdminsToManageSettings: { type: Boolean, default: true },
  },
  { _id: false },
);

const communitySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 300, default: "" },
    communityImage: { type: String, default: "", maxlength: 2200000 },
    category: { type: String, trim: true, maxlength: 40, default: "General" },
    privacy: {
      type: String,
      enum: ["private", "invite_only", "public"],
      default: "private",
    },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    // Compatibility alias for communities created by an earlier version.
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    admins: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    members: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    groups: [{ type: mongoose.Schema.Types.ObjectId, ref: "GroupChat" }],
    pinnedGroups: [{ type: mongoose.Schema.Types.ObjectId, ref: "GroupChat" }],
    announcementGroup: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "GroupChat",
      default: null,
    },
    settings: { type: communitySettingsSchema, default: () => ({}) },
    lastActivityAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

communitySchema.index({ members: 1, updatedAt: -1 });
communitySchema.index({ owner: 1, updatedAt: -1 });
communitySchema.index({ name: "text", description: "text" });

const Community =
  mongoose.models.Community || mongoose.model("Community", communitySchema);

export default Community;
