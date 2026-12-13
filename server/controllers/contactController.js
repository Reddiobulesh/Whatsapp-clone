import mongoose from "mongoose";
import User from "../models/User.js";
import ContactReport from "../models/ContactReport.js";

const contactSummary = (user) => ({
  id: user._id.toString(),
  name: user.name,
  email: user.email,
  ...(user.phoneNumber ? { phoneNumber: user.phoneNumber } : {}),
  ...(user.bio ? { bio: user.bio } : {}),
  profilePicture: user.profilePicture || "",
  isOnline: Boolean(user.isOnline),
});

export const getContacts = async (req, res) => {
  try {
    const owner = await User.findById(req.user._id).select("contacts blockedUsers");
    if (!owner) {
      return res.status(404).json({ message: "User not found." });
    }

    const contacts = await User.find({ _id: { $in: owner.contacts } })
      .select("name email phoneNumber bio profilePicture isOnline")
      .sort({ name: 1 });
    const blocked = new Set((owner.blockedUsers || []).map((id) => id.toString()));
    res.json({ contacts: contacts.map((contact) => {
      const summary = contactSummary(contact);
      return blocked.has(contact._id.toString()) ? { ...summary, blocked: true } : summary;
    }) });
  } catch (error) {
    console.error("Failed to load contacts:", error.message);
    res.status(500).json({ message: "Could not load contacts." });
  }
};

export const addContact = async (req, res) => {
  const contactId = req.body?.userId;
  if (!mongoose.isValidObjectId(contactId)) {
    return res.status(400).json({ message: "Choose a valid user." });
  }
  if (contactId.toString() === req.user._id.toString()) {
    return res.status(400).json({ message: "You cannot add yourself." });
  }

  try {
    const contact = await User.findById(contactId).select(
      "name email phoneNumber bio profilePicture isOnline",
    );
    if (!contact) {
      return res.status(404).json({ message: "User not found." });
    }

    const result = await User.updateOne(
      { _id: req.user._id },
      { $addToSet: { contacts: contact._id } },
    );
    res.status(result.modifiedCount ? 201 : 200).json({
      contact: contactSummary(contact),
    });
  } catch (error) {
    console.error("Failed to add contact:", error.message);
    res.status(500).json({ message: "Could not add this contact." });
  }
};

export const removeContact = async (req, res) => {
  const contactId = req.params.userId;
  if (!mongoose.isValidObjectId(contactId)) {
    return res.status(400).json({ message: "Choose a valid user." });
  }

  try {
    const result = await User.updateOne(
      { _id: req.user._id, contacts: contactId },
      { $pull: { contacts: contactId } },
    );
    if (!result.matchedCount) {
      return res.status(404).json({ message: "Contact not found." });
    }

    res.json({ message: "Contact removed." });
  } catch (error) {
    console.error("Failed to remove contact:", error.message);
    res.status(500).json({ message: "Could not remove this contact." });
  }
};

export const getUserProfile = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.userId)) {
    return res.status(400).json({ message: "Choose a valid user." });
  }
  try {
    const user = await User.findById(req.params.userId).select(
      "name email phoneNumber bio profilePicture isOnline",
    );
    if (!user) return res.status(404).json({ message: "User not found." });
    res.json({ profile: contactSummary(user) });
  } catch (error) {
    console.error("Failed to load profile:", error.message);
    res.status(500).json({ message: "Could not load this profile." });
  }
};

export const setBlockedContact = async (req, res) => {
  const contactId = req.params.userId;
  const blocked = req.body?.blocked;
  if (!mongoose.isValidObjectId(contactId) || typeof blocked !== "boolean") {
    return res.status(400).json({ message: "Choose a valid block setting." });
  }
  if (contactId === req.user._id.toString()) {
    return res.status(400).json({ message: "You cannot block yourself." });
  }
  try {
    const target = await User.findById(contactId).select("_id");
    if (!target) return res.status(404).json({ message: "User not found." });
    await User.updateOne(
      { _id: req.user._id },
      blocked
        ? { $addToSet: { blockedUsers: target._id } }
        : { $pull: { blockedUsers: target._id } },
    );
    res.json({ userId: contactId, blocked });
  } catch (error) {
    console.error("Failed to update blocked contacts:", error.message);
    res.status(500).json({ message: "Could not update this block setting." });
  }
};

export const reportContact = async (req, res) => {
  const contactId = req.params.userId;
  const reason = req.body?.reason;
  if (!mongoose.isValidObjectId(contactId) || !["spam", "harassment", "inappropriate", "other"].includes(reason)) {
    return res.status(400).json({ message: "Choose a valid report reason." });
  }
  if (contactId === req.user._id.toString()) return res.status(400).json({ message: "You cannot report yourself." });
  try {
    const target = await User.findById(contactId).select("_id");
    if (!target) return res.status(404).json({ message: "User not found." });
    await ContactReport.create({ reporter: req.user._id, reportedUser: target._id, reason });
    res.status(201).json({ message: "Report submitted for review." });
  } catch (error) {
    console.error("Failed to submit contact report:", error.message);
    res.status(500).json({ message: "Could not submit this report." });
  }
};
