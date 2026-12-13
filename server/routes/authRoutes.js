import express from "express";

import {
  getCurrentUser,
  loginUser,
  requestPasswordResetCode,
  requestRegistrationCode,
  registerUser,
  resetPassword,
} from "../controllers/authController.js";
import protect from "../middleware/authMiddleware.js";

const router = express.Router();

// Register API
router.post("/register", registerUser);
router.post("/register/request-code", requestRegistrationCode);

// Login API
router.post("/login", loginUser);

router.get("/me", protect, getCurrentUser);
router.post("/password/request-reset", requestPasswordResetCode);
router.post("/password/reset", resetPassword);

export default router;
