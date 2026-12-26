import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type ClassroomProfile = {
  id: string;
  role: string;
};

type ClassroomAuthorization =
  | {
      authorized: true;
      supabase: ReturnType<typeof createSupabaseAdminClient>;
      classRecord: { id: string; status: string; lecturer_id: string | null };
    }
  | { authorized: false; error: string; status: number };

export async function authorizeClassroom(
  profile: ClassroomProfile,
  classId: string,
  options: { control?: boolean; allowConnecting?: boolean } = {},
): Promise<ClassroomAuthorization> {
  const supabase = createSupabaseAdminClient();
  const { data: classRecord, error: classError } = await supabase
    .from("classes")
    .select("id,status,lecturer_id")
    .eq("id", classId)
    .maybeSingle();

  if (classError) return { authorized: false, error: "Class access could not be verified.", status: 503 };
  if (!classRecord || classRecord.status !== "live") {
    return { authorized: false, error: "This class is not live.", status: 409 };
  }

  if (profile.role === "admin") return { authorized: true, supabase, classRecord };

  if (profile.role === "media") {
    const { data: media, error } = await supabase
      .from("media_profiles")
      .select("active")
      .eq("profile_id", profile.id)
      .maybeSingle();
    if (error) return { authorized: false, error: "Media access could not be verified.", status: 503 };
    if (media?.active) return { authorized: true, supabase, classRecord };
    return { authorized: false, error: "Media access is not authorized.", status: 403 };
  }

  if (profile.role === "lecturer") {
    if (classRecord.lecturer_id !== profile.id) {
      return { authorized: false, error: "You are not assigned to this class.", status: 403 };
    }
    return { authorized: true, supabase, classRecord };
  }

  if (options.control) {
    return { authorized: false, error: "Classroom control is restricted.", status: 403 };
  }

  if (profile.role === "student") {
    let participantQuery = supabase
      .from("class_participants")
      .select("profile_id,connection_state")
      .eq("class_id", classId)
      .eq("profile_id", profile.id)
      .is("left_at", null);
    if (!options.allowConnecting) {
      participantQuery = participantQuery.gt(
        "presence_verified_at",
        new Date(Date.now() - 30_000).toISOString(),
      );
    }
    const { data: participant, error } = await participantQuery.maybeSingle();
    if (error) return { authorized: false, error: "Student class access could not be verified.", status: 503 };
    if (
      participant &&
      (options.allowConnecting || participant.connection_state === "connected")
    ) {
      return { authorized: true, supabase, classRecord };
    }
  }

  return { authorized: false, error: "You are not a participant in this class.", status: 403 };
}
