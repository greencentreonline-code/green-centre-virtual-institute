import { createSupabaseServerClient } from "@/lib/supabase/server";

export type InstitutionRole = "admin" | "lecturer" | "student" | "media";

export async function getInstitutionSession() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, role, full_name, active")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile || !profile.active) return null;

  return { user, profile };
}
