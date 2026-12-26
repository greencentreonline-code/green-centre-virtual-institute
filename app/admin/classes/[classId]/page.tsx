import Link from "next/link";
import { notFound } from "next/navigation";
import { updateClassInformation } from "@/app/admin/actions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function EditClassPage({
  params,
}: {
  params: Promise<{ classId: string }>;
}) {
  const { classId } = await params;
  const supabase = await createSupabaseServerClient();
  const [{ data: classItem, error: classError }, { data: lecturers, error: lecturersError }] =
    await Promise.all([
      supabase
        .from("classes")
        .select("id,title,topic,announcement,lecturer_id,class_date,start_time,end_time,status")
        .eq("id", classId)
        .maybeSingle(),
      supabase
        .from("profiles")
        .select("id,full_name")
        .eq("role", "lecturer")
        .eq("active", true)
        .order("full_name"),
    ]);

  if (classError || lecturersError) {
    return <p className="login-notice" role="alert">Class information could not be loaded.</p>;
  }
  if (!classItem) notFound();

  return (
    <>
      <div className="dashboard-heading">
        <div><span>Class management · {classItem.status}</span><h1>Edit class information</h1></div>
        <Link className="table-action" href="/admin/classes">Back to classes</Link>
      </div>
      <section className="dashboard-panel form-panel">
        <form action={updateClassInformation} className="dashboard-form">
          <input type="hidden" name="classId" value={classItem.id} />
          <label>Class title<input name="title" defaultValue={classItem.title} required maxLength={160} /></label>
          <label>Current topic<input name="topic" defaultValue={classItem.topic ?? ""} maxLength={300} /></label>
          <label>Assigned lecturer
            <select name="lecturerId" defaultValue={classItem.lecturer_id ?? ""}>
              <option value="">No lecturer assigned</option>
              {lecturers?.map((lecturer) => (
                <option key={lecturer.id} value={lecturer.id}>{lecturer.full_name}</option>
              ))}
            </select>
          </label>
          <label>Class date<input name="classDate" type="date" defaultValue={classItem.class_date ?? ""} /></label>
          <label>Start time<input name="startTime" type="time" defaultValue={classItem.start_time?.slice(0, 5) ?? ""} /></label>
          <label>End time<input name="endTime" type="time" defaultValue={classItem.end_time?.slice(0, 5) ?? ""} /></label>
          <label>Homepage announcement<textarea name="announcement" rows={4} maxLength={2000} defaultValue={classItem.announcement ?? ""} /></label>
          <button type="submit">Save class information</button>
        </form>
      </section>
    </>
  );
}
