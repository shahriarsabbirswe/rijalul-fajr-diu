-- Self-contained, rerunnable setup for the RIJALUL FAJR Supabase schema.
-- Run this instead of applying migrations 0001 through 0006 individually.
BEGIN;

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

DO $$ BEGIN
  CREATE TYPE public.app_locale AS ENUM ('en', 'bn', 'ar');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  CREATE TYPE public.admin_role_type AS ENUM (
    'super_admin', 'coordinator', 'wakeup_coordinator', 'content_manager',
    'diu_wide_coordinator', 'hall_coordinator', 'central_mosque_coordinator'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
ALTER TYPE public.admin_role_type ADD VALUE IF NOT EXISTS 'diu_wide_coordinator';
ALTER TYPE public.admin_role_type ADD VALUE IF NOT EXISTS 'hall_coordinator';
ALTER TYPE public.admin_role_type ADD VALUE IF NOT EXISTS 'central_mosque_coordinator';
DO $$ BEGIN
  CREATE TYPE public.participation_type AS ENUM ('regular', 'volunteer', 'both');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  CREATE TYPE public.wakeup_preference_type AS ENUM ('caller', 'seeker', 'both', 'none');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  CREATE TYPE public.registration_status AS ENUM ('pending', 'active', 'inactive', 'withdrawn');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  CREATE TYPE public.activity_category AS ENUM ('core', 'future');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  CREATE TYPE public.lifecycle_status AS ENUM ('planned', 'active', 'completed', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  CREATE TYPE public.wakeup_request_status AS ENUM ('active', 'paused', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  CREATE TYPE public.buddy_match_status AS ENUM (
    'pending', 'awaiting_consent', 'active', 'paused', 'cancelled'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  CREATE TYPE public.feedback_category AS ENUM (
    'suggestion', 'question', 'wakeup_support', 'privacy_request'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  CREATE TYPE public.feedback_status AS ENUM ('open', 'in_review', 'resolved');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  CREATE TYPE public.prayer_verification_status AS ENUM ('unverified', 'verified');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE SEQUENCE IF NOT EXISTS public.registration_ref_seq START WITH 1001;

CREATE TABLE IF NOT EXISTS public.halls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_bn TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  preferred_locale public.app_locale NOT NULL DEFAULT 'en',
  hall_id UUID REFERENCES public.halls(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.admin_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  role public.admin_role_type NOT NULL,
  assigned_hall_id UUID REFERENCES public.halls(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_id TEXT NOT NULL UNIQUE DEFAULT (
    'RF-' || TO_CHAR(NOW() AT TIME ZONE 'Asia/Dhaka', 'YYYY') || '-' ||
    LPAD(NEXTVAL('public.registration_ref_seq')::TEXT, 4, '0')
  ),
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) BETWEEN 2 AND 120),
  department TEXT NOT NULL CHECK (char_length(trim(department)) BETWEEN 2 AND 100),
  hall_id UUID NOT NULL REFERENCES public.halls(id) ON DELETE RESTRICT,
  floor_number SMALLINT CHECK (floor_number BETWEEN 1 AND 25),
  phone_number TEXT NOT NULL CHECK (phone_number ~ '^01[3-9][0-9]{8}$'),
  preferred_locale public.app_locale NOT NULL DEFAULT 'bn',
  participation_preference public.participation_type NOT NULL DEFAULT 'regular',
  volunteer_interest BOOLEAN NOT NULL DEFAULT FALSE,
  wakeup_preference public.wakeup_preference_type NOT NULL DEFAULT 'none',
  privacy_consent BOOLEAN NOT NULL CHECK (privacy_consent = TRUE),
  privacy_consent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  wakeup_consent BOOLEAN NOT NULL DEFAULT FALSE,
  status public.registration_status NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.volunteers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id UUID NOT NULL UNIQUE REFERENCES public.registrations(id) ON DELETE CASCADE,
  assigned_role TEXT,
  floor_responsibility SMALLINT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.wakeup_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id UUID NOT NULL UNIQUE REFERENCES public.registrations(id) ON DELETE CASCADE,
  role_preference public.wakeup_preference_type NOT NULL CHECK (role_preference <> 'none'),
  floor_number SMALLINT CHECK (floor_number BETWEEN 1 AND 25),
  max_seekers SMALLINT NOT NULL DEFAULT 3 CHECK (max_seekers BETWEEN 1 AND 3),
  consent_granted BOOLEAN NOT NULL DEFAULT TRUE,
  consent_withdrawn_at TIMESTAMPTZ,
  status public.wakeup_request_status NOT NULL DEFAULT 'active',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.buddy_matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  caller_registration_id UUID NOT NULL REFERENCES public.registrations(id) ON DELETE CASCADE,
  seeker_registration_id UUID NOT NULL REFERENCES public.registrations(id) ON DELETE CASCADE,
  backup_caller_registration_id UUID REFERENCES public.registrations(id) ON DELETE SET NULL,
  caller_consent BOOLEAN NOT NULL DEFAULT FALSE,
  seeker_consent BOOLEAN NOT NULL DEFAULT FALSE,
  status public.buddy_match_status NOT NULL DEFAULT 'awaiting_consent',
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (caller_registration_id <> seeker_registration_id),
  CHECK (
    backup_caller_registration_id IS NULL
    OR backup_caller_registration_id <> seeker_registration_id
  ),
  UNIQUE (caller_registration_id, seeker_registration_id)
);

CREATE TABLE IF NOT EXISTS public.room_consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hall_id UUID NOT NULL REFERENCES public.halls(id) ON DELETE RESTRICT,
  room_number TEXT NOT NULL CHECK (char_length(trim(room_number)) BETWEEN 1 AND 20),
  floor_number SMALLINT CHECK (floor_number BETWEEN 1 AND 25),
  total_occupants SMALLINT NOT NULL CHECK (total_occupants BETWEEN 1 AND 12),
  consented_occupants SMALLINT NOT NULL DEFAULT 0 CHECK (consented_occupants >= 0),
  objection_count SMALLINT NOT NULL DEFAULT 0 CHECK (objection_count >= 0),
  knocking_allowed BOOLEAN GENERATED ALWAYS AS (
    total_occupants > 0
    AND consented_occupants = total_occupants
    AND objection_count = 0
  ) STORED,
  verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  last_verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (consented_occupants <= total_occupants),
  UNIQUE (hall_id, room_number)
);

CREATE TABLE IF NOT EXISTS public.activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  category public.activity_category NOT NULL DEFAULT 'core',
  status public.lifecycle_status NOT NULL DEFAULT 'planned',
  title_en TEXT NOT NULL,
  title_bn TEXT NOT NULL,
  title_ar TEXT NOT NULL,
  description_en TEXT NOT NULL,
  description_bn TEXT NOT NULL,
  description_ar TEXT NOT NULL,
  display_order INT NOT NULL DEFAULT 0,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hall_id UUID REFERENCES public.halls(id) ON DELETE SET NULL,
  title_en TEXT NOT NULL,
  title_bn TEXT NOT NULL,
  title_ar TEXT NOT NULL,
  description_en TEXT NOT NULL,
  description_bn TEXT NOT NULL,
  description_ar TEXT NOT NULL,
  event_date DATE NOT NULL,
  event_time TIME NOT NULL,
  location_en TEXT NOT NULL,
  location_bn TEXT NOT NULL,
  location_ar TEXT NOT NULL,
  capacity INT CHECK (capacity IS NULL OR capacity > 0),
  registration_open BOOLEAN NOT NULL DEFAULT FALSE,
  status public.lifecycle_status NOT NULL DEFAULT 'planned',
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.event_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) BETWEEN 2 AND 120),
  registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title_en TEXT NOT NULL,
  title_bn TEXT NOT NULL,
  title_ar TEXT NOT NULL,
  body_en TEXT NOT NULL,
  body_bn TEXT NOT NULL,
  body_ar TEXT NOT NULL,
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  published_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.announcements
  ADD COLUMN IF NOT EXISTS hall_id UUID REFERENCES public.halls(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.prayer_times (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hall_id UUID NOT NULL UNIQUE REFERENCES public.halls(id) ON DELETE CASCADE,
  timezone TEXT NOT NULL DEFAULT 'Asia/Dhaka',
  fajr_start_time TIME,
  fajr_jamaat_time TIME,
  zuhr_time TIME,
  asr_time TIME,
  maghrib_note_en TEXT,
  maghrib_note_bn TEXT,
  maghrib_note_ar TEXT,
  isha_time TIME,
  verification_status public.prayer_verification_status NOT NULL DEFAULT 'unverified',
  effective_date DATE NOT NULL DEFAULT (NOW() AT TIME ZONE 'Asia/Dhaka')::DATE,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category public.feedback_category NOT NULL,
  is_anonymous BOOLEAN NOT NULL DEFAULT FALSE,
  sender_name TEXT,
  message TEXT NOT NULL CHECK (char_length(trim(message)) BETWEEN 5 AND 2000),
  status public.feedback_status NOT NULL DEFAULT 'open',
  handled_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.site_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_role public.admin_role_type,
  action TEXT NOT NULL,
  target_table TEXT NOT NULL,
  target_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Fill columns added by older deployments without overwriting existing data.
ALTER TABLE public.halls
  ADD COLUMN IF NOT EXISTS code TEXT,
  ADD COLUMN IF NOT EXISTS name_en TEXT,
  ADD COLUMN IF NOT EXISTS name_bn TEXT,
  ADD COLUMN IF NOT EXISTS name_ar TEXT,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS location_kind TEXT NOT NULL DEFAULT 'residential_hall'
    CHECK (location_kind IN ('residential_hall', 'central_mosque')),
  ADD COLUMN IF NOT EXISTS launch_status TEXT NOT NULL DEFAULT 'planned'
    CHECK (launch_status IN ('planned', 'active', 'completed', 'cancelled'));

ALTER TABLE public.registrations
  ADD COLUMN IF NOT EXISTS reference_id TEXT DEFAULT (
    'RF-' || TO_CHAR(NOW() AT TIME ZONE 'Asia/Dhaka', 'YYYY') || '-' ||
    LPAD(NEXTVAL('public.registration_ref_seq')::TEXT, 4, '0')
  ),
  ADD COLUMN IF NOT EXISTS phone_number TEXT,
  ADD COLUMN IF NOT EXISTS department TEXT,
  ADD COLUMN IF NOT EXISTS floor_number SMALLINT,
  ADD COLUMN IF NOT EXISTS preferred_locale public.app_locale DEFAULT 'bn',
  ADD COLUMN IF NOT EXISTS participation_preference public.participation_type DEFAULT 'regular',
  ADD COLUMN IF NOT EXISTS volunteer_interest BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS wakeup_preference public.wakeup_preference_type DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS privacy_consent BOOLEAN,
  ADD COLUMN IF NOT EXISTS privacy_consent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS wakeup_consent BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS status public.registration_status DEFAULT 'pending';

ALTER TABLE public.wakeup_requests
  ADD COLUMN IF NOT EXISTS floor_number SMALLINT,
  ADD COLUMN IF NOT EXISTS max_seekers SMALLINT NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS consent_granted BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS consent_withdrawn_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS status public.wakeup_request_status NOT NULL DEFAULT 'active';

ALTER TABLE public.buddy_matches
  ADD COLUMN IF NOT EXISTS backup_caller_registration_id UUID,
  ADD COLUMN IF NOT EXISTS caller_consent BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS seeker_consent BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS status public.buddy_match_status NOT NULL DEFAULT 'awaiting_consent';

ALTER TABLE public.room_consents
  ADD COLUMN IF NOT EXISTS floor_number SMALLINT,
  ADD COLUMN IF NOT EXISTS total_occupants SMALLINT,
  ADD COLUMN IF NOT EXISTS consented_occupants SMALLINT,
  ADD COLUMN IF NOT EXISTS objection_count SMALLINT;

ALTER TABLE public.room_consents
  ADD COLUMN IF NOT EXISTS knocking_allowed BOOLEAN GENERATED ALWAYS AS (
    total_occupants > 0
    AND consented_occupants = total_occupants
    AND objection_count = 0
  ) STORED;

ALTER TABLE public.activities
  ADD COLUMN IF NOT EXISTS category public.activity_category,
  ADD COLUMN IF NOT EXISTS status public.lifecycle_status NOT NULL DEFAULT 'planned',
  ADD COLUMN IF NOT EXISTS display_order INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_published BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS status public.lifecycle_status NOT NULL DEFAULT 'planned',
  ADD COLUMN IF NOT EXISTS is_published BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.event_registrations
  ADD COLUMN IF NOT EXISTS registered_at TIMESTAMPTZ;

ALTER TABLE public.announcements
  ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS is_published BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ;

ALTER TABLE public.prayer_times
  ADD COLUMN IF NOT EXISTS timezone TEXT NOT NULL DEFAULT 'Asia/Dhaka',
  ADD COLUMN IF NOT EXISTS fajr_start_time TIME,
  ADD COLUMN IF NOT EXISTS fajr_jamaat_time TIME,
  ADD COLUMN IF NOT EXISTS verification_status public.prayer_verification_status NOT NULL DEFAULT 'unverified',
  ADD COLUMN IF NOT EXISTS effective_date DATE DEFAULT (NOW() AT TIME ZONE 'Asia/Dhaka')::DATE;

ALTER TABLE public.feedback
  ADD COLUMN IF NOT EXISTS is_anonymous BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS sender_name TEXT,
  ADD COLUMN IF NOT EXISTS status public.feedback_status NOT NULL DEFAULT 'open';

ALTER TABLE public.audit_logs
  ADD COLUMN IF NOT EXISTS actor_role public.admin_role_type,
  ADD COLUMN IF NOT EXISTS target_id UUID,
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::JSONB;

ALTER TABLE public.halls
  ADD COLUMN IF NOT EXISTS id UUID DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS id UUID DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS full_name TEXT,
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS preferred_locale public.app_locale,
  ADD COLUMN IF NOT EXISTS hall_id UUID,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;

ALTER TABLE public.admin_roles
  ADD COLUMN IF NOT EXISTS id UUID DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS user_id UUID,
  ADD COLUMN IF NOT EXISTS role public.admin_role_type,
  ADD COLUMN IF NOT EXISTS assigned_hall_id UUID,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS assigned_by UUID,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;

ALTER TABLE public.registrations
  ADD COLUMN IF NOT EXISTS id UUID DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS full_name TEXT,
  ADD COLUMN IF NOT EXISTS hall_id UUID,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;

ALTER TABLE public.volunteers
  ADD COLUMN IF NOT EXISTS id UUID DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS registration_id UUID,
  ADD COLUMN IF NOT EXISTS assigned_role TEXT,
  ADD COLUMN IF NOT EXISTS floor_responsibility SMALLINT,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;

ALTER TABLE public.wakeup_requests
  ADD COLUMN IF NOT EXISTS id UUID DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS registration_id UUID,
  ADD COLUMN IF NOT EXISTS role_preference public.wakeup_preference_type,
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;

ALTER TABLE public.buddy_matches
  ADD COLUMN IF NOT EXISTS id UUID DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS caller_registration_id UUID,
  ADD COLUMN IF NOT EXISTS seeker_registration_id UUID,
  ADD COLUMN IF NOT EXISTS assigned_by UUID,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;

ALTER TABLE public.room_consents
  ADD COLUMN IF NOT EXISTS id UUID DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS hall_id UUID,
  ADD COLUMN IF NOT EXISTS room_number TEXT,
  ADD COLUMN IF NOT EXISTS verified_by UUID,
  ADD COLUMN IF NOT EXISTS last_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;

ALTER TABLE public.activities
  ADD COLUMN IF NOT EXISTS id UUID DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS slug TEXT,
  ADD COLUMN IF NOT EXISTS title_en TEXT,
  ADD COLUMN IF NOT EXISTS title_bn TEXT,
  ADD COLUMN IF NOT EXISTS title_ar TEXT,
  ADD COLUMN IF NOT EXISTS description_en TEXT,
  ADD COLUMN IF NOT EXISTS description_bn TEXT,
  ADD COLUMN IF NOT EXISTS description_ar TEXT,
  ADD COLUMN IF NOT EXISTS updated_by UUID,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS id UUID DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS hall_id UUID,
  ADD COLUMN IF NOT EXISTS title_en TEXT,
  ADD COLUMN IF NOT EXISTS title_bn TEXT,
  ADD COLUMN IF NOT EXISTS title_ar TEXT,
  ADD COLUMN IF NOT EXISTS description_en TEXT,
  ADD COLUMN IF NOT EXISTS description_bn TEXT,
  ADD COLUMN IF NOT EXISTS description_ar TEXT,
  ADD COLUMN IF NOT EXISTS event_date DATE,
  ADD COLUMN IF NOT EXISTS event_time TIME,
  ADD COLUMN IF NOT EXISTS location_en TEXT,
  ADD COLUMN IF NOT EXISTS location_bn TEXT,
  ADD COLUMN IF NOT EXISTS location_ar TEXT,
  ADD COLUMN IF NOT EXISTS capacity INT,
  ADD COLUMN IF NOT EXISTS registration_open BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS created_by UUID,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;

ALTER TABLE public.event_registrations
  ADD COLUMN IF NOT EXISTS id UUID DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS event_id UUID,
  ADD COLUMN IF NOT EXISTS full_name TEXT;

ALTER TABLE public.announcements
  ADD COLUMN IF NOT EXISTS id UUID DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS title_en TEXT,
  ADD COLUMN IF NOT EXISTS title_bn TEXT,
  ADD COLUMN IF NOT EXISTS title_ar TEXT,
  ADD COLUMN IF NOT EXISTS body_en TEXT,
  ADD COLUMN IF NOT EXISTS body_bn TEXT,
  ADD COLUMN IF NOT EXISTS body_ar TEXT,
  ADD COLUMN IF NOT EXISTS created_by UUID,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;

ALTER TABLE public.prayer_times
  ADD COLUMN IF NOT EXISTS id UUID DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS hall_id UUID,
  ADD COLUMN IF NOT EXISTS zuhr_time TIME,
  ADD COLUMN IF NOT EXISTS asr_time TIME,
  ADD COLUMN IF NOT EXISTS maghrib_note_en TEXT,
  ADD COLUMN IF NOT EXISTS maghrib_note_bn TEXT,
  ADD COLUMN IF NOT EXISTS maghrib_note_ar TEXT,
  ADD COLUMN IF NOT EXISTS isha_time TIME,
  ADD COLUMN IF NOT EXISTS updated_by UUID,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;

ALTER TABLE public.feedback
  ADD COLUMN IF NOT EXISTS id UUID DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS category public.feedback_category,
  ADD COLUMN IF NOT EXISTS message TEXT,
  ADD COLUMN IF NOT EXISTS handled_by UUID,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;

ALTER TABLE public.site_settings
  ADD COLUMN IF NOT EXISTS key TEXT,
  ADD COLUMN IF NOT EXISTS value JSONB,
  ADD COLUMN IF NOT EXISTS updated_by UUID,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;

ALTER TABLE public.audit_logs
  ADD COLUMN IF NOT EXISTS id UUID DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS actor_id UUID,
  ADD COLUMN IF NOT EXISTS action TEXT,
  ADD COLUMN IF NOT EXISTS target_table TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ;

-- Do not remove, merge, or silently rewrite participant records to resolve duplicates.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.registrations
    WHERE phone_number IS NOT NULL
    GROUP BY phone_number
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION
      'Duplicate registration phone numbers exist. Resolve them privately before rerunning this script.';
  END IF;
END $$;

ALTER TABLE public.registrations DROP COLUMN IF EXISTS student_id;
ALTER TABLE public.event_registrations DROP COLUMN IF EXISTS student_id;
ALTER TABLE public.feedback DROP COLUMN IF EXISTS student_id;

CREATE INDEX IF NOT EXISTS idx_registrations_hall_status
  ON public.registrations (hall_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_registrations_phone_number_unique
  ON public.registrations (phone_number);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at
  ON public.audit_logs (created_at DESC);

UPDATE public.halls AS legacy_location
SET code = 'DIU-CENTRAL-MOSQUE',
    name_en = 'DIU Central Mosque',
    name_bn = 'DIU কেন্দ্রীয় মসজিদ',
    name_ar = 'مسجد DIU المركزي'
WHERE legacy_location.code = 'CENTRAL-MOSQUE'
  AND NOT EXISTS (
    SELECT 1
    FROM public.halls AS current_location
    WHERE current_location.code = 'DIU-CENTRAL-MOSQUE'
  );

UPDATE public.halls AS legacy_location
SET is_active = FALSE
WHERE legacy_location.code = 'CENTRAL-MOSQUE'
  AND EXISTS (
    SELECT 1
    FROM public.halls AS current_location
    WHERE current_location.code = 'DIU-CENTRAL-MOSQUE'
  );

INSERT INTO public.halls (
  code, name_en, name_bn, name_ar, location_kind, launch_status, is_active
)
VALUES
  (
    'YKSG-2',
    'YKSG-2',
    'YKSG-2',
    'YKSG-2',
    'residential_hall',
    'planned',
    TRUE
  ),
  (
    'YKSG-1',
    'YKSG-1',
    'YKSG-1',
    'YKSG-1',
    'residential_hall',
    'planned',
    TRUE
  ),
  (
    'YKSG-3',
    'YKSG-3',
    'YKSG-3',
    'YKSG-3',
    'residential_hall',
    'planned',
    TRUE
  ),
  (
    'DIU-CENTRAL-MOSQUE',
    'DIU Central Mosque',
    'DIU কেন্দ্রীয় মসজিদ',
    'مسجد DIU المركزي',
    'central_mosque',
    'planned',
    TRUE
  )
ON CONFLICT (code) DO UPDATE SET
  name_en = EXCLUDED.name_en,
  name_bn = EXCLUDED.name_bn,
  name_ar = EXCLUDED.name_ar,
  location_kind = EXCLUDED.location_kind,
  is_active = TRUE;

UPDATE public.halls
SET name_en = code,
    name_bn = code,
    name_ar = code,
    location_kind = 'residential_hall'
WHERE code IN ('YKSG-1', 'YKSG-2', 'YKSG-3');

UPDATE public.halls
SET name_en = 'DIU Central Mosque',
    name_bn = 'DIU কেন্দ্রীয় মসজিদ',
    name_ar = 'مسجد DIU المركزي',
    location_kind = 'central_mosque',
    launch_status = 'planned',
    is_active = TRUE
WHERE code = 'DIU-CENTRAL-MOSQUE';

UPDATE public.halls
SET is_active = FALSE
WHERE code NOT IN ('YKSG-1', 'YKSG-2', 'YKSG-3', 'DIU-CENTRAL-MOSQUE');

INSERT INTO public.site_settings (key, value)
VALUES
  ('registration_open', '{"enabled": true}'::JSONB),
  ('public_contact_notice', '{"mosque_meeting": "Request meeting details through Contact"}'::JSONB)
ON CONFLICT DO NOTHING;

INSERT INTO public.activities (
  slug, category, status,
  title_en, title_bn, title_ar,
  description_en, description_bn, description_ar,
  display_order, is_published
)
VALUES
  (
    'fajr-together', 'core', 'planned',
    'Fajr Together', 'একসাথে ফজর', 'الفجر معًا',
    'Planned: a voluntary YKSG-2 Hall pilot activity centered on praying Fajr together.',
    'পরিকল্পিত: YKSG-2 হল পাইলটের একটি স্বেচ্ছামূলক কার্যক্রম, যার কেন্দ্রবিন্দু একসাথে ফজর আদায়।',
    'مخطط له: نشاط تطوعي ضمن المرحلة التجريبية في سكن YKSG-2، يركز على أداء صلاة الفجر جماعة.',
    1, TRUE
  ),
  (
    'after-fajr-circle', 'core', 'planned',
    'After Fajr Circle', 'ফজরের পর সার্কেল', 'حلقة ما بعد الفجر',
    'Planned: an optional, brief circle for reflection and beneficial learning after Fajr.',
    'পরিকল্পিত: ফজরের পর চিন্তা-ভাবনা ও উপকারী জ্ঞানচর্চার জন্য সংক্ষিপ্ত ঐচ্ছিক আলোচনা।',
    'مخطط له: حلقة قصيرة اختيارية للتأمل والتعلم النافع بعد صلاة الفجر.',
    2, TRUE
  ),
  (
    'brotherhood-breakfast', 'core', 'planned',
    'Mutual Support Breakfast', 'পারস্পরিক সহায়তার নাশতা', 'إفطار الدعم المتبادل',
    'Planned: an optional shared breakfast that encourages kindness and fellowship.',
    'পরিকল্পিত: সৌহার্দ্য ও পারস্পরিক সহায়তা বাড়াতে ঐচ্ছিকভাবে একসাথে নাশতা।',
    'مخطط له: إفطار جماعي اختياري يعزز الألفة والدعم المتبادل.',
    3, TRUE
  ),
  (
    'fajr-and-focus', 'core', 'planned',
    'Fajr & Focus', 'ফজর ও মনোযোগ', 'الفجر والتركيز',
    'Planned: a quiet, optional post-Fajr period for study and setting daily intentions.',
    'পরিকল্পিত: পড়াশোনা ও দিনের লক্ষ্য নির্ধারণের জন্য ফজরের পর শান্ত, ঐচ্ছিক সময়।',
    'مخطط له: وقت هادئ واختياري بعد الفجر للدراسة وتحديد أهداف اليوم.',
    4, TRUE
  ),
  (
    'sunrise-walk', 'future', 'planned',
    'Sunrise Walk', 'সূর্যোদয়ের পদযাত্রা', 'مسيرة الشروق',
    'Planned future activity: a walk after sunrise, subject to safety and participant interest.',
    'ভবিষ্যৎ পরিকল্পনা: নিরাপত্তা ও অংশগ্রহণকারীদের আগ্রহ সাপেক্ষে সূর্যোদয়ের পর হাঁটা।',
    'نشاط مستقبلي مخطط له: نزهة بعد الشروق وفقًا لمتطلبات السلامة واهتمام المشاركين.',
    5, TRUE
  ),
  (
    'skill-sharing-circle', 'future', 'planned',
    'Skill Sharing & Knowledge Circle', 'দক্ষতা বিনিময় ও জ্ঞানচক্র', 'حلقة تبادل المهارات والمعرفة',
    'Planned future activity: participants share useful skills and knowledge voluntarily.',
    'ভবিষ্যৎ পরিকল্পনা: অংশগ্রহণকারীরা স্বেচ্ছায় উপকারী দক্ষতা ও জ্ঞান বিনিময় করবেন।',
    'نشاط مستقبلي مخطط له: يتبادل المشاركون المهارات والمعارف النافعة طوعًا.',
    6, TRUE
  ),
  (
    'good-deeds-challenge', 'future', 'planned',
    'Good Deeds Challenge', 'সৎকাজের উদ্যোগ', 'تحدي الأعمال الصالحة',
    'Planned future activity: a voluntary prompt to practice and reflect on good deeds.',
    'ভবিষ্যৎ পরিকল্পনা: সৎকাজ অনুশীলন ও তা নিয়ে ভাবনার একটি স্বেচ্ছামূলক উদ্যোগ।',
    'نشاط مستقبلي مخطط له: مبادرة تطوعية لممارسة الأعمال الصالحة والتأمل فيها.',
    7, TRUE
  ),
  (
    'monthly-brotherhood-gathering', 'future', 'planned',
    'Monthly Mutual Support Gathering', 'মাসিক পারস্পরিক সহায়তা সমাবেশ', 'لقاء الدعم المتبادل الشهري',
    'Planned future activity: an optional monthly gathering for fellowship and reflection.',
    'ভবিষ্যৎ পরিকল্পনা: পারস্পরিক সহায়তা ও ভাববিনিময়ের জন্য ঐচ্ছিক মাসিক সমাবেশ।',
    'نشاط مستقبلي مخطط له: لقاء شهري اختياري للتآلف والتأمل.',
    8, TRUE
  )
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.activity_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  activity_id UUID NOT NULL REFERENCES public.activities(id) ON DELETE CASCADE,
  hall_id UUID NOT NULL REFERENCES public.halls(id) ON DELETE CASCADE,
  status public.lifecycle_status NOT NULL DEFAULT 'planned',
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (activity_id, hall_id)
);

INSERT INTO public.activity_locations (activity_id, hall_id, status, is_published)
SELECT a.id, h.id, 'planned', TRUE
FROM public.activities a
CROSS JOIN public.halls h
WHERE h.code IN ('YKSG-1', 'YKSG-2', 'YKSG-3', 'DIU-CENTRAL-MOSQUE')
ON CONFLICT (activity_id, hall_id) DO NOTHING;

CREATE INDEX IF NOT EXISTS idx_activity_locations_hall_status
  ON public.activity_locations (hall_id, status);
CREATE INDEX IF NOT EXISTS idx_announcements_hall_published
  ON public.announcements (hall_id, is_published);

CREATE OR REPLACE FUNCTION public.current_admin_role()
RETURNS public.admin_role_type
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role
  FROM public.admin_roles
  WHERE user_id = auth.uid()
    AND is_active = TRUE
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.has_any_role(allowed public.admin_role_type[])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_admin_role() = ANY(allowed), FALSE);
$$;

CREATE OR REPLACE FUNCTION public.enforce_caller_capacity()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  active_count INT;
BEGIN
  IF NEW.status IN ('pending', 'awaiting_consent', 'active') THEN
    SELECT COUNT(*) INTO active_count
    FROM public.buddy_matches
    WHERE caller_registration_id = NEW.caller_registration_id
      AND status IN ('pending', 'awaiting_consent', 'active')
      AND id <> COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::UUID);

    IF active_count >= 3 THEN
      RAISE EXCEPTION 'A Wake-Up Caller can support a maximum of 3 active seekers.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_caller_capacity ON public.buddy_matches;
CREATE TRIGGER trg_enforce_caller_capacity
  BEFORE INSERT OR UPDATE ON public.buddy_matches
  FOR EACH ROW EXECUTE FUNCTION public.enforce_caller_capacity();

DROP TRIGGER IF EXISTS trg_profiles_updated ON public.profiles;
CREATE TRIGGER trg_profiles_updated BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
DROP TRIGGER IF EXISTS trg_registrations_updated ON public.registrations;
CREATE TRIGGER trg_registrations_updated BEFORE UPDATE ON public.registrations
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
DROP TRIGGER IF EXISTS trg_wakeup_updated ON public.wakeup_requests;
CREATE TRIGGER trg_wakeup_updated BEFORE UPDATE ON public.wakeup_requests
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
DROP TRIGGER IF EXISTS trg_matches_updated ON public.buddy_matches;
CREATE TRIGGER trg_matches_updated BEFORE UPDATE ON public.buddy_matches
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
DROP TRIGGER IF EXISTS trg_room_consents_updated ON public.room_consents;
CREATE TRIGGER trg_room_consents_updated BEFORE UPDATE ON public.room_consents
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
DROP TRIGGER IF EXISTS trg_activities_updated ON public.activities;
CREATE TRIGGER trg_activities_updated BEFORE UPDATE ON public.activities
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
DROP TRIGGER IF EXISTS trg_events_updated ON public.events;
CREATE TRIGGER trg_events_updated BEFORE UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
DROP TRIGGER IF EXISTS trg_announcements_updated ON public.announcements;
CREATE TRIGGER trg_announcements_updated BEFORE UPDATE ON public.announcements
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

ALTER TABLE public.halls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.volunteers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wakeup_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.buddy_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prayer_times ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_locations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read published activity locations" ON public.activity_locations;
CREATE POLICY "Public read published activity locations" ON public.activity_locations
  FOR SELECT TO anon, authenticated
  USING (
    is_published = TRUE
    AND EXISTS (
      SELECT 1
      FROM public.halls h
      WHERE h.id = activity_locations.hall_id
        AND h.is_active = TRUE
    )
  );

DROP POLICY IF EXISTS "Authorized manage activity locations" ON public.activity_locations;
CREATE POLICY "Authorized manage activity locations" ON public.activity_locations
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.admin_roles ar
      WHERE ar.user_id = auth.uid()
        AND ar.is_active = TRUE
        AND ar.role::TEXT IN (
          'super_admin',
          'diu_wide_coordinator',
          'coordinator',
          'hall_coordinator',
          'central_mosque_coordinator',
          'content_manager'
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.admin_roles ar
      WHERE ar.user_id = auth.uid()
        AND ar.is_active = TRUE
        AND ar.role::TEXT IN (
          'super_admin',
          'diu_wide_coordinator',
          'coordinator',
          'hall_coordinator',
          'central_mosque_coordinator',
          'content_manager'
        )
    )
  );

