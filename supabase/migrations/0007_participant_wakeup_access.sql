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

CREATE TABLE public.participant_wakeup_preferences (
  registration_id UUID PRIMARY KEY REFERENCES public.registrations(id) ON DELETE CASCADE,
  participation_preference public.participant_wakeup_preference NOT NULL,
  preferred_wakeup_time TIME,
  preferred_contact_method public.participant_contact_method,
  availability_status public.participant_availability_status NOT NULL DEFAULT 'active',
  max_assignees SMALLINT NOT NULL DEFAULT 1 CHECK (max_assignees BETWEEN 1 AND 3),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((preferred_wakeup_time IS NULL) = (preferred_contact_method IS NULL))
);

COMMENT ON COLUMN public.participant_wakeup_preferences.participation_preference IS
  'Wake-up role only: caller, receiver, or both. Unselected registrations have no row.';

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
    WHEN NOT requests.consent_granted OR requests.consent_withdrawn_at IS NOT NULL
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

CREATE TABLE public.daily_wakeup_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES public.buddy_matches(id) ON DELETE CASCADE,
  schedule_date DATE NOT NULL DEFAULT (NOW() AT TIME ZONE 'Asia/Dhaka')::DATE,
  call_status public.daily_wakeup_call_status NOT NULL DEFAULT 'pending',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (match_id, schedule_date)
);

