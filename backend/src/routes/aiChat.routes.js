
import express from "express";

import {
  
  createVoiceSession
} from "../controllers/aiChat.controllers.js";

import { verifyJWT } from "../middlewares/studentAuth.js";

const router = express.Router();


// Voice counselling route
router.post(
  "/session",
  verifyJWT,
  express.text({ type: "application/sdp" }),
  createVoiceSession
);

export default router;
