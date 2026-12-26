import { redirect } from "next/navigation";
import { getInstitutionSession } from "@/lib/auth/get-session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function StudentAttendancePage() {
  const session = await getInstitutionSession();
  if (!session || session.profile.role !== "student") redirect("/student-login");
  const supabase = await createSupabaseServerClient();
  const { data: attendance, error } = await supabase.from("attendance").select("id,joined_at,left_at,duration_minutes,class_id,classes(title)").eq("profile_id",session.profile.id).order("joined_at",{ascending:false});
  return (
    <>
      <div className="dashboard-heading"><div><span>Participation history</span><h1>Attendance</h1></div></div>
      <section className="dashboard-panel">
        {error ? <p className="login-notice" role="alert">Attendance records could not be loaded.</p> : attendance?.length ? <div className="table-wrap"><table><thead><tr><th>Class</th><th>Joined</th><th>Duration</th></tr></thead><tbody>{attendance.map((item)=><tr key={item.id}><td>{Array.isArray(item.classes)?item.classes[0]?.title:"—"}</td><td>{item.joined_at ? new Date(item.joined_at).toLocaleString("en-NG",{timeZone:"Africa/Lagos"}) : "Not recorded"}</td><td>{item.duration_minutes} minutes</td></tr>)}</tbody></table></div> : <p className="empty-state">No attendance records.</p>}
      </section>
    </>
  );
}
