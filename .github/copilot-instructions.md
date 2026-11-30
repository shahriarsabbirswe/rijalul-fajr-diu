# RIJALUL FAJR — DIU CHAPTER Development Rules (GitHub Copilot Instructions)

When generating or modifying code in this repository, strictly follow these architectural, security, linguistic, and Islamic-content rules:

1. **Locale-Aware Branding (Critical):**
   - English (`/en`): Primary brand name MUST be `RIJALUL FAJR`. Never override with Arabic.
   - Bangla (`/bn`): Primary brand name MUST be `রিজালুল ফজর`. NEVER render `رجال الفجر` in the header or primary branding when Bangla is selected.
   - Arabic (`/ar`): Primary brand name MUST be `رجال الفجر` and the layout MUST use `<html lang="ar" dir="rtl">` with CSS logical properties (`ms-*`, `me-*`, `ps-*`, `pe-*`, `text-start`, `text-end`, `rtl:rotate-180`).
   - Use `lib/i18n/brand.ts` and `components/branding/BrandWordmark.tsx` for all brand rendering.

2. **Terminology & Institutional Boundaries:**
   - Refer to RIJALUL FAJR as an **Initiative**, **Community**, **Activities**, **Guidelines**, and **Coordination**.
   - Use initiative- and community-centered language; avoid institutional labels.
   - NEVER claim official endorsement, operation, or approval from Daffodil International University (DIU).
   - Describe the current scope as the Stage 1 — YKSG-2 Hall Pilot; present expansion as planned or future.

3. **Security & Privacy-by-Design:**
   - NEVER use `localStorage` as a database or authorization store. All persistence goes through Supabase PostgreSQL with Row Level Security (RLS).
   - NEVER expose `SUPABASE_SERVICE_ROLE_KEY` in client components.
   - NEVER display participant phone numbers, personal identifiers, room numbers, buddy matches, or attendance publicly.
   - NEVER add demo login buttons, hardcoded credentials, or fabricated student/event data. Always render honest empty states when database counts are zero.

4. **Room Knocking Policy:**
   - Gentle door knocking is permitted ONLY when 100% of room occupants have explicitly consented (`knocking_allowed = true` in `room_consents`). One objection forbids knocking.
   - Never enter any room.

5. **Prayer Timetable:**
   - Always use `Asia/Dhaka` timezone.
   - Always distinguish `fajr_start_time` from `fajr_jamaat_time` and clearly display `verification_status` (`verified` vs `unverified`).
