BEGIN;

DO $$
BEGIN
  IF to_regclass('public.participant_wakeup_preferences') IS NULL
    OR to_regclass('public.participant_notifications') IS NULL
    OR to_regclass('public.buddy_change_requests') IS NULL
    OR NOT EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'buddy_matches'
        AND column_name = 'receiver_registration_id'
    ) THEN
    RAISE EXCEPTION 'Apply migrations 0007 and 0008 before migration 0009.';
  END IF;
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
        role_row.role IN (
          'super_admin',
          'diu_wide_coordinator',
          'coordinator',
          'wakeup_coordinator'
        )
        OR (
          role_row.role = 'hall_coordinator'
          AND role_row.assigned_hall_id = p_hall_id
        )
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

REVOKE ALL ON FUNCTION public.can_manage_wakeup_location(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_manage_wakeup_registration(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_manage_wakeup_match(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_wakeup_location(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_manage_wakeup_registration(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_manage_wakeup_match(UUID) TO authenticated, service_role;

DROP POLICY IF EXISTS "Wake-Up Coordinator view opted-in participants only"
  ON public.registrations;
DROP POLICY IF EXISTS "Phase 3 authorized wakeup participant view"
  ON public.registrations;
CREATE POLICY "Phase 3 authorized wakeup participant view"
  ON public.registrations
  FOR SELECT TO authenticated
  USING (
    wakeup_consent
    AND wakeup_preference <> 'none'
    AND public.can_manage_wakeup_location(hall_id)
  );

DROP POLICY IF EXISTS "Authorized wakeup management: requests"
  ON public.wakeup_requests;
CREATE POLICY "Authorized wakeup management: requests"
  ON public.wakeup_requests
  FOR ALL TO authenticated
  USING (public.can_manage_wakeup_registration(registration_id))
  WITH CHECK (public.can_manage_wakeup_registration(registration_id));

DROP POLICY IF EXISTS "Authorized wakeup management: matches"
  ON public.buddy_matches;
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

DROP POLICY IF EXISTS "Authorized wakeup management: daily logs"
  ON public.daily_wakeup_logs;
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

ALTER TABLE public.buddy_matches
  DROP CONSTRAINT IF EXISTS buddy_matches_active_requires_mutual_consent_check;
ALTER TABLE public.buddy_matches
  ADD CONSTRAINT buddy_matches_active_requires_mutual_consent_check
  CHECK (
    status <> 'active'
    OR (
      caller_consented
      AND receiver_consented
      AND approved_by IS NOT NULL
    )
  );

CREATE INDEX IF NOT EXISTS idx_buddy_matches_hall_status
  ON public.buddy_matches (hall_id, status);
CREATE INDEX IF NOT EXISTS idx_buddy_change_requests_status_created
  ON public.buddy_change_requests (status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_buddy_matches_unique_open_pair_unordered
  ON public.buddy_matches (
    LEAST(caller_registration_id, receiver_registration_id),
    GREATEST(caller_registration_id, receiver_registration_id)
  )
  WHERE status IN ('waiting', 'suggested', 'awaiting_consent', 'active', 'paused');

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
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public
TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;

COMMIT;