DROP POLICY IF EXISTS "Public read active halls" ON public.halls;
DROP POLICY IF EXISTS "Super Admin manage halls" ON public.halls;
DROP POLICY IF EXISTS "Super Admin & Coordinator manage halls" ON public.halls;
CREATE POLICY "Public read active halls" ON public.halls
  FOR SELECT TO anon, authenticated USING (is_active = TRUE);
CREATE POLICY "Super Admin & Coordinator manage halls" ON public.halls
  FOR ALL
  USING (public.has_any_role(ARRAY['super_admin', 'coordinator']::public.admin_role_type[]))
  WITH CHECK (public.has_any_role(ARRAY['super_admin', 'coordinator']::public.admin_role_type[]));

DROP POLICY IF EXISTS "Users read own profile" ON public.profiles;
CREATE POLICY "Users read own profile" ON public.profiles
  FOR SELECT USING (
    auth.uid() = id OR public.has_any_role(ARRAY['super_admin']::public.admin_role_type[])
  );

DROP POLICY IF EXISTS "Super Admin manage admin_roles" ON public.admin_roles;
DROP POLICY IF EXISTS "Admins read own role" ON public.admin_roles;
CREATE POLICY "Super Admin manage admin_roles" ON public.admin_roles
  FOR ALL
  USING (public.has_any_role(ARRAY['super_admin']::public.admin_role_type[]))
  WITH CHECK (public.has_any_role(ARRAY['super_admin']::public.admin_role_type[]));
