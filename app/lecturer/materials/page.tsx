import { redirect } from "next/navigation";
import { PresentationDeleteButton } from "@/components/presentation-delete-button";
import { getInstitutionSession } from "@/lib/auth/get-session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function LecturerMaterialsPage() {
  const session = await getInstitutionSession();
  if (!session || session.profile.role !== "lecturer") redirect("/lecturer-login");
  const supabase = await createSupabaseServerClient();
  const [
    { data: materials, error: materialsError },
    { data: classes, error: classesError },
    { data: presentations, error: presentationsError },
  ] =
    await Promise.all([
      supabase
        .from("learning_materials")
        .select("id,title,file_name,published,created_at")
        .eq("published", true)
        .order("created_at", { ascending: false }),
      supabase
        .from("classes")
        .select("id,title,status")
        .eq("lecturer_id", session.profile.id)
        .in("status", ["scheduled", "published", "live"])
        .order("class_date", { ascending: true }),
      supabase
        .from("presentations")
        .select("id,title,file_name,mime_type,class_id,classes(title)")
        .order("created_at", { ascending: false }),
    ]);

  return (
    <>
      <div className="dashboard-heading"><div><span>Teaching resources</span><h1>Learning materials</h1></div></div>
      {materialsError || classesError || presentationsError ? (
        <p className="login-notice" role="alert">Teaching materials or assigned classes could not be loaded.</p>
      ) : (
        <div className="dashboard-grid management-grid">
          <section className="dashboard-panel">
            <div className="panel-heading"><h2>Class presentations</h2></div>
            {presentations?.length ? (
              <div className="record-list">
                {presentations.map((item) => (
                  <article className="status-record" key={item.id}>
                    <strong>{item.title}</strong>
                    <span>{Array.isArray(item.classes) ? item.classes[0]?.title ?? "Class presentation" : "Class presentation"} · {item.file_name}</span>
                    <small>{item.mime_type === "application/pdf" ? "PDF slide rendering available" : "Upload a PDF export to present this file"}</small>
                    <PresentationDeleteButton presentationId={item.id} title={item.title} />
                  </article>
                ))}
              </div>
            ) : <p className="empty-state">No class presentations have been uploaded.</p>}
            <div className="panel-heading"><h2>Published learning materials</h2></div>
            {materials?.length ? (
              <div className="record-list">
                {                materials.map((item) => <article className="status-record" key={item.id}><strong>{item.title}</strong><span>{item.file_name}</span><a className="table-action" href={`/api/materials/${item.id}/download`}>Download</a></article>)}
              </div>
            ) : <p className="empty-state">No learning materials have been published.</p>}
          </section>
          <aside className="dashboard-panel form-panel">
            <div className="panel-heading"><h2>Upload class presentation</h2></div>
            <p className="empty-state">PDF files render directly in the classroom. Office documents need a PDF export to display as synchronized slides.</p>
            <form action="/api/classroom/presentation/upload" method="post" encType="multipart/form-data" className="dashboard-form">
              <input type="hidden" name="returnTo" value="/lecturer/materials" />
              <label>Presentation title<input name="title" required /></label>
              <label>Assigned class
                <select name="classId" defaultValue="" required>
                  <option value="" disabled>Select a class</option>
                  {classes?.map((item) => <option key={item.id} value={item.id}>{item.title} ({item.status})</option>)}
                </select>
              </label>
              <label>Document<input name="file" type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.txt" required /></label>
              <label className="check-label"><input name="published" type="checkbox" value="true" /> Publish to class now</label>
              <button type="submit" disabled={!classes?.length}>Upload presentation</button>
            </form>
          </aside>
        </div>
      )}
    </>
  );
}
