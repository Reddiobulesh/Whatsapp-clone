import express from "express";
import {
  createStatus,
  deleteStatus,
  getMyStatuses,
  getStatus,
  getStatusPrivacy,
  getStatusViewers,
  getStatuses,
  getStatusMedia,
  replyToStatus,
  setStatusReaction,
  setMutedContact,
  updateStatusPrivacy,
  viewStatus,
} from "../controllers/statusController.js";
import protect from "../middleware/authMiddleware.js";
import messageUpload from "../middleware/messageUpload.js";

const router = express.Router();

router.use(protect);
router.get("/", getStatuses);
router.get("/mine", getMyStatuses);
router.get("/privacy", getStatusPrivacy);
router.put("/privacy", updateStatusPrivacy);
router.patch("/mute/:contactId", setMutedContact);
router.post("/", messageUpload.single("file"), createStatus);
router.get("/:statusId", getStatus);
router.get("/:statusId/media", getStatusMedia);
router.post("/:statusId/view", viewStatus);
router.get("/:statusId/viewers", getStatusViewers);
router.post("/:statusId/replies", replyToStatus);
router.delete("/:statusId", deleteStatus);
router.put("/:statusId/reaction", setStatusReaction);

export default router;