CREATE POLICY "Admins read own role" ON public.admin_roles
  FOR SELECT USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Super Admin & Coordinator manage registrations" ON public.registrations;
DROP POLICY IF EXISTS "Wake-Up Coordinator view opted-in participants only" ON public.registrations;
CREATE POLICY "Super Admin & Coordinator manage registrations" ON public.registrations
  FOR ALL
  USING (public.has_any_role(ARRAY['super_admin', 'coordinator']::public.admin_role_type[]))
  WITH CHECK (public.has_any_role(ARRAY['super_admin', 'coordinator']::public.admin_role_type[]));
CREATE POLICY "Wake-Up Coordinator view opted-in participants only" ON public.registrations
  FOR SELECT USING (
    public.has_any_role(ARRAY['wakeup_coordinator']::public.admin_role_type[])
    AND wakeup_consent = TRUE
    AND wakeup_preference <> 'none'
  );

DROP POLICY IF EXISTS "Super Admin & Coordinator manage volunteers" ON public.volunteers;
CREATE POLICY "Super Admin & Coordinator manage volunteers" ON public.volunteers
  FOR ALL
  USING (public.has_any_role(ARRAY['super_admin', 'coordinator']::public.admin_role_type[]))
  WITH CHECK (public.has_any_role(ARRAY['super_admin', 'coordinator']::public.admin_role_type[]));

