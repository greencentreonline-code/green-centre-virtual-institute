create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin','lecturer','student')),
  full_name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.lecturer_profiles (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  employee_number text unique,
  phone text,
  bio text,
  photo_path text,
  can_join_assigned_classes boolean not null default true
);

create table public.student_profiles (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  registration_number text unique,
  phone text,
  date_of_birth date,
  photo_path text
);

create table public.access_codes (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  code_type text not null check (code_type in ('student','lecturer')),
  code_hash text not null,
  expires_at timestamptz,
  active boolean not null default true,
  max_uses integer,
  use_count integer not null default 0,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique(profile_id, code_hash)
);

create table public.classes (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  topic text,
  description text,
  lecturer_id uuid references public.lecturer_profiles(profile_id),
  class_date date,
  start_time time,
  end_time time,
  timezone text not null default 'Africa/Lagos',
  status text not null default 'draft' check (status in ('draft','scheduled','published','live','ended','cancelled')),
  published_at timestamptz,
  started_at timestamptz,
  ended_at timestamptz,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.class_participants (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('lecturer','student')),
  joined_at timestamptz,
  left_at timestamptz,
  connection_state text not null default 'not_joined',
  presence_verified_at timestamptz,
  unique(class_id, profile_id)
);

create table public.class_enrollments (
  class_id uuid not null references public.classes(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  enrolled_at timestamptz not null default now(),
  source text not null default 'access_code',
  primary key (class_id, profile_id)
);

create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz,
  left_at timestamptz,
  duration_minutes integer not null default 0,
  source text not null default 'livekit',
  unique(class_id, profile_id)
);

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  published boolean not null default false,
  show_on_homepage boolean not null default false,
  show_in_dashboards boolean not null default true,
  publish_at timestamptz,
  published_at timestamptz,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.learning_materials (
  id uuid primary key default gen_random_uuid(),
  class_id uuid references public.classes(id) on delete cascade,
  title text not null,
  description text,
  storage_bucket text not null default 'learning-materials',
  storage_path text not null,
  file_name text not null,
  mime_type text,
  file_size bigint,
  published boolean not null default false,
  uploaded_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.class_records (
  id uuid primary key default gen_random_uuid(),
  class_id uuid unique not null references public.classes(id) on delete cascade,
  recording_status text not null default 'not_requested',
  minutes_status text not null default 'draft',
  livekit_room_name text unique,
  created_at timestamptz not null default now()
);

create table public.ai_minutes (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  summary text,
  key_points jsonb not null default '[]'::jsonb,
  questions_answers jsonb not null default '[]'::jsonb,
  conclusions text,
  consent_captured boolean not null default false,
  status text not null default 'draft' check (status in ('draft','pending_review','approved','delivered')),
  approved_by uuid references public.profiles(id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id),
  action text not null,
  entity_type text,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.login_attempts (
  id uuid primary key default gen_random_uuid(),
  identifier text not null,
  role text,
  succeeded boolean not null default false,
  ip_address text,
  created_at timestamptz not null default now()
);

create index profiles_role_active_idx on public.profiles(role, active);
create index access_codes_profile_active_idx on public.access_codes(profile_id, active);
create index classes_status_idx on public.classes(status);
create index classes_date_idx on public.classes(class_date);
create index announcements_public_idx on public.announcements(published, published_at desc);
create index class_participants_class_idx on public.class_participants(class_id);
create index attendance_class_idx on public.attendance(class_id);
create index learning_materials_class_idx on public.learning_materials(class_id);
create index login_attempts_failed_ip_idx
  on public.login_attempts(role, ip_address, created_at desc)
  where succeeded = false;

create or replace function public.current_profile_role()
returns text
language sql
stable
security definer
set search_path = public
as $$ select role from public.profiles where id = auth.uid() and active = true $$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path=public
as $$ select public.current_profile_role() = 'admin' $$;

create or replace function public.is_lecturer()
returns boolean language sql stable security definer set search_path=public
as $$ select public.current_profile_role() = 'lecturer' $$;

create or replace function public.is_student()
returns boolean language sql stable security definer set search_path=public
as $$ select public.current_profile_role() = 'student' $$;

create or replace function public.is_login_rate_limited(
  target_ip text,
  target_role text,
  target_window_start timestamptz,
  target_limit integer
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select count(*) >= greatest(target_limit, 1)
  from public.login_attempts
  where ip_address = target_ip
    and role = target_role
    and succeeded = false
    and created_at >= target_window_start
$$;

revoke all on function public.is_login_rate_limited(text, text, timestamptz, integer) from public, anon, authenticated;
grant execute on function public.is_login_rate_limited(text, text, timestamptz, integer) to service_role;

alter table public.profiles enable row level security;
alter table public.lecturer_profiles enable row level security;
alter table public.student_profiles enable row level security;
alter table public.access_codes enable row level security;
alter table public.classes enable row level security;
alter table public.class_participants enable row level security;
alter table public.attendance enable row level security;
alter table public.announcements enable row level security;
alter table public.learning_materials enable row level security;
alter table public.class_records enable row level security;
alter table public.ai_minutes enable row level security;
alter table public.activity_logs enable row level security;
alter table public.login_attempts enable row level security;
alter table public.class_enrollments enable row level security;

create policy profiles_self_read on public.profiles
for select using (id = auth.uid() or public.is_admin());
create policy profiles_admin_update on public.profiles
for update using (public.is_admin()) with check (public.is_admin());

create policy lecturer_profiles_self_admin on public.lecturer_profiles
for all using (profile_id = auth.uid() or public.is_admin()) with check (profile_id = auth.uid() or public.is_admin());
create policy student_profiles_self_admin on public.student_profiles
for all using (profile_id = auth.uid() or public.is_admin()) with check (profile_id = auth.uid() or public.is_admin());

create policy access_codes_admin on public.access_codes
for all using (public.is_admin()) with check (public.is_admin());

create policy classes_assigned_lecturer_or_admin on public.classes
for select using (
  (lecturer_id = auth.uid() and public.is_lecturer())
  or public.is_admin()
);
create policy classes_admin_manage on public.classes
for all using (public.is_admin()) with check (public.is_admin());

create policy participants_visible on public.class_participants
for select using (
  public.is_admin()
  or profile_id = auth.uid()
  or exists (
    select 1 from public.classes c
    where c.id = class_id
      and c.lecturer_id = auth.uid()
      and public.is_lecturer()
  )
);

create policy attendance_visible on public.attendance
for select using (
  public.is_admin()
  or profile_id = auth.uid()
  or exists (
    select 1 from public.classes c
    where c.id = class_id
      and c.lecturer_id = auth.uid()
      and public.is_lecturer()
  )
);
create policy attendance_server_manage on public.attendance
for all using (public.is_admin()) with check (public.is_admin());

create policy class_enrollments_self_admin on public.class_enrollments
for select using (
  public.is_admin()
  or (profile_id = auth.uid() and public.is_student())
);

create policy announcements_public_read on public.announcements
for select using (
  public.is_admin()
  or (
    published = true
    and (publish_at is null or publish_at <= now())
    and show_in_dashboards = true
  )
);
create policy announcements_admin_manage on public.announcements
for all using (public.is_admin()) with check (public.is_admin());

create policy materials_authorized_read on public.learning_materials
for select using (
  published = true
  and (
    public.is_admin()
    or exists (
      select 1 from public.class_enrollments ce
      where ce.class_id = learning_materials.class_id
        and ce.profile_id = auth.uid()
        and public.is_student()
    )
    or exists (
      select 1 from public.classes c
      where c.id = learning_materials.class_id
        and c.lecturer_id = auth.uid()
        and public.is_lecturer()
    )
  )
);
create policy materials_admin_manage on public.learning_materials
for all using (public.is_admin()) with check (public.is_admin());

create policy class_records_authorized on public.class_records
for select using (
  public.is_admin()
  or exists (
    select 1 from public.classes c
    where c.id = class_id
      and c.lecturer_id = auth.uid()
      and public.is_lecturer()
  )
);
create policy class_records_admin_manage on public.class_records
for all using (public.is_admin()) with check (public.is_admin());

create policy ai_minutes_visible on public.ai_minutes
for select using (
  public.is_admin()
  or exists (
    select 1 from public.classes c
    where c.id = class_id
      and c.lecturer_id = auth.uid()
      and public.is_lecturer()
  )
);
create policy ai_minutes_admin_manage on public.ai_minutes
for all using (public.is_admin()) with check (public.is_admin());

create policy activity_admin on public.activity_logs
for select using (public.is_admin());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'learning-materials',
  'learning-materials',
  false,
  52428800,
  array['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','text/plain']
)
on conflict (id) do update set
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy learning_materials_storage_admin
on storage.objects for all
using (bucket_id = 'learning-materials' and public.is_admin())
with check (bucket_id = 'learning-materials' and public.is_admin());
