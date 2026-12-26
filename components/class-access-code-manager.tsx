"use client";

import { useActionState, useState } from "react";
import {
  generateClassAccessCodeAction,
  setClassAccessCodeActive,
  type ClassAccessCodeActionState,
} from "@/app/admin/actions";

interface ClassOption {
  id: string;
  title: string;
}

interface ClassAccessCodeRow {
  id: string;
  class_id: string;
  active: boolean;
  expires_at: string | null;
  use_count: number;
  created_at: string;
  class_title: string;
}

interface ClassAccessCodeManagerProps {
  classes: ClassOption[];
  codes: ClassAccessCodeRow[];
  expiredCodeIds: string[];
  loadError: string | null;
}

const initialState: ClassAccessCodeActionState = { code: null, error: null };

export function ClassAccessCodeManager({
  classes,
  codes,
  expiredCodeIds,
  loadError,
}: ClassAccessCodeManagerProps) {
  const [state, formAction, isPending] = useActionState(
    generateClassAccessCodeAction,
    initialState,
  );
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState("");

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
    <>
      <div className="dashboard-grid management-grid">
        <section className="dashboard-panel">
          <div className="panel-heading">
            <h2>Class access codes</h2>
          </div>
          <p className="empty-state">
            A class code can be used by multiple students. It is stored as a keyed
            hash and is shown only when generated.
          </p>
          {loadError ? (
            <p className="login-notice" role="alert">{loadError}</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Class</th>
                    <th>Status</th>
                    <th>Uses</th>
                    <th>Expiry</th>
                    <th>Generated</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {codes.length ? codes.map((code) => {
                    const expired = expiredCodeIds.includes(code.id);
                    const active = code.active && !expired;
                    return (
                      <tr key={code.id}>
                        <td>{code.class_title}</td>
                        <td>{expired ? "Expired" : active ? "Active" : "Inactive"}</td>
                        <td>{code.use_count}</td>
                        <td>
                          {code.expires_at
                            ? new Date(code.expires_at).toLocaleString("en-NG", {
                                timeZone: "Africa/Lagos",
                              })
                            : "No expiry"}
                        </td>
                        <td>
                          {new Date(code.created_at).toLocaleString("en-NG", {
                            timeZone: "Africa/Lagos",
                          })}
                        </td>
                        <td>
                          {!expired && (
                            <form action={setClassAccessCodeActive}>
                              <input type="hidden" name="codeId" value={code.id} />
                              <input
                                type="hidden"
                                name="active"
                                value={active ? "false" : "true"}
                              />
                              <button className="table-action" type="submit">
                                {active ? "Deactivate" : "Activate"}
                              </button>
                            </form>
                          )}
                        </td>
                      </tr>
                    );
                  }) : (
                    <tr><td colSpan={6}>No class access codes have been generated.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <aside className="dashboard-panel form-panel">
          <div className="panel-heading">
            <h2>Generate or rotate code</h2>
          </div>
          <form action={formAction} className="dashboard-form">
            <label>
              Class
              <select name="classId" defaultValue="" required>
                <option value="" disabled>Select a class</option>
                {classes.map((classItem) => (
                  <option key={classItem.id} value={classItem.id}>{classItem.title}</option>
                ))}
              </select>
            </label>
            <label>
              Code expires in
              <select name="expiryHours" defaultValue="4" required>
                <option value="1">1 hour</option>
                <option value="4">4 hours</option>
                <option value="12">12 hours</option>
                <option value="24">24 hours</option>
                <option value="168">7 days</option>
              </select>
            </label>
            <button type="submit" disabled={isPending || !classes.length}>
              {isPending ? "Generating…" : "Generate six-digit code"}
            </button>
          </form>
          {state.error && <p className="login-notice" role="alert">{state.error}</p>}
          {state.code && (
            <div className="generated-code" role="status">
              <span>Share this code with students for the selected class.</span>
              <strong>{state.code}</strong>
              <button type="button" onClick={copyCode}>
                {copied ? "Copied" : "Copy code"}
              </button>
              {copyError && <small role="alert">{copyError}</small>}
              <small>The code will not be shown again after leaving this page.</small>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
