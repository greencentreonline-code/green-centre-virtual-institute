import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      const requestUrl = new URL(request.url);
      const originUrl = new URL(origin);
      const host =
        request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? requestUrl.host;
      const protocol =
        request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ?? requestUrl.protocol.slice(0, -1);
      if (originUrl.host !== host || originUrl.protocol !== `${protocol}:`) {
        return NextResponse.json({ error: "Sign-in request was rejected." }, { status: 403 });
      }
    } catch {
      return NextResponse.json({ error: "Sign-in request was rejected." }, { status: 403 });
    }
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  let body: { username?: unknown; password?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Sign-in details are invalid." }, { status: 400 });
  }

  const username = typeof body.username === "string" ? body.username.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!username || username.length > 80 || !password || password.length > 512) {
    return NextResponse.json({ error: "Enter a valid username and password." }, { status: 400 });
  }

  const rate = checkRateLimit(`${ip}:admin:${username.toLowerCase()}`);
  if (!rate.allowed) {
    return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const email = process.env.ADMIN_EMAIL;
  const expectedUsername = process.env.ADMIN_USERNAME || "Adminj";
  if (!url || !anonKey || !email) {
    return NextResponse.json(
      { error: "Administrator authentication is not configured on the server." },
      { status: 503 },
    );
  }

  try {
    const adminClient = createSupabaseAdminClient();
    const { data: ipRateLimited, error: rateLimitError } = await adminClient.rpc(
      "is_login_rate_limited",
      {
        target_ip: ip,
        target_role: "admin",
        target_window_start: new Date(Date.now() - 15 * 60 * 1000).toISOString(),
        target_limit: 10,
      },
    );
    if (rateLimitError) {
      return NextResponse.json({ error: "The sign-in service is unavailable." }, { status: 503 });
    }
    if (ipRateLimited) {
      return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
    }

    const recordAttempt = async (succeeded: boolean) => {
      const { error } = await adminClient.from("login_attempts").insert({
        identifier: username,
        role: "admin",
        succeeded,
        ip_address: ip,
      });
      return error;
    };

    const cookieStore = await cookies();
    const supabase = createServerClient(url, anonKey, {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        },
      },
    });

    if (username.toLowerCase() !== expectedUsername.toLowerCase()) {
      const logError = await recordAttempt(false);
      if (logError) return NextResponse.json({ error: "The sign-in service is unavailable." }, { status: 503 });
      return NextResponse.json({ error: "The administrator credentials are invalid." }, { status: 401 });
    }

    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data.user) {
      const logError = await recordAttempt(false);
      if (logError) return NextResponse.json({ error: "The sign-in service is unavailable." }, { status: 503 });
      return NextResponse.json({ error: "The administrator credentials are invalid." }, { status: 401 });
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role, active")
      .eq("id", data.user.id)
      .maybeSingle();

    if (profileError) {
      await supabase.auth.signOut();
      return NextResponse.json(
        { error: "Administrator access cannot be verified. Check the profiles database setup." },
        { status: 503 },
      );
    }

    if (!profile?.active || profile.role !== "admin") {
      await supabase.auth.signOut();
      return NextResponse.json(
        { error: "This account is not authorized to access the Admin Dashboard." },
        { status: 403 },
      );
    }

    const logError = await recordAttempt(true);
    if (logError) {
      await supabase.auth.signOut();
      return NextResponse.json({ error: "The sign-in service is unavailable." }, { status: 503 });
    }
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "The sign-in service is unavailable." }, { status: 503 });
  }
}
