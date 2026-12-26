import { redirect } from "next/navigation";
import { getInstitutionSession } from "@/lib/auth/get-session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import Link from "next/link";

export default async function StudentDashboardPage() {
  const session = await getInstitutionSession();
  if (!session || session.profile.role !== "student") redirect("/student-login");
  const supabase = await createSupabaseServerClient();
  const [{ data: classes, error: classesError }, { data: announcements, error: announcementsError }, { data: attendance, error: attendanceError }] = await Promise.all([
    supabase.from("public_class_schedule").select("id,title,topic,class_date,start_time,end_time,status").in("status",["published","live","scheduled"]).order("class_date",{ascending:true}),
    supabase.from("announcements").select("id,title,body,published_at").eq("published",true).eq("show_in_dashboards",true).order("published_at",{ascending:false}).limit(5),
    supabase.from("attendance").select("id").eq("profile_id",session.profile.id),
  ]);

  return (
    <>
      <div className="dashboard-heading"><div><span>Student workspace</span><h1>My learning</h1></div></div>
      {(classesError || announcementsError || attendanceError) && (
        <p className="login-notice" role="alert">Some student dashboard records could not be loaded.</p>
      )}
      <div className="metric-grid">
        <article className="metric-card"><span>Available classes</span><strong>{classes?.length ?? 0}</strong></article>
        <article className="metric-card"><span>Attendance records</span><strong>{attendance?.length ?? 0}</strong></article>
      </div>
      <div className="dashboard-grid">
        <section className="dashboard-panel">
          <div className="panel-heading"><h2>Upcoming and available classes</h2></div>
          {classes?.length ? <div className="record-list">{classes.map((item)=><div className="status-record" key={item.id}><strong>{item.title}</strong><span>{item.topic || "Class topic will be announced."}</span><small>{item.class_date ? `${item.class_date}, ${item.start_time ?? "—"} – ${item.end_time ?? "—"}` : "Schedule not set"} · {item.status}</small>{item.status === "live" && <Link className="announcement-action" href={`/classroom/${item.id}`}>Join live class</Link>}</div>)}</div> : <p className="empty-state">No classes are currently available.</p>}
        </section>
        <section className="dashboard-panel">
          <div className="panel-heading"><h2>Announcements</h2></div>
          {announcements?.length ? <div className="record-list">{announcements.map((item)=><article className="notice-record" key={item.id}><strong>{item.title}</strong><p>{item.body}</p></article>)}</div> : <p className="empty-state">No announcements.</p>}
        </section>
      </div>
    </>
  );
}
