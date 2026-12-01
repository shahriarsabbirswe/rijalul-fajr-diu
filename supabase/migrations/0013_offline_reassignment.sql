BEGIN;

ALTER TYPE public.participant_contact_method
  ADD VALUE IF NOT EXISTS 'in_person_room';

ALTER TABLE public.registrations
  ADD COLUMN IF NOT EXISTS hall_block text,
  ADD COLUMN IF NOT EXISTS room_number text;

ALTER TABLE public.registrations
  ADD COLUMN IF NOT EXISTS share_room_on_consent boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS share_phone_on_consent boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS can_wake_in_person boolean NOT NULL DEFAULT false;

ALTER TABLE public.registrations
  DROP CONSTRAINT IF EXISTS registrations_hall_block_check;

ALTER TABLE public.registrations
  ADD CONSTRAINT registrations_hall_block_check
  CHECK (hall_block IS NULL OR hall_block IN ('A', 'B', 'C'));

ALTER TABLE public.participant_wakeup_preferences
  ADD COLUMN IF NOT EXISTS can_wake_in_person BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.buddy_matches
  ADD COLUMN IF NOT EXISTS cancellation_reason TEXT;

UPDATE public.participant_wakeup_preferences
SET can_wake_in_person = TRUE
WHERE preferred_contact_method::TEXT = 'in_person_room'
  AND can_wake_in_person = FALSE;

ALTER TABLE public.buddy_change_requests
  ALTER COLUMN match_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS hall_id UUID REFERENCES public.halls(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'normal';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.buddy_change_requests'::regclass
      AND conname = 'buddy_change_requests_hall_id_fkey'
  ) THEN
    ALTER TABLE public.buddy_change_requests
      ADD CONSTRAINT buddy_change_requests_hall_id_fkey
      FOREIGN KEY (hall_id) REFERENCES public.halls(id) ON DELETE RESTRICT;
  END IF;
END;
$$;

ALTER TABLE public.buddy_change_requests
  DROP CONSTRAINT IF EXISTS buddy_change_requests_priority_check;

ALTER TABLE public.buddy_change_requests
  ADD CONSTRAINT buddy_change_requests_priority_check
  CHECK (priority IN ('normal', 'high'));

CREATE INDEX IF NOT EXISTS idx_buddy_change_requests_hall_status_priority
  ON public.buddy_change_requests (hall_id, status, priority, created_at DESC);

CREATE OR REPLACE FUNCTION public.enforce_residential_registration_details()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  selected_location_kind TEXT;
BEGIN
  SELECT location_kind
  INTO selected_location_kind
  FROM public.halls
  WHERE id = NEW.hall_id;

  IF selected_location_kind = 'residential_hall' THEN
    IF NEW.hall_block IS NULL OR NEW.hall_block NOT IN ('A', 'B', 'C') THEN
      RAISE EXCEPTION 'A valid hall block (A, B, or C) is required.';
    END IF;
    IF NEW.floor_number IS NULL OR NEW.floor_number NOT BETWEEN 1 AND 25 THEN
      RAISE EXCEPTION 'A valid floor number from 1 to 25 is required.';
    END IF;
    IF NEW.room_number IS NULL OR char_length(trim(NEW.room_number)) NOT BETWEEN 1 AND 20 THEN
      RAISE EXCEPTION 'A valid room number is required.';
    END IF;
    NEW.room_number := trim(NEW.room_number);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_residential_registration_details
  ON public.registrations;
CREATE TRIGGER trg_enforce_residential_registration_details
BEFORE INSERT
ON public.registrations
FOR EACH ROW
EXECUTE FUNCTION public.enforce_residential_registration_details();

DROP TRIGGER IF EXISTS trg_enforce_residential_registration_details_update
  ON public.registrations;
CREATE TRIGGER trg_enforce_residential_registration_details_update
BEFORE UPDATE OF hall_id, hall_block, floor_number, room_number
ON public.registrations
FOR EACH ROW
EXECUTE FUNCTION public.enforce_residential_registration_details();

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
BEGIN
  IF p_hall_block IS NULL
    OR p_hall_block NOT IN ('A', 'B', 'C')
    OR p_floor_number IS NULL
    OR p_floor_number NOT BETWEEN 1 AND 25
    OR p_room_number IS NULL
    OR char_length(trim(p_room_number)) NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'Valid hall block, floor, and room details are required.';
  END IF;

  UPDATE public.registrations
  SET hall_block = p_hall_block,
      floor_number = p_floor_number,
      room_number = trim(p_room_number),
      share_room_on_consent = p_contact_method::TEXT = 'in_person_room'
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
  SET can_wake_in_person =
        CASE
          WHEN p_contact_method::TEXT = 'in_person_room' THEN TRUE
          WHEN p_preference = 'receiver' THEN FALSE
          ELSE p_can_wake_in_person
        END,
      updated_at = NOW()
  WHERE registration_id = p_registration_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Participant wake-up preferences could not be saved.';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.validate_buddy_change_request_participant()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  registration_hall_id UUID;
  match_hall_id UUID;
BEGIN
  SELECT hall_id
  INTO registration_hall_id
  FROM public.registrations
  WHERE id = NEW.registration_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The change request registration does not exist.';
  END IF;

  IF NEW.match_id IS NOT NULL THEN
    SELECT hall_id
    INTO match_hall_id
    FROM public.buddy_matches
    WHERE id = NEW.match_id
      AND NEW.registration_id IN (caller_registration_id, receiver_registration_id);

    IF NOT FOUND THEN
      RAISE EXCEPTION 'The change request must belong to a participant in the selected match.';
    END IF;

    IF NEW.hall_id IS NOT NULL AND NEW.hall_id IS DISTINCT FROM match_hall_id THEN
      RAISE EXCEPTION 'The change request location must match its buddy match.';
    END IF;
    NEW.hall_id := COALESCE(NEW.hall_id, match_hall_id);
  ELSE
    NEW.hall_id := COALESCE(NEW.hall_id, registration_hall_id);
    IF NEW.hall_id IS DISTINCT FROM registration_hall_id THEN
      RAISE EXCEPTION 'The change request location must match the registration.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP POLICY IF EXISTS "Authorized wakeup management: buddy change requests"
  ON public.buddy_change_requests;
CREATE POLICY "Authorized wakeup management: buddy change requests"
  ON public.buddy_change_requests
  FOR ALL TO authenticated
  USING (
    public.can_manage_wakeup_registration(registration_id)
    OR public.can_manage_wakeup_match(match_id)
    OR public.can_manage_wakeup_location(hall_id)
  )
  WITH CHECK (
    public.can_manage_wakeup_registration(registration_id)
    OR public.can_manage_wakeup_match(match_id)
    OR public.can_manage_wakeup_location(hall_id)
  );

REVOKE ALL ON FUNCTION public.update_participant_wakeup_preferences_with_location(
  UUID, UUID, public.participant_wakeup_preference, TIME,
  public.participant_contact_method, TEXT, SMALLINT, TEXT, BOOLEAN
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_participant_wakeup_preferences_with_location(
  UUID, UUID, public.participant_wakeup_preference, TIME,
  public.participant_contact_method, TEXT, SMALLINT, TEXT, BOOLEAN
) TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.buddy_change_requests TO service_role;
GRANT ALL ON public.registrations, public.participant_wakeup_preferences,
  public.buddy_matches, public.wakeup_requests, public.participant_notifications
TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
