import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PresentationDeleteButton } from "@/components/presentation-delete-button";

export default async function AdminMaterialsPage() {
  const supabase = await createSupabaseServerClient();
  const [{ data: materials, error: materialsError }, { data: classes, error: classesError }, { data: presentations, error: presentationsError }] = await Promise.all([
    supabase.from("learning_materials").select("id,title,file_name,published,created_at").order("created_at",{ascending:false}),
    supabase.from("classes").select("id,title").order("class_date",{ascending:false}),
    supabase.from("presentations").select("id,title,file_name,mime_type,classes(title)").order("created_at",{ascending:false}),
  ]);

  return (
    <>
      <div className="dashboard-heading"><div><span>Document management</span><h1>Learning materials</h1></div></div>
      {materialsError || classesError || presentationsError ? (
        <p className="login-notice" role="alert">Learning materials could not be loaded. Confirm the latest Supabase migrations are applied.</p>
      ) : <div className="dashboard-grid management-grid">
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
          ) : <p className="empty-state">No class presentations uploaded.</p>}
          <div className="panel-heading"><h2>Uploaded materials</h2></div>
          {materials?.length ? <div className="record-list">{materials.map((item)=><article className="status-record" key={item.id}><strong>{item.title}</strong><span>{item.file_name}</span><small>{item.published ? "Published" : "Unpublished"}</small><a className="table-action" href={`/api/materials/${item.id}/download`}>Download</a></article>)}</div> : <p className="empty-state">No learning materials uploaded.</p>}
        </section>
        <aside className="dashboard-panel form-panel">
          <div className="panel-heading"><h2>Upload document</h2></div>
          <form action="/api/admin/materials/upload" method="post" encType="multipart/form-data" className="dashboard-form">
            <label>Title<input name="title" required /></label>
            <label>Class<select name="classId" defaultValue=""><option value="">General material</option>{classes?.map((item)=><option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
            <label>Document<input name="file" type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt" required /></label>
            <label className="check-label"><input name="published" type="checkbox" value="true" /> Publish for authorized users</label>
            <button type="submit">Upload securely</button>
            <p className="empty-state">Class PDFs render in the live classroom. Office documents need a PDF export for synchronized slides.</p>
          </form>
        </aside>
      </div>}
    </>
  );
}
