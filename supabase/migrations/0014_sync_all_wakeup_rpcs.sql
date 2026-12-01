BEGIN;

DO $$
BEGIN
  IF to_regclass('public.registrations') IS NULL
    OR to_regclass('public.halls') IS NULL
    OR to_regclass('public.wakeup_requests') IS NULL
    OR to_regclass('public.buddy_matches') IS NULL
    OR to_regclass('public.buddy_change_requests') IS NULL THEN
    RAISE EXCEPTION
      'The base registrations, halls, wakeup_requests, buddy_matches, and buddy_change_requests tables must exist before applying this repair.';
  END IF;
END;
$$;

DO $$
BEGIN
  CREATE TYPE public.wakeup_preference_type
    AS ENUM ('caller', 'seeker', 'both', 'none');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END;
$$;

DO $$
BEGIN
  CREATE TYPE public.wakeup_request_status
    AS ENUM ('active', 'paused', 'cancelled');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END;
$$;

DO $$
BEGIN
  CREATE TYPE public.participant_wakeup_preference
    AS ENUM ('caller', 'receiver', 'both');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END;
$$;

DO $$
BEGIN
  CREATE TYPE public.participant_contact_method
    AS ENUM ('phone_call', 'whatsapp');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END;
$$;

DO $$
BEGIN
  CREATE TYPE public.participant_availability_status
    AS ENUM ('active', 'paused', 'withdrawn');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END;
$$;

ALTER TYPE public.participant_contact_method
  ADD VALUE IF NOT EXISTS 'in_person_room';

ALTER TABLE public.registrations
  ADD COLUMN IF NOT EXISTS hall_block TEXT,
  ADD COLUMN IF NOT EXISTS floor_number SMALLINT,
  ADD COLUMN IF NOT EXISTS room_number TEXT,
  ADD COLUMN IF NOT EXISTS share_room_on_consent BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS share_phone_on_consent BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS can_wake_in_person BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE public.registrations
SET share_room_on_consent = COALESCE(share_room_on_consent, FALSE),
    share_phone_on_consent = COALESCE(share_phone_on_consent, TRUE),
    can_wake_in_person = COALESCE(can_wake_in_person, FALSE)
WHERE share_room_on_consent IS NULL
  OR share_phone_on_consent IS NULL
  OR can_wake_in_person IS NULL;

