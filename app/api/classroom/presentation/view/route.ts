import { NextResponse } from "next/server";
import { getInstitutionSession } from "@/lib/auth/get-session";
import { authorizeClassroom } from "@/lib/classroom/authorize";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const session = await getInstitutionSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const classId = new URL(request.url).searchParams.get("classId");
  if (!classId || !uuidPattern.test(classId)) {
    return NextResponse.json({ error: "A valid class is required." }, { status: 400 });
  }

  const access = await authorizeClassroom(session.profile, classId);
  if (!access.authorized) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const { data: state, error: stateError } = await access.supabase
    .from("presentation_states")
    .select("presentation_id")
    .eq("class_id", classId)
    .maybeSingle();
  if (stateError) return NextResponse.json({ error: "Presentation state could not be loaded." }, { status: 503 });
  if (!state?.presentation_id) return NextResponse.json({ error: "Presentation not found." }, { status: 404 });

  const { data: presentation, error: presentationError } = await access.supabase
    .from("presentations")
    .select("storage_bucket,storage_path,published,mime_type,file_name")
    .eq("id", state.presentation_id)
    .maybeSingle();
  if (presentationError) {
    return NextResponse.json({ error: "Presentation details could not be loaded." }, { status: 503 });
  }
  if (!presentation?.published) return NextResponse.json({ error: "Presentation is not authorized." }, { status: 403 });
  if (presentation.mime_type !== "application/pdf") {
    return NextResponse.json({ error: "Only PDF files can be rendered in the classroom." }, { status: 415 });
  }

  const { data: signed, error } = await access.supabase.storage
    .from(presentation.storage_bucket)
    .createSignedUrl(presentation.storage_path, 300);
  if (error || !signed?.signedUrl) return NextResponse.json({ error: "Presentation could not be opened." }, { status: 500 });

  let fileResponse: Response;
  try {
    const range = request.headers.get("range");
    fileResponse = await fetch(signed.signedUrl, {
      cache: "no-store",
      headers: range ? { Range: range } : undefined,
    });
  } catch {
    return NextResponse.json({ error: "Presentation file could not be reached." }, { status: 503 });
  }
  if (!fileResponse.ok || !fileResponse.body) {
    return NextResponse.json({ error: "Presentation file could not be loaded." }, { status: 503 });
  }

  const safeFileName = presentation.file_name.replace(/[\r\n"]/g, "_");
  const headers = new Headers({
    "Cache-Control": "private, no-store",
    "Content-Disposition": `inline; filename="${safeFileName}"`,
    "Content-Type": "application/pdf",
    "X-Content-Type-Options": "nosniff",
  });
  for (const header of ["accept-ranges", "content-length", "content-range"]) {
    const value = fileResponse.headers.get(header);
    if (value) headers.set(header, value);
  }
  return new Response(fileResponse.body, {
    status: fileResponse.status,
    headers,
  });
}