DROP POLICY IF EXISTS "Authorized wakeup management: requests" ON public.wakeup_requests;
CREATE POLICY "Authorized wakeup management: requests" ON public.wakeup_requests
  FOR ALL
  USING (public.has_any_role(ARRAY['super_admin', 'coordinator', 'wakeup_coordinator']::public.admin_role_type[]))
  WITH CHECK (public.has_any_role(ARRAY['super_admin', 'coordinator', 'wakeup_coordinator']::public.admin_role_type[]));

DROP POLICY IF EXISTS "Authorized wakeup management: matches" ON public.buddy_matches;
CREATE POLICY "Authorized wakeup management: matches" ON public.buddy_matches
  FOR ALL
  USING (public.has_any_role(ARRAY['super_admin', 'coordinator', 'wakeup_coordinator']::public.admin_role_type[]))
  WITH CHECK (public.has_any_role(ARRAY['super_admin', 'coordinator', 'wakeup_coordinator']::public.admin_role_type[]));

DROP POLICY IF EXISTS "Authorized wakeup management: room_consents" ON public.room_consents;
CREATE POLICY "Authorized wakeup management: room_consents" ON public.room_consents
  FOR ALL
  USING (public.has_any_role(ARRAY['super_admin', 'wakeup_coordinator']::public.admin_role_type[]))
  WITH CHECK (public.has_any_role(ARRAY['super_admin', 'wakeup_coordinator']::public.admin_role_type[]));

