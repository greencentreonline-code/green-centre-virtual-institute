create table public.class_access_codes (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  code_hash text not null unique,
  expires_at timestamptz,
  active boolean not null default true,
  use_count integer not null default 0,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

create unique index class_access_codes_one_active_per_class
  on public.class_access_codes(class_id)
  where active = true;
create index class_access_codes_active_expiry_idx
  on public.class_access_codes(active, expires_at);

create table public.class_join_tickets (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  class_access_code_id uuid references public.class_access_codes(id) on delete set null,
  access_code_id uuid references public.access_codes(id) on delete set null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (profile_id, class_id),
  check (num_nonnulls(class_access_code_id, access_code_id) = 1)
);

create table public.class_messages (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index class_messages_class_created_idx
  on public.class_messages(class_id, created_at);

create or replace function public.increment_class_access_code_use(target_code_id uuid)
returns boolean
language sql
security definer
set search_path = public
as $$
  with updated as (
    update public.class_access_codes
    set use_count = use_count + 1
    where id = target_code_id
      and active = true
      and (expires_at is null or expires_at > now())
    returning id
  )
  select exists (select 1 from updated);
$$;

revoke all on function public.increment_class_access_code_use(uuid) from public, anon, authenticated;
grant execute on function public.increment_class_access_code_use(uuid) to service_role;

create or replace function public.rotate_class_access_code(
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
    select 1 from public.classes
    where id = target_class_id and status in ('scheduled', 'published', 'live')
  ) then
    raise exception 'Class is not eligible for an access code';
  end if;

  update public.class_access_codes
  set active = false, revoked_at = now()
  where class_id = target_class_id and active = true;

  insert into public.class_access_codes (
    class_id, code_hash, expires_at, active, created_by
  )
  values (
    target_class_id, target_code_hash, target_expires_at, true, target_admin_id
  )
  returning id into created_code_id;

  return created_code_id;
end
$$;

revoke all on function public.rotate_class_access_code(uuid, text, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.rotate_class_access_code(uuid, text, timestamptz, uuid) to service_role;

create or replace function public.set_class_access_code_active(target_code_id uuid, target_active boolean)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  target_class_id uuid;
  target_expires_at timestamptz;
begin
  select class_id, expires_at into target_class_id, target_expires_at
  from public.class_access_codes
  where id = target_code_id
  for update;
  if not found then return null; end if;
  if target_active and target_expires_at is not null and target_expires_at <= now() then
    return null;
  end if;

  if target_active then
    update public.class_access_codes
    set active = false, revoked_at = now()
    where class_id = target_class_id and active = true and id <> target_code_id;
  end if;

  update public.class_access_codes
  set active = target_active,
      revoked_at = case when target_active then null else now() end
  where id = target_code_id;

  return target_class_id;
end
$$;

revoke all on function public.set_class_access_code_active(uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_class_access_code_active(uuid, boolean) to service_role;

create or replace function public.close_class_participant(
  target_class_id uuid,
  target_profile_id uuid,
  target_connection_state text default 'left'
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  joined_at_value timestamptz;
  closed_at timestamptz := clock_timestamp();
begin
  if target_connection_state not in ('left', 'removed') then
    raise exception 'Invalid participant connection state';
  end if;

  select joined_at into joined_at_value
  from public.class_participants
  where class_id = target_class_id
    and profile_id = target_profile_id
    and left_at is null
  for update;
  if not found then return false; end if;

  if joined_at_value is not null then
    insert into public.attendance as existing_attendance (
      class_id, profile_id, joined_at, left_at, duration_minutes, source
    )
    values (
      target_class_id,
      target_profile_id,
      joined_at_value,
      closed_at,
      greatest(0, round(extract(epoch from (closed_at - joined_at_value)) / 60)::integer),
      'livekit'
    )
    on conflict (class_id, profile_id) do update
    set joined_at = excluded.joined_at,
        left_at = excluded.left_at,
        duration_minutes = existing_attendance.duration_minutes + excluded.duration_minutes,
        source = 'livekit';
  end if;

  update public.class_participants
  set left_at = closed_at,
      connection_state = target_connection_state
  where class_id = target_class_id
    and profile_id = target_profile_id
    and left_at is null;

  return true;
end
$$;

revoke all on function public.close_class_participant(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.close_class_participant(uuid, uuid, text) to service_role;

create or replace function public.close_class_participants(target_class_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  closed_at timestamptz := clock_timestamp();
begin
  perform 1
  from public.class_participants
  where class_id = target_class_id and left_at is null
  for update;

  insert into public.attendance as existing_attendance (
    class_id,
    profile_id,
    joined_at,
    left_at,
    duration_minutes,
    source
  )
  select
    cp.class_id,
    cp.profile_id,
    cp.joined_at,
    closed_at,
    greatest(0, round(extract(epoch from (closed_at - cp.joined_at)) / 60)::integer),
    'livekit'
  from public.class_participants cp
  where cp.class_id = target_class_id
    and cp.left_at is null
    and cp.joined_at is not null
  on conflict (class_id, profile_id) do update
  set joined_at = excluded.joined_at,
      left_at = excluded.left_at,
      duration_minutes = existing_attendance.duration_minutes + excluded.duration_minutes,
      source = 'livekit';

  update public.class_participants
  set left_at = closed_at,
      connection_state = 'left'
  where class_id = target_class_id
    and left_at is null;
end
$$;

revoke all on function public.close_class_participants(uuid) from public, anon, authenticated;
grant execute on function public.close_class_participants(uuid) to service_role;

create or replace function public.record_class_participant_presence(
  target_class_id uuid,
  target_profile_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  participant_joined_at timestamptz;
  participant_role text;
  participant_connection_state text;
begin
  select joined_at, role, connection_state
  into participant_joined_at, participant_role, participant_connection_state
  from public.class_participants
  where class_id = target_class_id
    and profile_id = target_profile_id
    and left_at is null
  for update;

  if not found then return null; end if;
  participant_joined_at := coalesce(participant_joined_at, clock_timestamp());

  if participant_connection_state <> 'connected' then
    insert into public.attendance as existing_attendance (
      class_id, profile_id, joined_at, left_at, duration_minutes, source
    )
    values (
      target_class_id, target_profile_id, participant_joined_at, null, 0, 'livekit'
    )
    on conflict (class_id, profile_id) do update
    set joined_at = excluded.joined_at,
        left_at = null,
        source = 'livekit';

    insert into public.room_events (class_id, actor_id, event_type, metadata)
    values (
      target_class_id,
      target_profile_id,
      'participant_connected',
      jsonb_build_object('role', participant_role)
    );
  end if;

  update public.class_participants
  set joined_at = participant_joined_at,
      connection_state = 'connected',
      presence_verified_at = clock_timestamp()
  where class_id = target_class_id
    and profile_id = target_profile_id
    and left_at is null;

  return true;
end
$$;

revoke all on function public.record_class_participant_presence(uuid, uuid) from public, anon, authenticated;
grant execute on function public.record_class_participant_presence(uuid, uuid) to service_role;

alter table public.class_access_codes enable row level security;
alter table public.class_join_tickets enable row level security;
alter table public.class_messages enable row level security;

create policy class_access_codes_admin
  on public.class_access_codes
  for all using (public.is_admin())
  with check (public.is_admin());

create policy class_join_tickets_self_or_admin
  on public.class_join_tickets
  for select using (
    public.is_admin()
    or (profile_id = auth.uid() and public.is_student())
  );

create policy class_messages_class_members_read
  on public.class_messages
  for select using (
    public.is_admin()
    or exists (
      select 1 from public.classes c
      where c.id = class_messages.class_id
        and c.status = 'live'
        and c.lecturer_id = auth.uid()
        and public.is_lecturer()
    )
    or exists (
      select 1
      from public.classes c
      join public.class_participants cp on cp.class_id = c.id
      where c.id = class_messages.class_id
        and c.status = 'live'
        and cp.profile_id = auth.uid()
        and cp.role = 'student'
        and cp.left_at is null
        and cp.connection_state = 'connected'
        and cp.presence_verified_at > now() - interval '30 seconds'
        and public.is_student()
    )
  );

create policy class_messages_class_members_insert
  on public.class_messages
  for insert with check (
    profile_id = auth.uid()
    and (
      public.is_admin()
      or public.is_lecturer()
      or public.is_student()
    )
    and (
      public.is_admin()
      or exists (
        select 1 from public.classes c
        where c.id = class_messages.class_id
          and c.status = 'live'
          and c.lecturer_id = auth.uid()
          and public.is_lecturer()
      )
      or exists (
        select 1
        from public.classes c
        join public.class_participants cp on cp.class_id = c.id
        where c.id = class_messages.class_id
          and c.status = 'live'
          and cp.profile_id = auth.uid()
          and cp.role = 'student'
          and cp.left_at is null
          and cp.connection_state = 'connected'
          and cp.presence_verified_at > now() - interval '30 seconds'
          and public.is_student()
      )
    )
  );

drop policy if exists presentations_authorized on public.presentations;
create policy presentations_authorized
  on public.presentations
  for select using (
    public.is_admin()
    or (
      presentations.published = true
      and exists (
        select 1
        from public.classes c
        where c.id = presentations.class_id
          and c.status = 'live'
          and (
            (c.lecturer_id = auth.uid() and public.is_lecturer())
            or exists (
              select 1 from public.class_participants cp
              where cp.class_id = c.id
                and cp.profile_id = auth.uid()
                and cp.role = 'student'
                and cp.left_at is null
                and cp.connection_state = 'connected'
                and cp.presence_verified_at > now() - interval '30 seconds'
                and public.is_student()
            )
            or public.is_active_media()
          )
      )
    )
  );

drop policy if exists presentation_state_authorized on public.presentation_states;
create policy presentation_state_authorized
  on public.presentation_states
  for select using (
    public.is_admin()
    or exists (
      select 1
      from public.classes c
      where c.id = presentation_states.class_id
        and c.status = 'live'
        and (
          (c.lecturer_id = auth.uid() and public.is_lecturer())
          or exists (
            select 1 from public.class_participants cp
            where cp.class_id = c.id
              and cp.profile_id = auth.uid()
              and cp.role = 'student'
              and cp.left_at is null
              and cp.connection_state = 'connected'
              and cp.presence_verified_at > now() - interval '30 seconds'
              and public.is_student()
          )
          or public.is_active_media()
        )
    )
  );

do $$
begin
  alter publication supabase_realtime add table public.class_participants;
exception
  when duplicate_object then null;
  when undefined_object then null;
end
$$;

do $$
begin
  alter publication supabase_realtime add table public.class_messages;
exception
  when duplicate_object then null;
  when undefined_object then null;
end
$$;
