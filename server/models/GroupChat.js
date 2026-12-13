import mongoose from "mongoose";

const groupChatSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 300,
      default: "",
    },
    profilePicture: {
      type: String,
      default: "",
      maxlength: 2200000,
    },
    settings: {
      allowMemberMessages: { type: Boolean, default: true },
      allowMemberInfoEdits: { type: Boolean, default: false },
      allowMemberInvites: { type: Boolean, default: false },
      approvalRequired: { type: Boolean, default: false },
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    admins: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    members: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
  },
  { timestamps: true },
);

groupChatSchema.index({ members: 1, updatedAt: -1 });

const GroupChat =
  mongoose.models.GroupChat || mongoose.model("GroupChat", groupChatSchema);

export default GroupChat;