DROP POLICY IF EXISTS "Public read published activities" ON public.activities;
DROP POLICY IF EXISTS "Authorized manage activities" ON public.activities;
CREATE POLICY "Public read published activities" ON public.activities
  FOR SELECT USING (is_published = TRUE);
CREATE POLICY "Authorized manage activities" ON public.activities
  FOR ALL
  USING (public.has_any_role(ARRAY['super_admin', 'coordinator', 'content_manager']::public.admin_role_type[]))
  WITH CHECK (public.has_any_role(ARRAY['super_admin', 'coordinator', 'content_manager']::public.admin_role_type[]));

DROP POLICY IF EXISTS "Public read published events" ON public.events;
DROP POLICY IF EXISTS "Authorized manage events" ON public.events;
CREATE POLICY "Public read published events" ON public.events
  FOR SELECT USING (is_published = TRUE);
CREATE POLICY "Authorized manage events" ON public.events
  FOR ALL
  USING (public.has_any_role(ARRAY['super_admin', 'coordinator', 'content_manager']::public.admin_role_type[]))
  WITH CHECK (public.has_any_role(ARRAY['super_admin', 'coordinator', 'content_manager']::public.admin_role_type[]));

DROP POLICY IF EXISTS "Authorized view event registrations" ON public.event_registrations;
CREATE POLICY "Authorized view event registrations" ON public.event_registrations
  FOR ALL
  USING (public.has_any_role(ARRAY['super_admin', 'coordinator']::public.admin_role_type[]))
  WITH CHECK (public.has_any_role(ARRAY['super_admin', 'coordinator']::public.admin_role_type[]));