CREATE TABLE public.participant_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id UUID NOT NULL REFERENCES public.registrations(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 160),
  message TEXT NOT NULL CHECK (char_length(trim(message)) BETWEEN 1 AND 2000),
  type TEXT NOT NULL CHECK (char_length(trim(type)) BETWEEN 1 AND 50),
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.buddy_change_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id UUID NOT NULL REFERENCES public.registrations(id) ON DELETE CASCADE,
  match_id UUID NOT NULL REFERENCES public.buddy_matches(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK (char_length(trim(reason)) BETWEEN 3 AND 2000),
  status public.buddy_change_request_status NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.buddy_matches
  ADD COLUMN IF NOT EXISTS receiver_registration_id UUID
    REFERENCES public.registrations(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS hall_id UUID
    REFERENCES public.halls(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS scheduled_time TIME,
  ADD COLUMN IF NOT EXISTS caller_consented BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS receiver_consented BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS approved_by UUID
    REFERENCES public.profiles(id) ON DELETE SET NULL;

UPDATE public.buddy_matches
SET receiver_registration_id = seeker_registration_id,
    receiver_consented = seeker_consent,
    caller_consented = caller_consent
WHERE receiver_registration_id IS NULL;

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
  ALTER COLUMN status DROP DEFAULT,
  ALTER COLUMN status TYPE TEXT USING status::TEXT,
  ALTER COLUMN status SET DEFAULT 'awaiting_consent';

COMMENT ON COLUMN public.buddy_matches.scheduled_time IS
  'Local scheduled time in the Asia/Dhaka timezone.';
COMMENT ON COLUMN public.daily_wakeup_logs.schedule_date IS
  'Calendar date in the Asia/Dhaka timezone.';

UPDATE public.buddy_matches
SET status = 'waiting'
WHERE status = 'pending';

UPDATE public.buddy_matches
SET status = 'awaiting_consent'
WHERE status = 'active'
  AND (NOT caller_consented OR NOT receiver_consented);

ALTER TABLE public.buddy_matches
  DROP CONSTRAINT IF EXISTS buddy_matches_caller_registration_id_seeker_registration_id_key,
  DROP CONSTRAINT IF EXISTS buddy_matches_status_phase1_check;

ALTER TABLE public.buddy_matches
  ADD CONSTRAINT buddy_matches_status_phase1_check
    CHECK (status IN ('waiting', 'suggested', 'awaiting_consent', 'active', 'paused', 'completed', 'cancelled')),
  ADD CONSTRAINT buddy_matches_distinct_participants_check
    CHECK (caller_registration_id <> receiver_registration_id),
  ADD CONSTRAINT buddy_matches_active_requires_mutual_consent_check
    CHECK (status <> 'active' OR (caller_consented AND receiver_consented));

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
    NEW.approved_by := COALESCE(NEW.approved_by, NEW.assigned_by);
    NEW.assigned_by := COALESCE(NEW.assigned_by, NEW.approved_by);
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

    IF NEW.approved_by IS DISTINCT FROM OLD.approved_by THEN
      NEW.assigned_by := NEW.approved_by;
    ELSIF NEW.assigned_by IS DISTINCT FROM OLD.assigned_by THEN
      NEW.approved_by := NEW.assigned_by;
    END IF;
  END IF;

  IF NEW.hall_id IS NULL THEN
    SELECT hall_id INTO NEW.hall_id
    FROM public.registrations
    WHERE id = NEW.caller_registration_id;
  END IF;

  IF NEW.hall_id IS DISTINCT FROM (
    SELECT hall_id
    FROM public.registrations
    WHERE id = NEW.caller_registration_id
  ) OR NEW.hall_id IS DISTINCT FROM (
    SELECT hall_id
    FROM public.registrations
    WHERE id = NEW.receiver_registration_id
  ) THEN
    RAISE EXCEPTION 'Buddy matches must be assigned within the same location.';
  END IF;

  IF NEW.caller_consented
    AND NEW.receiver_consented
    AND NEW.status IN ('waiting', 'suggested', 'awaiting_consent') THEN
    NEW.status := 'active';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_buddy_match_phase1_columns ON public.buddy_matches;
CREATE TRIGGER trg_sync_buddy_match_phase1_columns
BEFORE INSERT OR UPDATE ON public.buddy_matches
FOR EACH ROW EXECUTE FUNCTION public.sync_buddy_match_phase1_columns();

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
    )
    INTO caller_capacity;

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

CREATE UNIQUE INDEX idx_buddy_matches_unique_open_pair
  ON public.buddy_matches (caller_registration_id, receiver_registration_id)
  WHERE status IN ('waiting', 'suggested', 'awaiting_consent', 'active', 'paused');
CREATE INDEX idx_buddy_matches_receiver_status
  ON public.buddy_matches (receiver_registration_id, status);
CREATE INDEX idx_buddy_matches_hall_schedule
  ON public.buddy_matches (hall_id, scheduled_time);
CREATE INDEX idx_daily_wakeup_logs_schedule_date
  ON public.daily_wakeup_logs (schedule_date, call_status);
CREATE INDEX idx_participant_notifications_registration_created
  ON public.participant_notifications (registration_id, created_at DESC);
CREATE INDEX idx_buddy_change_requests_registration_status
  ON public.buddy_change_requests (registration_id, status);
CREATE INDEX idx_buddy_change_requests_match
  ON public.buddy_change_requests (match_id);

CREATE TRIGGER trg_participant_wakeup_preferences_updated
BEFORE UPDATE ON public.participant_wakeup_preferences
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER trg_buddy_change_requests_updated
BEFORE UPDATE ON public.buddy_change_requests
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER trg_daily_wakeup_logs_updated
BEFORE UPDATE ON public.daily_wakeup_logs
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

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

CREATE TRIGGER trg_validate_buddy_change_request_participant
BEFORE INSERT OR UPDATE ON public.buddy_change_requests
FOR EACH ROW EXECUTE FUNCTION public.validate_buddy_change_request_participant();

ALTER TABLE public.participant_wakeup_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_wakeup_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.participant_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.buddy_change_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authorized wakeup management: participant preferences"
  ON public.participant_wakeup_preferences
  FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['super_admin', 'coordinator', 'wakeup_coordinator']::public.admin_role_type[]))
  WITH CHECK (public.has_any_role(ARRAY['super_admin', 'coordinator', 'wakeup_coordinator']::public.admin_role_type[]));
CREATE POLICY "Authorized wakeup management: daily logs"
  ON public.daily_wakeup_logs
  FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['super_admin', 'coordinator', 'wakeup_coordinator']::public.admin_role_type[]))
  WITH CHECK (public.has_any_role(ARRAY['super_admin', 'coordinator', 'wakeup_coordinator']::public.admin_role_type[]));
CREATE POLICY "Authorized wakeup management: participant notifications"
  ON public.participant_notifications
  FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['super_admin', 'coordinator', 'wakeup_coordinator']::public.admin_role_type[]))
  WITH CHECK (public.has_any_role(ARRAY['super_admin', 'coordinator', 'wakeup_coordinator']::public.admin_role_type[]));
CREATE POLICY "Authorized wakeup management: buddy change requests"
  ON public.buddy_change_requests
  FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['super_admin', 'coordinator', 'wakeup_coordinator']::public.admin_role_type[]))
  WITH CHECK (public.has_any_role(ARRAY['super_admin', 'coordinator', 'wakeup_coordinator']::public.admin_role_type[]));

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
