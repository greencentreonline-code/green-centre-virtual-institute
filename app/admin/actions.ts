"use server";

import { randomBytes, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { RoomServiceClient } from "livekit-server-sdk";
import { getInstitutionSession } from "@/lib/auth/get-session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  generateLecturerAccessCode,
  generateStudentAccessCode,
  hashAccessCode,
  hashClassAccessCode,
} from "@/lib/auth/access-code";

async function requireAdmin() {
  const session = await getInstitutionSession();
  if (!session || session.profile.role !== "admin") throw new Error("Unauthorized");
  return session;
}

async function rollbackAuthUser(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
  userId: string,
  failureMessage: string,
): Promise<never> {
  const { error } = await supabase.auth.admin.deleteUser(userId);
  if (error) {
    throw new Error(`${failureMessage} The temporary account could not be removed; review it before retrying.`);
  }
  throw new Error(failureMessage);
}

export async function registerStudent(formData: FormData) {
  const admin = await requireAdmin();
  const fullName = String(formData.get("fullName") ?? "").trim();
  const registrationNumber = String(formData.get("registrationNumber") ?? "").trim();
  if (!fullName) throw new Error("Full name is required.");

  const supabase = createSupabaseAdminClient();
  const code = generateStudentAccessCode();
  const codeHash = hashAccessCode(code);
  const email = `${randomUUID()}@students.greencentre.local`;
  const password = randomBytes(32).toString("hex");
  const { data: created, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName, role: "student" },
  });
  if (error || !created.user) throw new Error(error?.message ?? "Student could not be created.");

  const { error: profileError } = await supabase.from("profiles").insert({
    id: created.user.id,
    role: "student",
    full_name: fullName,
  });
  if (profileError) {
    await rollbackAuthUser(supabase, created.user.id, "Student profile could not be created.");
  }

  const { error: studentProfileError } = await supabase.from("student_profiles").insert({
    profile_id: created.user.id,
    registration_number: registrationNumber || null,
  });
  if (studentProfileError) {
    await rollbackAuthUser(supabase, created.user.id, "Student details could not be saved.");
  }

  const { error: codeError } = await supabase.from("access_codes").insert({
    profile_id: created.user.id,
    code_type: "student",
    code_hash: codeHash,
    active: true,
    created_by: admin.profile.id,
  });
  if (codeError) {
    await rollbackAuthUser(supabase, created.user.id, "Student access code could not be created.");
  }

  const { error: activityError } = await supabase.from("activity_logs").insert({
    actor_id: admin.profile.id,
    action: "student_registered",
    entity_type: "student",
    entity_id: created.user.id,
  });
  if (activityError) {
    await rollbackAuthUser(supabase, created.user.id, "Student registration could not be fully recorded.");
  }

  revalidatePath("/admin");
  revalidatePath("/admin/students");
  return { code };
}

export async function registerLecturer(formData: FormData) {
  const admin = await requireAdmin();
  const fullName = String(formData.get("fullName") ?? "").trim();
  if (!fullName) throw new Error("Full name is required.");

  const supabase = createSupabaseAdminClient();
  const email = `${randomUUID()}@lecturers.greencentre.local`;
  const password = randomBytes(32).toString("hex");
  const { data: created, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName, role: "lecturer" },
  });
  if (error || !created.user) throw new Error(error?.message ?? "Lecturer could not be created.");

  const { error: profileError } = await supabase.from("profiles").insert({
    id: created.user.id,
    role: "lecturer",
    full_name: fullName,
  });
  if (profileError) {
    await rollbackAuthUser(supabase, created.user.id, "Lecturer profile could not be created.");
  }
  const { error: lecturerProfileError } = await supabase.from("lecturer_profiles").insert({
    profile_id: created.user.id,
  });
  if (lecturerProfileError) {
    await rollbackAuthUser(supabase, created.user.id, "Lecturer profile could not be completed.");
  }
  const { error: logError } = await supabase.from("activity_logs").insert({
    actor_id: admin.profile.id,
    action: "lecturer_registered",
    entity_type: "lecturer",
    entity_id: created.user.id,
  });
  if (logError) {
    await rollbackAuthUser(supabase, created.user.id, "Lecturer registration could not be fully recorded.");
  }

  revalidatePath("/admin");
  revalidatePath("/admin/lecturers");
  revalidatePath("/admin/lecturer-codes");
  return { success: true };
}