DROP POLICY IF EXISTS "Public read published announcements" ON public.announcements;
DROP POLICY IF EXISTS "Authorized manage announcements" ON public.announcements;
CREATE POLICY "Public read published announcements" ON public.announcements
  FOR SELECT USING (is_published = TRUE);
CREATE POLICY "Authorized manage announcements" ON public.announcements
  FOR ALL
  USING (public.has_any_role(ARRAY['super_admin', 'coordinator', 'content_manager']::public.admin_role_type[]))
  WITH CHECK (public.has_any_role(ARRAY['super_admin', 'coordinator', 'content_manager']::public.admin_role_type[]));

DROP POLICY IF EXISTS "Public read prayer_times" ON public.prayer_times;
DROP POLICY IF EXISTS "Public read verified prayer_times" ON public.prayer_times;
DROP POLICY IF EXISTS "Authorized update prayer_times" ON public.prayer_times;
CREATE POLICY "Public read verified prayer_times" ON public.prayer_times
  FOR SELECT TO anon, authenticated
  USING (
    verification_status = 'verified'
    AND EXISTS (
      SELECT 1
      FROM public.halls AS h
      WHERE h.id = prayer_times.hall_id
        AND h.is_active = TRUE
    )
  );
CREATE POLICY "Authorized update prayer_times" ON public.prayer_times
  FOR ALL
  USING (public.has_any_role(ARRAY['super_admin', 'coordinator']::public.admin_role_type[]))
  WITH CHECK (public.has_any_role(ARRAY['super_admin', 'coordinator']::public.admin_role_type[]));

