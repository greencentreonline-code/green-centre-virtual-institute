import { NextResponse } from "next/server";
import { getInstitutionSession } from "@/lib/auth/get-session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const allowedTypes = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
]);

export async function POST(request: Request) {
  const session = await getInstitutionSession();
  if (!session || !["admin", "lecturer"].includes(session.profile.role)) {
    return NextResponse.json({ error: "Administrator or lecturer access is required." }, { status: 403 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Presentation upload request is invalid." }, { status: 400 });
  }
  const file = form.get("file");
  const title = String(form.get("title") ?? "").trim();
  const classId = String(form.get("classId") ?? "");
  const published = form.get("published") === "true";
  const returnTo = form.get("returnTo") === "/lecturer/materials"
    ? "/lecturer/materials"
    : "/admin/materials";
  if (!(file instanceof File) || !title || !uuidPattern.test(classId)) {
    return NextResponse.json({ error: "A title, class, and document are required." }, { status: 400 });
  }
  if (!allowedTypes.has(file.type)) {
    return NextResponse.json({ error: "Upload a PDF, Word document, PowerPoint, or text file." }, { status: 400 });
  }
  if (file.size > 50 * 1024 * 1024) {
    return NextResponse.json({ error: "The file exceeds the 50 MB limit." }, { status: 413 });
  }

  const supabase = createSupabaseAdminClient();
  const { data: classRecord, error: classError } = await supabase
    .from("classes")
    .select("id,status,lecturer_id")
    .eq("id", classId)
    .maybeSingle();
  if (classError) return NextResponse.json({ error: "Class access could not be verified." }, { status: 503 });
  if (!classRecord) return NextResponse.json({ error: "Class was not found." }, { status: 404 });
  if (["ended", "cancelled"].includes(classRecord.status)) {
    return NextResponse.json({ error: "Materials cannot be added to an ended or cancelled class." }, { status: 409 });
  }
  if (session.profile.role === "lecturer" && classRecord.lecturer_id !== session.profile.id) {
    return NextResponse.json({ error: "You are not assigned to this class." }, { status: 403 });
  }

  const safeName = file.name.replace(/[^a-zA-Z0-9_.-]/g, "_");
  const storagePath = `${classId}/${crypto.randomUUID()}-${safeName}`;
  const { error: uploadError } = await supabase.storage
    .from("learning-materials")
    .upload(storagePath, new Uint8Array(await file.arrayBuffer()), {
      contentType: file.type,
      upsert: false,
    });
  if (uploadError) {
    return NextResponse.json({ error: "Presentation file could not be uploaded." }, { status: 503 });
  }

  const { data: presentation, error: presentationError } = await supabase
    .from("presentations")
    .insert({
      class_id: classId,
      title,
      storage_bucket: "learning-materials",
      storage_path: storagePath,
      file_name: file.name,
      mime_type: file.type,
      file_size: file.size,
      published,
      uploaded_by: session.profile.id,
    })
    .select("id")
    .single();
  if (presentationError || !presentation) {
    const { error: cleanupError } = await supabase.storage
      .from("learning-materials")
      .remove([storagePath]);
    if (cleanupError) {
      return NextResponse.json({ error: "Presentation metadata failed and upload cleanup was incomplete." }, { status: 503 });
    }
    return NextResponse.json({ error: "Presentation details could not be saved." }, { status: 503 });
  }

  const { error: materialError } = await supabase.from("learning_materials").insert({
    class_id: classId,
    title,
    storage_bucket: "learning-materials",
    storage_path: storagePath,
    file_name: file.name,
    mime_type: file.type,
    file_size: file.size,
    published,
    uploaded_by: session.profile.id,
  });
  if (materialError) {
    const { error: presentationCleanupError } = await supabase
      .from("presentations")
      .delete()
      .eq("id", presentation.id);
    const { error: storageCleanupError } = await supabase.storage
      .from("learning-materials")
      .remove([storagePath]);
    if (presentationCleanupError || storageCleanupError) {
      return NextResponse.json({ error: "Learning-material metadata failed and upload cleanup was incomplete." }, { status: 503 });
    }
    return NextResponse.json({ error: "Learning material details could not be saved." }, { status: 503 });
  }

  if (published) {
    const { error: stateError } = await supabase.from("presentation_states").upsert({
      class_id: classId,
      presentation_id: presentation.id,
      current_page: 1,
      updated_by: session.profile.id,
      updated_at: new Date().toISOString(),
    }, { onConflict: "class_id" });
    if (stateError) {
      const { error: materialCleanupError } = await supabase
        .from("learning_materials")
        .delete()
        .eq("storage_path", storagePath);
      const { error: presentationCleanupError } = await supabase
        .from("presentations")
        .delete()
        .eq("id", presentation.id);
      const { error: storageCleanupError } = await supabase.storage
        .from("learning-materials")
        .remove([storagePath]);
      if (materialCleanupError || presentationCleanupError || storageCleanupError) {
        return NextResponse.json({ error: "Presentation state failed and upload cleanup was incomplete." }, { status: 503 });
      }
      return NextResponse.json({ error: "Presentation state could not be initialized." }, { status: 503 });
    }
  }

  return NextResponse.redirect(new URL(returnTo, request.url), 303);
}
