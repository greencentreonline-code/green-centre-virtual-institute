import { NextResponse } from "next/server";
import { getInstitutionSession } from "@/lib/auth/get-session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const session = await getInstitutionSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  let body: { classId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Leave request is invalid." }, { status: 400 });
  }
  const classId = typeof body.classId === "string" ? body.classId : "";
  if (!uuidPattern.test(classId)) {
    return NextResponse.json({ error: "A valid class is required." }, { status: 400 });
  }
  if (!["admin", "lecturer", "student", "media"].includes(session.profile.role)) {
    return NextResponse.json({ error: "This account cannot leave the classroom." }, { status: 403 });
  }
  if (session.profile.role === "admin" || session.profile.role === "media") {
    return NextResponse.json({ success: true });
  }

  const supabase = createSupabaseAdminClient();
  const { data: participant, error: loadError } = await supabase
    .from("class_participants")
    .select("role,left_at")
    .eq("class_id", classId)
    .eq("profile_id", session.profile.id)
    .maybeSingle();
  if (loadError) {
    return NextResponse.json({ error: "Attendance could not be loaded." }, { status: 503 });
  }
  if (!participant) {
    return NextResponse.json({ error: "You are not recorded in this class." }, { status: 403 });
  }
  if (participant.left_at) return NextResponse.json({ success: true });

  const { data: closed, error: closeError } = await supabase.rpc("close_class_participant", {
    target_class_id: classId,
    target_profile_id: session.profile.id,
    target_connection_state: "left",
  });
  if (closeError) {
    return NextResponse.json({ error: "Your class participation and attendance could not be closed." }, { status: 503 });
  }
  if (!closed) return NextResponse.json({ success: true });

  const { error: eventError } = await supabase.from("room_events").insert({
    class_id: classId,
    actor_id: session.profile.id,
    event_type: "participant_left",
    metadata: { role: participant.role, left_at: new Date().toISOString() },
  });
  if (eventError) {
    return NextResponse.json({ error: "Attendance was closed, but the class exit event could not be recorded." }, { status: 503 });
  }

  return NextResponse.json({ success: true });
}
