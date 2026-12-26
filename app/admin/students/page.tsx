import { createSupabaseServerClient } from "@/lib/supabase/server";
import { registerStudent, setProfileActive } from "@/app/admin/actions";
import { GeneratedCodeForm } from "@/components/generated-code-form";

export default async function AdminStudentsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const supabase = await createSupabaseServerClient();
  let query = supabase.from("profiles").select("id,full_name,active,created_at,student_profiles(registration_number)").eq("role","student").order("created_at",{ascending:false});
  if (q) query = query.ilike("full_name",`%${q}%`);
  const { data: students, error } = await query;

  return (
    <>
      <div className="dashboard-heading"><div><span>Student management</span><h1>Students</h1></div></div>
      {error && <p className="login-notice" role="alert">Student records could not be loaded.</p>}
      <div className="dashboard-grid management-grid">
        <section className="dashboard-panel">
          <div className="panel-heading"><h2>Registered students</h2></div>
          <form className="search-form" method="get">
            <input name="q" defaultValue={q ?? ""} placeholder="Search by name" aria-label="Search students" />
            <button type="submit">Search</button>
          </form>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Name</th><th>Registration</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>
                {students?.length ? students.map((student) => (
                  <tr key={student.id}>
                    <td>{student.full_name}</td>
                    <td>{Array.isArray(student.student_profiles) ? student.student_profiles[0]?.registration_number || "—" : "—"}</td>
                    <td>{student.active ? "Active" : "Inactive"}</td>
                    <td>
                      <form action={setProfileActive}>
                        <input type="hidden" name="profileId" value={student.id} />
                        <input type="hidden" name="active" value={student.active ? "false" : "true"} />
                        <button className="table-action" type="submit">{student.active ? "Deactivate" : "Reactivate"}</button>
                      </form>
                    </td>
                  </tr>
                )) : <tr><td colSpan={4}>No registered students.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
        <aside className="dashboard-panel form-panel">
          <div className="panel-heading"><h2>Register student</h2></div>
          <GeneratedCodeForm action={registerStudent} kind="student" />
          <p className="form-note">The generated six-digit code is shown once after registration.</p>
        </aside>
      </div>
    </>
  );
}
