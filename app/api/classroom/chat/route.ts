import { NextResponse } from "next/server";
import { getInstitutionSession } from "@/lib/auth/get-session";
import { authorizeClassroom } from "@/lib/classroom/authorize";
import { checkRateLimit } from "@/lib/auth/rate-limit";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const messageLimit = 2000;

export async function GET(request: Request) {
  const session = await getInstitutionSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const classId = new URL(request.url).searchParams.get("classId");
  if (!classId || !uuidPattern.test(classId)) {
    return NextResponse.json({ error: "A valid class is required." }, { status: 400 });
  }

  const access = await authorizeClassroom(session.profile, classId);
  if (!access.authorized) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const { data: messages, error } = await access.supabase
    .from("class_messages")
    .select("id,profile_id,body,created_at")
    .eq("class_id", classId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) return NextResponse.json({ error: "Class chat could not be loaded." }, { status: 503 });

  const profileIds = [...new Set((messages ?? []).map((message) => message.profile_id))];
  const { data: profiles, error: profilesError } = profileIds.length
    ? await access.supabase.from("profiles").select("id,full_name").in("id", profileIds)
    : { data: [], error: null };
  if (profilesError) {
    return NextResponse.json({ error: "Class chat participants could not be loaded." }, { status: 503 });
  }
  const names = new Map((profiles ?? []).map((profile) => [profile.id, profile.full_name]));

  return NextResponse.json({
    messages: (messages ?? []).reverse().map((message) => ({
      id: message.id,
      senderId: message.profile_id,
      senderName: names.get(message.profile_id) ?? "Class participant",
      body: message.body,
      createdAt: message.created_at,
    })),
  });
}

export async function POST(request: Request) {
  const session = await getInstitutionSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  let body: { classId?: unknown; message?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Chat request is invalid." }, { status: 400 });
  }
  const classId = typeof body.classId === "string" ? body.classId : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!uuidPattern.test(classId) || !message || message.length > messageLimit) {
    return NextResponse.json({ error: `Enter a message of 1–${messageLimit} characters.` }, { status: 400 });
  }

  const rateLimit = checkRateLimit(`class-chat:${session.profile.id}:${classId}`, 20, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json({ error: "Please wait before sending another message." }, { status: 429 });
  }

  const access = await authorizeClassroom(session.profile, classId);
  if (!access.authorized) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const { data: inserted, error } = await access.supabase
    .from("class_messages")
    .insert({
      class_id: classId,
      profile_id: session.profile.id,
      body: message,
    })
    .select("id,body,created_at")
    .single();
  if (error || !inserted) {
    return NextResponse.json({ error: "Your message could not be saved." }, { status: 503 });
  }

  return NextResponse.json({
    message: {
      id: inserted.id,
      senderId: session.profile.id,
      senderName: session.profile.full_name,
      body: inserted.body,
      createdAt: inserted.created_at,
    },
  });
}
