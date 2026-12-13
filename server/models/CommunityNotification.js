import mongoose from "mongoose";

const communityNotificationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    community: { type: mongoose.Schema.Types.ObjectId, ref: "Community", required: true },
    group: { type: mongoose.Schema.Types.ObjectId, ref: "GroupChat", default: null },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    type: {
      type: String,
      enum: ["announcement", "group_added", "invitation", "join_request", "join_approved", "join_rejected", "member_joined", "updated", "pinned_announcement"],
      required: true,
    },
    text: { type: String, trim: true, maxlength: 280, default: "" },
    readAt: { type: Date, default: null },
  },
  { timestamps: true },
);

communityNotificationSchema.index({ user: 1, readAt: 1, createdAt: -1 });

const CommunityNotification =
  mongoose.models.CommunityNotification ||
  mongoose.model("CommunityNotification", communityNotificationSchema);

export default CommunityNotification;
