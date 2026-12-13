import multer from "multer";
import { MAX_ATTACHMENT_BYTES } from "../services/messageMediaService.js";

const messageUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_ATTACHMENT_BYTES,
    files: 1,
    fields: 10,
    fieldSize: 5000,
  },
});

export default messageUpload;
