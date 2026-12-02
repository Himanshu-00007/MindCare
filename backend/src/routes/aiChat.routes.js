
import express from "express";

import {
  getChatHistory,
  studentChat,
  createVoiceSession
} from "../controllers/aiChat.controllers.js";

import { verifyJWT } from "../middlewares/studentAuth.js";

const router = express.Router();

// Existing chatbot routes
router.get("/history", verifyJWT, getChatHistory);
router.post("/chat", verifyJWT, studentChat);

// Voice counselling route
router.post(
  "/session",
  verifyJWT,
  express.text({ type: "application/sdp" }),
  createVoiceSession
);

export default router;
