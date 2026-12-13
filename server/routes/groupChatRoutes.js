import express from "express";
import {
  addGroupMembers,
  createGroupInvitation,
  createGroupChat,
  deleteGroupChat,
  getGroupChat,
  getGroupChatMessages,
  getGroupChats,
  getGroupInvitations,
  joinGroupByInvite,
  leaveGroupChat,
  markGroupMessagesRead,
  promoteGroupAdmin,
  removeGroupMember,
  respondToGroupInvitation,
  sendGroupChatMessage,
  updateGroupChat,
} from "../controllers/groupChatController.js";
import protect from "../middleware/authMiddleware.js";
import messageUpload from "../middleware/messageUpload.js";

const router = express.Router();

router.use(protect);
router.get("/invitations", getGroupInvitations);
router.post("/invitations/:invitationId/respond", respondToGroupInvitation);
router.post("/invites/:code/join", joinGroupByInvite);
router.get("/", getGroupChats);
router.post("/", createGroupChat);
router.get("/:groupId", getGroupChat);
router.put("/:groupId", updateGroupChat);
router.post("/:groupId/members", addGroupMembers);
router.delete("/:groupId/members/:memberId", removeGroupMember);
router.post("/:groupId/admins", promoteGroupAdmin);
router.post("/:groupId/invite", createGroupInvitation);
router.post("/:groupId/read", markGroupMessagesRead);
router.post("/:groupId/leave", leaveGroupChat);
router.delete("/:groupId", deleteGroupChat);
router.get("/:groupId/messages", getGroupChatMessages);
router.post("/:groupId/messages", messageUpload.single("file"), sendGroupChatMessage);

export default router;