export async function setProfileActive(formData: FormData) {
  await requireAdmin();
  const profileId = String(formData.get("profileId") ?? "");
  const active = formData.get("active") === "true";
  if (!profileId) throw new Error("Profile is required.");
  const supabase = createSupabaseAdminClient();
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id,active")
    .eq("id", profileId)
    .maybeSingle();
  if (profileError) throw new Error("Profile status could not be loaded.");
  if (!profile) throw new Error("Profile was not found.");

  if (profile.active !== active) {
    const { error: updateError } = await supabase
      .from("profiles")
      .update({ active })
      .eq("id", profileId);
    if (updateError) throw new Error("Profile status could not be updated.");

    const { error: authError } = await supabase.auth.admin.updateUserById(profileId, {
      ban_duration: active ? "none" : "876000h",
    });
    if (authError) {
      throw new Error(
        active
          ? "Profile reactivated, but its authentication ban could not be removed."
          : "Profile deactivated, but its authentication sessions could not be revoked.",
      );
    }
  }
  revalidatePath("/admin/students");
  revalidatePath("/admin/lecturers");
}

export async function createClass(formData: FormData) {
  const admin = await requireAdmin();
  const title = String(formData.get("title") ?? "").trim();
  const topic = String(formData.get("topic") ?? "").trim();
  const lecturerId = String(formData.get("lecturerId") ?? "") || null;
  const classDate = String(formData.get("classDate") ?? "") || null;
  const startTime = String(formData.get("startTime") ?? "") || null;
  const endTime = String(formData.get("endTime") ?? "") || null;
  const announcement = String(formData.get("announcement") ?? "").trim();
  if (!title) throw new Error("Class title is required.");

  const supabase = createSupabaseAdminClient();
  if (lecturerId) {
    const { data: lecturer, error: lecturerError } = await supabase
      .from("profiles")
      .select("id")
      .eq("id", lecturerId)
      .eq("role", "lecturer")
      .eq("active", true)
      .maybeSingle();
    if (lecturerError) throw new Error("Lecturer could not be verified.");
    if (!lecturer) throw new Error("Select an active lecturer.");
  }
  const { data: created, error } = await supabase.from("classes").insert({
    title,
    topic: topic || null,
    announcement: announcement || null,
    lecturer_id: lecturerId,
    class_date: classDate,
    start_time: startTime,
    end_time: endTime,
    status: "scheduled",
    created_by: admin.profile.id,
  }).select("id").single();
  if (error) throw new Error(error.message);
  const { error: activityError } = await supabase.from("activity_logs").insert({
    actor_id: admin.profile.id,
    action: "class_created",
    entity_type: "class",
    entity_id: created.id,
  });
  if (activityError) throw new Error("Class created, but its activity event could not be recorded.");
  revalidatePath("/admin");
  revalidatePath("/admin/classes");
  revalidatePath("/");
}

