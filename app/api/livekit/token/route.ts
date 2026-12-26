import { AccessToken } from "livekit-server-sdk";
import { NextResponse } from "next/server";
import { getInstitutionSession } from "@/lib/auth/get-session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const session = await getInstitutionSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!["admin", "lecturer", "student", "media"].includes(session.profile.role)) {
    return NextResponse.json({ error: "This account cannot enter the classroom." }, { status: 403 });
  }

  let body: { classId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Classroom request is invalid." }, { status: 400 });
  }
  const classId = typeof body.classId === "string" ? body.classId : "";
  if (!uuidPattern.test(classId)) {
    return NextResponse.json({ error: "A valid class is required." }, { status: 400 });
  }

  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  const livekitUrl = process.env.LIVEKIT_URL;
  if (!apiKey || !apiSecret || !livekitUrl) {
    return NextResponse.json({ error: "LiveKit is not configured." }, { status: 503 });
  }

  try {
    const adminClient = createSupabaseAdminClient();
    const { data: liveClass, error: classError } = await adminClient
      .from("classes")
      .select("id,status,lecturer_id")
      .eq("id", classId)
      .eq("status", "live")
      .maybeSingle();

    if (classError) {
      return NextResponse.json({ error: "Class status could not be verified." }, { status: 503 });
    }
    if (!liveClass) return NextResponse.json({ error: "This class is not live." }, { status: 409 });

    if (session.profile.role === "lecturer" && liveClass.lecturer_id !== session.profile.id) {
      return NextResponse.json({ error: "You are not assigned to this class." }, { status: 403 });
    }

    if (session.profile.role === "media") {
      const { data: media, error } = await adminClient
        .from("media_profiles")
        .select("active")
        .eq("profile_id", session.profile.id)
        .maybeSingle();
      if (error || !media?.active) {
        return NextResponse.json({ error: "Media access is not authorized." }, { status: 403 });
      }
    }

    if (session.profile.role === "student") {
      const { data: ticket, error: ticketError } = await adminClient
        .from("class_join_tickets")
        .select("expires_at,class_access_code_id,access_code_id")
        .eq("profile_id", session.profile.id)
        .eq("class_id", classId)
        .maybeSingle();
      if (ticketError) {
        return NextResponse.json({ error: "Student class access could not be checked." }, { status: 503 });
      }
      if (!ticket || new Date(ticket.expires_at).getTime() <= Date.now()) {
        return NextResponse.json({ error: "A valid class access code is required." }, { status: 403 });
      }

      if (ticket.class_access_code_id) {
        const { data: code, error } = await adminClient
          .from("class_access_codes")
          .select("active,expires_at,class_id")
          .eq("id", ticket.class_access_code_id)
          .maybeSingle();
        if (
          error ||
          !code ||
          code.class_id !== classId ||
          !code.active ||
          (code.expires_at && new Date(code.expires_at).getTime() <= Date.now())
        ) {
          return NextResponse.json({ error: "The class access code is inactive or expired." }, { status: 403 });
        }
      } else if (ticket.access_code_id) {
        const { data: code, error } = await adminClient
          .from("access_codes")
          .select("active,expires_at,code_type,profile_id")
          .eq("id", ticket.access_code_id)
          .maybeSingle();
        if (
          error ||
          !code ||
          code.profile_id !== session.profile.id ||
          code.code_type !== "student" ||
          !code.active ||
          (code.expires_at && new Date(code.expires_at).getTime() <= Date.now())
        ) {
          return NextResponse.json({ error: "The student access code is inactive or expired." }, { status: 403 });
        }
      } else {
        return NextResponse.json({ error: "A valid class access code is required." }, { status: 403 });
      }
    }

    const roomName = `green-centre-class-${classId}`;
    const canPublish = ["admin", "lecturer", "student"].includes(session.profile.role);
    const token = new AccessToken(apiKey, apiSecret, {
      identity: session.profile.id,
      name: session.profile.full_name,
      metadata: JSON.stringify({ role: session.profile.role }),
    });
    token.addGrant({
      room: roomName,
      roomJoin: true,
      canPublish,
      canPublishData: true,
    });

    if (session.profile.role === "lecturer" || session.profile.role === "student") {
      const { error: participantError } = await adminClient
        .from("class_participants")
        .upsert({
          class_id: classId,
          profile_id: session.profile.id,
          role: session.profile.role,
          joined_at: null,
          left_at: null,
          connection_state: "connecting",
        }, { onConflict: "class_id,profile_id" });
      if (participantError) {
        return NextResponse.json({ error: "Class attendance could not be started." }, { status: 503 });
      }
    }

    const { error: recordError } = await adminClient.from("class_records").upsert(
      { class_id: classId, livekit_room_name: roomName },
      { onConflict: "class_id" },
    );
    if (recordError) {
      return NextResponse.json({ error: "Classroom information could not be recorded." }, { status: 503 });
    }

    return NextResponse.json({ token: await token.toJwt(), url: livekitUrl, roomName });
  } catch {
    return NextResponse.json({ error: "The classroom service is unavailable." }, { status: 503 });
  }
}
