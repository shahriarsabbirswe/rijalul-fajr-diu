BEGIN;

DROP TRIGGER IF EXISTS trg_sync_buddy_match_phase1_columns ON public.buddy_matches;

ALTER TABLE public.buddy_matches
  DROP CONSTRAINT IF EXISTS buddy_matches_active_requires_mutual_consent_check;

UPDATE public.buddy_matches
SET
  approved_by = NULL,
  status = 'awaiting_consent',
  caller_consented = FALSE,
  receiver_consented = FALSE,
  caller_consent = FALSE,
  seeker_consent = FALSE
WHERE status = 'active'
  AND (
    NOT caller_consented
    OR NOT receiver_consented
    OR approved_by IS NULL
  );

ALTER TABLE public.buddy_matches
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
    AND NEW.approved_by IS NOT NULL
    AND NEW.status IN ('waiting', 'suggested', 'awaiting_consent') THEN
    NEW.status := 'active';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sync_buddy_match_phase1_columns
BEFORE INSERT OR UPDATE ON public.buddy_matches
FOR EACH ROW EXECUTE FUNCTION public.sync_buddy_match_phase1_columns();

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
    COALESCE(current_availability, 'active'),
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
    CASE WHEN COALESCE(current_availability, 'active') = 'paused' THEN 'paused'::public.wakeup_request_status
      ELSE 'active'::public.wakeup_request_status END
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
      caller_consented = CASE WHEN caller_registration_id = p_registration_id THEN FALSE ELSE caller_consented END,
      receiver_consented = CASE WHEN receiver_registration_id = p_registration_id THEN FALSE ELSE receiver_consented END
  WHERE status IN ('waiting', 'suggested', 'awaiting_consent', 'active', 'paused')
    AND p_registration_id IN (caller_registration_id, receiver_registration_id);
END;
$$;

REVOKE ALL ON FUNCTION public.update_participant_wakeup_preferences(
  UUID, UUID, public.participant_wakeup_preference, TIME, public.participant_contact_method
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_participant_wakeup_availability(
  UUID, public.participant_availability_status
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.withdraw_participant_wakeup(UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.update_participant_wakeup_preferences(
  UUID, UUID, public.participant_wakeup_preference, TIME, public.participant_contact_method
) TO service_role;
GRANT EXECUTE ON FUNCTION public.set_participant_wakeup_availability(
  UUID, public.participant_availability_status
) TO service_role;
GRANT EXECUTE ON FUNCTION public.withdraw_participant_wakeup(UUID)
TO service_role;

COMMIT;
