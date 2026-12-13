import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import {
  EmailCodeError,
  requestEmailCode,
  verifyEmailCode,
} from "../services/emailCodeService.js";
import {
  EmailDeliveryError,
  isEmailConfigured,
} from "../services/emailService.js";
import parsePhoneNumber from "../utils/phoneNumber.js";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const publicUser = (user) => ({
  id: user._id.toString(),
  name: user.name,
  email: user.email,
  phoneNumber: user.phoneNumber || "",
  bio: user.bio || "",
  profilePicture: user.profilePicture,
  isOnline: user.isOnline,
});

const generateToken = (userId) =>
  jwt.sign({ id: userId.toString() }, process.env.JWT_SECRET, {
    expiresIn: "7d",
  });

const parseEmail = (value) =>
  typeof value === "string" ? value.trim().toLowerCase() : "";

const isValidEmail = (email) =>
  email.length <= 254 && emailPattern.test(email);

const validatePassword = (password) => {
  if (password.length < 8 || Buffer.byteLength(password, "utf8") > 72) {
    return "Password must be 8–72 bytes long";
  }
  return "";
};

const handleAuthError = (res, error, fallbackMessage) => {
  if (
    error instanceof EmailCodeError ||
    error instanceof EmailDeliveryError
  ) {
    return res.status(error.statusCode).json({ message: error.message });
  }

  if (error.code === 11000) {
    return res.status(409).json({ message: "Email already registered" });
  }

  console.error(fallbackMessage, error.message);
  return res.status(500).json({ message: fallbackMessage });
};

export const requestRegistrationCode = async (req, res) => {
  const email = parseEmail(req.body?.email);

  if (!isValidEmail(email)) {
    return res.status(400).json({ message: "Enter a valid email address" });
  }
  try {
    const existingUser = await User.findOne({ email }).select("_id");
    if (existingUser) {
      return res.status(409).json({ message: "Email already registered" });
    }

    await requestEmailCode({ email, purpose: "register" });
    res.json({ message: "Verification code sent to your email." });
  } catch (error) {
    handleAuthError(res, error, "Could not send verification code");
  }
};

export const registerUser = async (req, res) => {
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const email = parseEmail(req.body?.email);
  const password =
    typeof req.body?.password === "string" ? req.body.password : "";
  const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
  const phoneNumber = parsePhoneNumber(req.body?.phoneNumber);

  if (phoneNumber === null) {
    return res.status(400).json({
      message: "Enter a valid phone number with 7–15 digits, including country code if needed",
    });
  }

  if (!name || !email || !password || !code) {
    return res
      .status(400)
      .json({ message: "Name, email, password, and email code are required" });
  }
  if (name.length > 80) {
    return res
      .status(400)
      .json({ message: "Name must be 80 characters or fewer" });
  }
  if (!isValidEmail(email)) {
    return res.status(400).json({ message: "Enter a valid email address" });
  }
  const passwordError = validatePassword(password);
  if (passwordError) {
    return res.status(400).json({ message: passwordError });
  }
  if (!/^\d{6}$/.test(code)) {
    return res.status(400).json({ message: "Enter the 6-digit email code" });
  }

  try {
    if (await User.exists({ email })) {
      return res.status(409).json({ message: "Email already registered" });
    }

    await verifyEmailCode({
      email,
      purpose: "register",
      code,
    });
    const hashedPassword = await bcrypt.hash(password, 12);
    const user = await User.create({
      name,
      email,
      phoneNumber,
      password: hashedPassword,
    });

    res.status(201).json({
      message: "Registration successful",
      token: generateToken(user._id),
      user: publicUser(user),
    });
  } catch (error) {
    handleAuthError(res, error, "Registration failed");
  }
};

export const loginUser = async (req, res) => {
  const email = parseEmail(req.body?.email);
  const password =
    typeof req.body?.password === "string" ? req.body.password : "";

  if (!email || !password) {
    return res
      .status(400)
      .json({ message: "Email and password are required" });
  }
  if (!isValidEmail(email)) {
    return res.status(400).json({ message: "Enter a valid email address" });
  }
  if (Buffer.byteLength(password, "utf8") > 72) {
    return res
      .status(400)
      .json({ message: "Password must be 72 bytes or fewer" });
  }

  try {
    const user = await User.findOne({ email });
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ message: "Invalid email or password" });
    }

    res.status(200).json({
      message: "Login successful",
      token: generateToken(user._id),
      user: publicUser(user),
    });
  } catch (error) {
    handleAuthError(res, error, "Login failed");
  }
};

export const getCurrentUser = (req, res) => {
  res.json({ user: publicUser(req.user) });
};

export const requestPasswordResetCode = async (req, res) => {
  const email = parseEmail(req.body?.email);
  if (!isValidEmail(email)) {
    return res.status(400).json({ message: "Enter a valid email address" });
  }
  if (!isEmailConfigured()) {
    return res.status(503).json({
      message:
        "Email delivery is not configured. Add SMTP settings to server/.env.",
    });
  }

  try {
    const user = await User.findOne({ email }).select("_id");
    if (user) {
      try {
        await requestEmailCode({ email, purpose: "password-reset" });
      } catch (error) {
        if (!(error instanceof EmailCodeError) || error.statusCode !== 429) {
          throw error;
        }
      }
    }

    res.json({
      message: "If an account exists for this email, a reset code was sent.",
    });
  } catch (error) {
    handleAuthError(res, error, "Could not send reset code");
  }
};

export const resetPassword = async (req, res) => {
  const email = parseEmail(req.body?.email);
  const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
  const password =
    typeof req.body?.password === "string" ? req.body.password : "";

  if (!isValidEmail(email) || !/^\d{6}$/.test(code)) {
    return res.status(400).json({ message: "Enter a valid email and 6-digit code" });
  }
  const passwordError = validatePassword(password);
  if (passwordError) {
    return res.status(400).json({ message: passwordError });
  }

  try {
    await verifyEmailCode({
      email,
      purpose: "password-reset",
      code,
    });
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(400).json({ message: "Invalid or expired code." });
    }

    user.password = await bcrypt.hash(password, 12);
    await user.save();

    res.json({ message: "Password reset successful. You can now sign in." });
  } catch (error) {
    handleAuthError(res, error, "Password reset failed");
  }
};
