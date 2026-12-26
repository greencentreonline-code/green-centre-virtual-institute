import { LoginEntry } from "@/components/login-entry";
import { hasSupabaseConfig } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function LecturerLoginPage() {
  if (!hasSupabaseConfig()) {
    return <LoginEntry type="lecturer" lecturerClasses={[]} classMessage="Lecturer class access is not configured. Connect Supabase first." />;
  }

  const supabase = await createSupabaseServerClient();
  const { data: classes, error } = await supabase
    .from("public_class_schedule")
    .select("id,title,status")
    .in("status", ["scheduled", "published", "live", "paused"])
    .order("class_date", { ascending: true });

  return (
    <LoginEntry
      type="lecturer"
      lecturerClasses={(classes ?? []).map((item) => ({
        id: item.id,
        title: item.title,
        status: item.status,
      }))}
      classMessage={error ? "Class list could not be loaded." : null}
    />
  );
}
