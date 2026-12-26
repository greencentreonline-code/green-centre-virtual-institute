import { LecturerAccessCodeManager } from "@/components/lecturer-access-code-manager";
import { getExpiredCodeIds } from "@/lib/auth/expired-code-ids";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function LecturerCodesPage() {
  const supabase = await createSupabaseServerClient();
  const [
    { data: lecturers, error: lecturersError },
    { data: classRows, error: classesError },
    { data: codeRows, error: codesError },
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("id,full_name")
      .eq("role", "lecturer")
      .eq("active", true)
      .order("full_name"),
    supabase
      .from("classes")
      .select("id,title,lecturer_id,status")
      .in("status", ["scheduled", "published", "live", "paused"])
      .not("lecturer_id", "is", null)
      .order("class_date", { ascending: true }),
    supabase
      .from("access_codes")
      .select("id,profile_id,class_id,active,expires_at,created_at,use_count")
      .eq("code_type", "lecturer")
      .not("class_id", "is", null)
      .order("created_at", { ascending: false }),
  ]);

  const profileIds = [...new Set([
    ...(classRows ?? []).flatMap((item) => item.lecturer_id ? [item.lecturer_id] : []),
    ...(codeRows ?? []).map((item) => item.profile_id),
  ])];
  const classIds = [...new Set((codeRows ?? []).map((item) => item.class_id).filter(Boolean))];
  const [
    { data: profiles, error: profilesError },
    { data: codeClasses, error: codeClassesError },
  ] = await Promise.all([
    profileIds.length
      ? supabase.from("profiles").select("id,full_name").in("id", profileIds)
      : Promise.resolve({ data: [], error: null }),
    classIds.length
      ? supabase.from("classes").select("id,title").in("id", classIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const loadError = lecturersError || classesError || codesError || profilesError || codeClassesError
    ? "Lecturer codes could not be loaded. Apply the class-operations migration and verify database access."
    : null;
  const profileNames = new Map((profiles ?? []).map((profile) => [profile.id, profile.full_name]));
  const classTitles = new Map((codeClasses ?? []).map((classItem) => [classItem.id, classItem.title]));
  const classes = (classRows ?? []).flatMap((item) => item.lecturer_id
    ? [{
        id: item.id,
        title: item.title,
        lecturerId: item.lecturer_id,
        lecturerName: profileNames.get(item.lecturer_id) ?? "Unknown lecturer",
      }]
    : []);
  const codes = (codeRows ?? []).flatMap((item) => item.class_id
    ? [{
        id: item.id,
        profile_id: item.profile_id,
        class_id: item.class_id,
        active: item.active,
        expires_at: item.expires_at,
        created_at: item.created_at,
        use_count: item.use_count,
        lecturer_name: profileNames.get(item.profile_id) ?? "Unknown lecturer",
        class_title: classTitles.get(item.class_id) ?? "Unknown class",
      }]
    : []);

  return (
    <>
      <div className="dashboard-heading">
        <div><span>Lecturer credentials</span><h1>Lecturer access codes</h1></div>
      </div>
      <LecturerAccessCodeManager
        lecturers={(lecturers ?? []).map((lecturer) => ({ id: lecturer.id, name: lecturer.full_name }))}
        classes={classes}
        codes={codes}
        expiredCodeIds={getExpiredCodeIds(codes)}
        loadError={loadError}
      />
    </>
  );
}
