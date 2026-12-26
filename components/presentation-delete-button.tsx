"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function PresentationDeleteButton({
  presentationId,
  title,
}: {
  presentationId: string;
  title: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const remove = async () => {
    if (!window.confirm(`Delete "${title}" from the class?`)) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/classroom/presentation", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ presentationId }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Presentation could not be deleted.");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Presentation could not be deleted.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="presentation-delete">
      <button className="table-action" type="button" onClick={() => void remove()} disabled={busy}>
        {busy ? "Deleting…" : "Delete"}
      </button>
      {error && <small role="alert">{error}</small>}
    </div>
  );
}
