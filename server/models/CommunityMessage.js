import mongoose from "mongoose";
import { messageFields } from "./messageFields.js";

const communityMessageSchema = new mongoose.Schema(
  {
    community: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Community",
      required: true,
    },
    group: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    ...messageFields("CommunityMessage"),
  },
  { timestamps: true },
);

communityMessageSchema.index({ community: 1, group: 1, createdAt: -1 });

const CommunityMessage =
  mongoose.models.CommunityMessage ||
  mongoose.model("CommunityMessage", communityMessageSchema);

export default CommunityMessage;
