import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;
const email = process.env.ADMIN_EMAIL;
const username = process.env.ADMIN_USERNAME || "Adminj";
const password = process.env.ADMIN_INITIAL_PASSWORD;

if (!url || !serviceRole) {
  throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
}
if (!email) {
  throw new Error("Set ADMIN_EMAIL to the administrator's Supabase auth email.");
}
if (!password) {
  throw new Error("Set ADMIN_INITIAL_PASSWORD in a private environment.");
}

const supabase = createClient(url, serviceRole, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const users = [];
for (let page = 1; ; page += 1) {
  const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 100 });
  if (error) throw error;
  users.push(...data.users);
  if (data.users.length < 100) break;
}

const matchingEmail = users.find(
  (item) => item.email?.toLowerCase() === email.toLowerCase(),
);
const matchingUsername = users.find(
  (item) => item.user_metadata?.username?.toLowerCase() === username.toLowerCase(),
);
if (
  matchingUsername &&
  matchingUsername.email?.toLowerCase() !== email.toLowerCase()
) {
  throw new Error("The administrator username is already assigned to another account. Verify ADMIN_EMAIL.");
}
let user = matchingEmail;

if (user) {
  const { data: existingProfile, error: existingProfileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (existingProfileError) throw existingProfileError;
  if (existingProfile && existingProfile.role !== "admin") {
    throw new Error("The configured administrator email belongs to a non-administrator account.");
  }
}

if (!user) {
  const { data: existingAdmins, error: existingAdminsError } = await supabase
    .from("profiles")
    .select("id")
    .eq("role", "admin")
    .limit(1);
  if (existingAdminsError) throw existingAdminsError;
  if (existingAdmins?.length) {
    throw new Error("An administrator profile already exists. Verify the configured administrator account before creating another.");
  }

  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: "Green Centre Administrator", role: "admin", username },
  });
  if (error) throw error;
  user = data.user;
}

if (!user) throw new Error("Administrator account could not be provisioned.");

const { error: metadataError } = await supabase.auth.admin.updateUserById(user.id, {
  ban_duration: "none",
  user_metadata: {
    ...user.user_metadata,
    full_name: "Green Centre Administrator",
    role: "admin",
    username,
  },
});
if (metadataError) throw metadataError;

const { error: profileError } = await supabase.from("profiles").upsert({
  id: user.id,
  role: "admin",
  full_name: "Green Centre Administrator",
  active: true,
});

if (profileError) throw profileError;
console.log(`Administrator account is provisioned for username ${username}.`);

const mediaEmail = process.env.MEDIA_OPERATOR_EMAIL;
const mediaPassword = process.env.MEDIA_OPERATOR_PASSWORD;
if (mediaEmail && mediaPassword) {
  let mediaUser = users.find((item) =>
    item.email?.toLowerCase() === mediaEmail.toLowerCase(),
  );
  if (!mediaUser) {
    const { data, error } = await supabase.auth.admin.createUser({
      email: mediaEmail,
      password: mediaPassword,
      email_confirm: true,
      user_metadata: { full_name: "Clinton Ini", role: "media" },
    });
    if (error) throw error;
    mediaUser = data.user;
  }
  if (mediaUser) {
    const { error: mediaProfileError } = await supabase.from("profiles").upsert({
      id: mediaUser.id,
      role: "media",
      full_name: "Clinton Ini",
      active: true,
    });
    if (mediaProfileError) throw mediaProfileError;
    const { error: mediaDetailsError } = await supabase.from("media_profiles").upsert({
      profile_id: mediaUser.id,
      display_name: "Clinton Ini",
      active: true,
    });
    if (mediaDetailsError) throw mediaDetailsError;
    console.log(`Media operator account is provisioned for Clinton Ini.`);
  }
}
