import { redirect } from "next/navigation";
import { getInstitutionSession } from "@/lib/auth/get-session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import Link from "next/link";

export default async function LecturerDashboardPage() {
  const session = await getInstitutionSession();
  if (!session || session.profile.role !== "lecturer") redirect("/lecturer-login");
  const supabase = await createSupabaseServerClient();
  const [{ data: classes, error: classesError }, { data: announcements, error: announcementsError }] = await Promise.all([
    supabase.from("classes").select("id,title,topic,class_date,start_time,end_time,status").eq("lecturer_id",session.profile.id).order("class_date",{ascending:true}),
    supabase.from("announcements").select("id,title,body,published_at").eq("published",true).eq("show_in_dashboards",true).order("published_at",{ascending:false}).limit(5),
  ]);

  return (
    <>
      <div className="dashboard-heading"><div><span>Lecturer workspace</span><h1>My classes</h1></div></div>
      {(classesError || announcementsError) && <p className="login-notice" role="alert">Lecturer dashboard records could not be loaded.</p>}
      <div className="dashboard-grid">
        <section className="dashboard-panel">
          <div className="panel-heading"><h2>Assigned classes</h2></div>
          {classes?.length ? (
            <div className="record-list">{classes.map((item)=><div className="status-record" key={item.id}><strong>{item.title}</strong><span>{item.topic || "Class topic will be announced."}</span><small>{item.class_date ? `${item.class_date}, ${item.start_time ?? "—"} – ${item.end_time ?? "—"}` : "Schedule not set"} · {item.status}</small>{item.status === "live" && <Link className="announcement-action" href={`/classroom/${item.id}`}>Enter live class</Link>}</div>)}</div>
          ) : <p className="empty-state">No classes have been assigned.</p>}
        </section>
        <section className="dashboard-panel">
          <div className="panel-heading"><h2>Announcements</h2></div>
          {announcements?.length ? (
            <div className="record-list">{announcements.map((item)=><article className="notice-record" key={item.id}><strong>{item.title}</strong><p>{item.body}</p></article>)}</div>
          ) : <p className="empty-state">No announcements.</p>}
        </section>
      </div>
    </>
  );
}
