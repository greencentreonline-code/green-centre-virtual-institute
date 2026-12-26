import { NextResponse } from "next/server";
import { getInstitutionSession } from "@/lib/auth/get-session";
import { authorizeClassroom } from "@/lib/classroom/authorize";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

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

  const { data: state, error } = await access.supabase
    .from("presentation_states")
    .select("current_page,presentation_id")
    .eq("class_id", classId)
    .maybeSingle();
  if (error) return NextResponse.json({ error: "Presentation state could not be loaded." }, { status: 503 });

  let pageCount: number | null = null;
  let mimeType: string | null = null;
  let presentationId = state?.presentation_id ?? null;
  if (state?.presentation_id) {
    const { data: presentation, error: presentationError } = await access.supabase
      .from("presentations")
      .select("page_count,mime_type")
      .eq("id", state.presentation_id)
      .eq("published", true)
      .maybeSingle();
    if (presentationError) {
      return NextResponse.json({ error: "Presentation details could not be loaded." }, { status: 503 });
    }
    if (presentation) {
      mimeType = presentation.mime_type ?? null;
      pageCount = mimeType?.startsWith("image/") ? 1 : presentation.page_count ?? null;
    } else {
      presentationId = null;
    }
  }

  return NextResponse.json({
    currentPage: state?.current_page ?? 1,
    presentationId,
    pageCount,
    mimeType,
  });
}

export async function POST(request: Request) {
  const session = await getInstitutionSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  let body: { classId?: unknown; direction?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Presentation request is invalid." }, { status: 400 });
  }
  const classId = typeof body.classId === "string" ? body.classId : "";
  const direction = body.direction;
  if (!uuidPattern.test(classId) || (direction !== -1 && direction !== 1)) {
    return NextResponse.json({ error: "A valid class and slide direction are required." }, { status: 400 });
  }

  const access = await authorizeClassroom(session.profile, classId, { control: true });
  if (!access.authorized) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const { data: state, error: stateError } = await access.supabase
    .from("presentation_states")
    .select("current_page,presentation_id")
    .eq("class_id", classId)
    .maybeSingle();
  if (stateError) return NextResponse.json({ error: "Presentation state could not be loaded." }, { status: 503 });
  if (!state?.presentation_id) {
    return NextResponse.json({ error: "No presentation is active for this class." }, { status: 409 });
  }

  const { data: presentation, error: presentationError } = await access.supabase
    .from("presentations")
    .select("page_count")
    .eq("id", state.presentation_id)
    .eq("published", true)
    .maybeSingle();
  if (presentationError) {
    return NextResponse.json({ error: "Presentation details could not be loaded." }, { status: 503 });
  }
  if (!presentation) return NextResponse.json({ error: "Presentation is not available." }, { status: 404 });
  const currentPage = Math.max(
    1,
    Math.min(presentation.page_count ?? Number.MAX_SAFE_INTEGER, state.current_page + direction),
  );

  const { error } = await access.supabase
    .from("presentation_states")
    .upsert({
      class_id: classId,
      current_page: currentPage,
      updated_by: session.profile.id,
      updated_at: new Date().toISOString(),
    }, { onConflict: "class_id" });

  if (error) return NextResponse.json({ error: "Slide position could not be updated." }, { status: 500 });
  const { error: eventError } = await access.supabase.from("room_events").insert({
    class_id: classId,
    actor_id: session.profile.id,
    event_type: "presentation_page_changed",
    metadata: { current_page: currentPage },
  });
  if (eventError) {
    return NextResponse.json({ error: "The slide changed, but its class event could not be recorded." }, { status: 503 });
  }
  return NextResponse.json({ currentPage, pageCount: presentation.page_count });
}

export async function DELETE(request: Request) {
  const session = await getInstitutionSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!["admin", "lecturer"].includes(session.profile.role)) {
    return NextResponse.json({ error: "Presentation management is restricted." }, { status: 403 });
  }

  let body: { presentationId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Presentation deletion request is invalid." }, { status: 400 });
  }
  const presentationId = typeof body.presentationId === "string" ? body.presentationId : "";
  if (!uuidPattern.test(presentationId)) {
    return NextResponse.json({ error: "A valid presentation is required." }, { status: 400 });
  }

  const supabase = createSupabaseAdminClient();
  const { data: presentation, error: presentationError } = await supabase
    .from("presentations")
    .select("id,class_id,storage_bucket,storage_path")
    .eq("id", presentationId)
    .maybeSingle();
  if (presentationError) {
    return NextResponse.json({ error: "Presentation details could not be loaded." }, { status: 503 });
  }
  if (!presentation?.class_id) {
    return NextResponse.json({ error: "Class presentation was not found." }, { status: 404 });
  }

  const access = await authorizeClassroom(session.profile, presentation.class_id, { control: true });
  if (!access.authorized) {
    const classAccess = await supabase
      .from("classes")
      .select("id,lecturer_id")
      .eq("id", presentation.class_id)
      .maybeSingle();
    if (classAccess.error) {
      return NextResponse.json({ error: "Class assignment could not be verified." }, { status: 503 });
    }
    if (
      !classAccess.data ||
      (session.profile.role !== "admin" &&
        (session.profile.role !== "lecturer" || classAccess.data.lecturer_id !== session.profile.id))
    ) {
      return NextResponse.json({ error: "You are not authorized to manage this presentation." }, { status: 403 });
    }
  }

  const { data: state, error: stateReadError } = await supabase
    .from("presentation_states")
    .select("presentation_id")
    .eq("class_id", presentation.class_id)
    .maybeSingle();
  if (stateReadError) {
    return NextResponse.json({ error: "Presentation state could not be loaded." }, { status: 503 });
  }
  if (state?.presentation_id === presentation.id) {
    const { error: stateError } = await supabase.from("presentation_states").upsert({
      class_id: presentation.class_id,
      presentation_id: null,
      current_page: 1,
      updated_by: session.profile.id,
      updated_at: new Date().toISOString(),
    }, { onConflict: "class_id" });
    if (stateError) {
      return NextResponse.json({ error: "The active presentation could not be cleared." }, { status: 503 });
    }
  }

  const { error: storageError } = await supabase.storage
    .from(presentation.storage_bucket)
    .remove([presentation.storage_path]);
  if (storageError) {
    return NextResponse.json({ error: "Presentation file could not be deleted." }, { status: 503 });
  }

  const { error: materialError } = await supabase
    .from("learning_materials")
    .delete()
    .eq("storage_path", presentation.storage_path);
  if (materialError) {
    return NextResponse.json({ error: "File deleted, but its learning-material record could not be removed." }, { status: 503 });
  }
  const { error: deleteError } = await supabase
    .from("presentations")
    .delete()
    .eq("id", presentation.id);
  if (deleteError) {
    return NextResponse.json({ error: "File deleted, but presentation metadata could not be removed." }, { status: 503 });
  }

  return NextResponse.json({ success: true });
}
