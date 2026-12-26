import { createSupabaseServerClient } from "@/lib/supabase/server";
import { setProfileActive } from "@/app/admin/actions";
import { LecturerRegistrationForm } from "@/components/lecturer-registration-form";

export default async function AdminLecturersPage() {
  const supabase = await createSupabaseServerClient();
  const { data: lecturers, error } = await supabase
    .from("profiles")
    .select("id,full_name,active,created_at,lecturer_profiles(employee_number)")
    .eq("role","lecturer")
    .order("created_at",{ascending:false});

  return (
    <>
      <div className="dashboard-heading"><div><span>Lecturer management</span><h1>Lecturers</h1></div></div>
      {error && <p className="login-notice" role="alert">Lecturer records could not be loaded.</p>}
      <div className="dashboard-grid management-grid">
        <section className="dashboard-panel">
          <div className="panel-heading"><h2>Registered lecturers</h2></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Name</th><th>Employee number</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>
                {lecturers?.length ? lecturers.map((lecturer) => (
                  <tr key={lecturer.id}>
                    <td>{lecturer.full_name}</td>
                    <td>{Array.isArray(lecturer.lecturer_profiles) ? lecturer.lecturer_profiles[0]?.employee_number || "—" : "—"}</td>
                    <td>{lecturer.active ? "Active" : "Inactive"}</td>
                    <td>
                      <form action={setProfileActive}>
                        <input type="hidden" name="profileId" value={lecturer.id} />
                        <input type="hidden" name="active" value={lecturer.active ? "false" : "true"} />
                        <button className="table-action" type="submit">{lecturer.active ? "Deactivate" : "Reactivate"}</button>
                      </form>
                    </td>
                  </tr>
                )) : <tr><td colSpan={4}>No registered lecturers.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
        <aside className="dashboard-panel form-panel">
          <div className="panel-heading"><h2>Register lecturer</h2></div>
          <LecturerRegistrationForm />
          <p className="form-note">Assign a class before creating the lecturer’s class-bound, expiring access code.</p>
        </aside>
      </div>
    </>
  );
}
