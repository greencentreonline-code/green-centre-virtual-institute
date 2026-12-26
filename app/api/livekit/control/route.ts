import { NextResponse } from "next/server";
import { RoomServiceClient } from "livekit-server-sdk";
import { getInstitutionSession } from "@/lib/auth/get-session";
import { authorizeClassroom } from "@/lib/classroom/authorize";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const session = await getInstitutionSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  const livekitUrl = process.env.LIVEKIT_URL;
  if (!apiKey || !apiSecret || !livekitUrl) {
    return NextResponse.json({ error: "LiveKit is not configured." }, { status: 503 });
  }

  let body: { classId?: unknown; participantIdentity?: unknown; action?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Classroom control request is invalid." }, { status: 400 });
  }
  const classId = typeof body.classId === "string" ? body.classId : "";
  const participantIdentity = typeof body.participantIdentity === "string" ? body.participantIdentity : "";
  if (
    !uuidPattern.test(classId) ||
    !uuidPattern.test(participantIdentity) ||
    body.action !== "remove" ||
    participantIdentity === session.profile.id
  ) {
    return NextResponse.json({ error: "Invalid participant removal request." }, { status: 400 });
  }

  const access = await authorizeClassroom(session.profile, classId, { control: true });
  if (!access.authorized) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const { data: target, error: targetError } = await access.supabase
    .from("class_participants")
    .select("role")
    .eq("class_id", classId)
    .eq("profile_id", participantIdentity)
    .is("left_at", null)
    .maybeSingle();
  if (targetError) return NextResponse.json({ error: "Participant access could not be verified." }, { status: 503 });
  if (!target || target.role !== "student") {
    return NextResponse.json({ error: "Only an active student can be removed from this room." }, { status: 403 });
  }

  const roomName = `green-centre-class-${classId}`;
  const roomService = new RoomServiceClient(livekitUrl.replace("wss://","https://").replace("ws://","http://"), apiKey, apiSecret);

  try {
    await roomService.removeParticipant(roomName, participantIdentity);
    const leftAt = new Date();
    const { error: closeError } = await access.supabase.rpc("close_class_participant", {
      target_class_id: classId,
      target_profile_id: participantIdentity,
      target_connection_state: "removed",
    });
    if (closeError) {
      return NextResponse.json({ error: "Student removed, but attendance could not be closed." }, { status: 503 });
    }

    const { error: eventError } = await access.supabase.from("room_events").insert({
      class_id: classId,
      actor_id: session.profile.id,
      target_profile_id: participantIdentity,
      event_type: "participant_removed",
      metadata: { left_at: leftAt.toISOString(), role: target.role },
    });
    if (eventError) {
      return NextResponse.json({ error: "Participant removed, but the event could not be recorded." }, { status: 503 });
    }
    const { error: logError } = await access.supabase.from("activity_logs").insert({
      actor_id: session.profile.id,
      action: "participant_removed",
      entity_type: "class",
      entity_id: classId,
      metadata: { target_profile_id: participantIdentity },
    });
    if (logError) {
      return NextResponse.json({ error: "Participant removed, but the audit event could not be recorded." }, { status: 503 });
    }
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "The participant could not be removed." }, { status: 503 });
  }
}
