"use client";

import { useActionState, useState } from "react";
import {
  generateLecturerClassAccessCodeAction,
  setLecturerClassAccessCodeActive,
  type LecturerAccessCodeActionState,
} from "@/app/admin/actions";

interface LecturerOption {
  id: string;
  name: string;
}

interface ClassOption {
  id: string;
  title: string;
  lecturerId: string;
  lecturerName: string;
}

interface LecturerCodeRow {
  id: string;
  profile_id: string;
  class_id: string;
  active: boolean;
  expires_at: string | null;
  created_at: string;
  use_count: number;
  lecturer_name: string;
  class_title: string;
}

const initialState: LecturerAccessCodeActionState = { code: null, error: null };

export function LecturerAccessCodeManager({
  lecturers,
  classes,
  codes,
  expiredCodeIds,
  loadError,
}: {
  lecturers: LecturerOption[];
  classes: ClassOption[];
  codes: LecturerCodeRow[];
  expiredCodeIds: string[];
  loadError: string | null;
}) {
  const [state, formAction, isPending] = useActionState(
    generateLecturerClassAccessCodeAction,
    initialState,
  );
  const [lecturerId, setLecturerId] = useState("");
  const [classId, setClassId] = useState("");
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState("");

  const availableClasses = classes.filter((item) => item.lecturerId === lecturerId);

  const copyCode = async () => {
    if (!state.code) return;
    try {
      await navigator.clipboard.writeText(state.code);
      setCopied(true);
      setCopyError("");
    } catch {
      setCopied(false);
      setCopyError("Clipboard access failed. Select and copy the code manually.");
    }
  };

  return (
    <div className="dashboard-grid management-grid">
      <section className="dashboard-panel">
        <div className="panel-heading"><h2>Class-bound lecturer codes</h2></div>
        <p className="empty-state">
          Codes are class-specific, expire automatically, and lock for 15 minutes after five failed attempts.
        </p>
        {loadError ? (
          <p className="login-notice" role="alert">{loadError}</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Lecturer</th><th>Class</th><th>Status</th><th>Uses</th><th>Expiry</th><th>Generated</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {codes.length ? codes.map((code) => {
                  const expired = expiredCodeIds.includes(code.id);
                  const active = code.active && !expired;
                  return (
                    <tr key={code.id}>
                      <td>{code.lecturer_name}</td>
                      <td>{code.class_title}</td>
                      <td>{expired ? "Expired" : active ? "Active" : "Inactive"}</td>
                      <td>{code.use_count}</td>
                      <td>{code.expires_at ? new Date(code.expires_at).toLocaleString("en-NG", { timeZone: "Africa/Lagos" }) : "No expiry"}</td>
                      <td>{new Date(code.created_at).toLocaleString("en-NG", { timeZone: "Africa/Lagos" })}</td>
                      <td>
                        {!expired && (
                          <form action={setLecturerClassAccessCodeActive}>
                            <input type="hidden" name="codeId" value={code.id} />
                            <input type="hidden" name="active" value={active ? "false" : "true"} />
                            <button className="table-action" type="submit">{active ? "Deactivate" : "Activate"}</button>
                          </form>
                        )}
                      </td>
                    </tr>
                  );
                }) : <tr><td colSpan={7}>No class-bound lecturer codes have been generated.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <aside className="dashboard-panel form-panel">
        <div className="panel-heading"><h2>Generate or regenerate code</h2></div>
        <form action={formAction} className="dashboard-form">
          <label>Lecturer
            <select
              name="lecturerId"
              value={lecturerId}
              onChange={(event) => {
                setLecturerId(event.target.value);
                setClassId("");
              }}
              required
            >
              <option value="" disabled>Select lecturer</option>
              {lecturers.map((lecturer) => <option key={lecturer.id} value={lecturer.id}>{lecturer.name}</option>)}
            </select>
          </label>
          <label>Assigned class
            <select name="classId" value={classId} onChange={(event) => setClassId(event.target.value)} required>
              <option value="" disabled>Select class</option>
              {availableClasses.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
            </select>
          </label>
          <label>Code valid for
            <select name="expiryHours" defaultValue="4" required>
              <option value="1">1 hour</option>
              <option value="4">4 hours</option>
              <option value="12">12 hours</option>
              <option value="24">24 hours</option>
            </select>
          </label>
          <button type="submit" disabled={isPending || !lecturerId || !classId}>
            {isPending ? "Generating…" : "Generate four-digit code"}
          </button>
        </form>
        {state.error && <p className="login-notice" role="alert">{state.error}</p>}
        {state.code && (
          <div className="generated-code" role="status">
            <span>Share this code only with the selected lecturer.</span>
            <strong>{state.code}</strong>
            <button type="button" onClick={() => void copyCode()}>{copied ? "Copied" : "Copy code"}</button>
            {copyError && <small role="alert">{copyError}</small>}
            <small>The code is shown only once. Generating another code deactivates the current code for this lecturer and class.</small>
          </div>
        )}
      </aside>
    </div>
  );
}
