"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  LiveKitRoom,
  ParticipantTile,
  RoomAudioRenderer,
  useLocalParticipant,
  useParticipants,
  useRoomContext,
  useTracks,
} from "@livekit/components-react";
import { RoomEvent, Track } from "livekit-client";
import {
  ChevronLeft,
  ChevronRight,
  Hand,
  MessageSquare,
  Mic,
  MicOff,
  PhoneOff,
  Send,
  Share2,
  UserRoundX,
  Video,
  VideoOff,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";

interface LiveClassroomProps {
  classId: string;
  classTitle: string;
  topic: string;
  role: "admin" | "lecturer" | "student" | "media";
}

interface SlideState {
  currentPage: number;
  pageCount: number | null;
  presentationId: string;
  mimeType: string | null;
}

interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  body: string;
  createdAt: string;
}

function roleForParticipant(metadata: string | undefined) {
  try {
    return JSON.parse(metadata ?? "{}").role as string | undefined;
  } catch {
    return undefined;
  }
}

function ParticipantMediaStatus({
  participant,
}: {
  participant: { isMicrophoneEnabled: boolean; isCameraEnabled: boolean };
}) {
  return (
    <div className="tile-media-status" aria-label="Microphone and camera status">
      <span title={participant.isMicrophoneEnabled ? "Microphone on" : "Microphone off"}>
        {participant.isMicrophoneEnabled ? <Mic size={13} /> : <MicOff size={13} />}
        <span>Mic</span>
      </span>
      <span title={participant.isCameraEnabled ? "Camera on" : "Camera off"}>
        {participant.isCameraEnabled ? <Video size={13} /> : <VideoOff size={13} />}
        <span>Camera</span>
      </span>
    </div>
  );
}

