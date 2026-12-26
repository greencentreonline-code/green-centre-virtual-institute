import { redirect } from "next/navigation";
import { getInstitutionSession } from "@/lib/auth/get-session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { LiveClassroom } from "@/components/live-classroom";

export default async function ClassroomPage({
  params,
}: {
  params: Promise<{ classId: string }>;
}) {
  const { classId } = await params;
  const session = await getInstitutionSession();
  if (!session) redirect("/");

  if (!["admin", "lecturer", "student", "media"].includes(session.profile.role)) {
    redirect("/");
  }

  const supabase = await createSupabaseServerClient();
  const { data: liveClass } = await supabase
    .from("public_class_schedule")
    .select("id,title,topic,status")
    .eq("id", classId)
    .eq("status", "live")
    .maybeSingle();

  if (!liveClass) redirect("/");

  if (session.profile.role === "lecturer") {
    const { data: assignment } = await supabase
      .from("classes")
      .select("id")
      .eq("id", classId)
      .eq("lecturer_id", session.profile.id)
      .maybeSingle();
    if (!assignment) redirect("/lecturer");
  }
  if (session.profile.role === "media") {
    const { data: mediaProfile } = await supabase
      .from("media_profiles")
      .select("active")
      .eq("profile_id", session.profile.id)
      .maybeSingle();
    if (!mediaProfile?.active) redirect("/media");
  }

  return (
    <LiveClassroom
      classId={classId}
      classTitle={liveClass.title}
      topic={liveClass.topic ?? "Class topic will be announced."}
      role={session.profile.role as "admin" | "lecturer" | "student" | "media"}
    />
  );
}
