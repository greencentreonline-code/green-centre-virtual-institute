"use client";

import { useActionState } from "react";

type CodeAction = (
  formData: FormData,
) => Promise<{ code: string }>;

interface GeneratedCodeFormProps {
  action: CodeAction;
  kind: "student" | "lecturer";
}

export function GeneratedCodeForm({ action, kind }: GeneratedCodeFormProps) {
  const [state, formAction] = useActionState(
    async (_previous: { code: string } | null, formData: FormData) => {
      try {
        return await action(formData);
      } catch (error) {
        throw error;
      }
    },
    null,
  );

  return (
    <form action={formAction} className="dashboard-form">
      <label>
        Full name
        <input name="fullName" required />
      </label>
      {kind === "student" && (
        <label>
          Registration number
          <input name="registrationNumber" />
        </label>
      )}
      <button type="submit">
        Generate account and {kind === "student" ? "six" : "four"}-digit code
      </button>
      {state?.code && (
        <p className="generated-code" role="status">
          Generated code: <strong>{state.code}</strong>
        </p>
      )}
    </form>
  );
}