export async function updateClassInformation(formData: FormData) {
  const admin = await requireAdmin();
  const classId = String(formData.get("classId") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const topic = String(formData.get("topic") ?? "").trim();
  const lecturerId = String(formData.get("lecturerId") ?? "") || null;
  const classDate = String(formData.get("classDate") ?? "") || null;
  const startTime = String(formData.get("startTime") ?? "") || null;
  const endTime = String(formData.get("endTime") ?? "") || null;
  const announcement = String(formData.get("announcement") ?? "").trim();
  if (!classId || !title) throw new Error("Class and title are required.");
  if (announcement.length > 2000) throw new Error("Announcement must be 2,000 characters or fewer.");
  if (classDate && !/^\d{4}-\d{2}-\d{2}$/.test(classDate)) throw new Error("Enter a valid class date.");
  if (startTime && !/^\d{2}:\d{2}$/.test(startTime)) throw new Error("Enter a valid start time.");
  if (endTime && !/^\d{2}:\d{2}$/.test(endTime)) throw new Error("Enter a valid end time.");

  const supabase = createSupabaseAdminClient();
  const { data: current, error: loadError } = await supabase
    .from("classes")
    .select("id,lecturer_id")
    .eq("id", classId)
    .maybeSingle();
  if (loadError) throw new Error("Class information could not be loaded.");
  if (!current) throw new Error("Class was not found.");

  if (lecturerId) {
    const { data: lecturer, error: lecturerError } = await supabase
      .from("profiles")
      .select("id")
      .eq("id", lecturerId)
      .eq("role", "lecturer")
      .eq("active", true)
      .maybeSingle();
    if (lecturerError) throw new Error("Lecturer could not be verified.");
    if (!lecturer) throw new Error("Select an active lecturer.");
  }

  const { error: updateError } = await supabase.from("classes").update({
    title,
    topic: topic || null,
    lecturer_id: lecturerId,
    class_date: classDate,
    start_time: startTime,
    end_time: endTime,
    announcement: announcement || null,
  }).eq("id", classId);
  if (updateError) throw new Error("Class information could not be updated.");

  if (current.lecturer_id !== lecturerId) {
    const { error: revokeError } = await supabase
      .from("access_codes")
      .update({ active: false, revoked_at: new Date().toISOString() })
      .eq("class_id", classId)
      .eq("code_type", "lecturer")
      .eq("active", true);
    if (revokeError) throw new Error("Class updated, but previous lecturer access codes could not be revoked.");
  }

  const { error: logError } = await supabase.from("activity_logs").insert({
    actor_id: admin.profile.id,
    action: "class_information_updated",
    entity_type: "class",
    entity_id: classId,
  });
  if (logError) throw new Error("Class information updated, but the activity event could not be recorded.");

  revalidatePath("/admin");
  revalidatePath("/admin/classes");
  revalidatePath(`/admin/classes/${classId}`);
  revalidatePath("/admin/lecturer-codes");
  revalidatePath("/lecturer");
  revalidatePath("/");
}

export async function setClassStatus(formData: FormData) {
  const admin = await requireAdmin();
  const classId = String(formData.get("classId") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!classId) throw new Error("Class is required.");
  if (!["published","live","paused","ended","cancelled"].includes(status)) throw new Error("Invalid status.");

  const supabase = createSupabaseAdminClient();
  const { data: current, error: loadError } = await supabase
    .from("classes")
    .select("id,status")
    .eq("id", classId)
    .maybeSingle();
  if (loadError) throw new Error("Class status could not be loaded.");
  if (!current) throw new Error("Class was not found.");

  const allowedTransitions: Record<string, string[]> = {
    published: ["scheduled"],
    live: ["published", "paused"],
    paused: ["live"],
    ended: ["live", "paused"],
    cancelled: ["scheduled", "published"],
  };
  if (!allowedTransitions[status].includes(current.status)) {
    throw new Error(`A class cannot transition from ${current.status} to ${status}.`);
  }

  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  const livekitUrl = process.env.LIVEKIT_URL;
  if (["live", "paused", "ended"].includes(status) && (!apiKey || !apiSecret || !livekitUrl)) {
    throw new Error("LiveKit is not configured. Configure LIVEKIT_API_KEY, LIVEKIT_API_SECRET, and LIVEKIT_URL first.");
  }

  const roomName = `green-centre-class-${classId}`;
  const roomService = apiKey && apiSecret && livekitUrl
    ? new RoomServiceClient(
        livekitUrl.replace("wss://", "https://").replace("ws://", "http://"),
        apiKey,
        apiSecret,
      )
    : null;

  if (status === "live") {
    const { data: active, error: activeError } = await supabase
      .from("classes")
      .select("id")
      .eq("status", "live")
      .neq("id", classId)
      .limit(1);
    if (activeError) throw new Error("Other active classes could not be checked.");
    if (active?.length) throw new Error("Another class is already live.");

    try {
      const staleRooms = await roomService!.listRooms([roomName]);
      if (staleRooms.length) await roomService!.deleteRoom(roomName);
      await roomService!.createRoom({ name: roomName });
    } catch {
      throw new Error("The LiveKit classroom could not be prepared.");
    }

    const { error: recordError } = await supabase.from("class_records").upsert(
      {
        class_id: classId,
        livekit_room_name: roomName,
        recording_status: "not_requested",
      },
      { onConflict: "class_id" },
    );
    if (recordError) {
      try {
        await roomService!.deleteRoom(roomName);
      } catch {
        throw new Error("The classroom record could not be saved, and its LiveKit room cleanup failed.");
      }
      throw new Error("The classroom record could not be saved.");
    }
  }
  if (status === "paused" || status === "ended") {
    try {
      const activeRooms = await roomService!.listRooms([roomName]);
      if (activeRooms.length) await roomService!.deleteRoom(roomName);
    } catch {
      throw new Error("The class could not be ended because its LiveKit room could not be closed.");
    }
    const { error: attendanceError } = await supabase.rpc("close_class_participants", {
      target_class_id: classId,
    });
    if (attendanceError) {
      throw new Error("The LiveKit room closed, but attendance could not be finalized. Retry ending the class.");
    }
  }

  const update: Record<string, unknown> = { status };
  if (status === "published") update.published_at = new Date().toISOString();
  if (status === "live" && current.status === "published") update.started_at = new Date().toISOString();
  if (status === "ended") update.ended_at = new Date().toISOString();
  const { error: updateError } = await supabase.from("classes").update(update).eq("id", classId);
  if (updateError) {
    if (status === "live") {
      try {
        await roomService!.deleteRoom(roomName);
      } catch {
        throw new Error("Class could not be started in the database, and its LiveKit room cleanup failed.");
      }
    }
    if (status === "paused" || status === "ended") {
      throw new Error(`LiveKit room closed, but the class could not be marked ${status}.`);
    }
    throw new Error("Class status could not be updated.");
  }
  const { error: activityError } = await supabase.from("activity_logs").insert({
    actor_id: admin.profile.id,
    action: `class_${status}`,
    entity_type: "class",
    entity_id: classId,
  });
  if (activityError) throw new Error("Class status changed, but the activity event could not be recorded.");
  revalidatePath("/admin");
  revalidatePath("/admin/classes");
  revalidatePath("/admin/monitor");
  revalidatePath("/");
}

export async function createAnnouncement(formData: FormData) {
  const admin = await requireAdmin();
  const title = String(formData.get("title") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  if (!title || !body) throw new Error("Title and body are required.");
  const supabase = createSupabaseAdminClient();
  const published = formData.get("published") === "true";
  const showOnHomepage = formData.get("showOnHomepage") === "true";
  const { data: created, error: createError } = await supabase.from("announcements").insert({
    title,
    body,
    published,
    show_on_homepage: showOnHomepage,
    show_in_dashboards: true,
    published_at: published ? new Date().toISOString() : null,
    created_by: admin.profile.id,
  }).select("id").single();
  if (createError || !created) throw new Error("Announcement could not be saved.");
  const { error: activityError } = await supabase.from("activity_logs").insert({
    actor_id: admin.profile.id,
    action: "announcement_created",
    entity_type: "announcement",
    entity_id: created.id,
  });
  if (activityError) throw new Error("Announcement created, but its activity event could not be recorded.");
  revalidatePath("/");
  revalidatePath("/admin/announcements");
}

export async function setAccessCodeActive(formData: FormData) {
  const admin = await requireAdmin();
  const codeId = String(formData.get("codeId") ?? "");
  const active = formData.get("active") === "true";
  if (!codeId) throw new Error("Access code is required.");
  const supabase = createSupabaseAdminClient();
  const { data: updated, error: updateError } = await supabase.from("access_codes").update({
    active,
    revoked_at: active ? null : new Date().toISOString(),
  }).eq("id", codeId).select("id").maybeSingle();
  if (updateError) throw new Error("Access-code status could not be updated.");
  if (!updated) throw new Error("Access code was not found.");
  const { error: activityError } = await supabase.from("activity_logs").insert({
    actor_id: admin.profile.id,
    action: active ? "access_code_activated" : "access_code_deactivated",
    entity_type: "access_code",
    entity_id: codeId,
  });
  if (activityError) throw new Error("Access-code status changed, but its activity event could not be recorded.");
  revalidatePath("/admin/student-codes");
  revalidatePath("/admin/lecturer-codes");
}

export async function regenerateAccessCode(formData: FormData) {
  const admin = await requireAdmin();
  const codeId = String(formData.get("codeId") ?? "");
  const codeType = String(formData.get("codeType") ?? "");
  if (!codeId || !["student","lecturer"].includes(codeType)) throw new Error("Invalid access-code request.");
  const supabase = createSupabaseAdminClient();
  const { data: existing, error: loadError } = await supabase
    .from("access_codes")
    .select("profile_id,code_type,class_id")
    .eq("id", codeId)
    .maybeSingle();
  if (loadError) throw new Error("Access code could not be loaded.");
  if (!existing) throw new Error("Access code was not found.");
  if (existing.code_type !== codeType) throw new Error("The access-code type does not match the selected code.");
  if (codeType === "lecturer" && existing.class_id) {
    throw new Error("Class-bound lecturer codes must be regenerated from the lecturer code manager.");
  }
  const code = codeType === "student" ? generateStudentAccessCode() : generateLecturerAccessCode();
  const { error: deactivateError } = await supabase.from("access_codes").update({
    active: false,
    revoked_at: new Date().toISOString(),
  }).eq("id", codeId);
  if (deactivateError) throw new Error("The previous access code could not be deactivated.");
  const { error: createError } = await supabase.from("access_codes").insert({
    profile_id: existing.profile_id,
    code_type: codeType,
    code_hash: hashAccessCode(code),
    active: true,
    created_by: admin.profile.id,
  });
  if (createError) throw new Error("A replacement access code could not be created.");
  const { error: activityError } = await supabase.from("activity_logs").insert({
    actor_id: admin.profile.id,
    action: "access_code_regenerated",
    entity_type: "access_code",
    entity_id: codeId,
  });
  if (activityError) throw new Error("The access code changed, but its activity event could not be recorded.");
  revalidatePath("/admin/student-codes");
  revalidatePath("/admin/lecturer-codes");
}

export async function revokeDeviceSession(formData: FormData) {
  await requireAdmin();
  const sessionId = String(formData.get("sessionId") ?? "");
  if (!sessionId) throw new Error("Device session is required.");
  const supabase = createSupabaseAdminClient();
  const { data: updated, error } = await supabase.from("device_sessions").update({
    authorized: false,
    revoked_at: new Date().toISOString(),
  }).eq("id", sessionId).select("id").maybeSingle();
  if (error) throw new Error("The device session could not be revoked.");
  if (!updated) throw new Error("Device session was not found.");
  revalidatePath("/admin/student-codes");
}

export interface ClassAccessCodeActionState {
  code: string | null;
  error: string | null;
}

export interface LecturerAccessCodeActionState {
  code: string | null;
  error: string | null;
}

export async function generateLecturerClassAccessCodeAction(
  _previousState: LecturerAccessCodeActionState,
  formData: FormData,
): Promise<LecturerAccessCodeActionState> {
  try {
    const admin = await requireAdmin();
    const lecturerId = String(formData.get("lecturerId") ?? "");
    const classId = String(formData.get("classId") ?? "");
    const expiryHours = Number(formData.get("expiryHours"));
    if (!lecturerId || !classId) throw new Error("Select a lecturer and assigned class.");
    if (![1, 4, 12, 24].includes(expiryHours)) throw new Error("Select a valid code expiry.");

    const supabase = createSupabaseAdminClient();
    const { data: targetClass, error: classError } = await supabase
      .from("classes")
      .select("id,lecturer_id,status")
      .eq("id", classId)
      .eq("lecturer_id", lecturerId)
      .maybeSingle();
    if (classError) throw new Error("Class assignment could not be verified.");
    if (!targetClass || !["scheduled", "published", "live", "paused"].includes(targetClass.status)) {
      throw new Error("Select a class assigned to this lecturer that is still available.");
    }

    const code = generateLecturerAccessCode();
    const now = new Date();
    const { data: createdCodeId, error: createError } = await supabase.rpc(
      "rotate_lecturer_class_access_code",
      {
        target_profile_id: lecturerId,
        target_class_id: classId,
        target_code_hash: hashClassAccessCode(code),
        target_expires_at: new Date(now.getTime() + expiryHours * 60 * 60 * 1000).toISOString(),
        target_admin_id: admin.profile.id,
      },
    );
    if (createError || !createdCodeId) {
      throw new Error("The lecturer code could not be generated. Try again.");
    }

    const { error: logError } = await supabase.from("activity_logs").insert({
      actor_id: admin.profile.id,
      action: "lecturer_class_access_code_generated",
      entity_type: "access_code",
      entity_id: createdCodeId,
      metadata: { class_id: classId, lecturer_id: lecturerId },
    });
    revalidatePath("/admin/lecturer-codes");
    revalidatePath("/admin/classes");
    return {
      code,
      error: logError ? "Code generated, but the audit event could not be saved." : null,
    };
  } catch (error) {
    return {
      code: null,
      error: error instanceof Error ? error.message : "The lecturer code could not be generated.",
    };
  }
}

export async function setLecturerClassAccessCodeActive(formData: FormData) {
  const admin = await requireAdmin();
  const codeId = String(formData.get("codeId") ?? "");
  const active = formData.get("active") === "true";
  if (!codeId) throw new Error("Lecturer access code is required.");

  const supabase = createSupabaseAdminClient();
  const { data: code, error: loadError } = await supabase
    .from("access_codes")
    .select("id,expires_at")
    .eq("id", codeId)
    .eq("code_type", "lecturer")
    .not("class_id", "is", null)
    .maybeSingle();
  if (loadError) throw new Error("Lecturer access code could not be loaded.");
  if (!code) throw new Error("Lecturer access code was not found.");
  if (active && code.expires_at && new Date(code.expires_at).getTime() <= Date.now()) {
    throw new Error("This code has expired. Generate a new code instead.");
  }

  const { data: classId, error } = await supabase.rpc("set_lecturer_class_access_code_active", {
    target_code_id: codeId,
    target_active: active,
  });
  if (error) throw new Error("Lecturer access code status could not be updated.");
  if (!classId) throw new Error("Lecturer access code could not be activated. It may have expired.");

  const { error: logError } = await supabase.from("activity_logs").insert({
    actor_id: admin.profile.id,
    action: active ? "lecturer_class_code_activated" : "lecturer_class_code_deactivated",
    entity_type: "access_code",
    entity_id: codeId,
    metadata: { class_id: classId },
  });
  if (logError) throw new Error("Code status changed, but the activity event could not be recorded.");
  revalidatePath("/admin/lecturer-codes");
}

export async function generateClassAccessCodeAction(
  _previousState: ClassAccessCodeActionState,
  formData: FormData,
): Promise<ClassAccessCodeActionState> {
  try {
    const admin = await requireAdmin();
    const classId = String(formData.get("classId") ?? "");
    const expiryHours = Number(formData.get("expiryHours"));
    if (!classId) throw new Error("Select a class.");
    if (![1, 4, 12, 24, 168].includes(expiryHours)) {
      throw new Error("Select a valid code expiry.");
    }

    const supabase = createSupabaseAdminClient();
    const { data: targetClass, error: classError } = await supabase
      .from("classes")
      .select("id,status")
      .eq("id", classId)
      .maybeSingle();
    if (classError) throw new Error("Class information could not be loaded.");
    if (!targetClass || !["scheduled", "published", "live"].includes(targetClass.status)) {
      throw new Error("Choose a scheduled, published, or live class.");
    }

    const now = new Date();
    const code = generateStudentAccessCode();
    const { data: createdCodeId, error: createError } = await supabase.rpc("rotate_class_access_code", {
      target_class_id: classId,
      target_code_hash: hashClassAccessCode(code),
      target_expires_at: new Date(now.getTime() + expiryHours * 60 * 60 * 1000).toISOString(),
      target_admin_id: admin.profile.id,
    });
    if (createError || !createdCodeId) {
      throw new Error("The class code could not be generated. Try again.");
    }

    const { error: logError } = await supabase.from("activity_logs").insert({
      actor_id: admin.profile.id,
      action: "class_access_code_generated",
      entity_type: "class_access_code",
      entity_id: createdCodeId,
      metadata: { class_id: classId },
    });

    revalidatePath("/admin/student-codes");
    revalidatePath("/admin");
    return {
      code,
      error: logError ? "Code generated, but the audit event could not be saved." : null,
    };
  } catch (error) {
    return {
      code: null,
      error: error instanceof Error ? error.message : "The class code could not be generated.",
    };
  }
}

export async function setClassAccessCodeActive(formData: FormData) {
  const admin = await requireAdmin();
  const codeId = String(formData.get("codeId") ?? "");
  const active = formData.get("active") === "true";
  if (!codeId) throw new Error("Class access code is required.");

  const supabase = createSupabaseAdminClient();
  const { data: code, error: loadError } = await supabase
    .from("class_access_codes")
    .select("id,class_id,expires_at")
    .eq("id", codeId)
    .maybeSingle();
  if (loadError) throw new Error("Class access code could not be loaded.");
  if (!code) throw new Error("Class access code was not found.");
  if (active && code.expires_at && new Date(code.expires_at).getTime() <= Date.now()) {
    throw new Error("This code has expired. Generate a new code instead.");
  }

  const { data: classId, error } = await supabase.rpc("set_class_access_code_active", {
    target_code_id: codeId,
    target_active: active,
  });
  if (error) throw new Error("Class access code status could not be updated.");
  if (!classId) throw new Error("Class access code could not be activated. It may have expired.");

  const { error: logError } = await supabase.from("activity_logs").insert({
    actor_id: admin.profile.id,
    action: active ? "class_access_code_activated" : "class_access_code_deactivated",
    entity_type: "class_access_code",
    entity_id: codeId,
    metadata: { class_id: classId },
  });
  if (logError) throw new Error("Code status was changed, but the activity log could not be saved.");

  revalidatePath("/admin/student-codes");
}
