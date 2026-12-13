import express from "express";
import {
  deleteMessage,
  forwardMessage,
  getMessageMedia,
  updateMessagePin,
  updateMessageReaction,
} from "../controllers/messageFeatureController.js";
import protect from "../middleware/authMiddleware.js";

const router = express.Router();

router.use(protect);
router.post("/forward", forwardMessage);
router.get("/:type/:messageId/media", getMessageMedia);
router.put("/:type/:messageId/reactions", updateMessageReaction);
router.put("/:type/:messageId/pin", updateMessagePin);
router.delete("/:type/:messageId", deleteMessage);

export default router;
