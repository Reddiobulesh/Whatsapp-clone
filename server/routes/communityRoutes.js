import express from "express";
import {
  addCommunityMembers,
  createCommunity,
  createCommunityGroup,
  createCommunityInvitation,
  deleteCommunity,
  demoteCommunityAdmin,
  getAnnouncements,
  getAvailableGroups,
  getCommunities,
  getCommunity,
  getCommunityGroups,
  getCommunityInvitations,
  getCommunityJoinRequests,
  getCommunityNotifications,
  joinCommunityByInvite,
  leaveCommunity,
  linkCommunityGroup,
  markCommunityNotificationsRead,
  pinAnnouncement,
  pinCommunityGroup,
  promoteCommunityAdmin,
  reactToAnnouncement,
  removeCommunityMember,
  requestToJoinCommunity,
  respondToCommunityInvitation,
  respondToCommunityJoinRequest,
  revokeCommunityInvitation,
  sendAnnouncement,
  transferCommunityOwnership,
  unlinkCommunityGroup,
  updateCommunity,
} from "../controllers/communityController.js";
import protect from "../middleware/authMiddleware.js";
import messageUpload from "../middleware/messageUpload.js";

const router = express.Router();

router.use(protect);

router.get("/available-groups", getAvailableGroups);
router.get("/invitations", getCommunityInvitations);
router.post("/invitations/:invitationId/respond", respondToCommunityInvitation);
router.post("/invites/:code/join", joinCommunityByInvite);
router.get("/notifications", getCommunityNotifications);
router.post("/notifications/read", markCommunityNotificationsRead);
router.get("/", getCommunities);
router.post("/", createCommunity);
router.get("/:communityId", getCommunity);
router.put("/:communityId", updateCommunity);
router.delete("/:communityId", deleteCommunity);
router.post("/:communityId/join", requestToJoinCommunity);
router.post("/:communityId/leave", leaveCommunity);

router.get("/:communityId/members", getCommunity);
router.post("/:communityId/members", addCommunityMembers);
router.delete("/:communityId/members/:memberId", removeCommunityMember);
router.post("/:communityId/admins", promoteCommunityAdmin);
router.delete("/:communityId/admins/:memberId", demoteCommunityAdmin);
router.post("/:communityId/ownership", transferCommunityOwnership);

router.get("/:communityId/groups", getCommunityGroups);
router.post("/:communityId/groups", createCommunityGroup);
router.post("/:communityId/groups/link", linkCommunityGroup);
router.delete("/:communityId/groups/:groupId", unlinkCommunityGroup);
router.put("/:communityId/groups/:groupId/pin", pinCommunityGroup);

router.post("/:communityId/invitations", createCommunityInvitation);
router.delete("/:communityId/invitations/:invitationId", revokeCommunityInvitation);
router.get("/:communityId/join-requests", getCommunityJoinRequests);
router.post("/:communityId/join-requests/:requestId/respond", respondToCommunityJoinRequest);

router.get("/:communityId/announcements", getAnnouncements);
router.post("/:communityId/announcements", messageUpload.single("file"), sendAnnouncement);
router.put("/:communityId/announcements/:messageId/pin", pinAnnouncement);
router.put("/:communityId/announcements/:messageId/reactions", reactToAnnouncement);

export default router;
