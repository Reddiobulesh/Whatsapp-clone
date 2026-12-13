import mongoose from "mongoose";

const emailCodeSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    purpose: {
      type: String,
      required: true,
      enum: ["register", "password-reset"],
    },
    codeHash: {
      type: String,
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
      expires: 0,
    },
    lastSentAt: {
      type: Date,
      required: true,
    },
    windowStartedAt: {
      type: Date,
      required: true,
    },
    sendCount: {
      type: Number,
      default: 1,
    },
    attempts: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true },
);

emailCodeSchema.index({ email: 1, purpose: 1 }, { unique: true });

const EmailCode =
  mongoose.models.EmailCode || mongoose.model("EmailCode", emailCodeSchema);

export default EmailCode;