ALTER TABLE public.registrations
  ALTER COLUMN share_room_on_consent SET DEFAULT FALSE,
  ALTER COLUMN share_room_on_consent SET NOT NULL,
  ALTER COLUMN share_phone_on_consent SET DEFAULT TRUE,
  ALTER COLUMN share_phone_on_consent SET NOT NULL,
  ALTER COLUMN can_wake_in_person SET DEFAULT FALSE,
  ALTER COLUMN can_wake_in_person SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.registrations'::regclass
      AND conname = 'registrations_hall_block_check'
  ) THEN
    ALTER TABLE public.registrations
      ADD CONSTRAINT registrations_hall_block_check
      CHECK (hall_block IS NULL OR hall_block IN ('A', 'B', 'C'));
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.participant_wakeup_preferences (
  registration_id UUID PRIMARY KEY
    REFERENCES public.registrations(id) ON DELETE CASCADE,
  participation_preference public.participant_wakeup_preference NOT NULL,
  preferred_wakeup_time TIME,
  preferred_contact_method public.participant_contact_method,
  availability_status public.participant_availability_status NOT NULL DEFAULT 'active',
  max_assignees SMALLINT NOT NULL DEFAULT 1,
  can_wake_in_person BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.participant_wakeup_preferences
  ADD COLUMN IF NOT EXISTS registration_id UUID,
  ADD COLUMN IF NOT EXISTS participation_preference
    public.participant_wakeup_preference,
  ADD COLUMN IF NOT EXISTS preferred_wakeup_time TIME,
  ADD COLUMN IF NOT EXISTS preferred_contact_method
    public.participant_contact_method,
  ADD COLUMN IF NOT EXISTS availability_status
    public.participant_availability_status DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS max_assignees SMALLINT DEFAULT 1,
  ADD COLUMN IF NOT EXISTS can_wake_in_person BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.participant_wakeup_preferences
  ALTER COLUMN availability_status DROP DEFAULT,
  ALTER COLUMN availability_status TYPE public.participant_availability_status
    USING NULLIF(trim(availability_status::TEXT), '')::public.participant_availability_status;

UPDATE public.participant_wakeup_preferences
SET availability_status = COALESCE(
      availability_status,
      'active'::public.participant_availability_status
    ),
    max_assignees = COALESCE(max_assignees, 1),
    can_wake_in_person = COALESCE(can_wake_in_person, FALSE),
    created_at = COALESCE(created_at, NOW()),
    updated_at = COALESCE(updated_at, NOW())
WHERE availability_status IS NULL
  OR max_assignees IS NULL
  OR can_wake_in_person IS NULL
  OR created_at IS NULL
  OR updated_at IS NULL;

ALTER TABLE public.participant_wakeup_preferences
  ALTER COLUMN availability_status
    SET DEFAULT 'active'::public.participant_availability_status,
  ALTER COLUMN availability_status SET NOT NULL,
  ALTER COLUMN max_assignees SET DEFAULT 1,
  ALTER COLUMN max_assignees SET NOT NULL,
  ALTER COLUMN can_wake_in_person SET DEFAULT FALSE,
  ALTER COLUMN can_wake_in_person SET NOT NULL,
  ALTER COLUMN created_at SET DEFAULT NOW(),
  ALTER COLUMN created_at SET NOT NULL,
  ALTER COLUMN updated_at SET DEFAULT NOW(),
  ALTER COLUMN updated_at SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_participant_wakeup_preferences_registration
  ON public.participant_wakeup_preferences (registration_id);

UPDATE public.participant_wakeup_preferences
SET can_wake_in_person = TRUE
WHERE preferred_contact_method::TEXT = 'in_person_room'
  AND can_wake_in_person = FALSE;

UPDATE public.registrations AS registration
SET can_wake_in_person = preference.can_wake_in_person,
    share_room_on_consent = CASE
      WHEN preference.preferred_contact_method::TEXT = 'in_person_room'
        AND registration.room_number IS NOT NULL
        AND char_length(trim(registration.room_number)) BETWEEN 1 AND 20
        THEN TRUE
      ELSE registration.share_room_on_consent
    END
FROM public.participant_wakeup_preferences AS preference
WHERE preference.registration_id = registration.id
  AND (
    registration.can_wake_in_person IS DISTINCT FROM preference.can_wake_in_person
    OR (
      preference.preferred_contact_method::TEXT = 'in_person_room'
      AND registration.room_number IS NOT NULL
      AND char_length(trim(registration.room_number)) BETWEEN 1 AND 20
      AND registration.share_room_on_consent IS DISTINCT FROM TRUE
    )
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.participant_wakeup_preferences'::regclass
      AND conname = 'participant_wakeup_preferences_registration_id_fkey'
  ) THEN
    ALTER TABLE public.participant_wakeup_preferences
      ADD CONSTRAINT participant_wakeup_preferences_registration_id_fkey
      FOREIGN KEY (registration_id)
      REFERENCES public.registrations(id)
      ON DELETE CASCADE;
  END IF;
END;
$$;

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
    OR (
      current_preference IS NOT NULL
      AND current_preference IS DISTINCT FROM p_preference
    ) THEN
    INSERT INTO public.buddy_change_requests (
      registration_id,
      match_id,
      reason
    )
    SELECT
      p_registration_id,
      matches.id,
      'Participant changed their wake-up role or residential hall.'
    FROM public.buddy_matches AS matches
    WHERE matches.status IN (
      'waiting',
      'suggested',
      'awaiting_consent',
      'active',
      'paused'
    )
      AND p_registration_id IN (
        matches.caller_registration_id,
        matches.receiver_registration_id
      );

    UPDATE public.buddy_matches
    SET status = 'cancelled'
    WHERE status IN (
      'waiting',
      'suggested',
      'awaiting_consent',
      'active',
      'paused'
    )
      AND p_registration_id IN (
        caller_registration_id,
        receiver_registration_id
      );
  END IF;

  mapped_preference := CASE p_preference
    WHEN 'caller' THEN 'caller'::public.wakeup_preference_type
    WHEN 'receiver' THEN 'seeker'::public.wakeup_preference_type
    ELSE 'both'::public.wakeup_preference_type
  END;

  INSERT INTO public.participant_wakeup_preferences (
    registration_id,
    participation_preference,
    preferred_wakeup_time,
    preferred_contact_method,
    availability_status,
    max_assignees
  )
  VALUES (
    p_registration_id,
    p_preference,
    p_wakeup_time,
    p_contact_method,
    COALESCE(
      current_availability,
      'active'::public.participant_availability_status
    ),
    1
  )
  ON CONFLICT (registration_id) DO UPDATE SET
    participation_preference = EXCLUDED.participation_preference,
    preferred_wakeup_time = EXCLUDED.preferred_wakeup_time,
    preferred_contact_method = EXCLUDED.preferred_contact_method,
    updated_at = NOW();

  UPDATE public.registrations
  SET
    hall_id = p_hall_id,
    wakeup_preference = mapped_preference,
    wakeup_consent = TRUE
  WHERE id = p_registration_id;

  INSERT INTO public.wakeup_requests (
    registration_id,
    role_preference,
    floor_number,
    max_seekers,
    consent_granted,
    status
  )
  VALUES (
    p_registration_id,
    mapped_preference,
    registration_floor,
    1,
    TRUE,
    CASE
      WHEN COALESCE(
        current_availability,
        'active'::public.participant_availability_status
      ) = 'paused'::public.participant_availability_status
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

CREATE OR REPLACE FUNCTION public.update_participant_wakeup_preferences_with_room(
  p_registration_id UUID,
  p_hall_id UUID,
  p_preference public.participant_wakeup_preference,
  p_wakeup_time TIME,
  p_contact_method public.participant_contact_method,
  p_room_number TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  workflow_contact_method public.participant_contact_method := p_contact_method;
BEGIN
  IF p_contact_method::TEXT = 'in_person_room' THEN
    IF p_room_number IS NULL
      OR char_length(trim(p_room_number)) NOT BETWEEN 1 AND 20 THEN
      RAISE EXCEPTION 'A valid room number is required for in-person room contact.';
    END IF;

    workflow_contact_method := 'phone_call';
  END IF;

  PERFORM public.update_participant_wakeup_preferences(
    p_registration_id,
    p_hall_id,
    p_preference,
    p_wakeup_time,
    workflow_contact_method
  );

  UPDATE public.participant_wakeup_preferences
  SET preferred_contact_method = p_contact_method,
      updated_at = NOW()
  WHERE registration_id = p_registration_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Participant wake-up preferences could not be saved.';
  END IF;

  UPDATE public.registrations
  SET
    room_number = CASE
      WHEN p_contact_method::TEXT = 'in_person_room' THEN trim(p_room_number)
      ELSE room_number
    END,
    share_room_on_consent = p_contact_method::TEXT = 'in_person_room'
  WHERE id = p_registration_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Participant registration not found.';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_in_person_caller_capability()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.preferred_contact_method::TEXT = 'in_person_room' THEN
    NEW.can_wake_in_person := TRUE;
  ELSIF NEW.participation_preference = 'receiver' THEN
    NEW.can_wake_in_person := FALSE;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_in_person_caller_capability
  ON public.participant_wakeup_preferences;
CREATE TRIGGER trg_enforce_in_person_caller_capability
BEFORE INSERT OR UPDATE
ON public.participant_wakeup_preferences
FOR EACH ROW
EXECUTE FUNCTION public.enforce_in_person_caller_capability();

CREATE OR REPLACE FUNCTION public.update_participant_wakeup_preferences_with_location(
  p_registration_id UUID,
  p_hall_id UUID,
  p_preference public.participant_wakeup_preference,
  p_wakeup_time TIME,
  p_contact_method public.participant_contact_method,
  p_hall_block TEXT,
  p_floor_number SMALLINT,
  p_room_number TEXT,
  p_can_wake_in_person BOOLEAN
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  requested_in_person BOOLEAN := p_contact_method::TEXT = 'in_person_room';
  caller_capability BOOLEAN;
BEGIN
  IF p_hall_block IS NULL
    OR p_hall_block NOT IN ('A', 'B', 'C')
    OR p_floor_number IS NULL
    OR p_floor_number NOT BETWEEN 1 AND 25
    OR p_room_number IS NULL
    OR char_length(trim(p_room_number)) NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'Valid hall block, floor, and room details are required.';
  END IF;

  caller_capability := CASE
    WHEN requested_in_person THEN TRUE
    WHEN p_preference = 'receiver' THEN FALSE
    ELSE p_can_wake_in_person
  END;

  UPDATE public.registrations
  SET hall_block = p_hall_block,
      floor_number = p_floor_number,
      room_number = trim(p_room_number),
      share_room_on_consent = requested_in_person,
      can_wake_in_person = caller_capability
  WHERE id = p_registration_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Participant registration not found.';
  END IF;

  PERFORM public.update_participant_wakeup_preferences_with_room(
    p_registration_id,
    p_hall_id,
    p_preference,
    p_wakeup_time,
    p_contact_method,
    p_room_number
  );

  UPDATE public.wakeup_requests
  SET floor_number = p_floor_number
  WHERE registration_id = p_registration_id;

  UPDATE public.participant_wakeup_preferences
  SET can_wake_in_person = caller_capability,
      updated_at = NOW()
  WHERE registration_id = p_registration_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Participant wake-up preferences could not be saved.';
  END IF;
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
      AND p_registration_id IN (
        caller_registration_id,
        receiver_registration_id
      );
  ELSE
    UPDATE public.buddy_matches
    SET status = CASE
      WHEN caller_consented
        AND receiver_consented
        AND approved_by IS NOT NULL THEN 'active'
      ELSE 'awaiting_consent'
    END
    WHERE status = 'paused'
      AND p_registration_id IN (
        caller_registration_id,
        receiver_registration_id
      );
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.withdraw_participant_wakeup(
  p_registration_id UUID
)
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
      caller_consented = CASE
        WHEN caller_registration_id = p_registration_id THEN FALSE
        ELSE caller_consented
      END,
      receiver_consented = CASE
        WHEN receiver_registration_id = p_registration_id THEN FALSE
        ELSE receiver_consented
      END
  WHERE status IN ('waiting', 'suggested', 'awaiting_consent', 'active', 'paused')
    AND p_registration_id IN (
      caller_registration_id,
      receiver_registration_id
    );
END;
$$;

REVOKE ALL ON FUNCTION public.update_participant_wakeup_preferences(
  UUID,
  UUID,
  public.participant_wakeup_preference,
  TIME,
  public.participant_contact_method
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_participant_wakeup_preferences_with_room(
  UUID,
  UUID,
  public.participant_wakeup_preference,
  TIME,
  public.participant_contact_method,
  TEXT
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_participant_wakeup_preferences_with_location(
  UUID,
  UUID,
  public.participant_wakeup_preference,
  TIME,
  public.participant_contact_method,
  TEXT,
  SMALLINT,
  TEXT,
  BOOLEAN
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_participant_wakeup_availability(
  UUID,
  public.participant_availability_status
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.withdraw_participant_wakeup(UUID)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.update_participant_wakeup_preferences(
  UUID,
  UUID,
  public.participant_wakeup_preference,
  TIME,
  public.participant_contact_method
) TO service_role;
GRANT EXECUTE ON FUNCTION public.update_participant_wakeup_preferences_with_room(
  UUID,
  UUID,
  public.participant_wakeup_preference,
  TIME,
  public.participant_contact_method,
  TEXT
) TO service_role;
GRANT EXECUTE ON FUNCTION public.update_participant_wakeup_preferences_with_location(
  UUID,
  UUID,
  public.participant_wakeup_preference,
  TIME,
  public.participant_contact_method,
  TEXT,
  SMALLINT,
  TEXT,
  BOOLEAN
) TO service_role;
GRANT EXECUTE ON FUNCTION public.set_participant_wakeup_availability(
  UUID,
  public.participant_availability_status
) TO service_role;
GRANT EXECUTE ON FUNCTION public.withdraw_participant_wakeup(UUID)
  TO service_role;

GRANT ALL ON public.registrations,
  public.participant_wakeup_preferences,
  public.wakeup_requests,
  public.buddy_matches,
  public.buddy_change_requests
TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
