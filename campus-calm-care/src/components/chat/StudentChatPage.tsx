
import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import StudentHeader from "../StudentHeader";

interface Message {
  sender: "student" | "ai";
  text: string;
}

interface ChatResponse {
  reply: string;
  triage: { level: string; reason: string };
  suggestBooking: boolean;
}

const API_URL = "https://mindcare-lf3g.onrender.com";

const StudentChatPage: React.FC = () => {
  // Text chatbot states
  const [message, setMessage] = useState("");
  const [chatHistory, setChatHistory] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);
  const [suggestBooking, setSuggestBooking] = useState(false);

  // Snackbar state
  const [snackbar, setSnackbar] = useState<{
    message: string;
    type: "success" | "error";
  } | null>(null);

  // Voice counsellor states
  const [voiceStatus, setVoiceStatus] = useState("Not connected");
  const [voiceConnecting, setVoiceConnecting] = useState(false);
  const [voiceConnected, setVoiceConnected] = useState(false);

  // References
  const chatContainerRef = useRef<HTMLDivElement>(null);
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);

  const navigate = useNavigate();

  // Scroll chatbot to latest message
  useEffect(() => {
    chatContainerRef.current?.scrollTo({
      top: chatContainerRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [chatHistory]);

  // Fetch chatbot history and verify login
  useEffect(() => {
    const token = localStorage.getItem("Token");

    if (!token) {
      setSnackbar({
        message: "Please login to use chatbot",
        type: "error",
      });

      setTimeout(() => navigate("/auth"), 1500);
      return;
    }

    axios
      .get(`${API_URL}/api/v1/chatbot/history`, {
        headers: {
          Authorization: "Bearer " + token,
        },
      })
      .then((res) => {
        setChatHistory(res.data.messages || []);
      })
      .catch((err) => {
        console.error(
          "History fetch error:",
          err.response?.data || err.message
        );
      });
  }, [navigate]);

  // Send text message
  const sendMessage = async () => {
    if (!message.trim()) return;

    const token = localStorage.getItem("Token");

    if (!token) {
      setSnackbar({
        message: "Please login to use chatbot",
        type: "error",
      });

      setTimeout(() => navigate("/auth"), 1500);
      return;
    }

    const currentMessage = message.trim();

    setLoading(true);

    try {
      const res = await axios.post<ChatResponse>(
        `${API_URL}/api/v1/chatbot/chat`,
        {
          message: currentMessage,
        },
        {
          headers: {
            Authorization: "Bearer " + token,
          },
        }
      );

      setChatHistory((prev) => [
        ...prev,
        { sender: "student", text: currentMessage },
        { sender: "ai", text: res.data.reply },
      ]);

      setSuggestBooking(res.data.suggestBooking);
      setMessage("");
    } catch (err: any) {
      console.error(
        "Chat send error:",
        err.response?.data || err.message
      );

      setSnackbar({
        message: "Unable to send message. Please try again.",
        type: "error",
      });
    } finally {
      setLoading(false);
    }
  };

  // Start voice counselling
  const startVoiceCall = async () => {
    if (voiceConnecting || voiceConnected) return;

    try {
      const token = localStorage.getItem("Token");

      if (!token) {
        setSnackbar({
          message: "Please login to use voice counselling",
          type: "error",
        });

        navigate("/auth");
        return;
      }

      setVoiceConnecting(true);
      setVoiceStatus("Requesting microphone permission...");

      // 1. Get microphone permission
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
      });

      streamRef.current = stream;

      // 2. Create WebRTC connection
      const peer = new RTCPeerConnection();

      peerRef.current = peer;

      // 3. Send microphone audio to OpenAI
      stream.getTracks().forEach((track) => {
        peer.addTrack(track, stream);
      });

      // 4. Receive AI audio
      peer.ontrack = (event) => {
        if (audioRef.current) {
          audioRef.current.srcObject = event.streams[0];

          audioRef.current.play().catch((error) => {
            console.error("Audio playback error:", error);
          });
        }
      };

      // 5. Monitor connection status
      peer.onconnectionstatechange = () => {
        if (peer.connectionState === "connected") {
          setVoiceConnected(true);
          setVoiceConnecting(false);
          setVoiceStatus("Connected. You can start speaking.");
        }

        if (peer.connectionState === "disconnected") {
          setVoiceStatus("Connection interrupted.");
        }

        if (peer.connectionState === "failed") {
          setVoiceStatus("Connection failed. Please try again.");
          stopVoiceCall();
        }

        if (peer.connectionState === "closed") {
          setVoiceConnected(false);
        }
      };

      // 6. Create SDP offer
      setVoiceStatus("Connecting to MindCare AI...");

      const offer = await peer.createOffer();

      await peer.setLocalDescription(offer);

      // 7. Wait for ICE gathering to complete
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

          reject(new Error("ICE gathering timed out"));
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

      // 8. Send SDP offer to backend
      setVoiceStatus("Connecting to AI voice service...");

      const response = await axios.post(
        `${API_URL}/api/v1/voice-counsellor/session`,
        peer.localDescription?.sdp,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/sdp",
          },
          responseType: "text",
          transformResponse: [(data) => data],
        }
      );

      // 9. Receive SDP answer from backend
      const sdpAnswer = response.data;

      // 10. Establish connection with OpenAI
      await peer.setRemoteDescription({
        type: "answer",
        sdp: sdpAnswer,
      });

      setVoiceStatus("Establishing voice connection...");

    } catch (error: any) {
      console.error(
        "Voice counselling error:",
        error.response?.data || error.message
      );

      stopVoiceCall();

      setVoiceStatus(
        typeof error.response?.data === "string"
          ? error.response.data
          : error.response?.data?.message ||
            error.message ||
            "Unable to start voice counselling."
      );

      setSnackbar({
        message: "Unable to connect to AI counsellor",
        type: "error",
      });
    } finally {
      setVoiceConnecting(false);
    }
  };

  // End voice counselling
  const stopVoiceCall = () => {
    // Stop microphone tracks
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        track.stop();
      });

      streamRef.current = null;
    }

    // Close WebRTC connection
    if (peerRef.current) {
      peerRef.current.ontrack = null;
      peerRef.current.onconnectionstatechange = null;

      peerRef.current.close();
      peerRef.current = null;
    }

    // Stop AI audio
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.srcObject = null;
    }

    setVoiceConnected(false);
    setVoiceConnecting(false);
    setVoiceStatus("Call ended.");
  };

  // Cleanup when component unmounts
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => {
          track.stop();
        });

        streamRef.current = null;
      }

      if (peerRef.current) {
        peerRef.current.close();
        peerRef.current = null;
      }

      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.srcObject = null;
      }
    };
  }, []);

  return (
    <div className="w-full min-h-screen relative flex flex-col items-center p-6 overflow-hidden bg-gradient-to-br from-blue-50 via-indigo-50 to-purple-50">

      {/* Floating background orbs */}
      <div className="fixed top-16 left-16 w-72 h-72 bg-teal-200 rounded-full mix-blend-multiply filter blur-3xl opacity-25 animate-blob"></div>

      <div className="fixed top-40 right-24 w-80 h-80 bg-indigo-200 rounded-full mix-blend-multiply filter blur-3xl opacity-25 animate-blob animation-delay-2000"></div>

      <div className="fixed bottom-16 left-32 w-72 h-72 bg-purple-200 rounded-full mix-blend-multiply filter blur-3xl opacity-25 animate-blob animation-delay-4000"></div>

      <div className="relative z-10 w-full flex flex-col items-center">

        {/* Header */}
        <div className="relative z-20 w-full mt-12 mb-12 px-4 md:px-12">
          <StudentHeader />
        </div>

        {/* Page title */}
        <div className="mb-10 text-center w-full flex justify-center px-4 md:px-0">
          <div className="inline-block bg-white/30 backdrop-blur-md border border-white/30 rounded-3xl px-8 py-4 shadow-xl">

            <h1 className="text-5xl font-extrabold mb-2 bg-gradient-to-r from-blue-400 via-teal-400 to-purple-400 bg-clip-text text-transparent">
              🧠 Mental Health Support
            </h1>

            <p className="text-gray-700 text-lg font-medium">
              Your safe, guided space for support and wellbeing
            </p>

          </div>
        </div>

        {/* Voice Counselling Section */}
        <div className="w-full px-4 md:px-12 mb-10">

          <div className="w-full bg-white/30 backdrop-blur-xl border border-white/30 rounded-3xl shadow-2xl p-8 text-center">

            <div className="flex flex-col items-center">

              <div className={`w-24 h-24 rounded-full flex items-center justify-center text-4xl mb-5 shadow-lg ${
                voiceConnected
                  ? "bg-gradient-to-r from-teal-300 to-blue-400 animate-pulse"
                  : "bg-gradient-to-r from-indigo-200 to-purple-200"
              }`}>
                🎙️
              </div>

              <h2 className="text-2xl font-bold text-gray-800 mb-2">
                MindCare AI Voice Counsellor
              </h2>

              <p className="text-gray-600 max-w-xl mb-5">
                Talk freely with your AI wellness assistant.
                Share your thoughts in a comfortable and supportive space.
              </p>

              {/* Connection status */}
              <div className="flex items-center gap-2 mb-6">

                <span className={`w-3 h-3 rounded-full ${
                  voiceConnected
                    ? "bg-green-500 animate-pulse"
                    : voiceConnecting
                    ? "bg-yellow-500 animate-pulse"
                    : "bg-gray-400"
                }`}></span>

                <span className="text-sm font-medium text-gray-700">
                  {voiceStatus}
                </span>

              </div>

              {/* Start and End buttons */}
              {!voiceConnected ? (
                <button
                  onClick={startVoiceCall}
                  disabled={voiceConnecting}
                  className="px-8 py-4 bg-gradient-to-r from-teal-400 to-blue-500 text-white rounded-2xl font-semibold shadow-lg hover:shadow-xl hover:scale-105 transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none"
                >
                  {voiceConnecting ? (
                    <span className="flex items-center gap-2">
                      <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                      Connecting...
                    </span>
                  ) : (
                    "🎤 Start Voice Counselling"
                  )}
                </button>
              ) : (
                <button
                  onClick={stopVoiceCall}
                  className="px-8 py-4 bg-gradient-to-r from-red-400 to-red-600 text-white rounded-2xl font-semibold shadow-lg hover:shadow-xl hover:scale-105 transition-all duration-300"
                >
                  📞 End Counselling
                </button>
              )}

              <p className="text-xs text-gray-500 mt-5">
                MindCare AI provides wellness support and is not a
                replacement for professional counselling.
              </p>

              {/* AI audio output */}
              <audio
                ref={audioRef}
                autoPlay
                playsInline
                className="hidden"
              />

            </div>
          </div>
        </div>

        {/* Existing Text Chatbot */}
        <div className="w-full px-4 md:px-12">

          <div className="w-full bg-white/10 backdrop-blur-xl border border-white/20 rounded-3xl shadow-2xl flex flex-col p-6 transition-all duration-300">

            {/* Chat messages */}
            <div
              className="overflow-y-auto h-[500px] p-6 space-y-6 bg-white/5 backdrop-blur-sm rounded-2xl border border-white/10 shadow-inner"
              ref={chatContainerRef}
            >

              {chatHistory.length === 0 ? (
                <div className="flex flex-col items-center justify-center text-gray-400 text-center mt-24">

                  <svg
                    className="w-16 h-16 mb-4 text-gray-300"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    viewBox="0 0 24 24"
                    xmlns="http://www.w3.org/2000/svg"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M8 10h.01M12 14h.01M16 10h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 21l1.95-4.745A8.982 8.982 0 013 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
                    />
                  </svg>

                  <p className="text-lg font-medium">
                    💬 Start the conversation! Share your thoughts or ask for support.
                  </p>

                </div>
              ) : (
                chatHistory.map((msg, i) => (
                  <div
                    key={i}
                    className={`flex ${
                      msg.sender === "student"
                        ? "justify-end"
                        : "justify-start"
                    } animate-fade-in-up`}
                  >
                    <div
                      className={`px-6 py-4 rounded-2xl max-w-full md:max-w-md break-words shadow-lg transition-all duration-300 hover:scale-105 ${
                        msg.sender === "student"
                          ? "bg-gradient-to-r from-teal-400 to-blue-400 text-white shadow-teal-300/25"
                          : "bg-white/30 backdrop-blur-md text-gray-900 border border-white/20 shadow-white/10"
                      }`}
                    >
                      <div className="text-medium font-medium">
                        {msg.text}
                      </div>
                    </div>
                  </div>
                ))
              )}

              {/* Loading animation */}
              {loading && (
                <div className="flex justify-start animate-pulse">
                  <div className="bg-white/30 backdrop-blur-md text-gray-900 border border-white/20 px-6 py-4 rounded-2xl">

                    <div className="flex space-x-2">
                      <div className="w-2 h-2 bg-white/60 rounded-full animate-bounce"></div>
                      <div className="w-2 h-2 bg-white/60 rounded-full animate-bounce animation-delay-200"></div>
                      <div className="w-2 h-2 bg-white/60 rounded-full animate-bounce animation-delay-400"></div>
                    </div>

                  </div>
                </div>
              )}

            </div>

            {/* Booking suggestion */}
            {suggestBooking && (
              <div className="my-6 p-4 bg-gradient-to-r from-yellow-200/40 via-pink-200/30 to-purple-200/30 backdrop-blur-md border border-white/20 rounded-2xl text-center shadow-lg animate-slide-in">

                <div className="text-purple-700 font-medium mb-3">
                  ⚠️ We recommend booking a counselling session for better support.
                </div>

                <button className="px-6 py-3 bg-gradient-to-r from-teal-400 to-blue-400 text-white rounded-xl font-medium shadow-lg hover:shadow-xl hover:from-teal-300 hover:to-blue-300 transform hover:scale-105 transition-all duration-300 active:scale-95">
                  Book Appointment
                </button>

              </div>
            )}

            {/* Text input */}
            <div className="flex mt-6 space-x-4">

              <div className="flex-grow relative">
                <input
                  type="text"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="w-full bg-white/20 backdrop-blur-md border border-white/20 rounded-2xl px-6 py-4 text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-teal-300/50 focus:border-teal-300/50 transition-all duration-300 hover:bg-white/30 shadow-lg"
                  placeholder="Share your thoughts or concerns..."
                  onKeyDown={(e) =>
                    e.key === "Enter" && !loading && sendMessage()
                  }
                />
              </div>

              <button
                onClick={sendMessage}
                disabled={loading || !message.trim()}
                className="px-8 py-4 bg-gradient-to-r from-teal-400 to-blue-400 text-white rounded-2xl font-medium shadow-lg hover:shadow-xl hover:from-teal-300 hover:to-blue-300 disabled:from-gray-400 disabled:to-gray-500 disabled:cursor-not-allowed transform hover:scale-105 active:scale-95 transition-all duration-300 disabled:transform-none"
              >
                {loading ? (
                  <div className="flex items-center space-x-2">
                    <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin"></div>
                    <span>Sending</span>
                  </div>
                ) : (
                  "Send"
                )}
              </button>

            </div>
          </div>
        </div>

        {/* Snackbar */}
        {snackbar && (
          <div
            className={`fixed bottom-8 right-8 px-6 py-4 rounded-2xl shadow-2xl text-white backdrop-blur-md border transition-all duration-300 animate-slide-in ${
              snackbar.type === "success"
                ? "bg-green-400/80 border-green-300/40"
                : "bg-red-400/80 border-red-300/40"
            }`}
          >
            <div className="font-medium">
              {snackbar.message}
            </div>
          </div>
        )}

      </div>
    </div>
  );
};

export default StudentChatPage;
