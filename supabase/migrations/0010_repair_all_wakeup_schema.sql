BEGIN;

DO $$
BEGIN
  IF to_regclass('public.registrations') IS NULL
    OR to_regclass('public.halls') IS NULL
    OR to_regclass('public.wakeup_requests') IS NULL
    OR to_regclass('public.buddy_matches') IS NULL
    OR to_regclass('public.profiles') IS NULL
    OR to_regclass('public.admin_roles') IS NULL
    OR to_regprocedure('public.touch_updated_at()') IS NULL
    OR to_regprocedure('public.has_any_role(public.admin_role_type[])') IS NULL THEN
    RAISE EXCEPTION 'Apply migrations 0001-0006 before migration 0010.';
  END IF;
END;
$$;

DO $$
BEGIN
  CREATE TYPE public.participant_wakeup_preference AS ENUM ('caller', 'receiver', 'both');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END;
$$;

DO $$
BEGIN
  CREATE TYPE public.participant_contact_method AS ENUM ('phone_call', 'whatsapp');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END;
$$;

DO $$
BEGIN
  CREATE TYPE public.participant_availability_status AS ENUM ('active', 'paused', 'withdrawn');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END;
$$;

DO $$
BEGIN
  CREATE TYPE public.daily_wakeup_call_status AS ENUM (
    'pending',
    'called',
    'answered',
    'no_answer',
    'completed'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END;
$$;

DO $$
BEGIN
  CREATE TYPE public.buddy_change_request_status AS ENUM ('pending', 'resolved', 'rejected');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END;
$$;

CREATE TABLE IF NOT EXISTS public.participant_wakeup_preferences (
  registration_id UUID NOT NULL,
  participation_preference public.participant_wakeup_preference NOT NULL,
  preferred_wakeup_time TIME,
  preferred_contact_method public.participant_contact_method,
  availability_status public.participant_availability_status NOT NULL DEFAULT 'active',
  max_assignees SMALLINT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.daily_wakeup_logs (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL,
  schedule_date DATE NOT NULL DEFAULT (NOW() AT TIME ZONE 'Asia/Dhaka')::DATE,
  call_status public.daily_wakeup_call_status NOT NULL DEFAULT 'pending',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.participant_notifications (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  registration_id UUID NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.buddy_change_requests (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  registration_id UUID NOT NULL,
  match_id UUID NOT NULL,
  reason TEXT NOT NULL,
  status public.buddy_change_request_status NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.participant_wakeup_preferences
  ADD COLUMN IF NOT EXISTS registration_id UUID,
  ADD COLUMN IF NOT EXISTS participation_preference public.participant_wakeup_preference,
  ADD COLUMN IF NOT EXISTS preferred_wakeup_time TIME,
  ADD COLUMN IF NOT EXISTS preferred_contact_method public.participant_contact_method,
  ADD COLUMN IF NOT EXISTS availability_status public.participant_availability_status DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS max_assignees SMALLINT DEFAULT 1,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.daily_wakeup_logs
  ADD COLUMN IF NOT EXISTS id UUID DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS match_id UUID,
  ADD COLUMN IF NOT EXISTS schedule_date DATE DEFAULT (NOW() AT TIME ZONE 'Asia/Dhaka')::DATE,
  ADD COLUMN IF NOT EXISTS call_status public.daily_wakeup_call_status DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.participant_notifications
  ADD COLUMN IF NOT EXISTS id UUID DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS registration_id UUID,
  ADD COLUMN IF NOT EXISTS title TEXT,
  ADD COLUMN IF NOT EXISTS message TEXT,
  ADD COLUMN IF NOT EXISTS type TEXT,
  ADD COLUMN IF NOT EXISTS is_read BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.buddy_change_requests
  ADD COLUMN IF NOT EXISTS id UUID DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS registration_id UUID,
  ADD COLUMN IF NOT EXISTS match_id UUID,
  ADD COLUMN IF NOT EXISTS reason TEXT,
  ADD COLUMN IF NOT EXISTS status public.buddy_change_request_status DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.buddy_matches
  ADD COLUMN IF NOT EXISTS receiver_registration_id UUID,
  ADD COLUMN IF NOT EXISTS hall_id UUID,
  ADD COLUMN IF NOT EXISTS scheduled_time TIME,
  ADD COLUMN IF NOT EXISTS caller_consented BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS receiver_consented BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS approved_by UUID;

UPDATE public.daily_wakeup_logs
SET id = COALESCE(id, gen_random_uuid())
WHERE id IS NULL;
UPDATE public.participant_notifications
SET id = COALESCE(id, gen_random_uuid())
WHERE id IS NULL;
UPDATE public.buddy_change_requests
SET id = COALESCE(id, gen_random_uuid())
WHERE id IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.participant_wakeup_preferences'::regclass
      AND conname = 'participant_wakeup_preferences_pkey'
  ) THEN
    ALTER TABLE public.participant_wakeup_preferences
      ADD CONSTRAINT participant_wakeup_preferences_pkey PRIMARY KEY (registration_id);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.participant_wakeup_preferences'::regclass
      AND conname = 'participant_wakeup_preferences_registration_id_fkey'
  ) THEN
    ALTER TABLE public.participant_wakeup_preferences
      ADD CONSTRAINT participant_wakeup_preferences_registration_id_fkey
      FOREIGN KEY (registration_id) REFERENCES public.registrations(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.participant_wakeup_preferences'::regclass
      AND conname = 'participant_wakeup_preferences_max_assignees_check'
  ) THEN
    ALTER TABLE public.participant_wakeup_preferences
      ADD CONSTRAINT participant_wakeup_preferences_max_assignees_check
      CHECK (max_assignees BETWEEN 1 AND 3);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.participant_wakeup_preferences'::regclass
      AND conname = 'participant_wakeup_preferences_check'
  ) THEN
    ALTER TABLE public.participant_wakeup_preferences
      ADD CONSTRAINT participant_wakeup_preferences_check
      CHECK ((preferred_wakeup_time IS NULL) = (preferred_contact_method IS NULL));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.daily_wakeup_logs'::regclass
      AND conname = 'daily_wakeup_logs_pkey'
  ) THEN
    ALTER TABLE public.daily_wakeup_logs
      ADD CONSTRAINT daily_wakeup_logs_pkey PRIMARY KEY (id);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.daily_wakeup_logs'::regclass
      AND conname = 'daily_wakeup_logs_match_id_fkey'
  ) THEN
    ALTER TABLE public.daily_wakeup_logs
      ADD CONSTRAINT daily_wakeup_logs_match_id_fkey
      FOREIGN KEY (match_id) REFERENCES public.buddy_matches(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.daily_wakeup_logs'::regclass
      AND conname = 'daily_wakeup_logs_match_id_schedule_date_key'
  ) THEN
    ALTER TABLE public.daily_wakeup_logs
      ADD CONSTRAINT daily_wakeup_logs_match_id_schedule_date_key
      UNIQUE (match_id, schedule_date);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.participant_notifications'::regclass
      AND conname = 'participant_notifications_pkey'
  ) THEN
    ALTER TABLE public.participant_notifications
      ADD CONSTRAINT participant_notifications_pkey PRIMARY KEY (id);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.participant_notifications'::regclass
      AND conname = 'participant_notifications_registration_id_fkey'
  ) THEN
    ALTER TABLE public.participant_notifications
      ADD CONSTRAINT participant_notifications_registration_id_fkey
      FOREIGN KEY (registration_id) REFERENCES public.registrations(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.participant_notifications'::regclass
      AND conname = 'participant_notifications_title_check'
  ) THEN
    ALTER TABLE public.participant_notifications
      ADD CONSTRAINT participant_notifications_title_check
      CHECK (char_length(trim(title)) BETWEEN 1 AND 160);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.participant_notifications'::regclass
      AND conname = 'participant_notifications_message_check'
  ) THEN
    ALTER TABLE public.participant_notifications
      ADD CONSTRAINT participant_notifications_message_check
      CHECK (char_length(trim(message)) BETWEEN 1 AND 2000);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.participant_notifications'::regclass
      AND conname = 'participant_notifications_type_check'
  ) THEN
    ALTER TABLE public.participant_notifications
      ADD CONSTRAINT participant_notifications_type_check
      CHECK (char_length(trim(type)) BETWEEN 1 AND 50);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.buddy_change_requests'::regclass
      AND conname = 'buddy_change_requests_pkey'
  ) THEN
    ALTER TABLE public.buddy_change_requests
      ADD CONSTRAINT buddy_change_requests_pkey PRIMARY KEY (id);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.buddy_change_requests'::regclass
      AND conname = 'buddy_change_requests_registration_id_fkey'
  ) THEN
    ALTER TABLE public.buddy_change_requests
      ADD CONSTRAINT buddy_change_requests_registration_id_fkey
      FOREIGN KEY (registration_id) REFERENCES public.registrations(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.buddy_change_requests'::regclass
      AND conname = 'buddy_change_requests_match_id_fkey'
  ) THEN
    ALTER TABLE public.buddy_change_requests
      ADD CONSTRAINT buddy_change_requests_match_id_fkey
      FOREIGN KEY (match_id) REFERENCES public.buddy_matches(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.buddy_change_requests'::regclass
      AND conname = 'buddy_change_requests_reason_check'
  ) THEN
    ALTER TABLE public.buddy_change_requests
      ADD CONSTRAINT buddy_change_requests_reason_check
      CHECK (char_length(trim(reason)) BETWEEN 3 AND 2000);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.buddy_matches'::regclass
      AND conname = 'buddy_matches_receiver_registration_id_fkey'
  ) THEN
    ALTER TABLE public.buddy_matches
      ADD CONSTRAINT buddy_matches_receiver_registration_id_fkey
      FOREIGN KEY (receiver_registration_id) REFERENCES public.registrations(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.buddy_matches'::regclass
      AND conname = 'buddy_matches_hall_id_fkey'
  ) THEN
    ALTER TABLE public.buddy_matches
      ADD CONSTRAINT buddy_matches_hall_id_fkey
      FOREIGN KEY (hall_id) REFERENCES public.halls(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.buddy_matches'::regclass
      AND conname = 'buddy_matches_approved_by_fkey'
  ) THEN
    ALTER TABLE public.buddy_matches
      ADD CONSTRAINT buddy_matches_approved_by_fkey
      FOREIGN KEY (approved_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
  END IF;
END;
$$;

INSERT INTO public.participant_wakeup_preferences (
  registration_id,
  participation_preference,
  preferred_wakeup_time,
  preferred_contact_method,
  availability_status,
  max_assignees
)
SELECT
  requests.registration_id,
  CASE requests.role_preference::TEXT
    WHEN 'seeker' THEN 'receiver'::public.participant_wakeup_preference
    WHEN 'caller' THEN 'caller'::public.participant_wakeup_preference
    ELSE 'both'::public.participant_wakeup_preference
  END,
  NULL,
  NULL,
  CASE
    WHEN NOT requests.consent_granted
      OR requests.consent_withdrawn_at IS NOT NULL
      OR requests.status::TEXT = 'cancelled'
      THEN 'withdrawn'::public.participant_availability_status
    WHEN requests.status::TEXT = 'paused'
      THEN 'paused'::public.participant_availability_status
    ELSE 'active'::public.participant_availability_status
  END,
  LEAST(requests.max_seekers, 3)
FROM public.wakeup_requests AS requests
WHERE requests.role_preference::TEXT IN ('caller', 'seeker', 'both')
ON CONFLICT (registration_id) DO NOTHING;

UPDATE public.participant_wakeup_preferences AS preferences
SET participation_preference = CASE registrations.wakeup_preference::TEXT
    WHEN 'caller' THEN 'caller'::public.participant_wakeup_preference
    WHEN 'seeker' THEN 'receiver'::public.participant_wakeup_preference
    ELSE 'both'::public.participant_wakeup_preference
  END
FROM public.registrations
WHERE preferences.registration_id = registrations.id
  AND preferences.participation_preference IS NULL
  AND registrations.wakeup_preference::TEXT <> 'none';

UPDATE public.participant_wakeup_preferences
SET availability_status = COALESCE(availability_status, 'active'),
    max_assignees = COALESCE(max_assignees, 1),
    created_at = COALESCE(created_at, NOW()),
    updated_at = COALESCE(updated_at, NOW());

UPDATE public.daily_wakeup_logs
SET schedule_date = COALESCE(schedule_date, (NOW() AT TIME ZONE 'Asia/Dhaka')::DATE),
    call_status = COALESCE(call_status, 'pending'),
    created_at = COALESCE(created_at, NOW()),
    updated_at = COALESCE(updated_at, NOW());

UPDATE public.participant_notifications
SET is_read = COALESCE(is_read, FALSE),
    created_at = COALESCE(created_at, NOW());

UPDATE public.buddy_change_requests
SET status = COALESCE(status, 'pending'),
    created_at = COALESCE(created_at, NOW()),
    updated_at = COALESCE(updated_at, NOW());

ALTER TABLE public.participant_wakeup_preferences
  ALTER COLUMN registration_id SET NOT NULL,
  ALTER COLUMN participation_preference SET NOT NULL,
  ALTER COLUMN availability_status SET DEFAULT 'active',
  ALTER COLUMN availability_status SET NOT NULL,
  ALTER COLUMN max_assignees SET DEFAULT 1,
  ALTER COLUMN max_assignees SET NOT NULL,
  ALTER COLUMN created_at SET DEFAULT NOW(),
  ALTER COLUMN created_at SET NOT NULL,
  ALTER COLUMN updated_at SET DEFAULT NOW(),
  ALTER COLUMN updated_at SET NOT NULL;

ALTER TABLE public.daily_wakeup_logs
  ALTER COLUMN id SET DEFAULT gen_random_uuid(),
  ALTER COLUMN id SET NOT NULL,
  ALTER COLUMN match_id SET NOT NULL,
  ALTER COLUMN schedule_date SET DEFAULT (NOW() AT TIME ZONE 'Asia/Dhaka')::DATE,
  ALTER COLUMN schedule_date SET NOT NULL,
  ALTER COLUMN call_status SET DEFAULT 'pending',
  ALTER COLUMN call_status SET NOT NULL,
  ALTER COLUMN created_at SET DEFAULT NOW(),
  ALTER COLUMN created_at SET NOT NULL,
  ALTER COLUMN updated_at SET DEFAULT NOW(),
  ALTER COLUMN updated_at SET NOT NULL;

ALTER TABLE public.participant_notifications
  ALTER COLUMN id SET DEFAULT gen_random_uuid(),
  ALTER COLUMN id SET NOT NULL,
  ALTER COLUMN registration_id SET NOT NULL,
  ALTER COLUMN title SET NOT NULL,
  ALTER COLUMN message SET NOT NULL,
  ALTER COLUMN type SET NOT NULL,
  ALTER COLUMN is_read SET DEFAULT FALSE,
  ALTER COLUMN is_read SET NOT NULL,
  ALTER COLUMN created_at SET DEFAULT NOW(),
  ALTER COLUMN created_at SET NOT NULL;

ALTER TABLE public.buddy_change_requests
  ALTER COLUMN id SET DEFAULT gen_random_uuid(),
  ALTER COLUMN id SET NOT NULL,
  ALTER COLUMN registration_id SET NOT NULL,
  ALTER COLUMN match_id SET NOT NULL,
  ALTER COLUMN reason SET NOT NULL,
  ALTER COLUMN status SET DEFAULT 'pending',
  ALTER COLUMN status SET NOT NULL,
  ALTER COLUMN created_at SET DEFAULT NOW(),
  ALTER COLUMN created_at SET NOT NULL,
  ALTER COLUMN updated_at SET DEFAULT NOW(),
  ALTER COLUMN updated_at SET NOT NULL;

DROP TRIGGER IF EXISTS trg_sync_buddy_match_phase1_columns ON public.buddy_matches;
DROP TRIGGER IF EXISTS trg_enforce_caller_capacity ON public.buddy_matches;

ALTER TABLE public.buddy_matches
  DROP CONSTRAINT IF EXISTS buddy_matches_caller_registration_id_seeker_registration_id_key,
  DROP CONSTRAINT IF EXISTS buddy_matches_status_phase1_check,
  DROP CONSTRAINT IF EXISTS buddy_matches_distinct_participants_check,
  DROP CONSTRAINT IF EXISTS buddy_matches_active_requires_mutual_consent_check;

UPDATE public.buddy_matches
SET receiver_registration_id = COALESCE(receiver_registration_id, seeker_registration_id),
    receiver_consented = receiver_consented OR seeker_consent,
    caller_consented = caller_consented OR caller_consent;

UPDATE public.buddy_matches AS matches
SET hall_id = registrations.hall_id
FROM public.registrations
WHERE matches.caller_registration_id = registrations.id
  AND matches.hall_id IS NULL;

UPDATE public.buddy_matches
SET approved_by = assigned_by
WHERE approved_by IS NULL
  AND assigned_by IS NOT NULL;

ALTER TABLE public.buddy_matches
  ALTER COLUMN receiver_registration_id SET NOT NULL,
  ALTER COLUMN caller_consented SET DEFAULT FALSE,
  ALTER COLUMN caller_consented SET NOT NULL,
  ALTER COLUMN receiver_consented SET DEFAULT FALSE,
  ALTER COLUMN receiver_consented SET NOT NULL,
  ALTER COLUMN status DROP DEFAULT,
  ALTER COLUMN status TYPE TEXT USING status::TEXT,
  ALTER COLUMN status SET DEFAULT 'awaiting_consent';

UPDATE public.buddy_matches SET status = 'waiting' WHERE status = 'pending';
UPDATE public.buddy_matches
SET status = 'awaiting_consent'
WHERE status = 'active'
  AND (NOT caller_consented OR NOT receiver_consented OR approved_by IS NULL);

ALTER TABLE public.buddy_matches
  ADD CONSTRAINT buddy_matches_status_phase1_check
    CHECK (status IN ('waiting', 'suggested', 'awaiting_consent', 'active', 'paused', 'completed', 'cancelled')),
  ADD CONSTRAINT buddy_matches_distinct_participants_check
    CHECK (caller_registration_id <> receiver_registration_id),
  ADD CONSTRAINT buddy_matches_active_requires_mutual_consent_check
    CHECK (
      status <> 'active'
      OR (caller_consented AND receiver_consented AND approved_by IS NOT NULL)
    );

CREATE OR REPLACE FUNCTION public.sync_buddy_match_phase1_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.receiver_registration_id := COALESCE(NEW.receiver_registration_id, NEW.seeker_registration_id);
    NEW.seeker_registration_id := COALESCE(NEW.seeker_registration_id, NEW.receiver_registration_id);
    NEW.caller_consented := NEW.caller_consented OR NEW.caller_consent;
    NEW.caller_consent := NEW.caller_consented;
    NEW.receiver_consented := NEW.receiver_consented OR NEW.seeker_consent;
    NEW.seeker_consent := NEW.receiver_consented;
  ELSE
    IF NEW.receiver_registration_id IS DISTINCT FROM OLD.receiver_registration_id THEN
      NEW.seeker_registration_id := NEW.receiver_registration_id;
    ELSIF NEW.seeker_registration_id IS DISTINCT FROM OLD.seeker_registration_id THEN
      NEW.receiver_registration_id := NEW.seeker_registration_id;
    END IF;

    IF NEW.caller_consented IS DISTINCT FROM OLD.caller_consented THEN
      NEW.caller_consent := NEW.caller_consented;
    ELSIF NEW.caller_consent IS DISTINCT FROM OLD.caller_consent THEN
      NEW.caller_consented := NEW.caller_consent;
    END IF;

    IF NEW.receiver_consented IS DISTINCT FROM OLD.receiver_consented THEN
      NEW.seeker_consent := NEW.receiver_consented;
    ELSIF NEW.seeker_consent IS DISTINCT FROM OLD.seeker_consent THEN
      NEW.receiver_consented := NEW.seeker_consent;
    END IF;
  END IF;

  IF NEW.hall_id IS NULL THEN
    SELECT hall_id INTO NEW.hall_id
    FROM public.registrations
    WHERE id = NEW.caller_registration_id;
  END IF;

  IF NEW.hall_id IS DISTINCT FROM (
    SELECT hall_id FROM public.registrations WHERE id = NEW.caller_registration_id
  ) OR NEW.hall_id IS DISTINCT FROM (
    SELECT hall_id FROM public.registrations WHERE id = NEW.receiver_registration_id
  ) THEN
    RAISE EXCEPTION 'Buddy matches must be assigned within the same location.';
  END IF;

  IF NEW.caller_consented
    AND NEW.receiver_consented
    AND NEW.approved_by IS NOT NULL
    AND NEW.status IN ('waiting', 'suggested', 'awaiting_consent') THEN
    NEW.status := 'active';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_caller_capacity()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  active_count INT;
  caller_capacity INT;
BEGIN
  IF NEW.status IN ('waiting', 'suggested', 'awaiting_consent', 'active', 'paused') THEN
    PERFORM pg_advisory_xact_lock(hashtext(NEW.caller_registration_id::TEXT)::BIGINT);

    SELECT COALESCE(
      (
        SELECT max_assignees
        FROM public.participant_wakeup_preferences
        WHERE registration_id = NEW.caller_registration_id
      ),
      1
    ) INTO caller_capacity;

    SELECT COUNT(*) INTO active_count
    FROM public.buddy_matches
    WHERE caller_registration_id = NEW.caller_registration_id
      AND status IN ('waiting', 'suggested', 'awaiting_consent', 'active', 'paused')
      AND id <> COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::UUID);

    IF active_count >= caller_capacity THEN
      RAISE EXCEPTION 'This Wake-Up Caller has reached their maximum number of active matches.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.validate_buddy_change_request_participant()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.buddy_matches
    WHERE id = NEW.match_id
      AND NEW.registration_id IN (caller_registration_id, receiver_registration_id)
  ) THEN
    RAISE EXCEPTION 'The change request must belong to a participant in the selected match.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_buddy_match_phase1_columns ON public.buddy_matches;
