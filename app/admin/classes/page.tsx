import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createClass, setClassStatus } from "@/app/admin/actions";

export default async function AdminClassesPage() {
  const supabase = await createSupabaseServerClient();
  const [{ data: classes, error: classesError }, { data: lecturers, error: lecturersError }] = await Promise.all([
    supabase.from("classes").select("id,title,topic,class_date,start_time,end_time,status").order("created_at",{ascending:false}),
    supabase.from("profiles").select("id,full_name").eq("role","lecturer").eq("active",true).order("full_name"),
  ]);

  return (
    <>
      <div className="dashboard-heading"><div><span>Class operations</span><h1>Classes</h1></div></div>
      {(classesError || lecturersError) && (
        <p className="login-notice" role="alert">Classes or lecturer assignments could not be loaded.</p>
      )}
      <div className="dashboard-grid management-grid">
        <section className="dashboard-panel">
          <div className="panel-heading"><h2>Scheduled and recent classes</h2></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Title</th><th>Topic</th><th>Date and time</th><th>Status</th><th>Controls</th></tr></thead>
              <tbody>
                {classes?.length ? classes.map((item) => (
                  <tr key={item.id}>
                    <td>{item.title}</td>
                    <td>{item.topic || "Class topic will be announced."}</td>
                    <td>{item.class_date ? `${item.class_date}, ${item.start_time ?? "—"} – ${item.end_time ?? "—"}` : "Not scheduled"}</td>
                    <td><span className={`status-badge status-${item.status}`}>{item.status}</span></td>
                    <td>
                      <div className="row-actions">
                        <Link className="table-action" href={`/admin/classes/${item.id}`}>Edit</Link>
                        {item.status === "scheduled" && (
                          <form action={setClassStatus}><input type="hidden" name="classId" value={item.id}/><input type="hidden" name="status" value="published"/><button type="submit">Publish</button></form>
                        )}
                        {item.status === "published" && (
                          <form action={setClassStatus}><input type="hidden" name="classId" value={item.id}/><input type="hidden" name="status" value="live"/><button type="submit">Start</button></form>
                        )}
                        {item.status === "live" && (
                          <>
                            <form action={setClassStatus}><input type="hidden" name="classId" value={item.id}/><input type="hidden" name="status" value="paused"/><button type="submit">Pause</button></form>
                            <form action={setClassStatus}><input type="hidden" name="classId" value={item.id}/><input type="hidden" name="status" value="ended"/><button type="submit">End</button></form>
                          </>
                        )}
                        {item.status === "paused" && (
                          <>
                            <form action={setClassStatus}><input type="hidden" name="classId" value={item.id}/><input type="hidden" name="status" value="live"/><button type="submit">Resume</button></form>
                            <form action={setClassStatus}><input type="hidden" name="classId" value={item.id}/><input type="hidden" name="status" value="ended"/><button type="submit">End</button></form>
                          </>
                        )}
                        {["scheduled","published"].includes(item.status) && (
                          <form action={setClassStatus}><input type="hidden" name="classId" value={item.id}/><input type="hidden" name="status" value="cancelled"/><button type="submit">Cancel</button></form>
                        )}
                      </div>
                    </td>
                  </tr>
                )) : <tr><td colSpan={5}>No classes have been created.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
        <aside className="dashboard-panel form-panel">
          <div className="panel-heading"><h2>Create class</h2></div>
          <form action={createClass} className="dashboard-form">
            <label>Class title<input name="title" required /></label>
            <label>Official topic<input name="topic" /></label>
            <label>Lecturer<select name="lecturerId" defaultValue=""><option value="">Select lecturer</option>{lecturers?.map((lecturer)=><option key={lecturer.id} value={lecturer.id}>{lecturer.full_name}</option>)}</select></label>
            <label>Class date<input name="classDate" type="date" /></label>
            <label>Start time<input name="startTime" type="time" /></label>
            <label>End time<input name="endTime" type="time" /></label>
            <label>Class announcement<textarea name="announcement" rows={3} maxLength={2000} /></label>
            <button type="submit">Create scheduled class</button>
          </form>
        </aside>
      </div>
    </>
  );
}
