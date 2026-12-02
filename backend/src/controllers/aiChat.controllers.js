
import { createHash } from "crypto";
import Student from "../models/student.model.js";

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

    // 2. Check SDP received from frontend
    console.log("SDP type:", typeof req.body);
    console.log("SDP length:", req.body?.length);

    if (typeof req.body !== "string" || !req.body.trim()) {
      return res.status(400).json({
        message: "SDP offer is missing",
      });
    }

    // 3. Counselling instructions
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

    // 4. Configure Realtime session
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

    // 5. Create multipart form
    const formData = new FormData();

    formData.set("sdp", req.body);

    formData.set(
      "session",
      JSON.stringify(sessionConfig)
    );

    // 6. Privacy-preserving student identifier
    const safetyId = createHash("sha256")
      .update(String(student._id))
      .digest("hex");

    // 7. Check API key
    if (!process.env.OPENAI_API_KEY) {
      console.error("OPENAI_API_KEY is missing");

      return res.status(500).json({
        message: "OpenAI API key is not configured",
      });
    }

    // 8. Connect to OpenAI Realtime API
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

    // 9. Handle OpenAI errors
    if (!response.ok) {
      console.error("OpenAI Realtime API error:");
      console.error("Status:", response.status);
      console.error("Response:", sdpAnswer);

      return res.status(502).json({
        message: "Unable to create voice session",
      });
    }

    // 10. Send SDP answer to frontend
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
