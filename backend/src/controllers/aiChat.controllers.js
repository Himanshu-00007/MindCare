
import { OpenAI } from "openai";
import { createHash } from "crypto";
import Student from "../models/student.model.js";

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

export const createVoiceSession = async (req, res) => {
  try {
    // 1. Get authenticated student
    const studentId = req.user._id;

    const student = await Student.findById(studentId)
      .select("-password -refreshToken");

    if (!student) {
      return res.status(404).json({
        message: "Student not found",
      });
    }

    // 2. Counselling instructions
    const instructions = `
      You are MindCare AI, a compassionate voice-based
      mental wellness assistant for college students.

      Your role:
      - Listen carefully to the student.
      - Be empathetic, patient and non-judgmental.
      - Speak naturally like a supportive listener.
      - Ask one question at a time.
      - Understand the student's problem before giving advice.
      - Give practical and personalized suggestions.
      - Never judge or blame the student.
      - Never diagnose mental health conditions.
      - Never pretend to be a licensed therapist.
      - Never recommend medication.

      Voice behaviour:
      - Speak in a calm and friendly tone.
      - Keep responses short and conversational.
      - Do not give long lectures.
      - Allow the student to express themselves.

      Preferred language:
      ${student.preferred_language || "English"}

      If the student speaks Hinglish, respond naturally
      in Hinglish.

      Safety:
      - Take self-harm and suicidal thoughts seriously.
      - If immediate danger is suspected, prioritize
        immediate human support and emergency services.
      - Encourage contacting a trusted person and
        qualified mental health professional.
      - Never provide harmful instructions.
      - Never promise complete confidentiality.

      Student context:
      Institution: ${student.institution || "Not provided"}

      You are a supportive wellness assistant,
      not a replacement for professional counselling.

      Start by greeting the student warmly and asking
      what they would like to talk about.
    `;

    // 3. Configure Realtime session
    const sessionConfig = {
      type: "realtime",
      model: "gpt-realtime-2.1",

      instructions,

      audio: {
        input: {
          transcription: {
            model: "gpt-4o-mini-transcribe",
          },
          turn_detection: {
            type: "server_vad",
          },
        },

        output: {
          voice: "marin",
        },
      },
    };

    // 4. Prepare SDP request
    const formData = new FormData();

    formData.set(
      "sdp",
      new Blob([req.body], {
        type: "application/sdp",
      }),
      "offer.sdp"
    );

    formData.set(
      "session",
      new Blob([JSON.stringify(sessionConfig)], {
        type: "application/json",
      }),
      "session.json"
    );

    // 5. Privacy-preserving student identifier
    const safetyId = createHash("sha256")
      .update(String(student._id))
      .digest("hex");

    // 6. Connect to OpenAI Realtime API
    const response = await fetch(
      "https://api.openai.com/v1/realtime/calls",
      {
        method: "POST",

        headers: {
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
          "OpenAI-Safety-Identifier": safetyId,
        },

        body: formData,
      }
    );

    const sdpAnswer = await response.text();

    if (!response.ok) {
      console.error("Realtime API error:", sdpAnswer);

      return res.status(response.status).json({
        message: "Unable to create voice session",
      });
    }

    // 7. Return SDP answer to frontend
    return res
      .status(200)
      .type("application/sdp")
      .send(sdpAnswer);

  } catch (error) {
    console.error("Voice session error:", error);

    return res.status(500).json({
      message: "Failed to create voice session",
    });
  }
};
