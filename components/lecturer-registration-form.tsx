"use client";

import { useActionState } from "react";
import { registerLecturer } from "@/app/admin/actions";

interface RegistrationState {
  success: boolean;
  error: string | null;
}

const initialState: RegistrationState = { success: false, error: null };

export function LecturerRegistrationForm() {
  const [state, formAction, isPending] = useActionState(
    async (_previousState: RegistrationState, formData: FormData) => {
      try {
        await registerLecturer(formData);
        return { success: true, error: null };
      } catch (caught) {
        return {
          success: false,
          error: caught instanceof Error ? caught.message : "Lecturer could not be registered.",
        };
      }
    },
    initialState,
  );

  return (
    <form action={formAction} className="dashboard-form">
      <label>Full name<input name="fullName" required /></label>
      <button type="submit" disabled={isPending}>
        {isPending ? "Registering…" : "Register lecturer"}
      </button>
      {state.error && <p className="login-notice" role="alert">{state.error}</p>}
      {state.success && <p className="login-notice" role="status">Lecturer registered. Assign a class, then generate a class-specific lecturer code.</p>}
    </form>
  );
}
