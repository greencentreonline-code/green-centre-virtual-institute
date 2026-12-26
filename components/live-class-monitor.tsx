"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

interface MonitorParticipant {
  id: string;
  name: string;
  role: string;
  joinedAt: string | null;
  connected: boolean;
  microphone: boolean;
  camera: boolean;
}

interface MonitorSnapshot {
  liveClass: {
    id: string;
    title: string;
    topic: string | null;
    started_at: string | null;
  } | null;
  currentPresentationPage: number | null;
  participants: MonitorParticipant[];
  livekitStatus: "idle" | "not_configured" | "connected" | "unavailable";
  serviceMessage?: string;
}

export function LiveClassMonitor() {
  const [snapshot, setSnapshot] = useState<MonitorSnapshot | null>(null);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const response = await fetch("/api/admin/monitor", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Live monitoring could not be loaded.");
      setSnapshot(payload);
      setError("");
      setLastUpdated(new Date().toISOString());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Live monitoring could not be loaded.");
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const initialTimer = window.setTimeout(() => void refresh(), 0);
    const interval = window.setInterval(() => void refresh(), 5000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
    };
  }, [refresh]);

  return (
    <>
      <div className="dashboard-heading">
        <div><span>Live class operations</span><h1>Class monitoring</h1></div>
        <button className="table-action" type="button" onClick={() => void refresh()} disabled={refreshing}>
          {refreshing ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      {error && <p className="login-notice" role="alert">{error}</p>}
      {snapshot?.serviceMessage && <p className="login-notice" role="status">{snapshot.serviceMessage}</p>}
      <div className="dashboard-grid">
        <section className="dashboard-panel">
          <div className="panel-heading">
            <h2>{snapshot?.liveClass ? snapshot.liveClass.title : "Current class"}</h2>
          </div>
          {snapshot?.liveClass ? (
            <div className="status-record">
              <span>{snapshot.liveClass.topic || "Understanding the voice of nature"}</span>
              <small>
                Started {snapshot.liveClass.started_at
                  ? new Date(snapshot.liveClass.started_at).toLocaleString("en-NG", { timeZone: "Africa/Lagos" })
                  : "time not recorded"}
              </small>
              <small>
                LiveKit: {snapshot.livekitStatus === "connected"
                  ? "Connected"
                  : snapshot.livekitStatus === "not_configured"
                    ? "Not configured"
                    : snapshot.livekitStatus === "unavailable"
                      ? "Unavailable"
                      : "No class is live"}
              </small>
              <small>
                Presentation page: {snapshot.currentPresentationPage ?? "No active presentation"}
              </small>
              <Link className="announcement-action" href={`/classroom/${snapshot.liveClass.id}`}>
                Join or monitor classroom
              </Link>
            </div>
          ) : (
            <p className="empty-state">{snapshot ? "No class is currently live." : "Loading live class status…"}</p>
          )}
          {lastUpdated && <small className="monitor-updated">Updated {new Date(lastUpdated).toLocaleTimeString()}</small>}
        </section>

        <section className="dashboard-panel">
          <div className="panel-heading">
            <h2>Participants ({snapshot?.participants.length ?? 0})</h2>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Participant</th><th>Role</th><th>Presence</th><th>Microphone</th><th>Camera</th><th>Joined</th></tr>
              </thead>
              <tbody>
                {snapshot?.participants.length ? snapshot.participants.map((participant) => (
                  <tr key={participant.id}>
                    <td>{participant.name}</td>
                    <td>{participant.role}</td>
                    <td>{participant.connected ? "Connected" : "Not confirmed"}</td>
                    <td>{participant.microphone ? "On" : "Off"}</td>
                    <td>{participant.camera ? "On" : "Off"}</td>
                    <td>{participant.joinedAt
                      ? new Date(participant.joinedAt).toLocaleTimeString("en-NG", { timeZone: "Africa/Lagos" })
                      : "—"}</td>
                  </tr>
                )) : (
                  <tr><td colSpan={6}>{snapshot ? "No participants are currently recorded." : "Waiting for monitoring data…"}</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}
