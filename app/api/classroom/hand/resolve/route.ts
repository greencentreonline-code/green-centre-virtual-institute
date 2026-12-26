import { NextResponse } from "next/server";
import { getInstitutionSession } from "@/lib/auth/get-session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const session = await getInstitutionSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!["admin", "media"].includes(session.profile.role)) {
    return NextResponse.json({ error: "Hand requests are restricted." }, { status: 403 });
  }
  const body = await request.json();
  const classId = String(body.classId ?? "");
  const profileId = String(body.profileId ?? "");
  const status = body.status === "approved" ? "approved" : "rejected";
  if (!classId || !profileId) return NextResponse.json({ error: "Invalid request." }, { status: 400 });

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("raised_hands")
    .update({
      status,
      resolved_at: new Date().toISOString(),
      resolved_by: session.profile.id,
    })
    .eq("class_id", classId)
    .eq("profile_id", profileId);
  if (error) return NextResponse.json({ error: "Request could not be resolved." }, { status: 500 });

  await supabase.from("room_events").insert({
    class_id: classId,
    actor_id: session.profile.id,
    target_profile_id: profileId,
    event_type: status === "approved" ? "hand_approved" : "hand_rejected",
  });
  return NextResponse.json({ success: true });
}
