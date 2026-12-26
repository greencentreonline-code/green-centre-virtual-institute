import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getInstitutionSession } from "@/lib/auth/get-session";
import { redirect } from "next/navigation";

export default async function MediaControlRoomPage() {
  const session = await getInstitutionSession();
  if (!session || session.profile.role !== "media") redirect("/media-login");
  const supabase = await createSupabaseServerClient();
  const { data: liveClasses } = await supabase
    .from("public_class_schedule")
    .select("id,title,topic,status,started_at")
    .eq("status","live")
    .order("started_at",{ascending:false});

  return (
    <main className="media-shell">
      <header className="media-header">
        <div>
          <span>Private Media Control Room</span>
          <strong>Clinton Ini</strong>
        </div>
        <form action="/api/auth/logout" method="post">
          <button type="submit">Logout</button>
        </form>
      </header>
      <section className="media-content">
        <h1>Active classes</h1>
        {liveClasses?.length ? (
          <div className="media-class-list">
            {liveClasses.map((item) => (
              <article key={item.id}>
                <div>
                  <strong>{item.title}</strong>
                  <span>{item.topic || "Class topic will be announced."}</span>
                </div>
                <Link href={`/classroom/${item.id}`}>Enter control room</Link>
              </article>
            ))}
          </div>
        ) : (
          <p className="empty-state">No live class is available for monitoring.</p>
        )}
      </section>
    </main>
  );
}
