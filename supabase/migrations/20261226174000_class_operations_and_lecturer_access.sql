alter table public.classes
  add column if not exists announcement text;

alter table public.classes
  drop constraint if exists classes_status_check;

alter table public.classes
  add constraint classes_status_check
  check (status in ('draft','scheduled','published','live','paused','ended','cancelled'));

alter table public.access_codes
  add column if not exists class_id uuid references public.classes(id) on delete cascade,
  add column if not exists failed_attempts integer not null default 0,
  add column if not exists locked_until timestamptz;

alter table public.access_codes
  drop constraint if exists access_codes_failed_attempts_check;

alter table public.access_codes
  add constraint access_codes_failed_attempts_check check (failed_attempts >= 0);

create unique index if not exists access_codes_one_active_lecturer_class
  on public.access_codes(profile_id, class_id)
  where code_type = 'lecturer' and active = true and class_id is not null;

create index if not exists access_codes_lecturer_lockout_idx
  on public.access_codes(profile_id, class_id, locked_until)
  where code_type = 'lecturer' and active = true;

create or replace function public.rotate_lecturer_class_access_code(
  target_profile_id uuid,
  target_class_id uuid,
  target_code_hash text,
  target_expires_at timestamptz,
  target_admin_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  created_code_id uuid;
begin
  if not exists (
    select 1
    from public.classes
    where id = target_class_id
      and lecturer_id = target_profile_id
      and status in ('scheduled', 'published', 'live', 'paused')
  ) then
    raise exception 'Lecturer is not assigned to an available class';
  end if;

  update public.access_codes
  set active = false,
      revoked_at = now()
  where profile_id = target_profile_id
    and class_id = target_class_id
    and code_type = 'lecturer'
    and active = true;

  insert into public.access_codes (
    profile_id,
    class_id,
    code_type,
    code_hash,
    expires_at,
    active,
    created_by
  )
  values (
    target_profile_id,
    target_class_id,
    'lecturer',
    target_code_hash,
    target_expires_at,
    true,
    target_admin_id
  )
  returning id into created_code_id;

  return created_code_id;
end
$$;

revoke all on function public.rotate_lecturer_class_access_code(uuid, uuid, text, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.rotate_lecturer_class_access_code(uuid, uuid, text, timestamptz, uuid) to service_role;

create or replace function public.set_lecturer_class_access_code_active(
  target_code_id uuid,
  target_active boolean
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  target_class_id uuid;
  target_profile_id uuid;
  target_expires_at timestamptz;
begin
  select class_id, profile_id, expires_at
  into target_class_id, target_profile_id, target_expires_at
  from public.access_codes
  where id = target_code_id and code_type = 'lecturer' and class_id is not null
  for update;
  if not found then return null; end if;
  if target_active and target_expires_at is not null and target_expires_at <= now() then
    return null;
  end if;

  if target_active then
    update public.access_codes
    set active = false, revoked_at = now()
    where profile_id = target_profile_id
      and class_id = target_class_id
      and code_type = 'lecturer'
      and active = true
      and id <> target_code_id;
  end if;

  update public.access_codes
  set active = target_active,
      revoked_at = case when target_active then null else now() end,
      failed_attempts = 0,
      locked_until = null
  where id = target_code_id;

  return target_class_id;
end
$$;

revoke all on function public.set_lecturer_class_access_code_active(uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_lecturer_class_access_code_active(uuid, boolean) to service_role;

create or replace function public.record_lecturer_access_attempt(
  target_code_id uuid,
  credential_valid boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  access_code public.access_codes%rowtype;
  failed_count integer;
  new_lockout timestamptz := null;
begin
  select * into access_code
  from public.access_codes
  where id = target_code_id
    and code_type = 'lecturer'
    and class_id is not null
  for update;
  if not found then
    return jsonb_build_object('valid', false, 'locked_until', null);
  end if;

  if not access_code.active
    or (access_code.expires_at is not null and access_code.expires_at <= now())
    or (access_code.max_uses is not null and access_code.use_count >= access_code.max_uses)
  then
    return jsonb_build_object('valid', false, 'locked_until', access_code.locked_until);
  end if;

  if access_code.locked_until is not null and access_code.locked_until > now() then
    return jsonb_build_object('valid', false, 'locked_until', access_code.locked_until);
  end if;

  if credential_valid then
    update public.access_codes
    set use_count = use_count + 1,
        failed_attempts = 0,
        locked_until = null
    where id = target_code_id;
    return jsonb_build_object('valid', true, 'locked_until', null);
  end if;

  failed_count := access_code.failed_attempts + 1;
  if failed_count >= 5 then
    new_lockout := now() + interval '15 minutes';
    failed_count := 0;
  end if;
  update public.access_codes
  set failed_attempts = failed_count,
      locked_until = new_lockout
  where id = target_code_id;

  return jsonb_build_object('valid', false, 'locked_until', new_lockout);
end
$$;

revoke all on function public.record_lecturer_access_attempt(uuid, boolean) from public, anon, authenticated;
grant execute on function public.record_lecturer_access_attempt(uuid, boolean) to service_role;
