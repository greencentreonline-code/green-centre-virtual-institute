import { NextResponse } from "next/server";
import { getInstitutionSession } from "@/lib/auth/get-session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const session = await getInstitutionSession();
  if (!session || session.profile.role !== "admin") {
    return NextResponse.json({ error: "Unauthorized." }, { status: 403 });
  }
  const type = new URL(request.url).searchParams.get("type");
  if (!["student","lecturer"].includes(type ?? "")) {
    return NextResponse.json({ error: "Invalid code type." }, { status: 400 });
  }
  const supabase = await createSupabaseServerClient();
  const { data: rows, error } = await supabase
    .from("access_codes")
    .select("id,active,expires_at,use_count,profiles(id,full_name)")
    .eq("code_type", type)
    .order("created_at",{ascending:false});
  if (error) {
    return NextResponse.json({ error: "Access codes could not be loaded." }, { status: 503 });
  }
  return NextResponse.json({ rows: rows ?? [] });
}