DROP POLICY IF EXISTS "Super Admin & Coordinator manage feedback" ON public.feedback;
DROP POLICY IF EXISTS "Wake-Up Coordinator view wakeup feedback" ON public.feedback;
CREATE POLICY "Super Admin & Coordinator manage feedback" ON public.feedback
  FOR ALL
  USING (public.has_any_role(ARRAY['super_admin', 'coordinator']::public.admin_role_type[]))
  WITH CHECK (public.has_any_role(ARRAY['super_admin', 'coordinator']::public.admin_role_type[]));
CREATE POLICY "Wake-Up Coordinator view wakeup feedback" ON public.feedback
  FOR SELECT USING (
    public.has_any_role(ARRAY['wakeup_coordinator']::public.admin_role_type[])
    AND category = 'wakeup_support'
  );

DROP POLICY IF EXISTS "Public read safe site_settings" ON public.site_settings;
DROP POLICY IF EXISTS "Super Admin manage site_settings" ON public.site_settings;
CREATE POLICY "Public read safe site_settings" ON public.site_settings
  FOR SELECT USING (key IN ('registration_open', 'public_contact_notice'));
CREATE POLICY "Super Admin manage site_settings" ON public.site_settings
  FOR ALL
  USING (public.has_any_role(ARRAY['super_admin']::public.admin_role_type[]))
  WITH CHECK (public.has_any_role(ARRAY['super_admin']::public.admin_role_type[]));

