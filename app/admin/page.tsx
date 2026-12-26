import { AdminConnectedParticipants } from "@/components/admin-connected-participants";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function AdminOverviewPage() {
  const supabase = await createSupabaseServerClient();
  const [
    students,
    lecturers,
    classes,
    upcoming,
    live,
    announcements,
    attendance,
  ] = await Promise.all([
    supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "student").eq("active", true),
    supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "lecturer").eq("active", true),
    supabase.from("classes").select("id", { count: "exact", head: true }).eq("status", "ended"),
    supabase.from("classes").select("id", { count: "exact", head: true }).in("status", ["scheduled", "published"]),
    supabase.from("classes").select("id,title,topic,status", { count: "exact" }).in("status", ["live", "paused"]).order("status").limit(1).maybeSingle(),
    supabase.from("announcements").select("id,title,published_at").order("created_at", { ascending: false }).limit(5),
    supabase.from("attendance").select("id", { count: "exact", head: true }),
  ]);

  const cards = [
    ["Active student accounts", students.count ?? 0],
    ["Registered lecturers", lecturers.count ?? 0],
    ["Classes conducted", classes.count ?? 0],
    ["Upcoming classes", upcoming.count ?? 0],
    ["Attendance records", attendance.count ?? 0],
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
        {cards.map(([label,value]) => (
          <article className="metric-card" key={String(label)}>
            <span>{label}</span>
            <strong>{String(value)}</strong>
          </article>
        ))}
        <AdminConnectedParticipants />
      </div>
      <div className="dashboard-grid">
        <section className="dashboard-panel">
          <div className="panel-heading"><h2>Active class</h2></div>
          {live.data ? (
            <div className="status-record">
              <strong>{live.data.title}</strong>
              <span>{live.data.topic || "Class topic will be announced."}</span>
              <span>Status: {live.data.status === "live" ? "Live" : "Paused"}</span>
            </div>
          ) : <p className="empty-state">No class is currently live.</p>}
        </section>
        <section className="dashboard-panel">
          <div className="panel-heading"><h2>Recent announcements</h2></div>
          {announcements.data?.length ? (
            <div className="record-list">
              {announcements.data.map((item) => (
                <div key={item.id}><strong>{item.title}</strong></div>
              ))}
            </div>
          ) : <p className="empty-state">No announcements.</p>}
        </section>
      </div>
    </>
  );
}
