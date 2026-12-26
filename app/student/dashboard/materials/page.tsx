import { redirect } from "next/navigation";
import { getInstitutionSession } from "@/lib/auth/get-session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function StudentMaterialsPage() {
  const session = await getInstitutionSession();
  if (!session || session.profile.role !== "student") redirect("/student-login");
  const supabase = await createSupabaseServerClient();
  const { data: materials, error } = await supabase.from("learning_materials").select("id,title,file_name,published,created_at").eq("published",true).order("created_at",{ascending:false});
  return (
    <>
      <div className="dashboard-heading"><div><span>Study resources</span><h1>Learning materials</h1></div></div>
      <section className="dashboard-panel">
        {error ? <p className="login-notice" role="alert">Learning materials could not be loaded.</p> : materials?.length ? <div className="record-list">{materials.map((item)=><article className="status-record" key={item.id}><strong>{item.title}</strong><span>{item.file_name}</span><a className="table-action" href={`/api/materials/${item.id}/download`}>Download</a></article>)}</div> : <p className="empty-state">No learning materials are available.</p>}
      </section>
    </>
  );
}
