# RIJALUL FAJR — DIU CHAPTER

A multilingual Next.js and Supabase web application for a voluntary, non-political student initiative. The current scope is **Stage 1 — YKSG-2 Hall Pilot**; the site does not claim official DIU endorsement or current operation across other halls or the Central Mosque.

## Technology

- Next.js App Router, React, TypeScript, and Tailwind CSS
- `next-intl` locales: English (`/en`), Bangla (`/bn`), and Arabic (`/ar`, RTL)
- Supabase PostgreSQL, Auth, and Row Level Security (RLS)
- Public pages use ISR: the homepage revalidates every 10 seconds, while activities and events revalidate every 60 seconds. The homepage shows only the active YKSG-2 location with a verified schedule.

## Public Routes

- `/[locale]` — Home, verified prayer timetable, hadith, and FAQ
- `/[locale]/about` — Initiative overview and institutional-boundary notice
- `/[locale]/activities` — Core and future activities, with unstarted activities marked Planned
- `/[locale]/wake-up` — Consent, request, privacy, and room-knocking guidance
- `/[locale]/guidelines` — Community guidelines
- `/[locale]/roadmap` — Five-stage pilot and expansion roadmap
- `/[locale]/events` — Published Supabase events and announcements, with honest empty states
- `/[locale]/join` — Registration for active locations
- `/[locale]/dashboard/login` — Participant login using the registered mobile number
- `/[locale]/dashboard` — Private participant dashboard for matches, schedules, notifications, preferences, and consent
- `/[locale]/contact` — Feedback and correction, withdrawal, and Wake-Up support requests
- `/[locale]/privacy` — Privacy, Wake-Up consent, and room policies

## Local Setup

Prerequisites: Node.js 20 or later, npm, and a Supabase project.

1. Install packages:

   ```powershell
   npm install
   ```

2. Copy `.env.example` to `.env.local`:

   ```powershell
   Copy-Item .env.example .env.local
   ```

3. Set the environment values in `.env.local`:

   - `NEXT_PUBLIC_SITE_URL`
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`

   The service-role key is server-only. Never prefix it with `NEXT_PUBLIC_`, use it in a Client Component, or commit `.env.local`.

4. Apply the database schema using one of these methods:

   - Without an authenticated, linked Supabase CLI, run `supabase/apply_all_pending.sql`, then migrations `0007_participant_wakeup_access.sql`, `0008_participant_dashboard_workflows.sql`, and `0009_phase3_complete_permissions.sql` in the Supabase SQL Editor.
   - Otherwise, apply migrations `0001_initial_schema.sql` through `0009_phase3_complete_permissions.sql` in filename order.

   The consolidated setup covers the initial schema through migration 0006. Migration 0007 adds private Wake-Up preferences, buddy-match consent fields, logs, notifications, change requests, and participant access policies. Migration 0008 adds participant dashboard workflows and requires mutual match consent plus a separate administrator approval before activation/contact disclosure. Existing active matches are reset to awaiting consent because prior scheduling assignments did not record a distinct administrator approval. Migration 0009 scopes coordinator policies to assigned locations, enforces approval before activation, prevents duplicate open matches in either participant order, and grants the required database permissions. If duplicate registration phone numbers exist, resolve them privately first; the scripts do not delete or merge participant data.

   If public pages return `42501` permission errors, run `supabase/fix_public_prayer_timetable_access.sql` in the Supabase SQL Editor to restore read-only grants and published/verified RLS policies for public content.

5. Create the first coordinator account:

   - Create and verify a user in **Supabase → Authentication → Users**.
   - Use that user's UUID and verified account details in the SQL below:

     ```sql
     INSERT INTO public.profiles (id, full_name, email, preferred_locale)
     VALUES ('<AUTH-USER-UUID>', '<COORDINATOR-NAME>', '<VERIFIED-USER-EMAIL>', 'en');

     INSERT INTO public.admin_roles (user_id, role, is_active)
     VALUES ('<AUTH-USER-UUID>', 'super_admin', TRUE);
     ```

   Do not create shared or demo credentials. Assign only the minimum required role to each coordinator.

6. Start the development server:

   ```powershell
   npm run dev
   ```

   Open `http://localhost:3000/en`, `/bn`, or `/ar`. The protected portal is at `/admin/login`.

## Roles and Privacy

The dashboard checks roles server-side and applies the same module permissions through RLS:

- `super_admin`
- `coordinator`
- `wakeup_coordinator`
- `content_manager`

Participant dashboard sessions are signed, HTTP-only cookies issued after a registered mobile number is matched. Login accepts Bangladeshi mobile numbers in local or +880/880 format and rate-limits failed attempts. Each dashboard request reads only the registration associated with that session; its Reference ID remains visible in the dashboard overview for coordinator support. Another participant's identity/details are fetched only after both match-specific consents; their phone number and actionable contact link are fetched and shown only for an active match with both consents and a separate administrator approval. The participant dashboard includes match consent/change requests, an Asia/Dhaka schedule, daily call status, notifications, preference controls, pause/resume, and withdrawal. Participant contact details and room-consent records are never published on public pages. Door knocking is prohibited unless every room occupant has explicitly consented and there are zero objections; entering rooms is prohibited.

## Vercel Deployment

1. Push the application to a private or public Git repository according to the project's privacy needs and import it into Vercel.
2. Configure all four environment variables in the Vercel project settings. Keep the service-role key server-only and configure it for Production and any authorized preview environments only.
3. Apply the Supabase migrations before promoting the deployment.
4. Set `NEXT_PUBLIC_SITE_URL` to the canonical production origin, redeploy, and verify localized routes, Auth redirects, RLS-protected dashboard modules, and the public empty states.
5. Do not use production participant data in preview deployments.

## Verification Checklist

Run before deployment:

```powershell
npx tsc --noEmit
npm run build
```

Also verify:

- English, Bangla, and Arabic branding; Arabic `lang`/`dir` and font rendering
- Locale switching preserves the current public route
- Only active locations with verified prayer schedules appear publicly; prayer times use `Asia/Dhaka`
- Registration rejects invalid or duplicate phone numbers and defaults to YKSG-2 when it is active
- An empty events table produces an empty state, not sample events or counts
- Each dashboard role sees only modules it is authorized to access
- Wake-Up consent can be paused or withdrawn, and room privacy rules remain visible