CREATE TRIGGER trg_sync_buddy_match_phase1_columns
BEFORE INSERT OR UPDATE ON public.buddy_matches
FOR EACH ROW EXECUTE FUNCTION public.sync_buddy_match_phase1_columns();

DROP TRIGGER IF EXISTS trg_enforce_caller_capacity ON public.buddy_matches;
CREATE TRIGGER trg_enforce_caller_capacity
BEFORE INSERT OR UPDATE ON public.buddy_matches
FOR EACH ROW EXECUTE FUNCTION public.enforce_caller_capacity();

DROP TRIGGER IF EXISTS trg_participant_wakeup_preferences_updated ON public.participant_wakeup_preferences;
CREATE TRIGGER trg_participant_wakeup_preferences_updated
BEFORE UPDATE ON public.participant_wakeup_preferences
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_buddy_change_requests_updated ON public.buddy_change_requests;
CREATE TRIGGER trg_buddy_change_requests_updated
BEFORE UPDATE ON public.buddy_change_requests
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_daily_wakeup_logs_updated ON public.daily_wakeup_logs;
CREATE TRIGGER trg_daily_wakeup_logs_updated
BEFORE UPDATE ON public.daily_wakeup_logs
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_validate_buddy_change_request_participant ON public.buddy_change_requests;
CREATE TRIGGER trg_validate_buddy_change_request_participant
BEFORE INSERT OR UPDATE ON public.buddy_change_requests
FOR EACH ROW EXECUTE FUNCTION public.validate_buddy_change_request_participant();

