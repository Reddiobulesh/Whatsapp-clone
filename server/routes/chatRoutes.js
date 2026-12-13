import express from "express";
import {
  getChats,
  getMessages,
  getSharedMedia,
  sendMessage,
  getUsers,
  updateChatSettings,
} from "../controllers/chatController.js";
import protect from "../middleware/authMiddleware.js";
import messageUpload from "../middleware/messageUpload.js";

const router = express.Router();

router.get("/users", protect, getUsers);
router.get("/chats", protect, getChats);
router.get("/chats/:userId/messages", protect, getMessages);
router.get("/chats/:userId/media", protect, getSharedMedia);
router.patch("/chats/:userId/settings", protect, updateChatSettings);
router.post("/chats/:userId/messages", protect, messageUpload.single("file"), sendMessage);

export default router;
