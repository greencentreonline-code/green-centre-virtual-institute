import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function LecturerAttendancePage() {
  const supabase = await createSupabaseServerClient();
  const { data: rows, error } = await supabase
    .from("attendance")
    .select("id,joined_at,left_at,duration_minutes,profiles(full_name),classes(title)")
    .order("joined_at", { ascending: false })
    .limit(200);

  return (
    <>
      <div className="dashboard-heading">
        <div><span>Assigned class records</span><h1>Attendance</h1></div>
      </div>
      <section className="dashboard-panel">
        {error ? (
          <p className="login-notice" role="alert">Attendance could not be loaded for your assigned classes.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Student</th><th>Class</th><th>Joined</th><th>Left</th><th>Duration</th></tr></thead>
              <tbody>
                {rows?.length ? rows.map((row) => {
                  const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
                  const classRecord = Array.isArray(row.classes) ? row.classes[0] : row.classes;
                  return (
                    <tr key={row.id}>
                      <td>{profile?.full_name ?? "Unknown participant"}</td>
                      <td>{classRecord?.title ?? "Unknown class"}</td>
                      <td>{row.joined_at ? new Date(row.joined_at).toLocaleString("en-NG", { timeZone: "Africa/Lagos" }) : "Not recorded"}</td>
                      <td>{row.left_at ? new Date(row.left_at).toLocaleString("en-NG", { timeZone: "Africa/Lagos" }) : "Still in class"}</td>
                      <td>{row.duration_minutes} minutes</td>
                    </tr>
                  );
                }) : <tr><td colSpan={5}>No attendance records for assigned classes.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