DROP POLICY IF EXISTS "Super Admin read audit_logs" ON public.audit_logs;
DROP POLICY IF EXISTS "Authenticated admins insert audit_logs" ON public.audit_logs;
CREATE POLICY "Super Admin read audit_logs" ON public.audit_logs
  FOR SELECT USING (public.has_any_role(ARRAY['super_admin']::public.admin_role_type[]));
CREATE POLICY "Authenticated admins insert audit_logs" ON public.audit_logs
  FOR INSERT WITH CHECK (
    public.current_admin_role() IS NOT NULL AND actor_id = auth.uid()
  );

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT ON
  public.halls, public.activities, public.activity_locations, public.events, public.announcements, public.prayer_times,
  public.site_settings
  TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.halls, public.profiles, public.admin_roles, public.registrations,
  public.volunteers, public.wakeup_requests, public.buddy_matches, public.room_consents,
  public.activities, public.activity_locations, public.events, public.event_registrations, public.announcements,
  public.prayer_times, public.feedback, public.site_settings
  TO authenticated;
GRANT SELECT, INSERT ON public.audit_logs TO authenticated;
GRANT ALL PRIVILEGES ON
  public.halls, public.profiles, public.admin_roles, public.registrations,
  public.volunteers, public.wakeup_requests, public.buddy_matches, public.room_consents,
  public.activities, public.activity_locations, public.events, public.event_registrations, public.announcements,
  public.prayer_times, public.feedback, public.site_settings, public.audit_logs
  TO service_role;
GRANT USAGE, SELECT, UPDATE ON SEQUENCE public.registration_ref_seq TO service_role;
GRANT EXECUTE ON FUNCTION public.current_admin_role() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_any_role(public.admin_role_type[]) TO anon, authenticated, service_role;

DROP VIEW IF EXISTS public.public_event_counts;

COMMIT;

DO $$ BEGIN
  RAISE NOTICE 'RIJALUL FAJR schema and policies are ready.';
END $$;
