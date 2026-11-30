DROP POLICY IF EXISTS "Super Admin manage halls" ON public.halls;
DROP POLICY IF EXISTS "Super Admin & Coordinator manage halls" ON public.halls;
CREATE POLICY "Super Admin & Coordinator manage halls" ON public.halls
  FOR ALL USING (
    public.has_any_role(ARRAY['super_admin', 'coordinator']::public.admin_role_type[])
  );

DROP POLICY IF EXISTS "Authorized wakeup management: requests" ON public.wakeup_requests;
CREATE POLICY "Authorized wakeup management: requests" ON public.wakeup_requests
  FOR ALL USING (
    public.has_any_role(ARRAY['super_admin', 'coordinator', 'wakeup_coordinator']::public.admin_role_type[])
  );

DROP POLICY IF EXISTS "Authorized wakeup management: matches" ON public.buddy_matches;
CREATE POLICY "Authorized wakeup management: matches" ON public.buddy_matches
  FOR ALL USING (
    public.has_any_role(ARRAY['super_admin', 'coordinator', 'wakeup_coordinator']::public.admin_role_type[])
  );

GRANT SELECT ON public.halls, public.activities, public.events, public.announcements, public.prayer_times, public.site_settings
  TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.halls,
  public.profiles,
  public.admin_roles,
  public.registrations,
  public.volunteers,
  public.wakeup_requests,
  public.buddy_matches,
  public.room_consents,
  public.activities,
  public.events,
  public.event_registrations,
  public.announcements,
  public.prayer_times,
  public.feedback,
  public.site_settings
  TO authenticated;
GRANT SELECT, INSERT ON public.audit_logs TO authenticated;
GRANT ALL PRIVILEGES ON
  public.halls,
  public.profiles,
  public.admin_roles,
  public.registrations,
  public.volunteers,
  public.wakeup_requests,
  public.buddy_matches,
  public.room_consents,
  public.activities,
  public.events,
  public.event_registrations,
  public.announcements,
  public.prayer_times,
  public.feedback,
  public.site_settings,
  public.audit_logs
  TO service_role;
GRANT USAGE, SELECT, UPDATE ON SEQUENCE public.registration_ref_seq TO service_role;

DROP VIEW IF EXISTS public.public_event_counts;
