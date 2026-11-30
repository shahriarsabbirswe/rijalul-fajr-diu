CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ENUMS
CREATE TYPE public.app_locale AS ENUM ('en', 'bn', 'ar');
CREATE TYPE public.admin_role_type AS ENUM (
  'super_admin',
  'coordinator',
  'wakeup_coordinator',
  'content_manager'
);
CREATE TYPE public.participation_type AS ENUM ('regular', 'volunteer', 'both');
CREATE TYPE public.wakeup_preference_type AS ENUM ('caller', 'seeker', 'both', 'none');
CREATE TYPE public.registration_status AS ENUM ('pending', 'active', 'inactive', 'withdrawn');
CREATE TYPE public.activity_category AS ENUM ('core', 'future');
CREATE TYPE public.lifecycle_status AS ENUM ('planned', 'active', 'completed', 'cancelled');
CREATE TYPE public.wakeup_request_status AS ENUM ('active', 'paused', 'cancelled');
CREATE TYPE public.buddy_match_status AS ENUM ('pending', 'awaiting_consent', 'active', 'paused', 'cancelled');
CREATE TYPE public.feedback_category AS ENUM ('suggestion', 'question', 'wakeup_support', 'privacy_request');
CREATE TYPE public.feedback_status AS ENUM ('open', 'in_review', 'resolved');
CREATE TYPE public.prayer_verification_status AS ENUM ('unverified', 'verified');

-- HALLS (Multi-Hall Scalability)
CREATE TABLE public.halls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_bn TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.halls (code, name_en, name_bn, name_ar, is_active)
VALUES (
  'YKSG-2',
  'Younus Khan Scholars'' Garden 2 (YKSG-2)',
  'ইউনুস খান স্কলারস গার্ডেন-২ (YKSG-2)',
  'سكن يونس خان للعلماء ٢ (YKSG-2)',
  TRUE
);

-- PROFILES & ADMIN ROLES
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  preferred_locale public.app_locale NOT NULL DEFAULT 'en',
  hall_id UUID REFERENCES public.halls(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.admin_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  role public.admin_role_type NOT NULL,
  assigned_hall_id UUID REFERENCES public.halls(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- REGISTRATIONS (Strictly Private)
CREATE SEQUENCE public.registration_ref_seq START 1001;

CREATE TABLE public.registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_id TEXT NOT NULL UNIQUE DEFAULT (
    'RF-' || TO_CHAR(NOW() AT TIME ZONE 'Asia/Dhaka', 'YYYY') || '-' || LPAD(NEXTVAL('public.registration_ref_seq')::TEXT, 4, '0')
  ),
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) BETWEEN 2 AND 120),
  student_id TEXT NOT NULL UNIQUE CHECK (student_id ~ '^[A-Za-z0-9-]{5,30}$'),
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

CREATE INDEX idx_registrations_hall_status ON public.registrations(hall_id, status);
CREATE INDEX idx_registrations_student_id ON public.registrations(student_id);

-- VOLUNTEERS
CREATE TABLE public.volunteers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id UUID NOT NULL UNIQUE REFERENCES public.registrations(id) ON DELETE CASCADE,
  assigned_role TEXT,
  floor_responsibility SMALLINT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- WAKE-UP BUDDY REQUESTS & MATCHES
CREATE TABLE public.wakeup_requests (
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

CREATE TABLE public.buddy_matches (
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
  CHECK (backup_caller_registration_id IS NULL OR backup_caller_registration_id <> seeker_registration_id),
  UNIQUE (caller_registration_id, seeker_registration_id)
);

CREATE OR REPLACE FUNCTION public.enforce_caller_capacity()
RETURNS TRIGGER AS $$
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
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_enforce_caller_capacity
BEFORE INSERT OR UPDATE ON public.buddy_matches
FOR EACH ROW EXECUTE FUNCTION public.enforce_caller_capacity();

-- ROOM CONSENTS (Deterministic 100% consent & 0 objections check)
CREATE TABLE public.room_consents (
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

-- ACTIVITIES, EVENTS & ANNOUNCEMENTS
CREATE TABLE public.activities (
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

CREATE TABLE public.events (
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

CREATE TABLE public.event_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) BETWEEN 2 AND 120),
  student_id TEXT NOT NULL CHECK (student_id ~ '^[A-Za-z0-9-]{5,30}$'),
  registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (event_id, student_id)
);

CREATE TABLE public.announcements (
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

-- PRAYER TIMETABLE (Admin-Managed, Asia/Dhaka)
CREATE TABLE public.prayer_times (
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

-- FEEDBACK, SITE SETTINGS & AUDIT LOGS
CREATE TABLE public.feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category public.feedback_category NOT NULL,
  is_anonymous BOOLEAN NOT NULL DEFAULT FALSE,
  sender_name TEXT,
  student_id TEXT,
  message TEXT NOT NULL CHECK (char_length(trim(message)) BETWEEN 5 AND 2000),
  status public.feedback_status NOT NULL DEFAULT 'open',
  handled_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.site_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.site_settings (key, value) VALUES
  ('registration_open', '{"enabled": true}'::JSONB),
  ('public_contact_notice', '{"mosque_meeting": "After Fajr or Maghrib at YKSG-2 Hall Mosque"}'::JSONB);

CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_role public.admin_role_type,
  action TEXT NOT NULL,
  target_table TEXT NOT NULL,
  target_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_logs_created_at ON public.audit_logs(created_at DESC);

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_profiles_updated BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER trg_registrations_updated BEFORE UPDATE ON public.registrations FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER trg_wakeup_updated BEFORE UPDATE ON public.wakeup_requests FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER trg_matches_updated BEFORE UPDATE ON public.buddy_matches FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER trg_room_consents_updated BEFORE UPDATE ON public.room_consents FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER trg_activities_updated BEFORE UPDATE ON public.activities FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER trg_events_updated BEFORE UPDATE ON public.events FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER trg_announcements_updated BEFORE UPDATE ON public.announcements FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
