# Green Centre Institute of Natural Medicine

A responsive public homepage for the Green Centre virtual learning platform.

## Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Supabase setup

Use the existing Green Centre Institute Supabase project (`czddsxcqebbveibvzavz`); do not create or substitute a project.

1. Copy `.env.example` to `.env.local` for local development.
2. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.
3. Before installing SQL, inspect the existing project's migration history, tables, policies, and storage bucket. Back up the project.
4. Apply `supabase/migrations/20261226152000_institute_platform.sql` in the Supabase SQL editor.
5. Apply `supabase/migrations/20261226155500_live_class_media_platform.sql`.
6. Apply `supabase/migrations/20261226165000_operational_class_access.sql`.
7. Apply `supabase/migrations/20261226174000_class_operations_and_lecturer_access.sql`.
8. Apply `supabase/migrations/20261226190000_public_class_status.sql`.
9. Set `ACCESS_CODE_PEPPER` to a stable, private random value. Rotating it invalidates all issued student and lecturer access codes.
10. Set `ADMIN_USERNAME` (defaults to `Adminj`), `ADMIN_EMAIL` to the administrator's Supabase Auth email, and `ADMIN_INITIAL_PASSWORD` using private environment settings, then run `npm run provision:admin`.

Never commit `.env.local` or the service-role key.

In GitHub Codespaces, configure values at repository **Settings → Secrets and variables → Codespaces**. Store the anon key and project URL as Codespaces variables if desired; keep `SUPABASE_SERVICE_ROLE_KEY`, `ACCESS_CODE_PEPPER`, `ADMIN_INITIAL_PASSWORD`, `LIVEKIT_API_SECRET`, and `MEDIA_OPERATOR_PASSWORD` as Codespaces secrets. The LiveKit URL, API key, admin email, and admin username are configuration values, not password material. Set `ADMIN_EMAIL=admingreencentre@gmail.com`.

These SQL files are ordered, one-time migrations; the initial schema and policy
creation statements are not safe to rerun manually. Back up an existing project,
check its migration history and schema, then apply each file once in chronological
order. Do not apply the initial schema migration over an existing installation
without first reconciling its tables and policies. After provisioning, remove
`ADMIN_INITIAL_PASSWORD` from the runtime environment.

The provisioning script does not reset an existing administrator's password; it
creates a password only for a new Auth user. Configure or reset an existing account
through a deliberate private Supabase Auth operation.

Students receive class-material access through an enrollment recorded after valid
class-code authentication. Live classroom chat, presentation state, and attendance
require an active participant in a live class. Student classroom access is rechecked
by a LiveKit-verified presence heartbeat every 10 seconds and expires after 30 seconds
without a successful verification.

LiveKit room creation, attendance closure, participant monitoring, audio/video, screen
sharing, and in-room chat require `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, and
`LIVEKIT_URL`. Class codes and chat are stored by Supabase; LiveKit data packets notify
connected participants, with stored messages used as the authoritative history.

Classroom presentation rendering currently supports PDFs. PowerPoint and Word files
must be converted to PDF before class; no third-party document conversion service is
configured or used. Keep uploaded learning materials in a private Supabase Storage
bucket.

Provisioned access routes:

- `/admin` — administrator dashboard
- `/lecturer` — lecturer dashboard
- `/student/dashboard` — student dashboard
- `/media` — private media control room

The administrator signs in with the configured username; `ADMIN_EMAIL` privately maps that username to the Supabase Auth account. The initial password is read only by the provisioning script and is not stored in application source.
The authorized media identity is `Clinton Ini`; its credential must remain private.

## Routes

- `/` — public homepage
- `/student-login` — student access entry
- `/lecturer-login` — lecturer access entry
- `/admin-login` — administrator access entry

Authentication and role routes use Supabase when environment variables are configured.

## Homepage data

The homepage reads class and announcement data from Supabase on each request. It
prioritizes live and paused classes, then the nearest upcoming class, then the most
recent ended class. With no Supabase configuration or class records, it shows neutral
empty states.
