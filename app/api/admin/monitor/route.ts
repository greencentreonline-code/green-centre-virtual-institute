import { NextResponse } from "next/server";
import { RoomServiceClient, TrackSource } from "livekit-server-sdk";
import { getInstitutionSession } from "@/lib/auth/get-session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  const session = await getInstitutionSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (session.profile.role !== "admin") {
    return NextResponse.json({ error: "Administrator access is required." }, { status: 403 });
  }

  const supabase = createSupabaseAdminClient();
  const { data: liveClass, error: classError } = await supabase
    .from("classes")
    .select("id,title,topic,started_at")
    .eq("status", "live")
    .limit(1)
    .maybeSingle();
  if (classError) return NextResponse.json({ error: "Live class could not be loaded." }, { status: 503 });
  if (!liveClass) {
    return NextResponse.json({
      liveClass: null,
      currentPresentationPage: null,
      participants: [],
      livekitStatus: "idle",
    });
  }

  const [{ data: records, error: participantsError }, { data: presentation, error: presentationError }] =
    await Promise.all([
      supabase
        .from("class_participants")
        .select("profile_id,role,joined_at,connection_state")
        .eq("class_id", liveClass.id)
        .is("left_at", null),
      supabase
        .from("presentation_states")
        .select("current_page")
        .eq("class_id", liveClass.id)
        .maybeSingle(),
    ]);
  if (participantsError || presentationError) {
    return NextResponse.json({ error: "Class participants could not be loaded." }, { status: 503 });
  }

  const profileIds = [...new Set((records ?? []).map((record) => record.profile_id))];
  const { data: profiles, error: profilesError } = profileIds.length
    ? await supabase.from("profiles").select("id,full_name").in("id", profileIds)
    : { data: [], error: null };
  if (profilesError) {
    return NextResponse.json({ error: "Participant names could not be loaded." }, { status: 503 });
  }
  const names = new Map((profiles ?? []).map((profile) => [profile.id, profile.full_name]));
  const participants = new Map<string, {
    id: string;
    name: string;
    role: string;
    joinedAt: string | null;
    connected: boolean;
    microphone: boolean;
    camera: boolean;
  }>();

  for (const record of records ?? []) {
    participants.set(record.profile_id, {
      id: record.profile_id,
      name: names.get(record.profile_id) ?? "Class participant",
      role: record.role,
      joinedAt: record.joined_at,
      connected: record.connection_state === "connected",
      microphone: false,
      camera: false,
    });
  }

  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  const livekitUrl = process.env.LIVEKIT_URL;
  if (!apiKey || !apiSecret || !livekitUrl) {
    return NextResponse.json({
      liveClass,
      currentPresentationPage: presentation?.current_page ?? null,
      participants: [...participants.values()],
      livekitStatus: "not_configured",
    });
  }

  try {
    const roomService = new RoomServiceClient(
      livekitUrl.replace("wss://", "https://").replace("ws://", "http://"),
      apiKey,
      apiSecret,
    );
    const livekitParticipants = await roomService.listParticipants(`green-centre-class-${liveClass.id}`);
    for (const participant of livekitParticipants) {
      const current = participants.get(participant.identity);
      const mediaRole = (() => {
        try {
          return JSON.parse(participant.metadata || "{}").role as string | undefined;
        } catch {
          return undefined;
        }
      })();
      const tracks = participant.tracks ?? [];
      participants.set(participant.identity, {
        id: participant.identity,
        name: participant.name || current?.name || "Class participant",
        role: current?.role ?? mediaRole ?? "participant",
        joinedAt: current?.joinedAt ?? null,
        connected: true,
        microphone: tracks.some((track) => track.source === TrackSource.MICROPHONE && !track.muted),
        camera: tracks.some((track) => track.source === TrackSource.CAMERA && !track.muted),
      });
    }

    return NextResponse.json({
      liveClass,
      currentPresentationPage: presentation?.current_page ?? null,
      participants: [...participants.values()],
      livekitStatus: "connected",
    });
  } catch {
    return NextResponse.json({
      liveClass,
      currentPresentationPage: presentation?.current_page ?? null,
      participants: [...participants.values()],
      livekitStatus: "unavailable",
      serviceMessage: "LiveKit could not be reached; connection and device states may be out of date.",
    });
  }
}