function ClassroomGrid({
  role,
  classId,
  classTitle,
  topic,
  onLeave,
}: LiveClassroomProps & { onLeave: () => Promise<string | null> }) {
  const room = useRoomContext();
  const participants = useParticipants();
  const tracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { onlySubscribed: false },
  );
  const {
    localParticipant,
    isMicrophoneEnabled,
    isCameraEnabled,
    isScreenShareEnabled,
  } = useLocalParticipant();

  const [slide, setSlide] = useState<SlideState>({
    currentPage: 1,
    pageCount: null,
    presentationId: "",
    mimeType: null,
  });
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatText, setChatText] = useState("");
  const [chatOpen, setChatOpen] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [busy, setBusy] = useState("");
  const chatEndRef = useRef<HTMLDivElement>(null);

  const canPublishMedia = role !== "media";
  const canControlClass = role === "admin" || role === "lecturer" || role === "media";

  useEffect(() => {
    let active = true;
    const loadSlide = async () => {
      try {
        const response = await fetch(
          `/api/classroom/presentation?classId=${encodeURIComponent(classId)}`,
          { cache: "no-store" },
        );
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error ?? "Presentation state could not be loaded.");
        if (active) {
          setSlide({
            currentPage: payload.currentPage ?? 1,
            pageCount: payload.pageCount ?? null,
            presentationId: payload.presentationId ?? "",
            mimeType: payload.mimeType ?? null,
          });
        }
      } catch (caught) {
        if (active) setStatusMessage(caught instanceof Error ? caught.message : "Presentation state could not be loaded.");
      }
    };
    void loadSlide();
    const timer = window.setInterval(() => void loadSlide(), 2000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [classId]);

  const loadChat = useCallback(async () => {
    const response = await fetch(
      `/api/classroom/chat?classId=${encodeURIComponent(classId)}`,
      { cache: "no-store" },
    );
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error ?? "Class chat could not be loaded.");
    setMessages(payload.messages ?? []);
  }, [classId]);

  useEffect(() => {
    if (!chatOpen) return;
    const timer = window.setTimeout(() => {
      loadChat().catch((caught: unknown) => {
        setStatusMessage(caught instanceof Error ? caught.message : "Class chat could not be loaded.");
      });
    }, 0);
    const interval = window.setInterval(() => {
      loadChat().catch((caught: unknown) => {
        setStatusMessage(caught instanceof Error ? caught.message : "Class chat could not be loaded.");
      });
    }, 5000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
    };
  }, [chatOpen, loadChat]);

  useEffect(() => {
    const handleData = (
      payload: Uint8Array,
      _participant: unknown,
      _kind: unknown,
      topic?: string,
    ) => {
      if (topic !== "class-chat") return;
      try {
        const notification = JSON.parse(new TextDecoder().decode(payload)) as {
          classId?: unknown;
          messageId?: unknown;
        };
        if (
          notification.classId !== classId ||
          typeof notification.messageId !== "string"
        ) return;
        void fetch(`/api/classroom/chat?classId=${encodeURIComponent(classId)}`, { cache: "no-store" })
          .then(async (response) => {
            const result = await response.json();
            if (!response.ok) throw new Error(result.error ?? "A class message could not be received.");
            const received = (result.messages as ChatMessage[]).find(
              (message) => message.id === notification.messageId,
            );
            if (received) {
              setMessages((current) => current.some((message) => message.id === received.id)
                ? current
                : [...current, received].slice(-50));
            }
          })
          .catch((caught: unknown) => {
            setStatusMessage(caught instanceof Error ? caught.message : "A class message could not be received.");
          });
      } catch {
        setStatusMessage("A class chat notification could not be read.");
      }
    };

    room.on(RoomEvent.DataReceived, handleData);
    return () => {
      room.off(RoomEvent.DataReceived, handleData);
    };
  }, [classId, room]);

  useEffect(() => {
    let heartbeat: number | undefined;
    const verifyPresence = async () => {
      try {
        const response = await fetch("/api/livekit/presence", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ classId }),
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error ?? "Your attendance could not be updated.");
      } catch (caught) {
        setStatusMessage(caught instanceof Error ? caught.message : "Your attendance could not be updated.");
      }
    };
    const handleConnected = () => {
      void verifyPresence();
      if (heartbeat !== undefined) window.clearInterval(heartbeat);
      heartbeat = window.setInterval(() => void verifyPresence(), 10_000);
    };
    const handleDisconnected = () => {
      if (heartbeat !== undefined) window.clearInterval(heartbeat);
      heartbeat = undefined;
    };
    room.on(RoomEvent.Connected, handleConnected);
    room.on(RoomEvent.Reconnected, handleConnected);
    room.on(RoomEvent.Disconnected, handleDisconnected);
    return () => {
      room.off(RoomEvent.Connected, handleConnected);
      room.off(RoomEvent.Reconnected, handleConnected);
      room.off(RoomEvent.Disconnected, handleDisconnected);
      if (heartbeat !== undefined) window.clearInterval(heartbeat);
    };
  }, [classId, room]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, chatOpen]);

  const visibleParticipants = useMemo(
    () => participants.filter((participant) => roleForParticipant(participant.metadata) !== "media"),
    [participants],
  );
  const lecturer = visibleParticipants.find(
    (participant) => roleForParticipant(participant.metadata) === "lecturer",
  );
  const administrator = visibleParticipants.find(
    (participant) => roleForParticipant(participant.metadata) === "admin",
  );
  const students = visibleParticipants.filter(
    (participant) => roleForParticipant(participant.metadata) === "student",
  );
  const screenShare = tracks.find((track) => track.source === Track.Source.ScreenShare);

  const trackFor = (identity: string | undefined, source = Track.Source.Camera) =>
    identity
      ? tracks.find((track) => track.participant.identity === identity && track.source === source)
      : undefined;

  const changeSlide = async (direction: -1 | 1) => {
    setBusy("slide");
    setStatusMessage("");
    try {
      const response = await fetch("/api/classroom/presentation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ classId, direction }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Slide position could not be updated.");
      setSlide((current) => ({
        ...current,
        currentPage: payload.currentPage,
        pageCount: payload.pageCount ?? current.pageCount,
      }));
    } catch (caught) {
      setStatusMessage(caught instanceof Error ? caught.message : "Slide position could not be updated.");
    } finally {
      setBusy("");
    }
  };

  const toggleMicrophone = async () => {
    setStatusMessage("");
    try {
      await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled);
    } catch {
      setStatusMessage("Microphone access was denied or the device is unavailable. Check your browser permissions and try again.");
    }
  };

  const toggleCamera = async () => {
    setStatusMessage("");
    try {
      await localParticipant.setCameraEnabled(!isCameraEnabled);
    } catch {
      setStatusMessage("Camera access was denied or the device is unavailable. Check your browser permissions and try again.");
    }
  };

  const toggleScreenShare = async () => {
    setStatusMessage("");
    try {
      await localParticipant.setScreenShareEnabled(!isScreenShareEnabled);
    } catch {
      setStatusMessage("Screen sharing was denied or is unavailable in this browser.");
    }
  };

  const raiseHand = async () => {
    setStatusMessage("");
    try {
      const response = await fetch("/api/classroom/hand", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ classId }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Your raised hand could not be recorded.");
      setStatusMessage("Your hand is raised.");
    } catch (caught) {
      setStatusMessage(caught instanceof Error ? caught.message : "Your raised hand could not be recorded.");
    }
  };

  const sendMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const message = chatText.trim();
    if (!message || busy === "chat") return;
    setBusy("chat");
    setStatusMessage("");
    try {
      const response = await fetch("/api/classroom/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ classId, message }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Your message could not be sent.");
      const storedMessage = payload.message as ChatMessage;
      setMessages((current) => current.some((item) => item.id === storedMessage.id)
        ? current
        : [...current, storedMessage].slice(-50));
      setChatText("");
      try {
        await localParticipant.publishData(
          new TextEncoder().encode(JSON.stringify({ classId, messageId: storedMessage.id })),
          { reliable: true, topic: "class-chat" },
        );
      } catch {
        setStatusMessage("Message saved, but live delivery failed. Participants will receive it when chat refreshes.");
      }
    } catch (caught) {
      setStatusMessage(caught instanceof Error ? caught.message : "Your message could not be sent.");
    } finally {
      setBusy("");
    }
  };

  const removeStudent = async (studentId: string) => {
    if (!window.confirm("Remove this student from the live class?")) return;
    setStatusMessage("");
    try {
      const response = await fetch("/api/livekit/control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ classId, participantIdentity: studentId, action: "remove" }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Student could not be removed.");
    } catch (caught) {
      setStatusMessage(caught instanceof Error ? caught.message : "Student could not be removed.");
    }
  };

  const leaveClass = async () => {
    setStatusMessage("");
    const leaveError = await onLeave();
    if (leaveError) setStatusMessage(leaveError);
    room.disconnect();
  };

  return (
    <main className="classroom-shell">
      <header className="classroom-header">
        <div className="classroom-title">
          <span>Live classroom</span>
          <strong>{classTitle}</strong>
          <small>{topic || "Understanding the voice of nature"}</small>
        </div>
        <div className="classroom-live-status">
          <span className="classroom-live-indicator" />
          <span>{visibleParticipants.length} connected</span>
        </div>
      </header>

      {statusMessage && (
        <div className="classroom-status-message" role="status">
          <span>{statusMessage}</span>
          <button type="button" onClick={() => setStatusMessage("")} aria-label="Dismiss message">
            <X size={16} />
          </button>
        </div>
      )}

      <div className={chatOpen ? "classroom-layout chat-open" : "classroom-layout"}>
        <section className="classroom-main">
          <div className="classroom-admin-column">
            <div className="classroom-section-label">Administrator</div>
            <div className="admin-video tile">
              {administrator && trackFor(administrator.identity) ? (
                <ParticipantTile trackRef={trackFor(administrator.identity)!} />
              ) : (
                <div className="tile-empty">
                  <strong>{administrator?.name || "Administrator"}</strong>
                  <span>{administrator ? "Camera is not enabled" : "Not connected"}</span>
                </div>
              )}
              <span className="tile-name">{administrator?.name || "Administrator"}</span>
              {administrator && <ParticipantMediaStatus participant={administrator} />}
            </div>
          </div>

          <div className="classroom-stage-column">
            <div className="classroom-section-label">Lecturer and presentation</div>
            <div className="lecturer-video tile">
              {lecturer && trackFor(lecturer.identity) ? (
                <ParticipantTile trackRef={trackFor(lecturer.identity)!} />
              ) : (
                <div className="tile-empty">
                  <strong>{lecturer?.name || "Lecturer"}</strong>
                  <span>{lecturer ? "Camera is not enabled" : "Waiting to connect"}</span>
                </div>
              )}
              <span className="tile-name">{lecturer?.name || "Lecturer"}</span>
              {lecturer && <ParticipantMediaStatus participant={lecturer} />}
            </div>

            <div className="presentation-board">
              <div className="presentation-toolbar">
                <div>
                  <strong>{screenShare ? "Live screen share" : "Class presentation"}</strong>
                  {!screenShare && slide.presentationId && (
                    <span>
                      Page {slide.currentPage}{slide.pageCount ? ` of ${slide.pageCount}` : ""}
                    </span>
                  )}
                </div>
                {canControlClass && !screenShare && slide.presentationId && slide.mimeType === "application/pdf" && (
                  <div className="presentation-controls">
                    <button
                      type="button"
                      onClick={() => void changeSlide(-1)}
                      disabled={busy === "slide" || slide.currentPage <= 1}
                      aria-label="Previous slide"
                    >
                      <ChevronLeft size={18} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void changeSlide(1)}
                      disabled={busy === "slide" || (slide.pageCount !== null && slide.currentPage >= slide.pageCount)}
                      aria-label="Next slide"
                    >
                      <ChevronRight size={18} />
                    </button>
                  </div>
                )}
              </div>
              <div className="presentation-canvas">
                {screenShare ? (
                  <ParticipantTile trackRef={screenShare} />
                ) : slide.presentationId && slide.mimeType === "application/pdf" ? (
                  <iframe
                    title="Class presentation"
                    src={`/api/classroom/presentation/view?classId=${encodeURIComponent(classId)}#page=${slide.currentPage}`}
                  />
                ) : slide.presentationId ? (
                  <p>This file cannot be rendered in the classroom yet. Please upload a PDF export.</p>
                ) : (
                  <p>No published presentation is available for this class.</p>
                )}
              </div>
            </div>
          </div>

          <aside className="classroom-student-column">
            <div className="classroom-section-label">Students <span>{students.length}</span></div>
            {students.length ? (
              <div className="student-grid">
                {students.map((student) => {
                  const track = trackFor(student.identity);
                  return (
                    <div className="student-video tile" key={student.identity}>
                      {track ? (
                        <ParticipantTile trackRef={track} />
                      ) : (
                        <div className="tile-empty">
                          <strong>{student.name || "Student"}</strong>
                          <span>Camera is not enabled</span>
                        </div>
                      )}
                      <span className="tile-name">{student.name || "Student"}</span>
                      <ParticipantMediaStatus participant={student} />
                      {canControlClass && (
                        <button
                          type="button"
                          className="student-remove-button"
                          onClick={() => void removeStudent(student.identity)}
                          aria-label={`Remove ${student.name || "student"} from the class`}
                          title="Remove from class"
                        >
                          <UserRoundX size={16} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="classroom-empty-students">Students who join will appear here.</div>
            )}
          </aside>
        </section>

        {chatOpen && (
          <aside className="classroom-chat-panel" aria-label="Class chat">
            <div className="classroom-chat-header">
              <div><strong>Class chat</strong><span>Messages are visible to class participants</span></div>
              <button type="button" onClick={() => setChatOpen(false)} aria-label="Close chat">
                <X size={18} />
              </button>
            </div>
            <div className="classroom-chat-messages" aria-live="polite">
              {messages.map((message) => (
                <article className="classroom-chat-message" key={message.id}>
                  <div><strong>{message.senderName}</strong><time>{new Date(message.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time></div>
                  <p>{message.body}</p>
                </article>
              ))}
              {!messages.length && <p className="classroom-chat-empty">No messages yet. Start the conversation.</p>}
              <div ref={chatEndRef} />
            </div>
            <form className="classroom-chat-form" onSubmit={sendMessage}>
              <label className="visually-hidden" htmlFor="class-chat-message">Message</label>
              <input
                id="class-chat-message"
                value={chatText}
                onChange={(event) => setChatText(event.target.value)}
                maxLength={2000}
                placeholder="Write a message"
              />
              <button type="submit" disabled={!chatText.trim() || busy === "chat"} aria-label="Send message">
                <Send size={17} />
              </button>
            </form>
          </aside>
        )}
      </div>

      <footer className="classroom-controls">
        {canPublishMedia && (
          <>
            <button type="button" onClick={() => void toggleMicrophone()} aria-label={isMicrophoneEnabled ? "Mute microphone" : "Enable microphone"}>
              {isMicrophoneEnabled ? <Mic size={19} /> : <MicOff size={19} />}
              <span>{isMicrophoneEnabled ? "Mute" : "Microphone"}</span>
            </button>
            <button type="button" onClick={() => void toggleCamera()} aria-label={isCameraEnabled ? "Disable camera" : "Enable camera"}>
              {isCameraEnabled ? <Video size={19} /> : <VideoOff size={19} />}
              <span>{isCameraEnabled ? "Camera off" : "Camera on"}</span>
            </button>
            <button type="button" onClick={() => void toggleScreenShare()} aria-label={isScreenShareEnabled ? "Stop screen sharing" : "Share screen"}>
              <Share2 size={19} />
              <span>{isScreenShareEnabled ? "Stop sharing" : "Share screen"}</span>
            </button>
          </>
        )}
        {role === "student" && (
          <button type="button" onClick={() => void raiseHand()}>
            <Hand size={18} />
            <span>Raise hand</span>
          </button>
        )}
        <button type="button" onClick={() => setChatOpen((open) => !open)} aria-expanded={chatOpen}>
          <MessageSquare size={18} />
          <span>{chatOpen ? "Close chat" : "Class chat"}</span>
        </button>
        {role === "media" && <span className="media-incognito">Incognito media control</span>}
        <button type="button" className="classroom-leave-button" onClick={() => void leaveClass()}>
          <PhoneOff size={18} />
          <span>Leave class</span>
        </button>
      </footer>
      <RoomAudioRenderer />
    </main>
  );
}

export function LiveClassroom(props: LiveClassroomProps) {
  const router = useRouter();
  const [connection, setConnection] = useState<{ token: string; url: string } | null>(null);
  const [error, setError] = useState("");
  const leaveStarted = useRef(false);

  const leaveRoom = useCallback(async () => {
    if (leaveStarted.current) return null;
    leaveStarted.current = true;
    try {
      const response = await fetch("/api/livekit/leave", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ classId: props.classId }),
        keepalive: true,
      });
      const payload = await response.json();
      if (!response.ok) return payload.error ?? "Attendance could not be closed.";
    } catch {
      return "Attendance could not be confirmed. You can still leave the classroom.";
    }
    return null;
  }, [props.classId]);

  const handleDisconnected = useCallback(() => {
    if (!leaveStarted.current) {
      leaveStarted.current = true;
      void fetch("/api/livekit/leave", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ classId: props.classId }),
        keepalive: true,
      });
    }
    router.replace(props.role === "student" ? "/student/dashboard" : `/${props.role}`);
  }, [props.classId, props.role, router]);

  useEffect(() => {
    let active = true;
    fetch("/api/livekit/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ classId: props.classId }),
    })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error ?? "Unable to join room.");
        if (active) setConnection(payload);
      })
      .catch((caught: unknown) => {
        if (active) setError(caught instanceof Error ? caught.message : "Unable to join room.");
      });
    return () => {
      active = false;
    };
  }, [props.classId]);

  if (error) return <main className="classroom-error">{error}</main>;
  if (!connection) return <main className="classroom-loading">Connecting securely…</main>;

  return (
    <LiveKitRoom
      serverUrl={connection.url}
      token={connection.token}
      connect
      video={false}
      audio={false}
      onDisconnected={handleDisconnected}
      onError={(roomError) => setError(roomError.message || "The classroom connection failed.")}
      data-lk-theme="default"
    >
      <ClassroomGrid {...props} onLeave={leaveRoom} />
    </LiveKitRoom>
  );
}
