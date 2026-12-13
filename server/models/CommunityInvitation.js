import mongoose from "mongoose";

const communityInvitationSchema = new mongoose.Schema(
  {
    community: { type: mongoose.Schema.Types.ObjectId, ref: "Community", required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    kind: { type: String, enum: ["direct", "link"], required: true },
    code: { type: String, unique: true, sparse: true, default: null },
    status: { type: String, enum: ["pending", "accepted", "declined", "revoked", "active", "expired"], default: "pending" },
    expiresAt: { type: Date, default: null },
    maxUses: { type: Number, min: 1, max: 10000, default: null },
    usedCount: { type: Number, min: 0, default: 0 },
  },
  { timestamps: true },
);

communityInvitationSchema.index({ community: 1, status: 1, createdAt: -1 });
communityInvitationSchema.index({ user: 1, status: 1, createdAt: -1 });

const CommunityInvitation =
  mongoose.models.CommunityInvitation ||
  mongoose.model("CommunityInvitation", communityInvitationSchema);

export default CommunityInvitation;
