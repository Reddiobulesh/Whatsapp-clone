import mongoose from "mongoose";

const communityJoinRequestSchema = new mongoose.Schema(
  {
    community: { type: mongoose.Schema.Types.ObjectId, ref: "Community", required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

communityJoinRequestSchema.index({ community: 1, user: 1, status: 1 });
communityJoinRequestSchema.index({ community: 1, status: 1, createdAt: -1 });

const CommunityJoinRequest =
  mongoose.models.CommunityJoinRequest ||
  mongoose.model("CommunityJoinRequest", communityJoinRequestSchema);

export default CommunityJoinRequest;
