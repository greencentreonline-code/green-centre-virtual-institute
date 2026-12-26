alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('admin','lecturer','student','media'));

alter table public.access_codes
  add column if not exists device_hash text,
  add column if not exists device_session_id text,
  add column if not exists last_used_at timestamptz;

create table if not exists public.media_profiles (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  display_name text not null default 'Clinton Ini',
  active boolean not null default true
);

create or replace function public.is_active_media()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.media_profiles mp
    join public.profiles p on p.id = mp.profile_id
    where mp.profile_id = auth.uid()
      and mp.active = true
      and p.active = true
      and p.role = 'media'
  )
$$;

create table if not exists public.device_sessions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  access_code_id uuid references public.access_codes(id) on delete set null,
  device_hash text not null,
  authorized boolean not null default true,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  last_seen_at timestamptz not null default now(),
  unique(profile_id, device_hash)
);

create table if not exists public.presentations (
  id uuid primary key default gen_random_uuid(),
  class_id uuid references public.classes(id) on delete cascade,
  title text not null,
  storage_bucket text not null default 'learning-materials',
  storage_path text not null,
  file_name text not null,
  mime_type text,
  file_size bigint,
  page_count integer,
  published boolean not null default false,
  uploaded_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.presentation_states (
  class_id uuid primary key references public.classes(id) on delete cascade,
  presentation_id uuid references public.presentations(id) on delete set null,
  current_page integer not null default 1,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);

create table if not exists public.room_events (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  actor_id uuid references public.profiles(id),
  event_type text not null,
  target_profile_id uuid references public.profiles(id),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.raised_hands (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles(id),
  unique(class_id, profile_id)
);

create index if not exists device_sessions_profile_idx on public.device_sessions(profile_id, authorized);
create index if not exists presentations_class_idx on public.presentations(class_id);
create index if not exists room_events_class_idx on public.room_events(class_id, created_at desc);
create index if not exists raised_hands_class_status_idx on public.raised_hands(class_id,status);

alter table public.media_profiles enable row level security;
alter table public.device_sessions enable row level security;
alter table public.presentations enable row level security;
alter table public.presentation_states enable row level security;
alter table public.room_events enable row level security;
alter table public.raised_hands enable row level security;

create policy media_profiles_admin_or_self on public.media_profiles
for select using (profile_id = auth.uid() or public.is_admin());

create policy device_sessions_admin_only on public.device_sessions
for all using (public.is_admin())
with check (public.is_admin());

create policy presentations_authorized on public.presentations
for select using (
  public.is_admin()
  or (
    published = true
    and exists (
      select 1 from public.classes c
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

create policy presentations_admin_manage on public.presentations
for all using (public.is_admin())
with check (public.is_admin());

create policy presentation_state_authorized on public.presentation_states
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
      )
  )
  or public.is_active_media()
);

create policy presentation_state_media_admin_manage on public.presentation_states
for all using (
  public.is_admin()
  or public.is_active_media()
)
with check (
  public.is_admin()
  or public.is_active_media()
);

create policy room_events_visible on public.room_events
for select using (
  public.is_admin()
  or actor_id = auth.uid()
  or target_profile_id = auth.uid()
  or public.is_active_media()
);

create policy room_events_authorized_manage on public.room_events
for insert with check (
  public.is_admin()
  or public.is_active_media()
);

create policy raised_hands_authorized on public.raised_hands
for select using (
  (profile_id = auth.uid() and public.is_student())
  or public.is_admin()
  or public.is_active_media()
);

create policy raised_hands_student_manage on public.raised_hands
for insert with check (
  profile_id = auth.uid()
  and public.is_student()
  and exists (
    select 1
    from public.classes c
    join public.class_participants cp on cp.class_id = c.id
    where c.id = raised_hands.class_id
      and c.status = 'live'
      and cp.profile_id = auth.uid()
      and cp.role = 'student'
      and cp.left_at is null
      and cp.connection_state = 'connected'
      and cp.presence_verified_at > now() - interval '30 seconds'
  )
);

create policy raised_hands_admin_media_resolve on public.raised_hands
for update using (
  public.is_admin()
  or public.is_active_media()
)
with check (
  public.is_admin()
  or public.is_active_media()
);
