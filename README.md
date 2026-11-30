# RIJALUL FAJR (رجال الفجر) — DIU CHAPTER

A multilingual (`English`, `বাংলা`, `العربية` with true RTL), privacy-first web application built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, **next-intl**, and **Supabase (PostgreSQL + Auth + RLS)** for the voluntary, non-political RIJALUL FAJR DIU Chapter initiative across multiple DIU locations.

## Local Development in VS Code

1. **Extract & Open Folder:** Extract `rijalul-fajr-diu.zip` and open the `rijalul-fajr-diu` folder in VS Code.
2. **Install Dependencies:**
   ```bash
   npm install
   ```
3. **Configure Environment Variables:**
   Copy `.env.example` to `.env.local` and fill in your Supabase URL, Anon Key, and Service Role Key:
   ```bash
   cp .env.example .env.local
   ```
4. **Apply Database Migrations in Supabase:**
   Run `supabase/migrations/0001_initial_schema.sql`, `supabase/migrations/0002_rls_policies.sql`, and `supabase/migrations/0003_multi_location_privacy_and_wakeup.sql` in order in your Supabase SQL Editor.
5. **Create First Super Admin:**
   - Create a verified user in **Supabase → Authentication → Users**.
   - Run the following SQL with that user's UUID:
     ```sql
     INSERT INTO public.profiles (id, full_name, email, preferred_locale)
     VALUES ('<USER-UUID>', 'Lead Coordinator', 'admin@example.com', 'en');

     INSERT INTO public.admin_roles (user_id, role, is_active)
     VALUES ('<USER-UUID>', 'super_admin', TRUE);
     ```
6. **Start Dev Server:**
   ```bash
   npm run dev
   ```
   Visit `http://localhost:3000/en`, `http://localhost:3000/bn`, `http://localhost:3000/ar`, or `http://localhost:3000/admin/login`.

## Using GitHub Copilot in VS Code
This repository includes `.github/copilot-instructions.md` so GitHub Copilot automatically respects locale-aware branding (`রিজালুল ফজর` in Bangla without Arabic override), true RTL layout rules, zero fake seed data, and Supabase RLS security boundaries as you expand dashboard modules.
