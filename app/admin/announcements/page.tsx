import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createAnnouncement } from "@/app/admin/actions";

export default async function AdminAnnouncementsPage() {
  const supabase = await createSupabaseServerClient();
  const { data: announcements, error } = await supabase
    .from("announcements")
    .select("id,title,body,published,show_on_homepage,created_at")
    .order("created_at",{ascending:false});

  return (
    <>
      <div className="dashboard-heading"><div><span>Institute notices</span><h1>Announcements</h1></div></div>
      {error && <p className="login-notice" role="alert">Announcements could not be loaded.</p>}
      <div className="dashboard-grid management-grid">
        <section className="dashboard-panel">
          <div className="panel-heading"><h2>Announcement history</h2></div>
          {announcements?.length ? (
            <div className="record-list">
              {announcements.map((item) => (
                <article className="notice-record" key={item.id}>
                  <strong>{item.title}</strong>
                  <p>{item.body}</p>
                  <span>{item.published ? "Published" : "Draft"} · {item.show_on_homepage ? "Homepage" : "Not on homepage"}</span>
                </article>
              ))}
            </div>
          ) : <p className="empty-state">No announcements.</p>}
        </section>
        <aside className="dashboard-panel form-panel">
          <div className="panel-heading"><h2>Create announcement</h2></div>
          <form action={createAnnouncement} className="dashboard-form">
            <label>Title<input name="title" required /></label>
            <label>Message<textarea name="body" required rows={5} /></label>
            <label className="check-label"><input name="published" type="checkbox" value="true" /> Publish immediately</label>
            <label className="check-label"><input name="showOnHomepage" type="checkbox" value="true" /> Show on homepage</label>
            <button type="submit">Create announcement</button>
          </form>
        </aside>
      </div>
    </>
  );
}
