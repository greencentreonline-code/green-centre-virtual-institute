import { NextResponse } from "next/server";
import { getInstitutionSession } from "@/lib/auth/get-session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ materialId: string }> },
) {
  const session = await getInstitutionSession();
  if (!session || !["admin", "lecturer", "student"].includes(session.profile.role)) {
    return NextResponse.json({ error: "Learning-material access is not authorized." }, { status: 403 });
  }

  const { materialId } = await params;
  if (!uuidPattern.test(materialId)) {
    return NextResponse.json({ error: "A valid learning material is required." }, { status: 400 });
  }

  const userClient = await createSupabaseServerClient();
  const { data: material, error: materialError } = await userClient
    .from("learning_materials")
    .select("id,storage_bucket,storage_path,file_name,mime_type")
    .eq("id", materialId)
    .maybeSingle();
  if (materialError) {
    return NextResponse.json({ error: "Learning-material access could not be verified." }, { status: 503 });
  }
  if (!material) {
    return NextResponse.json({ error: "Learning material was not found or is not available to your account." }, { status: 404 });
  }
  if (material.storage_bucket !== "learning-materials") {
    return NextResponse.json({ error: "The learning material is stored in an unsupported location." }, { status: 500 });
  }

  const adminClient = createSupabaseAdminClient();
  const { data: signedFile, error: signedFileError } = await adminClient.storage
    .from(material.storage_bucket)
    .createSignedUrl(material.storage_path, 60);
  if (signedFileError || !signedFile?.signedUrl) {
    return NextResponse.json({ error: "The learning material could not be opened." }, { status: 503 });
  }

  let fileResponse: Response;
  try {
    fileResponse = await fetch(signedFile.signedUrl, { cache: "no-store" });
  } catch {
    return NextResponse.json({ error: "The learning material file could not be reached." }, { status: 503 });
  }
  if (!fileResponse.ok || !fileResponse.body) {
    return NextResponse.json({ error: "The learning material file could not be loaded." }, { status: 503 });
  }

  const safeName = material.file_name.replace(/[\r\n"\\]/g, "_").replace(/[^\x20-\x7e]/g, "_");
  const encodedName = encodeURIComponent(material.file_name).replace(
    /[!'()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  const headers = new Headers({
    "Cache-Control": "private, no-store",
    "Content-Disposition": `attachment; filename="${safeName}"; filename*=UTF-8''${encodedName}`,
    "Content-Type": material.mime_type || "application/octet-stream",
    "X-Content-Type-Options": "nosniff",
  });
  const contentLength = fileResponse.headers.get("content-length");
  if (contentLength) headers.set("Content-Length", contentLength);

  return new Response(fileResponse.body, { headers });
}
