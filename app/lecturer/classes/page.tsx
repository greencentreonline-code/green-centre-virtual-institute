import { redirect } from "next/navigation";
import { getInstitutionSession } from "@/lib/auth/get-session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function LecturerClassesPage() {
  const session = await getInstitutionSession();
  if (!session || session.profile.role !== "lecturer") redirect("/lecturer-login");
  const supabase = await createSupabaseServerClient();
  const { data: classes, error } = await supabase
    .from("classes")
    .select("id,title,topic,class_date,start_time,end_time,status,description")
    .eq("lecturer_id",session.profile.id)
    .order("class_date",{ascending:false});

  return (
    <>
      <div className="dashboard-heading"><div><span>Teaching schedule</span><h1>Assigned classes</h1></div></div>
      {error && <p className="login-notice" role="alert">Assigned classes could not be loaded.</p>}
      <section className="dashboard-panel">
        {classes?.length ? (
          <div className="record-list">{classes.map((item)=><article className="status-record" key={item.id}><strong>{item.title}</strong><span>{item.topic || "Class topic will be announced."}</span><small>{item.class_date ?? "Date not set"} · {item.start_time ?? "—"}–{item.end_time ?? "—"} · {item.status}</small>{item.description && <p>{item.description}</p>}</article>)}</div>
        ) : <p className="empty-state">No classes have been assigned.</p>}
      </section>
    </>
  );
}
