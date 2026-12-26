import type { HomepageContent } from "@/lib/types/homepage";
import { hasSupabaseConfig } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function getPublicHomepage(): Promise<HomepageContent> {
  const fallback: HomepageContent = {
    institute: {
      name: "Green Centre",
      subtitle: "Institute of Natural Medicine",
      theme: "Understanding the Voice of Nature",
    },
    classSession: null,
    announcement: null,
  };

  if (!hasSupabaseConfig()) return fallback;

  const supabase = await createSupabaseServerClient();
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
  const [
    liveResult,
    pausedResult,
    upcomingResult,
    endedResult,
    announcementResult,
  ] = await Promise.all([
    supabase
      .from("public_class_schedule")
      .select("id,topic,announcement,class_date,start_time,end_time,timezone,status")
      .eq("status", "live")
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("public_class_schedule")
      .select("id,topic,announcement,class_date,start_time,end_time,timezone,status")
      .eq("status", "paused")
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("public_class_schedule")
      .select("id,topic,announcement,class_date,start_time,end_time,timezone,status")
      .in("status", ["published", "scheduled"])
      .gte("class_date", today)
      .order("class_date", { ascending: true })
      .order("start_time", { ascending: true })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("public_class_schedule")
      .select("id,topic,announcement,class_date,start_time,end_time,timezone,status")
      .eq("status", "ended")
      .order("ended_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("public_homepage_announcements")
      .select("body,published_at")
      .order("published_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (liveResult.error || pausedResult.error || upcomingResult.error || endedResult.error || announcementResult.error) {
    throw new Error("Homepage information could not be loaded from the institute database.");
  }

  const activeClass = liveResult.data ?? pausedResult.data ?? upcomingResult.data ?? endedResult.data;
  let lecturerName = "Lecturer information will be announced.";
  if (activeClass) {
    const { data: lecturer, error } = await supabase
      .from("public_class_lecturers")
      .select("full_name")
      .eq("class_id", activeClass.id)
      .maybeSingle();
    if (error) throw new Error("Class lecturer information could not be loaded.");
    lecturerName = lecturer?.full_name ?? lecturerName;
  }

  return {
    ...fallback,
    classSession: activeClass
      ? {
          status: activeClass.status === "published" ? "scheduled" : activeClass.status,
          lecturerName,
          topicTitle: activeClass.topic || "Class topic will be announced.",
          topics: [activeClass.topic || "Class topic will be announced."],
          classDate: activeClass.class_date,
          startsAt: activeClass.start_time,
          endsAt: activeClass.end_time,
          timeZone: activeClass.timezone || "Africa/Lagos",
          announcement: activeClass.announcement,
        }
      : null,
    announcement: announcementResult.data?.body ?? null,
  };
}
