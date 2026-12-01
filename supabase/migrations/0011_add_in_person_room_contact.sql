BEGIN;

DO $$
BEGIN
  IF to_regclass('public.registrations') IS NULL
    OR to_regclass('public.participant_wakeup_preferences') IS NULL
    OR to_regprocedure(
      'public.update_participant_wakeup_preferences(uuid,uuid,public.participant_wakeup_preference,time,public.participant_contact_method)'
    ) IS NULL THEN
    RAISE EXCEPTION 'Apply migrations 0007-0010 before migration 0011.';
  END IF;
END;
$$;

ALTER TYPE public.participant_contact_method
  ADD VALUE IF NOT EXISTS 'in_person_room';

DO $$
DECLARE
  constraint_row RECORD;
BEGIN
  FOR constraint_row IN
    SELECT conrelid::regclass AS table_name, conname
    FROM pg_constraint
    WHERE contype = 'c'
      AND conrelid IN (
        to_regclass('public.registrations'),
        to_regclass('public.participant_wakeup_preferences')
      )
      AND pg_get_constraintdef(oid) ILIKE '%preferred_contact_method%'
  LOOP
    EXECUTE format(
      'ALTER TABLE %s DROP CONSTRAINT %I',
      constraint_row.table_name,
      constraint_row.conname
    );
  END LOOP;
END;
$$;

ALTER TABLE public.registrations
  ADD COLUMN IF NOT EXISTS room_number TEXT,
  ADD COLUMN IF NOT EXISTS share_room_on_consent BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.registrations
  DROP CONSTRAINT IF EXISTS registrations_room_number_length_check,
  DROP CONSTRAINT IF EXISTS registrations_room_share_requires_number_check;

ALTER TABLE public.registrations
  ADD CONSTRAINT registrations_room_number_length_check
    CHECK (
      room_number IS NULL
      OR char_length(trim(room_number)) BETWEEN 1 AND 20
    ),
  ADD CONSTRAINT registrations_room_share_requires_number_check
    CHECK (
      NOT share_room_on_consent
      OR (
        room_number IS NOT NULL
        AND char_length(trim(room_number)) BETWEEN 1 AND 20
      )
    );

ALTER TABLE public.participant_wakeup_preferences
  DROP CONSTRAINT IF EXISTS participant_wakeup_preferences_contact_method_check;

ALTER TABLE public.participant_wakeup_preferences
  ADD CONSTRAINT participant_wakeup_preferences_contact_method_check
    CHECK (
      preferred_contact_method IS NULL
      OR preferred_contact_method::TEXT IN (
        'phone_call',
        'whatsapp',
        'in_person_room'
      )
    );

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

REVOKE ALL ON FUNCTION public.update_participant_wakeup_preferences(
  UUID, UUID, public.participant_wakeup_preference, TIME, public.participant_contact_method
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.update_participant_wakeup_preferences_with_room(
  UUID, UUID, public.participant_wakeup_preference, TIME,
  public.participant_contact_method, TEXT
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.update_participant_wakeup_preferences_with_room(
  UUID, UUID, public.participant_wakeup_preference, TIME,
  public.participant_contact_method, TEXT
) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
