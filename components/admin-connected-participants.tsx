"use client";

import { useEffect, useState } from "react";

type MonitorStatus = "idle" | "not_configured" | "connected" | "unavailable";

interface ParticipantCount {
  status: MonitorStatus;
  count: number;
}

export function AdminConnectedParticipants() {
  const [snapshot, setSnapshot] = useState<ParticipantCount | null>(null);

  useEffect(() => {
    let active = true;

    async function refresh() {
      try {
        const response = await fetch("/api/admin/monitor", { cache: "no-store" });
        if (!response.ok) throw new Error("Participant monitoring is unavailable.");
        const payload: unknown = await response.json();
        if (!isMonitorResponse(payload)) throw new Error("Participant monitoring returned invalid data.");
        if (active) {
          setSnapshot({
            status: payload.livekitStatus,
            count: payload.participants.filter(
              (participant) => participant.connected && participant.role === "student",
            ).length,
          });
        }
      } catch {
        if (active) setSnapshot({ status: "unavailable", count: 0 });
      }
    }

    void refresh();
    const interval = window.setInterval(() => void refresh(), 10_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  const value = snapshot?.status === "connected"
    ? String(snapshot.count)
    : snapshot?.status === "idle"
      ? "0"
      : snapshot?.status === "not_configured"
        ? "—"
        : snapshot?.status === "unavailable"
          ? "—"
          : "…";
  const detail = snapshot?.status === "connected"
    ? "LiveKit verified"
    : snapshot?.status === "idle"
      ? "No class is live"
      : snapshot?.status === "not_configured"
        ? "LiveKit not configured"
        : snapshot?.status === "unavailable"
          ? "Monitoring unavailable"
          : "Loading live status";

  return (
    <article className="metric-card">
      <span>Connected students</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </article>
  );
}

function isMonitorResponse(value: unknown): value is {
  livekitStatus: MonitorStatus;
  participants: { connected: boolean; role: string }[];
} {
  if (!value || typeof value !== "object") return false;
  const response = value as Record<string, unknown>;
  const validStatus = ["idle", "not_configured", "connected", "unavailable"].includes(
    String(response.livekitStatus),
  );
  return validStatus &&
    Array.isArray(response.participants) &&
    response.participants.every(
      (participant) =>
        Boolean(participant) &&
        typeof participant === "object" &&
        typeof (participant as Record<string, unknown>).connected === "boolean" &&
        typeof (participant as Record<string, unknown>).role === "string",
    );
}
