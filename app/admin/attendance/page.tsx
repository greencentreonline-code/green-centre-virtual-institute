import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function AdminAttendancePage() {
  const supabase = await createSupabaseServerClient();
  const { data: rows, error } = await supabase
    .from("attendance")
    .select("id,joined_at,left_at,duration_minutes,profiles(full_name),classes(title)")
    .order("joined_at",{ascending:false})
    .limit(200);

  return (
    <>
      <div className="dashboard-heading"><div><span>Participation records</span><h1>Attendance</h1></div></div>
      {error ? <p className="login-notice" role="alert">Attendance records could not be loaded.</p> : <section className="dashboard-panel">
        <div className="table-wrap">
          <table>
            <thead><tr><th>Participant</th><th>Class</th><th>Joined</th><th>Duration</th></tr></thead>
            <tbody>
              {rows?.length ? rows.map((row) => (
                <tr key={row.id}>
                  <td>{Array.isArray(row.profiles) ? row.profiles[0]?.full_name ?? "Unknown" : "Unknown"}</td>
                  <td>{Array.isArray(row.classes) ? row.classes[0]?.title ?? "Unknown" : "Unknown"}</td>
                  <td>{row.joined_at ? new Date(row.joined_at).toLocaleString("en-NG",{timeZone:"Africa/Lagos"}) : "Not recorded"}</td>
                  <td>{row.duration_minutes} minutes</td>
                </tr>
              )) : <tr><td colSpan={4}>No attendance records.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>}
    </>
  );
}
