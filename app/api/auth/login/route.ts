import { randomBytes, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import {
  hashClassAccessCode,
  verifyAccessCode,
  verifyClassAccessCode,
} from "@/lib/auth/access-code";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function rateLimited(ip: string, role: string, fullName: string) {
  const ipLimit = checkRateLimit(
    `${ip}:${role}`,
    role === "lecturer" ? 10 : 24,
    15 * 60 * 1000,
  );
  const identityLimit = checkRateLimit(
    `${ip}:${role}:${fullName.toLowerCase()}`,
    5,
    15 * 60 * 1000,
  );
  return !ipLimit.allowed || !identityLimit.allowed;
}

function invalidCredentials() {
  return NextResponse.json(
    { error: "Name or access code is invalid." },
    { status: 401 },
  );
}

export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Sign-in details are invalid." }, { status: 400 });
  }

  const role = body.role === "lecturer" ? "lecturer" : body.role === "student" ? "student" : "";
  const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
  const code = typeof body.code === "string" ? body.code.trim() : "";
  const requestedClassId = typeof body.classId === "string" ? body.classId : "";
  const deviceHash = typeof body.deviceHash === "string" ? body.deviceHash : null;

  if (!role || fullName.length < 2 || fullName.length > 120) {
    return NextResponse.json({ error: "Enter a valid name and access code." }, { status: 400 });
  }
  if (!/^[0-9]+$/.test(code) || (role === "student" ? code.length !== 6 : code.length !== 4)) {
    return NextResponse.json({ error: "Invalid access-code format." }, { status: 400 });
  }
  if (role === "lecturer" && !uuidPattern.test(requestedClassId)) {
    return NextResponse.json({ error: "Select a valid assigned class." }, { status: 400 });
  }
  if (rateLimited(ip, role, fullName)) {
    return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { data: ipRateLimited, error: rateLimitError } = await supabase.rpc(
      "is_login_rate_limited",
      {
        target_ip: ip,
        target_role: role,
        target_window_start: new Date(Date.now() - 15 * 60 * 1000).toISOString(),
        target_limit: role === "lecturer" ? 10 : 24,
      },
    );
    if (rateLimitError) {
      return NextResponse.json({ error: "The sign-in service is unavailable." }, { status: 503 });
    }
    if (ipRateLimited) {
      return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
    }

    if (role === "lecturer") {
      const { data: targetClass, error: classError } = await supabase
        .from("classes")
        .select("id,status,lecturer_id")
        .eq("id", requestedClassId)
        .maybeSingle();
      if (classError) {
        return NextResponse.json({ error: "Class access could not be verified." }, { status: 503 });
      }
      if (!targetClass) return invalidCredentials();
      if (targetClass.status === "paused") {
        return NextResponse.json({ error: "This class is paused. Wait for the administrator to resume it." }, { status: 409 });
      }
      if (targetClass.status === "scheduled" || targetClass.status === "published") {
        return NextResponse.json({ error: "This class has not started yet." }, { status: 409 });
      }
      if (targetClass.status !== "live" || !targetClass.lecturer_id) {
        return NextResponse.json({ error: "This class is not open for lecturer entry." }, { status: 409 });
      }

      const { data: lecturer, error: lecturerError } = await supabase
        .from("profiles")
        .select("id,full_name,active")
        .eq("id", targetClass.lecturer_id)
        .eq("role", "lecturer")
        .maybeSingle();
      if (lecturerError) {
        return NextResponse.json({ error: "Lecturer authorization could not be checked." }, { status: 503 });
      }
      if (!lecturer?.active || lecturer.full_name.toLowerCase() !== fullName.toLowerCase()) {
        return invalidCredentials();
      }

      const { data: lecturerCode, error: codeError } = await supabase
        .from("access_codes")
        .select("id,code_hash,expires_at,active,max_uses,use_count,locked_until")
        .eq("profile_id", lecturer.id)
        .eq("class_id", requestedClassId)
        .eq("code_type", "lecturer")
        .eq("active", true)
        .maybeSingle();
      if (codeError) {
        return NextResponse.json({ error: "Class-bound lecturer codes are not configured. Apply the latest migration." }, { status: 503 });
      }
      if (!lecturerCode) return invalidCredentials();
      if (lecturerCode.locked_until && new Date(lecturerCode.locked_until).getTime() > Date.now()) {
        return NextResponse.json({ error: "Lecturer access is temporarily locked. Try again in 15 minutes." }, { status: 429 });
      }

      const credentialValid =
        (!lecturerCode.expires_at || new Date(lecturerCode.expires_at).getTime() > Date.now()) &&
        (lecturerCode.max_uses === null || lecturerCode.use_count < lecturerCode.max_uses) &&
        verifyClassAccessCode(code, lecturerCode.code_hash);
      const { data: attempt, error: attemptError } = await supabase.rpc(
        "record_lecturer_access_attempt",
        { target_code_id: lecturerCode.id, credential_valid: credentialValid },
      );
      if (attemptError || !attempt || typeof attempt !== "object") {
        return NextResponse.json({ error: "Lecturer access could not be verified." }, { status: 503 });
      }
      const attemptResult = attempt as { valid?: boolean; locked_until?: string | null };
      if (!attemptResult.valid) {
        const { error: logError } = await supabase.from("login_attempts").insert({
          identifier: fullName,
          role,
          succeeded: false,
          ip_address: ip,
        });
        if (logError) return NextResponse.json({ error: "The sign-in attempt could not be recorded." }, { status: 503 });
        if (attemptResult.locked_until) {
          return NextResponse.json({ error: "Too many incorrect codes. Lecturer access is locked for 15 minutes." }, { status: 429 });
        }
        return invalidCredentials();
      }

      const { data: authUser, error: authUserError } = await supabase.auth.admin.getUserById(lecturer.id);
      const email = authUser.user?.email;
      if (authUserError || !email) {
        return NextResponse.json({ error: "This lecturer account is not configured for sign-in." }, { status: 403 });
      }
      const { data: link, error: linkError } = await supabase.auth.admin.generateLink({
        type: "magiclink",
        email,
      });
      if (linkError || !link?.properties?.hashed_token) {
        return NextResponse.json({ error: "Lecturer sign-in could not be prepared." }, { status: 503 });
      }
      const { error: logError } = await supabase.from("login_attempts").insert({
        identifier: fullName,
        role,
        succeeded: true,
        ip_address: ip,
      });
      if (logError) return NextResponse.json({ error: "Lecturer sign-in could not be recorded." }, { status: 503 });
      return NextResponse.json({ tokenHash: link.properties.hashed_token, classId: requestedClassId });
    }

    if (role === "student") {
      const { data: sharedCode, error: sharedCodeError } = await supabase
        .from("class_access_codes")
        .select("id,class_id,code_hash,active,expires_at")
        .eq("code_hash", hashClassAccessCode(code))
        .maybeSingle();
      if (sharedCodeError) {
        return NextResponse.json(
          { error: "Student class access is not configured. Apply the latest database migration." },
          { status: 503 },
        );
      }

      if (sharedCode) {
        if (
          !sharedCode.active ||
          (sharedCode.expires_at && new Date(sharedCode.expires_at).getTime() <= Date.now())
        ) {
          return invalidCredentials();
        }

        const { data: targetClass, error: classError } = await supabase
          .from("classes")
          .select("id,status")
          .eq("id", sharedCode.class_id)
          .maybeSingle();
        if (classError || !targetClass) {
          return NextResponse.json({ error: "Class access could not be verified." }, { status: 503 });
        }
        if (targetClass.status === "scheduled" || targetClass.status === "published") {
          return NextResponse.json(
            { error: "This class has not started yet. Please wait until it is live." },
            { status: 409 },
          );
        }
        if (targetClass.status === "paused") {
          return NextResponse.json(
            { error: "This class is paused. Please wait for the administrator to resume it." },
            { status: 409 },
          );
        }
        if (targetClass.status !== "live") {
          return NextResponse.json({ error: "This class has ended or is unavailable." }, { status: 409 });
        }

        const email = `student-${randomUUID()}@students.greencentre.local`;
        const password = randomBytes(32).toString("hex");
        const { data: created, error: createError } = await supabase.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { full_name: fullName, role: "student" },
        });
        if (createError || !created.user) {
          return NextResponse.json({ error: "Student access could not be prepared." }, { status: 503 });
        }

        const { error: profileError } = await supabase.from("profiles").insert({
          id: created.user.id,
          role: "student",
          full_name: fullName,
          active: true,
        });
        if (profileError) {
          await supabase.auth.admin.deleteUser(created.user.id);
          return NextResponse.json({ error: "Student access could not be prepared." }, { status: 503 });
        }

        const { error: studentProfileError } = await supabase.from("student_profiles").insert({
          profile_id: created.user.id,
        });
        if (studentProfileError) {
          await supabase.auth.admin.deleteUser(created.user.id);
          return NextResponse.json({ error: "Student access could not be prepared." }, { status: 503 });
        }

        const { error: ticketError } = await supabase.from("class_join_tickets").upsert({
          profile_id: created.user.id,
          class_id: targetClass.id,
          class_access_code_id: sharedCode.id,
          access_code_id: null,
          expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        }, { onConflict: "profile_id,class_id" });
        if (ticketError) {
          await supabase.auth.admin.deleteUser(created.user.id);
          return NextResponse.json({ error: "Class access could not be prepared." }, { status: 503 });
        }

        const { error: enrollmentError } = await supabase.from("class_enrollments").upsert({
          class_id: targetClass.id,
          profile_id: created.user.id,
          source: "shared_access_code",
        }, { onConflict: "class_id,profile_id" });
        if (enrollmentError) {
          await supabase.auth.admin.deleteUser(created.user.id);
          return NextResponse.json({ error: "Student class enrollment could not be recorded." }, { status: 503 });
        }

        const { data: counted, error: countError } = await supabase.rpc(
          "increment_class_access_code_use",
          { target_code_id: sharedCode.id },
        );
        if (countError) {
          await supabase.auth.admin.deleteUser(created.user.id);
          return NextResponse.json({ error: "Class access could not be recorded." }, { status: 503 });
        }
        if (!counted) {
          await supabase.auth.admin.deleteUser(created.user.id);
          return invalidCredentials();
        }

        const { data: link, error: linkError } = await supabase.auth.admin.generateLink({
          type: "magiclink",
          email,
        });
        if (linkError || !link?.properties?.hashed_token) {
          await supabase.auth.admin.deleteUser(created.user.id);
          return NextResponse.json({ error: "Student sign-in could not be prepared." }, { status: 503 });
        }

        const { error: attemptError } = await supabase.from("login_attempts").insert({
          identifier: fullName,
          role,
          succeeded: true,
          ip_address: ip,
        });
        if (attemptError) {
          await supabase.auth.admin.deleteUser(created.user.id);
          return NextResponse.json({ error: "Student sign-in could not be recorded." }, { status: 503 });
        }

        return NextResponse.json({
          tokenHash: link.properties.hashed_token,
          classId: targetClass.id,
        });
      }
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("id, full_name, role, active")
      .eq("role", role)
      .eq("active", true)
      .eq("full_name", fullName)
      .maybeSingle();

    if (profileError) {
      return NextResponse.json({ error: "The sign-in service is unavailable." }, { status: 503 });
    }
    if (!profile) {
      const { error: logError } = await supabase.from("login_attempts").insert({
        identifier: fullName,
        role,
        succeeded: false,
        ip_address: ip,
      });
      if (logError) return NextResponse.json({ error: "The sign-in service is unavailable." }, { status: 503 });
      return invalidCredentials();
    }

    const { data: codes, error: codesError } = await supabase
      .from("access_codes")
      .select("id,code_hash,expires_at,active,max_uses,use_count")
      .eq("profile_id", profile.id)
      .eq("code_type", role)
      .eq("active", true);
    if (codesError) {
      return NextResponse.json({ error: "The sign-in service is unavailable." }, { status: 503 });
    }

    const validCode = (codes ?? []).find((entry) => {
      if (entry.expires_at && new Date(entry.expires_at).getTime() <= Date.now()) return false;
      if (entry.max_uses !== null && entry.use_count >= entry.max_uses) return false;
      return verifyAccessCode(code, entry.code_hash);
    });
    if (!validCode) {
      const { error: logError } = await supabase.from("login_attempts").insert({
        identifier: fullName,
        role,
        succeeded: false,
        ip_address: ip,
      });
      if (logError) return NextResponse.json({ error: "The sign-in service is unavailable." }, { status: 503 });
      return invalidCredentials();
    }

    let classId: string | null = null;
    if (role === "student") {
      if (!deviceHash || !/^[a-f0-9]{64}$/.test(deviceHash)) {
        return NextResponse.json({ error: "A device session could not be established." }, { status: 400 });
      }

      const { data: activeClass, error: liveClassError } = await supabase
        .from("classes")
        .select("id")
        .eq("status", "live")
        .limit(1)
        .maybeSingle();
      if (liveClassError) {
        return NextResponse.json({ error: "The class status could not be checked." }, { status: 503 });
      }
      if (!activeClass) {
        const { data: upcomingClass, error: upcomingError } = await supabase
          .from("classes")
          .select("id")
          .in("status", ["scheduled", "published"])
          .order("class_date", { ascending: true })
          .limit(1)
          .maybeSingle();
        if (upcomingError) {
          return NextResponse.json({ error: "The class schedule could not be checked." }, { status: 503 });
        }
        return NextResponse.json(
          { error: upcomingClass ? "The class has not started yet. Please wait." : "No live class is available." },
          { status: 409 },
        );
      }
      classId = activeClass.id;

      const { data: sessions, error: sessionsError } = await supabase
        .from("device_sessions")
        .select("id,device_hash")
        .eq("profile_id", profile.id)
        .eq("authorized", true)
        .is("revoked_at", null);
      if (sessionsError) {
        return NextResponse.json({ error: "The device session could not be checked." }, { status: 503 });
      }
      const matchingSession = (sessions ?? []).find((session) => session.device_hash === deviceHash);
      if ((sessions ?? []).length && !matchingSession) {
        return NextResponse.json({
          error: "A different device is already authorized. Ask the administrator to revoke that session.",
        }, { status: 409 });
      }
      if (matchingSession) {
        const { error } = await supabase
          .from("device_sessions")
          .update({ last_seen_at: new Date().toISOString(), access_code_id: validCode.id })
          .eq("id", matchingSession.id);
        if (error) return NextResponse.json({ error: "The device session could not be updated." }, { status: 503 });
      } else {
        const { error } = await supabase.from("device_sessions").insert({
          profile_id: profile.id,
          access_code_id: validCode.id,
          device_hash: deviceHash,
          authorized: true,
        });
        if (error) return NextResponse.json({ error: "The device session could not be created." }, { status: 503 });
      }

      const { error: ticketError } = await supabase.from("class_join_tickets").upsert({
        profile_id: profile.id,
        class_id: classId,
        class_access_code_id: null,
        access_code_id: validCode.id,
        expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      }, { onConflict: "profile_id,class_id" });
      if (ticketError) {
        return NextResponse.json({ error: "The class join could not be prepared." }, { status: 503 });
      }
      const { error: enrollmentError } = await supabase.from("class_enrollments").upsert({
        class_id: classId,
        profile_id: profile.id,
        source: "individual_access_code",
      }, { onConflict: "class_id,profile_id" });
      if (enrollmentError) {
        return NextResponse.json({ error: "Student class enrollment could not be recorded." }, { status: 503 });
      }
    }

    const { data: authUser, error: authUserError } = await supabase.auth.admin.getUserById(profile.id);
    const email = authUser.user?.email;
    if (authUserError || !email) {
      return NextResponse.json({ error: "This account is not configured for sign-in." }, { status: 403 });
    }

    const { data: link, error: linkError } = await supabase.auth.admin.generateLink({
      type: "magiclink",
      email,
    });
    if (linkError || !link?.properties?.hashed_token) {
      return NextResponse.json({ error: "Sign-in could not be prepared." }, { status: 500 });
    }

    const { error: countError } = await supabase
      .from("access_codes")
      .update({ use_count: validCode.use_count + 1 })
      .eq("id", validCode.id);
    if (countError) {
      return NextResponse.json({ error: "The access code use could not be recorded." }, { status: 503 });
    }

    const { error: attemptError } = await supabase.from("login_attempts").insert({
      identifier: fullName,
      role,
      succeeded: true,
      ip_address: ip,
    });
    if (attemptError) {
      return NextResponse.json({ error: "Sign-in could not be recorded." }, { status: 503 });
    }

    return NextResponse.json({ tokenHash: link.properties.hashed_token, classId });
  } catch {
    return NextResponse.json({ error: "The sign-in service is unavailable." }, { status: 503 });
  }
}