CREATE INDEX IF NOT EXISTS idx_buddy_matches_receiver_status
  ON public.buddy_matches (receiver_registration_id, status);
CREATE INDEX IF NOT EXISTS idx_buddy_matches_hall_schedule
  ON public.buddy_matches (hall_id, scheduled_time);
CREATE INDEX IF NOT EXISTS idx_daily_wakeup_logs_schedule_date
  ON public.daily_wakeup_logs (schedule_date, call_status);
CREATE INDEX IF NOT EXISTS idx_participant_notifications_registration_created
  ON public.participant_notifications (registration_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_buddy_change_requests_registration_status
  ON public.buddy_change_requests (registration_id, status);
CREATE INDEX IF NOT EXISTS idx_buddy_change_requests_match
  ON public.buddy_change_requests (match_id);
CREATE INDEX IF NOT EXISTS idx_buddy_matches_hall_status
  ON public.buddy_matches (hall_id, status);
CREATE INDEX IF NOT EXISTS idx_buddy_change_requests_status_created
  ON public.buddy_change_requests (status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_buddy_matches_unique_open_pair
  ON public.buddy_matches (caller_registration_id, receiver_registration_id)
  WHERE status IN ('waiting', 'suggested', 'awaiting_consent', 'active', 'paused');
CREATE UNIQUE INDEX IF NOT EXISTS idx_buddy_matches_unique_open_pair_unordered
  ON public.buddy_matches (
    LEAST(caller_registration_id, receiver_registration_id),
    GREATEST(caller_registration_id, receiver_registration_id)
  )
  WHERE status IN ('waiting', 'suggested', 'awaiting_consent', 'active', 'paused');

CREATE OR REPLACE FUNCTION public.update_participant_wakeup_preferences(
  p_registration_id UUID,
  p_hall_id UUID,
  p_preference public.participant_wakeup_preference,
  p_wakeup_time TIME,
  p_contact_method public.participant_contact_method
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  current_preference public.participant_wakeup_preference;
  current_hall_id UUID;
  current_availability public.participant_availability_status;
  registration_floor SMALLINT;
  mapped_preference public.wakeup_preference_type;
BEGIN
  IF p_wakeup_time IS NULL OR p_contact_method IS NULL THEN
    RAISE EXCEPTION 'Wake-up time and contact method are required.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.halls
    WHERE id = p_hall_id
      AND is_active
      AND location_kind = 'residential_hall'
      AND code IN ('YKSG-1', 'YKSG-2', 'YKSG-3')
  ) THEN
    RAISE EXCEPTION 'Select an active residential hall.';
  END IF;

  SELECT hall_id, floor_number
  INTO current_hall_id, registration_floor
  FROM public.registrations
  WHERE id = p_registration_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Participant registration not found.';
  END IF;

  SELECT participation_preference, availability_status
  INTO current_preference, current_availability
  FROM public.participant_wakeup_preferences
  WHERE registration_id = p_registration_id
  FOR UPDATE;

  IF current_availability = 'withdrawn' THEN
    RAISE EXCEPTION 'Withdrawn participants must contact a coordinator to rejoin.';
  END IF;

  IF current_hall_id IS DISTINCT FROM p_hall_id
    OR (current_preference IS NOT NULL AND current_preference IS DISTINCT FROM p_preference) THEN
    INSERT INTO public.buddy_change_requests (registration_id, match_id, reason)
    SELECT
      p_registration_id,
      matches.id,
      'Participant changed their wake-up role or residential hall.'
    FROM public.buddy_matches AS matches
    WHERE matches.status IN ('waiting', 'suggested', 'awaiting_consent', 'active', 'paused')
      AND p_registration_id IN (matches.caller_registration_id, matches.receiver_registration_id);

    UPDATE public.buddy_matches
    SET status = 'cancelled'
    WHERE status IN ('waiting', 'suggested', 'awaiting_consent', 'active', 'paused')
      AND p_registration_id IN (caller_registration_id, receiver_registration_id);
  END IF;

  mapped_preference := CASE p_preference
    WHEN 'caller' THEN 'caller'::public.wakeup_preference_type
    WHEN 'receiver' THEN 'seeker'::public.wakeup_preference_type
    ELSE 'both'::public.wakeup_preference_type
  END;

  INSERT INTO public.participant_wakeup_preferences (
    registration_id, participation_preference, preferred_wakeup_time,
    preferred_contact_method, availability_status, max_assignees
  )
  VALUES (
    p_registration_id, p_preference, p_wakeup_time, p_contact_method,
    COALESCE(current_availability, 'active'), 1
  )
  ON CONFLICT (registration_id) DO UPDATE SET
    participation_preference = EXCLUDED.participation_preference,
    preferred_wakeup_time = EXCLUDED.preferred_wakeup_time,
    preferred_contact_method = EXCLUDED.preferred_contact_method,
    updated_at = NOW();

  UPDATE public.registrations
  SET hall_id = p_hall_id,
      wakeup_preference = mapped_preference,
      wakeup_consent = TRUE
  WHERE id = p_registration_id;

  INSERT INTO public.wakeup_requests (
    registration_id, role_preference, floor_number, max_seekers, consent_granted, status
  )
  VALUES (
    p_registration_id, mapped_preference, registration_floor, 1, TRUE,
    CASE WHEN COALESCE(current_availability, 'active') = 'paused'
      THEN 'paused'::public.wakeup_request_status
      ELSE 'active'::public.wakeup_request_status
    END
  )
  ON CONFLICT (registration_id) DO UPDATE SET
    role_preference = EXCLUDED.role_preference,
    floor_number = EXCLUDED.floor_number,
    consent_granted = TRUE,
    consent_withdrawn_at = NULL,
    status = EXCLUDED.status,
    updated_at = NOW();
END;
$$;

CREATE OR REPLACE FUNCTION public.set_participant_wakeup_availability(
  p_registration_id UUID,
  p_availability public.participant_availability_status
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_availability NOT IN ('active', 'paused') THEN
    RAISE EXCEPTION 'Availability must be active or paused.';
  END IF;

  UPDATE public.participant_wakeup_preferences
  SET availability_status = p_availability
  WHERE registration_id = p_registration_id
    AND availability_status <> 'withdrawn';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active wake-up preferences not found.';
  END IF;

  UPDATE public.wakeup_requests
  SET status = p_availability::TEXT::public.wakeup_request_status,
      updated_at = NOW()
  WHERE registration_id = p_registration_id
    AND consent_granted;

  IF p_availability = 'paused' THEN
    UPDATE public.buddy_matches
    SET status = 'paused'
    WHERE status IN ('waiting', 'suggested', 'awaiting_consent', 'active')
      AND p_registration_id IN (caller_registration_id, receiver_registration_id);
  ELSE
    UPDATE public.buddy_matches
    SET status = CASE
      WHEN caller_consented AND receiver_consented AND approved_by IS NOT NULL THEN 'active'
      ELSE 'awaiting_consent'
    END
    WHERE status = 'paused'
      AND p_registration_id IN (caller_registration_id, receiver_registration_id);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.withdraw_participant_wakeup(p_registration_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.registrations
  SET wakeup_consent = FALSE,
      wakeup_preference = 'none'
  WHERE id = p_registration_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Participant registration not found.';
  END IF;

  UPDATE public.participant_wakeup_preferences
  SET availability_status = 'withdrawn'
  WHERE registration_id = p_registration_id;

  UPDATE public.wakeup_requests
  SET consent_granted = FALSE,
      consent_withdrawn_at = NOW(),
      status = 'cancelled',
      updated_at = NOW()
  WHERE registration_id = p_registration_id;

  UPDATE public.buddy_matches
  SET status = 'cancelled',
      caller_consented = CASE WHEN caller_registration_id = p_registration_id THEN FALSE ELSE caller_consented END,
      receiver_consented = CASE WHEN receiver_registration_id = p_registration_id THEN FALSE ELSE receiver_consented END
  WHERE status IN ('waiting', 'suggested', 'awaiting_consent', 'active', 'paused')
    AND p_registration_id IN (caller_registration_id, receiver_registration_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.can_manage_wakeup_location(p_hall_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_roles AS role_row
    WHERE role_row.user_id = auth.uid()
      AND role_row.is_active
      AND (
        role_row.role IN ('super_admin', 'diu_wide_coordinator', 'coordinator', 'wakeup_coordinator')
        OR (role_row.role = 'hall_coordinator' AND role_row.assigned_hall_id = p_hall_id)
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_manage_wakeup_registration(p_registration_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.registrations AS registration
    WHERE registration.id = p_registration_id
      AND public.can_manage_wakeup_location(registration.hall_id)
  );
$$;

CREATE OR REPLACE FUNCTION public.can_manage_wakeup_match(p_match_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.buddy_matches AS match
    WHERE match.id = p_match_id
      AND public.can_manage_wakeup_location(match.hall_id)
  );
$$;

DROP POLICY IF EXISTS "Wake-Up Coordinator view opted-in participants only" ON public.registrations;
DROP POLICY IF EXISTS "Phase 3 authorized wakeup participant view" ON public.registrations;
CREATE POLICY "Phase 3 authorized wakeup participant view"
  ON public.registrations
  FOR SELECT TO authenticated
  USING (
    wakeup_consent
    AND wakeup_preference <> 'none'
    AND public.can_manage_wakeup_location(hall_id)
  );

DROP POLICY IF EXISTS "Authorized wakeup management: requests" ON public.wakeup_requests;
CREATE POLICY "Authorized wakeup management: requests"
  ON public.wakeup_requests
  FOR ALL TO authenticated
  USING (public.can_manage_wakeup_registration(registration_id))
  WITH CHECK (public.can_manage_wakeup_registration(registration_id));

DROP POLICY IF EXISTS "Authorized wakeup management: matches" ON public.buddy_matches;
CREATE POLICY "Authorized wakeup management: matches"
  ON public.buddy_matches
  FOR ALL TO authenticated
  USING (public.can_manage_wakeup_location(hall_id))
  WITH CHECK (public.can_manage_wakeup_location(hall_id));

DROP POLICY IF EXISTS "Authorized wakeup management: participant preferences"
  ON public.participant_wakeup_preferences;
CREATE POLICY "Authorized wakeup management: participant preferences"
  ON public.participant_wakeup_preferences
  FOR ALL TO authenticated
  USING (public.can_manage_wakeup_registration(registration_id))
  WITH CHECK (public.can_manage_wakeup_registration(registration_id));

DROP POLICY IF EXISTS "Authorized wakeup management: daily logs" ON public.daily_wakeup_logs;
CREATE POLICY "Authorized wakeup management: daily logs"
  ON public.daily_wakeup_logs
  FOR ALL TO authenticated
  USING (public.can_manage_wakeup_match(match_id))
  WITH CHECK (public.can_manage_wakeup_match(match_id));

DROP POLICY IF EXISTS "Authorized wakeup management: participant notifications"
  ON public.participant_notifications;
CREATE POLICY "Authorized wakeup management: participant notifications"
  ON public.participant_notifications
  FOR ALL TO authenticated
  USING (public.can_manage_wakeup_registration(registration_id))
  WITH CHECK (public.can_manage_wakeup_registration(registration_id));

DROP POLICY IF EXISTS "Authorized wakeup management: buddy change requests"
  ON public.buddy_change_requests;
CREATE POLICY "Authorized wakeup management: buddy change requests"
  ON public.buddy_change_requests
  FOR ALL TO authenticated
  USING (public.can_manage_wakeup_match(match_id))
  WITH CHECK (public.can_manage_wakeup_match(match_id));

ALTER TABLE public.participant_wakeup_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_wakeup_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.participant_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.buddy_change_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON FUNCTION public.update_participant_wakeup_preferences(
  UUID, UUID, public.participant_wakeup_preference, TIME, public.participant_contact_method
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_participant_wakeup_availability(
  UUID, public.participant_availability_status
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.withdraw_participant_wakeup(UUID)
FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.can_manage_wakeup_location(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_manage_wakeup_registration(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_manage_wakeup_match(UUID) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.update_participant_wakeup_preferences(
  UUID, UUID, public.participant_wakeup_preference, TIME, public.participant_contact_method
) TO service_role;
GRANT EXECUTE ON FUNCTION public.set_participant_wakeup_availability(
  UUID, public.participant_availability_status
) TO service_role;
GRANT EXECUTE ON FUNCTION public.withdraw_participant_wakeup(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.can_manage_wakeup_location(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_manage_wakeup_registration(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_manage_wakeup_match(UUID) TO authenticated, service_role;

REVOKE ALL ON public.participant_wakeup_preferences,
  public.daily_wakeup_logs,
  public.participant_notifications,
  public.buddy_change_requests
FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.participant_wakeup_preferences,
  public.daily_wakeup_logs,
  public.participant_notifications,
  public.buddy_change_requests
TO authenticated;
GRANT ALL ON public.participant_wakeup_preferences,
  public.daily_wakeup_logs,
  public.participant_notifications,
  public.buddy_change_requests
TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;

DO $$
BEGIN
  IF to_regprocedure(
    'public.update_participant_wakeup_preferences_with_room(uuid,uuid,public.participant_wakeup_preference,time,public.participant_contact_method,text)'
  ) IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.update_participant_wakeup_preferences(uuid, uuid, public.participant_wakeup_preference, time, public.participant_contact_method) FROM PUBLIC, anon, authenticated, service_role';
  END IF;
END;
$$;

COMMIT;
