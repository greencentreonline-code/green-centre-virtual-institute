drop policy if exists published_public_classes on public.classes;
drop policy if exists classes_assigned_lecturer_or_admin on public.classes;

create policy classes_assigned_lecturer_or_admin
  on public.classes
  for select using (
    (lecturer_id = auth.uid() and public.is_lecturer())
    or (status = 'live' and public.is_active_media())
    or public.is_admin()
  );

revoke select on table public.classes from anon, PUBLIC;
grant select on table public.classes to authenticated;

create or replace view public.public_class_schedule
  with (security_barrier = true)
  as
  select
    id,
    title,
    topic,
    description,
    announcement,
    class_date,
    start_time,
    end_time,
    timezone,
    status,
    started_at,
    ended_at
  from public.classes
  where status in ('scheduled', 'published', 'live', 'paused', 'ended');

grant select on public.public_class_schedule to anon, authenticated;

create or replace view public.public_class_lecturers
  with (security_barrier = true)
  as
  select c.id as class_id, p.full_name
  from public.classes c
  join public.profiles p on p.id = c.lecturer_id
  where c.status in ('scheduled', 'published', 'live', 'paused', 'ended')
    and p.role = 'lecturer'
    and p.active = true;

grant select on public.public_class_lecturers to anon, authenticated;

revoke select on table public.announcements from anon, PUBLIC;
grant select on table public.announcements to authenticated;

create or replace view public.public_homepage_announcements
  with (security_barrier = true)
  as
  select id, body, published_at
  from public.announcements
  where published = true
    and show_on_homepage = true
    and (publish_at is null or publish_at <= now());

grant select on public.public_homepage_announcements to anon, authenticated;
