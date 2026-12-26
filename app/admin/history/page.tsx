import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function AdminClassHistoryPage() {
  const supabase = await createSupabaseServerClient();
  const { data: classes } = await supabase
    .from("classes")
    .select("id,title,topic,class_date,start_time,end_time,status,started_at,ended_at")
    .in("status",["ended","cancelled"])
    .order("ended_at",{ascending:false});

  return (
    <>
      <div className="dashboard-heading"><div><span>Past classes</span><h1>Class history</h1></div></div>
      <section className="dashboard-panel">
        {classes?.length ? (
          <div className="record-list">
            {classes.map((item) => (
              <article className="status-record" key={item.id}>
                <strong>{item.title}</strong>
                <span>{item.topic || "Class topic will be announced."}</span>
                <small>{item.class_date ?? "Date not recorded"} · {item.status}</small>
              </article>
            ))}
          </div>
        ) : <p className="empty-state">No class history.</p>}
      </section>
    </>
  );
}
