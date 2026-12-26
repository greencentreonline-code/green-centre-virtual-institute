import { NextResponse } from "next/server";
import { RoomServiceClient } from "livekit-server-sdk";
import { getInstitutionSession } from "@/lib/auth/get-session";
import { authorizeClassroom } from "@/lib/classroom/authorize";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const session = await getInstitutionSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  let body: { classId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Presence request is invalid." }, { status: 400 });
  }
  const classId = typeof body.classId === "string" ? body.classId : "";
  if (!uuidPattern.test(classId)) {
    return NextResponse.json({ error: "A valid class is required." }, { status: 400 });
  }

  const access = await authorizeClassroom(session.profile, classId, { allowConnecting: true });
  if (!access.authorized) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  if (session.profile.role === "admin" || session.profile.role === "media") {
    return NextResponse.json({ success: true });
  }

  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  const livekitUrl = process.env.LIVEKIT_URL;
  if (!apiKey || !apiSecret || !livekitUrl) {
    return NextResponse.json({ error: "LiveKit presence verification is not configured." }, { status: 503 });
  }
  const roomName = `green-centre-class-${classId}`;
  let livekitParticipants;
  try {
    const roomService = new RoomServiceClient(
      livekitUrl.replace("wss://", "https://").replace("ws://", "http://"),
      apiKey,
      apiSecret,
    );
    livekitParticipants = await roomService.listParticipants(roomName);
  } catch {
    return NextResponse.json({ error: "LiveKit presence could not be verified." }, { status: 503 });
  }
  if (!livekitParticipants.some((participant) => participant.identity === session.profile.id)) {
    return NextResponse.json({ error: "Join the live classroom before recording attendance." }, { status: 409 });
  }

  const { data: recorded, error: recordError } = await access.supabase.rpc(
    "record_class_participant_presence",
    { target_class_id: classId, target_profile_id: session.profile.id },
  );
  if (recordError) {
    return NextResponse.json({ error: "Your class presence and attendance could not be recorded." }, { status: 503 });
  }
  if (!recorded) return NextResponse.json({ error: "Your class join could not be verified." }, { status: 403 });

  return NextResponse.json({ success: true });
}
