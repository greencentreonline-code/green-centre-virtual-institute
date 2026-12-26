import { redirect } from "next/navigation";
import { getInstitutionSession } from "@/lib/auth/get-session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function StudentClassesPage() {
  const session = await getInstitutionSession();
  if (!session || session.profile.role !== "student") redirect("/student-login");
  const supabase = await createSupabaseServerClient();
  const { data: classes, error } = await supabase.from("public_class_schedule").select("id,title,topic,description,class_date,start_time,end_time,status").in("status",["published","live","scheduled","ended"]).order("class_date",{ascending:false});
  return (
    <>
      <div className="dashboard-heading"><div><span>My schedule</span><h1>Classes</h1></div></div>
      <section className="dashboard-panel">
        {error ? <p className="login-notice" role="alert">Class information could not be loaded.</p> : classes?.length ? <div className="record-list">{classes.map((item)=><article className="status-record" key={item.id}><strong>{item.title}</strong><span>{item.topic || "Class topic will be announced."}</span><small>{item.class_date ?? "Date not set"} · {item.start_time ?? "—"}–{item.end_time ?? "—"} · {item.status}</small>{item.description && <p>{item.description}</p>}</article>)}</div> : <p className="empty-state">No classes are available.</p>}
      </section>
    </>
  );
}
