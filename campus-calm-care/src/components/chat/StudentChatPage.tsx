
import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import StudentHeader from "../StudentHeader";

const API_URL = "https://mindcare-lf3g.onrender.com";

const StudentChatPage: React.FC = () => {

  const [voiceStatus, setVoiceStatus] = useState("Not connected");
  const [voiceConnecting, setVoiceConnecting] = useState(false);
  const [voiceConnected, setVoiceConnected] = useState(false);

  const peerRef = useRef<RTCPeerConnection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);

  const navigate = useNavigate();

  // Function to start voice counselling
  const startVoiceCall = async () => {

    if (voiceConnecting || voiceConnected) {
      return;
    }

    try {
      const token = localStorage.getItem("Token");

      if (!token) {
        setVoiceStatus("Please login first");
        navigate("/auth");
        return;
      }

      setVoiceConnecting(true);
      setVoiceStatus("Allow microphone permission...");

      // Getting microphone access
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true
      });

      streamRef.current = stream;

      // Creating peer connection
      const peer = new RTCPeerConnection();
      peerRef.current = peer;

      // Sending microphone audio
      stream.getTracks().forEach((track) => {
        peer.addTrack(track, stream);
      });

      // Receiving AI voice
      peer.ontrack = (event) => {
        if (audioRef.current) {
          audioRef.current.srcObject = event.streams[0];

          audioRef.current.play().catch((err) => {
            console.log("Audio error:", err);
          });
        }
      };

      // Checking connection status
      peer.onconnectionstatechange = () => {

        if (peer.connectionState === "connected") {
          setVoiceConnected(true);
          setVoiceConnecting(false);
          setVoiceStatus("Connected! You can speak now.");
        }

        else if (peer.connectionState === "disconnected") {
          setVoiceStatus("Connection interrupted");
        }

        else if (peer.connectionState === "failed") {
          setVoiceStatus("Connection failed");
          stopVoiceCall();
        }

        else if (peer.connectionState === "closed") {
          setVoiceConnected(false);
        }
      };

      // Creating SDP offer
      setVoiceStatus("Creating connection...");

      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);

      // Waiting for ICE gathering
      await new Promise<void>((resolve, reject) => {

        if (peer.iceGatheringState === "complete") {
          resolve();
          return;
        }

        const timeout = window.setTimeout(() => {
          peer.removeEventListener(
            "icegatheringstatechange",
            checkIce
          );

          reject(new Error("Connection timed out"));
        }, 15000);

        const checkIce = () => {

          if (peer.iceGatheringState === "complete") {
            window.clearTimeout(timeout);

            peer.removeEventListener(
              "icegatheringstatechange",
              checkIce
            );

            resolve();
          }
        };

        peer.addEventListener(
          "icegatheringstatechange",
          checkIce
        );
      });

      // Sending offer to our backend
      setVoiceStatus("Connecting to MindCare AI...");

      const response = await axios.post(
        `${API_URL}/api/v1/chatbot/session`,
        peer.localDescription?.sdp,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/sdp"
          },
          responseType: "text",
          transformResponse: [(data) => data]
        }
      );

      // Getting answer from backend
      const answer = response.data;

      if (!answer || typeof answer !== "string") {
        throw new Error("Invalid response from server");
      }

      // Setting remote description
      await peer.setRemoteDescription({
        type: "answer",
        sdp: answer
      });

      setVoiceStatus("Connecting voice...");

    } catch (error: any) {

      console.log(
        "Voice call error:",
        error.response?.data || error.message
      );

      stopVoiceCall();

      setVoiceStatus(
        error.response?.data?.message ||
        error.message ||
        "Unable to start voice counselling"
      );

    } finally {
      setVoiceConnecting(false);
    }
  };

  // Function to end voice counselling
  const stopVoiceCall = () => {

    // Stopping microphone
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        track.stop();
      });

      streamRef.current = null;
    }

    // Closing connection
    if (peerRef.current) {
      peerRef.current.ontrack = null;
      peerRef.current.onconnectionstatechange = null;

      peerRef.current.close();
      peerRef.current = null;
    }

    // Stopping AI audio
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.srcObject = null;
    }

    setVoiceConnected(false);
    setVoiceConnecting(false);
    setVoiceStatus("Call ended");
  };

  // Closing everything when leaving this page
  useEffect(() => {

    return () => {

      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => {
          track.stop();
        });
      }

      if (peerRef.current) {
        peerRef.current.close();
      }

      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.srcObject = null;
      }
    };

  }, []);

  return (
    <div className="w-full min-h-screen flex flex-col items-center p-6 relative overflow-hidden bg-gradient-to-br from-blue-50 via-indigo-50 to-purple-50">

      {/* Background design */}
      <div className="fixed top-16 left-16 w-72 h-72 bg-teal-200 rounded-full blur-3xl opacity-25"></div>

      <div className="fixed top-40 right-24 w-80 h-80 bg-indigo-200 rounded-full blur-3xl opacity-25"></div>

      <div className="fixed bottom-16 left-32 w-72 h-72 bg-purple-200 rounded-full blur-3xl opacity-25"></div>

      <div className="relative z-10 w-full flex flex-col items-center">

        {/* Header */}
        <div className="w-full mt-12 mb-12 px-4 md:px-12">
          <StudentHeader />
        </div>

        {/* Page heading */}
        <div className="mb-10 text-center">

          <div className="bg-white/30 backdrop-blur-md border border-white/30 rounded-3xl px-8 py-4 shadow-xl">

            <h1 className="text-4xl md:text-5xl font-bold mb-2 bg-gradient-to-r from-blue-400 via-teal-400 to-purple-400 bg-clip-text text-transparent">
              🧠 Mental Health Support
            </h1>

            <p className="text-gray-700 text-lg">
              Your safe space to talk and feel better
            </p>

          </div>
        </div>

        {/* Voice counsellor card */}
        <div className="w-full px-4 md:px-12 mb-10">

          <div className="max-w-4xl mx-auto bg-white/30 backdrop-blur-xl border border-white/30 rounded-3xl shadow-2xl p-8 md:p-12 text-center">

            {/* Microphone icon */}
            <div className={`w-28 h-28 mx-auto rounded-full flex items-center justify-center text-5xl mb-6 shadow-lg ${
              voiceConnected
                ? "bg-gradient-to-r from-teal-300 to-blue-400 animate-pulse"
                : "bg-gradient-to-r from-indigo-200 to-purple-200"
            }`}>
              🎙️
            </div>

            <h2 className="text-2xl md:text-3xl font-bold text-gray-800 mb-3">
              MindCare AI Voice Counsellor
            </h2>

            <p className="text-gray-600 max-w-xl mx-auto mb-8">
              Talk freely with your AI wellness assistant.
              Share your thoughts in a comfortable and supportive space.
            </p>

            {/* Connection status */}
            <div className="flex items-center justify-center gap-3 mb-8">

              <span className={`w-3 h-3 rounded-full ${
                voiceConnected
                  ? "bg-green-500 animate-pulse"
                  : voiceConnecting
                  ? "bg-yellow-500 animate-pulse"
                  : "bg-gray-400"
              }`}></span>

              <span className="text-gray-700 font-medium">
                {voiceStatus}
              </span>

            </div>

            {/* Start and end buttons */}
            {!voiceConnected ? (

              <button
                onClick={startVoiceCall}
                disabled={voiceConnecting}
                className="px-8 py-4 bg-gradient-to-r from-teal-400 to-blue-500 text-white rounded-2xl font-semibold shadow-lg hover:scale-105 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {voiceConnecting ? "Connecting..." : "🎤 Start Voice Counselling"}
              </button>

            ) : (

              <button
                onClick={stopVoiceCall}
                className="px-8 py-4 bg-gradient-to-r from-red-400 to-red-600 text-white rounded-2xl font-semibold shadow-lg hover:scale-105 transition-all"
              >
                📞 End Counselling
              </button>

            )}

            <p className="text-xs text-gray-500 mt-8 max-w-lg mx-auto">
              MindCare AI provides wellness support. It is not a
              replacement for professional counselling or emergency care.
            </p>

            {/* Audio from AI */}
            <audio
              ref={audioRef}
              autoPlay
              playsInline
              className="hidden"
            />

          </div>
        </div>

      </div>
    </div>
  );
};

export default StudentChatPage;
