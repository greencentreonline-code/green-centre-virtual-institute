import { ClassAccessCodeManager } from "@/components/class-access-code-manager";
import { getExpiredCodeIds } from "@/lib/auth/expired-code-ids";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function StudentCodesPage() {
  const supabase = await createSupabaseServerClient();
  const [{ data: classes, error: classesError }, { data: codeRows, error: codesError }] =
    await Promise.all([
      supabase
        .from("classes")
        .select("id,title,status")
        .in("status", ["scheduled", "published", "live"])
        .order("class_date", { ascending: true }),
      supabase
        .from("class_access_codes")
        .select("id,class_id,active,expires_at,use_count,created_at,classes(title)")
        .order("created_at", { ascending: false }),
    ]);

  const loadError = classesError || codesError
    ? "Class access codes could not be loaded. Confirm the latest Supabase migration has been applied."
    : null;
  const codes = (codeRows ?? []).map((row) => ({
    id: row.id,
    class_id: row.class_id,
    active: row.active,
    expires_at: row.expires_at,
    use_count: row.use_count,
    created_at: row.created_at,
    class_title: Array.isArray(row.classes) ? row.classes[0]?.title ?? "Unknown class" : "Unknown class",
  }));
  const expiredCodeIds = getExpiredCodeIds(codes);

  return (
    <>
      <div className="dashboard-heading">
        <div>
          <span>Student credentials</span>
          <h1>Student access management</h1>
        </div>
      </div>
      <ClassAccessCodeManager
        classes={(classes ?? []).map(({ id, title }) => ({ id, title }))}
        codes={codes}
        expiredCodeIds={expiredCodeIds}
        loadError={loadError}
      />
    </>
  );
}
