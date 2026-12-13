import User from "../models/User.js";
import parsePhoneNumber from "../utils/phoneNumber.js";

const MAX_PROFILE_PICTURE_LENGTH = 250_000;
const profilePicturePattern =
  /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/;

const isValidProfilePicture = (value) => {
  if (value === "") return true;
  if (value.length > MAX_PROFILE_PICTURE_LENGTH) return false;

  const match = value.match(profilePicturePattern);
  if (!match) return false;

  const image = Buffer.from(match[2], "base64");
  if (!image.length || image.toString("base64") !== match[2]) return false;

  if (match[1] === "image/jpeg") {
    return image[0] === 0xff && image[1] === 0xd8 && image[2] === 0xff;
  }
  if (match[1] === "image/png") {
    return image.subarray(0, 8).equals(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
  }
  return (
    match[1] === "image/webp" &&
    image.toString("ascii", 0, 4) === "RIFF" &&
    image.toString("ascii", 8, 12) === "WEBP"
  );
};

const profileSummary = (user) => ({
  id: user._id.toString(),
  name: user.name,
  email: user.email,
  phoneNumber: user.phoneNumber || "",
  bio: user.bio || "",
  profilePicture: user.profilePicture || "",
  isOnline: user.isOnline,
});

export const updateProfile = async (req, res) => {
  const body =
    req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : {};
  const updates = {};

  if (Object.hasOwn(body, "email")) {
    return res.status(400).json({
      message: "Email cannot be changed here because it is your sign-in address.",
    });
  }

  if (Object.hasOwn(body, "name")) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name || name.length > 80) {
      return res.status(400).json({
        message: "Name must be between 1 and 80 characters.",
      });
    }
    updates.name = name;
  }

  if (Object.hasOwn(body, "bio")) {
    if (typeof body.bio !== "string" || body.bio.length > 160) {
      return res.status(400).json({
        message: "Bio must be 160 characters or fewer.",
      });
    }
    updates.bio = body.bio.trim();
  }

  if (Object.hasOwn(body, "phoneNumber")) {
    const phoneNumber = parsePhoneNumber(body.phoneNumber);
    if (phoneNumber === null) {
      return res.status(400).json({
        message: "Enter a valid phone number with 7–15 digits.",
      });
    }
    updates.phoneNumber = phoneNumber;
  }

  if (Object.hasOwn(body, "profilePicture")) {
    const { profilePicture } = body;
    if (
      typeof profilePicture !== "string" ||
      !isValidProfilePicture(profilePicture)
    ) {
      return res.status(400).json({
        message: "Choose a supported image smaller than 250 KB.",
      });
    }
    updates.profilePicture = profilePicture;
  }

  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ message: "No profile changes were provided." });
  }

  try {
    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $set: updates },
      { new: true, runValidators: true },
    ).select("name email phoneNumber bio profilePicture isOnline");

    if (!user) {
      return res.status(404).json({ message: "User not found." });
    }

    res.json({ user: profileSummary(user) });
  } catch (error) {
    console.error("Failed to update profile:", error.message);
    res.status(500).json({ message: "Could not update your profile." });
  }
};
