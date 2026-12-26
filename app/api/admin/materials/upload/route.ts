import { NextResponse } from "next/server";
import { getInstitutionSession } from "@/lib/auth/get-session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const allowedTypes = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/plain",
]);
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const session = await getInstitutionSession();
  if (!session || session.profile.role !== "admin") {
    return NextResponse.json({ error: "Unauthorized." }, { status: 403 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Document upload request is invalid." }, { status: 400 });
  }
  const file = form.get("file");
  const title = String(form.get("title") ?? "").trim();
  const classId = String(form.get("classId") ?? "") || null;
  if (!(file instanceof File)) return NextResponse.json({ error: "A document is required." }, { status: 400 });
  if (!title) return NextResponse.json({ error: "A title is required." }, { status: 400 });
  if (classId && !uuidPattern.test(classId)) return NextResponse.json({ error: "A valid class is required." }, { status: 400 });
  if (!allowedTypes.has(file.type)) return NextResponse.json({ error: "This file type is not allowed." }, { status: 400 });
  if (file.size > 50 * 1024 * 1024) return NextResponse.json({ error: "The file exceeds 50 MB." }, { status: 400 });

  const supabase = createSupabaseAdminClient();
  if (classId) {
    const { data: classRecord, error: classError } = await supabase
      .from("classes")
      .select("id")
      .eq("id", classId)
      .maybeSingle();
    if (classError) return NextResponse.json({ error: "Class could not be verified." }, { status: 503 });
    if (!classRecord) return NextResponse.json({ error: "Class was not found." }, { status: 404 });
  }
  const safeName = file.name.replace(/[^a-zA-Z0-9_.-]/g,"_");
  const storagePath = `${classId ?? "general"}/${crypto.randomUUID()}-${safeName}`;
  const bytes = await file.arrayBuffer();
  const { error: uploadError } = await supabase.storage
    .from("learning-materials")
    .upload(storagePath, new Uint8Array(bytes), {
      contentType: file.type,
      upsert: false,
    });

  if (uploadError) return NextResponse.json({ error: "Upload failed." }, { status: 500 });

  const { error: insertError } = await supabase.from("learning_materials").insert({
    class_id: classId,
    title,
    storage_bucket: "learning-materials",
    storage_path: storagePath,
    file_name: file.name,
    mime_type: file.type,
    file_size: file.size,
    published: form.get("published") === "true",
    uploaded_by: session.profile.id,
  });

  if (insertError) {
    const { error: cleanupError } = await supabase.storage.from("learning-materials").remove([storagePath]);
    if (cleanupError) {
      return NextResponse.json({ error: "Document metadata failed and the uploaded file could not be cleaned up." }, { status: 503 });
    }
    return NextResponse.json({ error: "Document metadata could not be saved." }, { status: 500 });
  }

  if (classId) {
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
        published: form.get("published") === "true",
        uploaded_by: session.profile.id,
      })
      .select("id")
      .single();
    if (presentationError || !presentation) {
      const { error: materialCleanupError } = await supabase
        .from("learning_materials")
        .delete()
        .eq("storage_path", storagePath);
      const { error: storageCleanupError } = await supabase.storage
        .from("learning-materials")
        .remove([storagePath]);
      if (materialCleanupError || storageCleanupError) {
        return NextResponse.json({ error: "Presentation metadata failed and upload cleanup was incomplete." }, { status: 503 });
      }
      return NextResponse.json({ error: "Presentation metadata could not be saved." }, { status: 503 });
    }

    if (form.get("published") === "true") {
      const { error: stateError } = await supabase
        .from("presentation_states")
        .upsert({
          class_id: classId,
          presentation_id: presentation.id,
          current_page: 1,
          updated_by: session.profile.id,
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
  }

  return NextResponse.redirect(new URL("/admin/materials", request.url));
}
