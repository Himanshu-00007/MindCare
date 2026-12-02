import Router from "express";
import { getChatHistory, studentChat } from "../controllers/aiChat.controllers.js";
import { verifyJWT } from "../middlewares/studentAuth.js";

const router = Router();

router.post(
  "/session",
  verifyJWT,
  express.text({ type: "application/sdp" }),
  createVoiceSession
);

export default router;
