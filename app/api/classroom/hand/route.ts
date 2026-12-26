import { NextResponse } from "next/server";
import { getInstitutionSession } from "@/lib/auth/get-session";
import { authorizeClassroom } from "@/lib/classroom/authorize";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const session = await getInstitutionSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (session.profile.role !== "student") {
    return NextResponse.json({ error: "Only students can raise hands." }, { status: 403 });
  }
  let body: { classId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Hand raise request is invalid." }, { status: 400 });
  }
  const classId = typeof body.classId === "string" ? body.classId : "";
  if (!uuidPattern.test(classId)) {
    return NextResponse.json({ error: "A valid class is required." }, { status: 400 });
  }

  const access = await authorizeClassroom(session.profile, classId);
  if (!access.authorized) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  const { error } = await access.supabase.from("raised_hands").upsert({
    class_id: classId,
    profile_id: session.profile.id,
    status: "pending",
    requested_at: new Date().toISOString(),
  }, { onConflict: "class_id,profile_id" });
  if (error) return NextResponse.json({ error: "Hand could not be raised." }, { status: 500 });
  const { error: eventError } = await access.supabase.from("room_events").insert({
    class_id: classId,
    actor_id: session.profile.id,
    event_type: "hand_raised",
  });
  if (eventError) return NextResponse.json({ error: "Hand raised, but the event could not be recorded." }, { status: 503 });
  return NextResponse.json({ success: true });
}
