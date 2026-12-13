import express from "express";
import {
  addContact,
  getContacts,
  removeContact,
  getUserProfile,
  reportContact,
  setBlockedContact,
} from "../controllers/contactController.js";
import protect from "../middleware/authMiddleware.js";

const router = express.Router();

router.use(protect);
router.get("/", getContacts);
router.get("/users/:userId/profile", getUserProfile);
router.patch("/:userId/block", setBlockedContact);
router.post("/:userId/report", reportContact);
router.post("/", addContact);
router.delete("/:userId", removeContact);

export default router;
