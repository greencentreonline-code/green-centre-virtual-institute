"use client";

import Link from "next/link";
import Image from "next/image";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

export type LoginType = "admin" | "lecturer" | "student" | "media";

interface LoginEntryProps {
  type: LoginType;
  lecturerClasses?: { id: string; title: string; status: string }[];
  classMessage?: string | null;
}

const loginContent: Record<
  LoginType,
  { title: string; description: string; fields: { label: string; name: string; type: string; placeholder: string; maxLength?: number }[] }
> = {
  admin: {
    title: "Administrator access",
    description: "Sign in with your administrator username and password.",
    fields: [
      { label: "Username", name: "username", type: "text", placeholder: "Adminj" },
      { label: "Password", name: "password", type: "password", placeholder: "Enter your password" },
    ],
  },
  lecturer: {
    title: "Lecturer access",
    description: "Choose your assigned class, then enter your name and class-specific four-digit access code.",
    fields: [
      { label: "Lecturer’s full name", name: "name", type: "text", placeholder: "Your full name" },
      { label: "Four-digit access code", name: "code", type: "password", placeholder: "••••", maxLength: 4 },
    ],
  },
  student: {
    title: "Welcome, learner",
    description: "Enter your name and six-digit student access code to continue.",
    fields: [
      { label: "Student’s full name", name: "name", type: "text", placeholder: "Your full name" },
      { label: "Six-digit student access code", name: "code", type: "password", placeholder: "••••••", maxLength: 6 },
    ],
  },
  media: {
    title: "Media Control Room",
    description: "Authorized media operator access. Clinton Ini must use the private media credential.",
    fields: [
      { label: "Authorized media name", name: "name", type: "text", placeholder: "Clinton Ini" },
      { label: "Private media credential", name: "password", type: "password", placeholder: "Enter credential" },
    ],
  },
};

export function LoginEntry({ type, lecturerClasses = [], classMessage = null }: LoginEntryProps) {
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const router = useRouter();
  const content = loginContent[type];

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);

    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
      setNotice("Authentication is not configured. No credentials were sent or stored.");
      setSubmitting(false);
      return;
    }

    const form = new FormData(event.currentTarget);

    try {
      if (type === "media") {
        const supabase = createSupabaseBrowserClient();
        const fullName = String(form.get("name") ?? "").trim();
        const password = String(form.get("password") ?? "");
        if (fullName.toLowerCase() !== "clinton ini") {
          setNotice("This media identity is not authorized.");
          setSubmitting(false);
          return;
        }
        const response = await fetch("/api/auth/media", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fullName, password }),
        });
        const payload = (await response.json()) as {
          tokenHash?: string;
          classId?: string;
          error?: string;
        };
        if (!response.ok || !payload.tokenHash) {
          setNotice(payload.error ?? "The media credential is invalid.");
          setSubmitting(false);
          return;
        }
        const { data, error } = await supabase.auth.verifyOtp({
          type: "email",
          token_hash: payload.tokenHash,
        });
        if (error || !data.user) {
          setNotice("The media sign-in session could not be created.");
          setSubmitting(false);
          return;
        }
        router.push("/media");
        router.refresh();
        return;
      }

      if (type === "admin") {
        const response = await fetch("/api/auth/admin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username: String(form.get("username") ?? "").trim(),
            password: String(form.get("password") ?? ""),
          }),
        });
        const payload = (await response.json()) as { error?: string };
        if (!response.ok) {
          setNotice(payload.error ?? "The administrator sign-in could not be completed.");
          setSubmitting(false);
          return;
        }

        router.push("/admin");
        router.refresh();
        return;
      }

      const supabase = createSupabaseBrowserClient();
      let deviceHash: string | undefined;
      if (type === "student") {
        let localId = window.localStorage.getItem("green-centre-device-id");
        if (!localId) {
          localId = crypto.randomUUID();
          window.localStorage.setItem("green-centre-device-id", localId);
        }
        const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(localId));
        deviceHash = Array.from(new Uint8Array(digest)).map((byte) =>
          byte.toString(16).padStart(2, "0"),
        ).join("");
      }

      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: type,
          fullName: String(form.get("name") ?? "").trim(),
          code: String(form.get("code") ?? "").trim(),
          classId: type === "lecturer" ? String(form.get("classId") ?? "") : undefined,
          deviceHash,
        }),
      });
      const payload = (await response.json()) as {
        tokenHash?: string;
        classId?: string;
        error?: string;
      };

      if (!response.ok || !payload.tokenHash) {
        setNotice(payload.error ?? "Sign-in could not be completed.");
        setSubmitting(false);
        return;
      }

      const { data, error } = await supabase.auth.verifyOtp({
        type: "email",
        token_hash: payload.tokenHash,
      });

      if (error || !data.user) {
        setNotice("The sign-in session could not be created.");
        setSubmitting(false);
        return;
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("role, active")
        .eq("id", data.user.id)
        .maybeSingle();

      if (!profile?.active || profile.role !== type) {
        await supabase.auth.signOut();
        setNotice("This account is not authorized for this dashboard.");
        setSubmitting(false);
        return;
      }

      const destination = payload.classId
        ? `/classroom/${encodeURIComponent(payload.classId)}`
        : "/student/dashboard";
      router.push(destination);
      router.refresh();
    } catch {
      setNotice("The sign-in service is unavailable.");
      setSubmitting(false);
    }
  };

  return (
    <main className="login-shell">
      <div className="login-glow login-glow-one" aria-hidden="true" />
      <div className="login-glow login-glow-two" aria-hidden="true" />
      <div className="login-page">
        <Link href="/" className="login-back">
          <ArrowLeft size={16} aria-hidden="true" />
          Back to homepage
        </Link>

        <section className="login-card glass-panel">
          <div className="login-mark" aria-hidden="true">
            <Image src="/institute-logo.png" alt="" width={50} height={50} />
          </div>
          <p className="login-overline">Green Centre Institute</p>
          <h1>{content.title}</h1>
          <p className="login-description">{content.description}</p>

          <form className="login-form" onSubmit={handleSubmit}>
            {type === "lecturer" && (
              <label className="form-field">
                <span>Assigned class</span>
                <select name="classId" required defaultValue="" disabled={!lecturerClasses.length}>
                  <option value="" disabled>Select your class</option>
                  {lecturerClasses.map((classItem) => (
                    <option key={classItem.id} value={classItem.id}>
                      {classItem.title} · {classItem.status}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {content.fields.map((field) => (
              <label className="form-field" key={field.name}>
                <span>{field.label}</span>
                <input
                  autoComplete={
                    field.name === "password"
                      ? "current-password"
                      : field.name === "username"
                        ? "username"
                        : field.name === "email"
                          ? "email"
                          : "off"
                  }
                  inputMode={field.name === "code" ? "numeric" : undefined}
                  maxLength={field.maxLength}
                  name={field.name}
                  pattern={field.maxLength ? `[0-9]{${field.maxLength}}` : undefined}
                  placeholder={field.placeholder}
                  required
                  type={field.type}
                />
              </label>
            ))}
            <button className="login-submit" type="submit" disabled={submitting}>
              {submitting ? "Signing in..." : "Continue securely"}
              <ShieldCheck size={17} aria-hidden="true" />
            </button>
            <p className="login-notice" aria-live="polite" role={notice || classMessage ? "alert" : undefined}>
              {notice || classMessage || (type === "lecturer" && !lecturerClasses.length
                ? "No lecturer class is available. Contact the administrator."
                : "")}
            </p>
          </form>
        </section>

        <p className="login-footnote">Understanding the voice of nature</p>
      </div>
    </main>
  );
}
