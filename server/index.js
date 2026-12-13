import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { createServer } from "node:http";
import { Server as SocketServer } from "socket.io";
import mongoose from "mongoose";

import connectDB from "./config/db.js";
import authRoutes from "./routes/authRoutes.js";
import chatRoutes from "./routes/chatRoutes.js";
import communityRoutes from "./routes/communityRoutes.js";
import contactRoutes from "./routes/contactRoutes.js";
import groupChatRoutes from "./routes/groupChatRoutes.js";
import profileRoutes from "./routes/profileRoutes.js";
import statusRoutes from "./routes/statusRoutes.js";
import initializeChatSocket from "./socket/chatSocket.js";
import messageFeatureRoutes from "./routes/messageFeatureRoutes.js";
import User from "./models/User.js";
import { purgeExpiredMessages } from "./services/messageService.js";
import { pruneExpiredStatuses } from "./controllers/statusController.js";

dotenv.config();

const app = express();
const server = createServer(app);
const io = new SocketServer(server, {
  cors: {
    origin: true,
    methods: ["GET", "POST"],
  },
});

app.use(cors());
app.use(express.json({ limit: "3mb" }));
app.set("io", io);

initializeChatSocket(io);

app.get("/", (req, res) => {
  res.send("WhatsApp Clone Backend is Running!");
});

app.get("/api/health", (req, res) => {
  const connected = mongoose.connection.readyState === 1;
  res.status(connected ? 200 : 503).json({
    status: connected ? "ok" : "unavailable",
    database: connected ? "connected" : "disconnected",
  });
});

app.use("/api/auth", authRoutes);
app.use("/api", chatRoutes);
app.use("/api/contacts", contactRoutes);
app.use("/api/profile", profileRoutes);
app.use("/api/statuses", statusRoutes);
app.use("/api/communities", communityRoutes);
app.use("/api/groups", groupChatRoutes);
app.use("/api/messages", messageFeatureRoutes);

app.use("/api", (req, res) => {
  res.status(404).json({ message: "API route not found" });
});

app.use((error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }
  if (error.type === "entity.parse.failed") {
    return res.status(400).json({ message: "Invalid JSON request body" });
  }
  if (error.type === "entity.too.large") {
    return res.status(413).json({ message: "Request body is too large." });
  }
  if (error.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({ message: "Attachments must be 25 MB or smaller." });
  }

  console.error("Unhandled server error:", error.message);
  res.status(500).json({ message: "Internal server error" });
});

const PORT = process.env.PORT || 5000;

const isApiAlreadyListening = async () => {
  try {
    const response = await fetch(`http://127.0.0.1:${PORT}/api/__startup_probe__`, {
      signal: AbortSignal.timeout(1200),
    });
    const body = await response.json();
    return response.status === 404 && body.message === "API route not found";
  } catch {
    return false;
  }
};

const startServer = async () => {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is required in server/.env");
  }

  if (await isApiAlreadyListening()) {
    console.log(`API server is already running on port ${PORT}; reusing the existing instance.`);
    process.exit(0);
  }

  await connectDB();
  await User.updateMany({ isOnline: true }, { $set: { isOnline: false } });
  await pruneExpiredStatuses();
  const expirySweep = setInterval(() => {
    purgeExpiredMessages(io).catch((error) => console.error("Failed to purge expired messages:", error.message));
    pruneExpiredStatuses().catch((error) => console.error("Failed to prune expired statuses:", error.message));
  }, 60_000);
  expirySweep.unref();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(PORT, () => {
      server.off("error", reject);
      console.log(`Server running on port ${PORT}`);
      resolve();
    });
  });
};

startServer().catch((error) => {
  console.error("Server startup failed:", error.message);
  process.exitCode = 1;
});
