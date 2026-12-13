import mongoose from "mongoose";

const chatSettingSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    archived: { type: Boolean, default: false },
    hidden: { type: Boolean, default: false },
    muted: { type: Boolean, default: false },
    disappearingSeconds: { type: Number, default: 0 },
    deletedBefore: { type: Date, default: null },
  },
  { _id: false },
);

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    phoneNumber: {
      type: String,
      default: "",
      trim: true,
    },
    bio: {
      type: String,
      default: "",
      maxlength: 160,
      trim: true,
    },
    password: {
      type: String,
      required: true,
    },
    profilePicture: {
      type: String,
      default: "",
    },
    contacts: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    blockedUsers: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    mutedStatusContacts: [
      { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    ],
    statusPrivacy: {
      mode: { type: String, enum: ["contacts", "except", "only"], default: "contacts" },
      selectedContacts: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    },
    chatSettings: [chatSettingSchema],
    isOnline: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true },
);

const User = mongoose.models.User || mongoose.model("User", userSchema);

export default User;
