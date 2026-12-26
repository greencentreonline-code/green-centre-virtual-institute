import Link from "next/link";
import { AdminConnectedParticipants } from "@/components/admin-connected-participants";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function AdminOverviewPage() {
  const supabase = await createSupabaseServerClient();
  const [
    totalStudents,
    activeStudents,
    totalLecturers,
    activeLecturers,
    completedClasses,
    upcomingClasses,
    activeClass,
    announcements,
    recentAttendance,
    recentActivity,
  ] = await Promise.all([
    supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "student"),
    supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "student").eq("active", true),
    supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "lecturer"),
    supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "lecturer").eq("active", true),
    supabase.from("classes").select("id", { count: "exact", head: true }).eq("status", "ended"),
    supabase.from("classes").select("id,title,class_date,start_time", { count: "exact" }).in("status", ["scheduled", "published"]).order("class_date", { ascending: true }).limit(5),
    supabase.from("classes").select("id,title,topic,status").in("status", ["live", "paused"]).order("status").limit(1).maybeSingle(),
    supabase.from("announcements").select("id,title,published_at").order("created_at", { ascending: false }).limit(5),
    supabase.from("attendance").select("id,joined_at,duration_minutes,profiles(full_name),classes(title)").order("joined_at", { ascending: false }).limit(5),
    supabase.from("activity_logs").select("id,action,created_at").order("created_at", { ascending: false }).limit(5),
  ]);

  const queryErrors = [
    totalStudents.error,
    activeStudents.error,
    totalLecturers.error,
    activeLecturers.error,
    completedClasses.error,
    upcomingClasses.error,
    activeClass.error,
    announcements.error,
    recentAttendance.error,
    recentActivity.error,
  ];
  if (queryErrors.some(Boolean)) {
    return (
      <>
        <div className="dashboard-heading">
          <div><span>Institute overview</span><h1>Administration</h1></div>
        </div>
        <p className="login-notice" role="alert">
          The administrator overview could not load its database records. Verify the
          Supabase connection, schema migrations, and administrator permissions.
        </p>
      </>
    );
  }

  const cards = [
    ["Total students", totalStudents.count ?? 0],
    ["Active students", activeStudents.count ?? 0],
    ["Total lecturers", totalLecturers.count ?? 0],
    ["Active lecturers", activeLecturers.count ?? 0],
    ["Classes conducted", completedClasses.count ?? 0],
    ["Upcoming classes", upcomingClasses.count ?? 0],
  ];

  return (
    <>
      <div className="dashboard-heading">
        <div>
          <span>Institute overview</span>
          <h1>Administration</h1>
        </div>
      </div>
      <div className="metric-grid">
        {cards.map(([label, value]) => (
          <article className="metric-card" key={String(label)}>
            <span>{label}</span>
            <strong>{String(value)}</strong>
          </article>
        ))}
        <AdminConnectedParticipants />
      </div>
      <div className="dashboard-grid">
        <section className="dashboard-panel">
          <div className="panel-heading"><h2>Current class</h2></div>
          {activeClass.data ? (
            <div className="status-record">
              <strong>{activeClass.data.title}</strong>
              <span>{activeClass.data.topic || "Class topic will be announced."}</span>
              <span>Status: {activeClass.data.status}</span>
              {activeClass.data.status === "live" && (
                <Link className="announcement-action" href={`/classroom/${activeClass.data.id}`}>
                  Join or monitor class
                </Link>
              )}
            </div>
          ) : <p className="empty-state">No class is currently live or paused.</p>}
        </section>

        <section className="dashboard-panel">
          <div className="panel-heading"><h2>Upcoming classes</h2></div>
          {upcomingClasses.data?.length ? (
            <div className="record-list">
              {upcomingClasses.data.map((item) => (
                <div className="status-record" key={item.id}>
                  <strong>{item.title}</strong>
                  <span>{item.class_date ?? "Date not set"} · {item.start_time ?? "Time not set"}</span>
                </div>
              ))}
            </div>
          ) : <p className="empty-state">No upcoming classes are scheduled.</p>}
        </section>

        <section className="dashboard-panel">
          <div className="panel-heading"><h2>Recent attendance</h2></div>
          {recentAttendance.data?.length ? (
            <div className="record-list">
              {recentAttendance.data.map((item) => {
                const profile = Array.isArray(item.profiles) ? item.profiles[0] : item.profiles;
                const classRecord = Array.isArray(item.classes) ? item.classes[0] : item.classes;
                return (
                  <div className="status-record" key={item.id}>
                    <strong>{profile?.full_name ?? "Unknown participant"}</strong>
                    <span>{classRecord?.title ?? "Unknown class"}</span>
                    <small>
                      {item.joined_at
                        ? new Date(item.joined_at).toLocaleString("en-NG", { timeZone: "Africa/Lagos" })
                        : "Join time not recorded"} · {item.duration_minutes} minutes
                    </small>
                  </div>
                );
              })}
            </div>
          ) : <p className="empty-state">No attendance records.</p>}
        </section>

        <section className="dashboard-panel">
          <div className="panel-heading"><h2>Recent activity</h2></div>
          {recentActivity.data?.length ? (
            <div className="record-list">
              {recentActivity.data.map((item) => (
                <div className="status-record" key={item.id}>
                  <strong>{item.action.replaceAll("_", " ")}</strong>
                  <small>{new Date(item.created_at).toLocaleString("en-NG", { timeZone: "Africa/Lagos" })}</small>
                </div>
              ))}
            </div>
          ) : <p className="empty-state">No recent activity has been recorded.</p>}
        </section>

        <section className="dashboard-panel">
          <div className="panel-heading"><h2>Recent announcements</h2></div>
          {announcements.data?.length ? (
            <div className="record-list">
              {announcements.data.map((item) => (
                <div className="status-record" key={item.id}>
                  <strong>{item.title}</strong>
                  <small>{item.published_at ? new Date(item.published_at).toLocaleDateString("en-NG") : "Draft"}</small>
                </div>
              ))}
            </div>
          ) : <p className="empty-state">No announcements.</p>}
        </section>
      </div>
    </>
  );
}
