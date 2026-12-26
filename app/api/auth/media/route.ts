import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit } from "@/lib/auth/rate-limit";

export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const body = await request.json();
  const fullName = String(body.fullName ?? "").trim();
  const password = String(body.password ?? "");

  if (fullName.toLowerCase() !== "clinton ini") {
    return NextResponse.json({ error: "This media identity is not authorized." }, { status: 403 });
  }

  const rate = checkRateLimit(`media:${ip}`, 5);
  if (!rate.allowed) {
    return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
  }

  const email = process.env.MEDIA_OPERATOR_EMAIL;
  if (!email || !process.env.MEDIA_OPERATOR_PASSWORD) {
    return NextResponse.json({ error: "The private media operator account is not configured." }, { status: 503 });
  }
  if (password !== process.env.MEDIA_OPERATOR_PASSWORD) {
    return NextResponse.json({ error: "The media credential is invalid." }, { status: 401 });
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { data: users } = await supabase.auth.admin.listUsers();
    const user = users?.users.find((item) => item.email?.toLowerCase() === email.toLowerCase());
    if (!user) return NextResponse.json({ error: "The media operator account is not provisioned." }, { status: 403 });

    const { data: profile } = await supabase
      .from("profiles")
      .select("id,role,active")
      .eq("id", user.id)
      .maybeSingle();
    if (!profile?.active || profile.role !== "media") {
      return NextResponse.json({ error: "The media operator account is not authorized." }, { status: 403 });
    }

    const { data: media } = await supabase
      .from("media_profiles")
      .select("display_name,active")
      .eq("profile_id", user.id)
      .maybeSingle();
    if (!media?.active || media.display_name !== "Clinton Ini") {
      return NextResponse.json({ error: "The media identity is not authorized." }, { status: 403 });
    }

    const { data: link } = await supabase.auth.admin.generateLink({
      type: "magiclink",
      email,
    });
    if (!link?.properties?.hashed_token) {
      return NextResponse.json({ error: "Sign-in could not be prepared." }, { status: 500 });
    }

    await supabase.from("activity_logs").insert({
      actor_id: user.id,
      action: "media_login",
      metadata: { ip_address: ip },
    });

    return NextResponse.json({ tokenHash: link.properties.hashed_token });
  } catch {
    return NextResponse.json({ error: "The sign-in service is unavailable." }, { status: 503 });
  }
}
