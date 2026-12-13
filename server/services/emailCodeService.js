import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import EmailCode from "../models/EmailCode.js";
import {
  EmailDeliveryError,
  sendEmailCode,
} from "./emailService.js";

const CODE_TTL_MS = 10 * 60 * 1000;
const RESEND_DELAY_MS = 60 * 1000;
const SEND_WINDOW_MS = 60 * 60 * 1000;
const SEND_LIMIT = 5;
const MAX_ATTEMPTS = 5;

export class EmailCodeError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.statusCode = statusCode;
  }
}

const hashCode = (email, purpose, code) =>
  createHmac("sha256", process.env.JWT_SECRET)
    .update(`${email}:${purpose}:${code}`)
    .digest("hex");

export const requestEmailCode = async ({ email, purpose }) => {
  const now = new Date();
  const previous = await EmailCode.findOne({ email, purpose });

  if (previous && now - previous.lastSentAt < RESEND_DELAY_MS) {
    throw new EmailCodeError("Please wait before requesting another code.", 429);
  }

  const withinWindow =
    previous?.windowStartedAt &&
    now - previous.windowStartedAt < SEND_WINDOW_MS;
  const windowStartedAt = withinWindow ? previous.windowStartedAt : now;
  const sendCount = withinWindow ? previous.sendCount : 0;

  if (sendCount >= SEND_LIMIT) {
    throw new EmailCodeError(
      "Too many codes requested. Try again in about an hour.",
      429,
    );
  }

  const code = String(randomInt(100000, 1000000));
  const record = await EmailCode.findOneAndUpdate(
    { email, purpose },
    {
      $set: {
        codeHash: hashCode(email, purpose, code),
        expiresAt: new Date(now.getTime() + CODE_TTL_MS),
        lastSentAt: now,
        windowStartedAt,
        sendCount: sendCount + 1,
        attempts: 0,
      },
    },
    {
      returnDocument: "after",
      upsert: true,
      setDefaultsOnInsert: true,
    },
  );

  try {
    await sendEmailCode({ email, code, purpose });
  } catch (error) {
    await EmailCode.deleteOne({ _id: record._id });
    if (error instanceof EmailDeliveryError) throw error;
    console.error("Email delivery failed:", error.message);
    throw new EmailDeliveryError(
      "Email could not be sent. Check the SMTP settings and try again.",
      502,
    );
  }
};

export const verifyEmailCode = async ({ email, purpose, code }) => {
  const record = await EmailCode.findOne({ email, purpose });
  if (!record || record.expiresAt <= new Date()) {
    throw new EmailCodeError("Invalid or expired code.", 400);
  }
  if (record.attempts >= MAX_ATTEMPTS) {
    throw new EmailCodeError(
      "Too many incorrect attempts. Request a new code.",
      429,
    );
  }

  const expected = Buffer.from(record.codeHash, "hex");
  const received = Buffer.from(hashCode(email, purpose, code), "hex");
  if (
    expected.length !== received.length ||
    !timingSafeEqual(expected, received)
  ) {
    await EmailCode.updateOne(
      { _id: record._id, attempts: { $lt: MAX_ATTEMPTS } },
      { $inc: { attempts: 1 } },
    );
    throw new EmailCodeError("Invalid or expired code.", 400);
  }

  const consumed = await EmailCode.deleteOne({
    _id: record._id,
    codeHash: record.codeHash,
    expiresAt: { $gt: new Date() },
    attempts: { $lt: MAX_ATTEMPTS },
  });
  if (consumed.deletedCount !== 1) {
    throw new EmailCodeError("Invalid or expired code.", 400);
  }

  return record;
};
