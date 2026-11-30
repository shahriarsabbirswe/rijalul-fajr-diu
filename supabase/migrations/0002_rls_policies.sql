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

-- HALLS
CREATE POLICY "Public read active halls" ON public.halls
  FOR SELECT TO anon, authenticated USING (is_active = TRUE);
CREATE POLICY "Super Admin & Coordinator manage halls" ON public.halls
  FOR ALL USING (public.has_any_role(ARRAY['super_admin', 'coordinator']::public.admin_role_type[]));

-- PROFILES & ADMIN_ROLES
CREATE POLICY "Users read own profile" ON public.profiles
  FOR SELECT USING (auth.uid() = id OR public.has_any_role(ARRAY['super_admin']::public.admin_role_type[]));
CREATE POLICY "Super Admin manage admin_roles" ON public.admin_roles
  FOR ALL USING (public.has_any_role(ARRAY['super_admin']::public.admin_role_type[]));
CREATE POLICY "Admins read own role" ON public.admin_roles
  FOR SELECT USING (user_id = auth.uid());

-- REGISTRATIONS (Zero public SELECT)
CREATE POLICY "Super Admin & Coordinator manage registrations" ON public.registrations
  FOR ALL USING (public.has_any_role(ARRAY['super_admin', 'coordinator']::public.admin_role_type[]));

CREATE POLICY "Wake-Up Coordinator view opted-in participants only" ON public.registrations
  FOR SELECT USING (
    public.has_any_role(ARRAY['wakeup_coordinator']::public.admin_role_type[])
    AND wakeup_consent = TRUE
    AND wakeup_preference <> 'none'
  );

-- VOLUNTEERS
CREATE POLICY "Super Admin & Coordinator manage volunteers" ON public.volunteers
  FOR ALL USING (public.has_any_role(ARRAY['super_admin', 'coordinator']::public.admin_role_type[]));

-- WAKE-UP REQUESTS, BUDDY MATCHES & ROOM CONSENTS
CREATE POLICY "Authorized wakeup management: requests" ON public.wakeup_requests
  FOR ALL USING (public.has_any_role(ARRAY['super_admin', 'coordinator', 'wakeup_coordinator']::public.admin_role_type[]));

CREATE POLICY "Authorized wakeup management: matches" ON public.buddy_matches
  FOR ALL USING (public.has_any_role(ARRAY['super_admin', 'coordinator', 'wakeup_coordinator']::public.admin_role_type[]));

CREATE POLICY "Authorized wakeup management: room_consents" ON public.room_consents
  FOR ALL USING (public.has_any_role(ARRAY['super_admin', 'wakeup_coordinator']::public.admin_role_type[]));

-- ACTIVITIES, EVENTS, ANNOUNCEMENTS
CREATE POLICY "Public read published activities" ON public.activities
  FOR SELECT USING (is_published = TRUE);
CREATE POLICY "Authorized manage activities" ON public.activities
  FOR ALL USING (public.has_any_role(ARRAY['super_admin', 'coordinator', 'content_manager']::public.admin_role_type[]));

CREATE POLICY "Public read published events" ON public.events
  FOR SELECT USING (is_published = TRUE);
CREATE POLICY "Authorized manage events" ON public.events
  FOR ALL USING (public.has_any_role(ARRAY['super_admin', 'coordinator', 'content_manager']::public.admin_role_type[]));

CREATE POLICY "Authorized view event registrations" ON public.event_registrations
  FOR ALL USING (public.has_any_role(ARRAY['super_admin', 'coordinator']::public.admin_role_type[]));

CREATE POLICY "Public read published announcements" ON public.announcements
  FOR SELECT USING (is_published = TRUE);
CREATE POLICY "Authorized manage announcements" ON public.announcements
  FOR ALL USING (public.has_any_role(ARRAY['super_admin', 'coordinator', 'content_manager']::public.admin_role_type[]));

-- PRAYER TIMES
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
  FOR ALL USING (public.has_any_role(ARRAY['super_admin', 'coordinator']::public.admin_role_type[]));

-- FEEDBACK
CREATE POLICY "Super Admin & Coordinator manage feedback" ON public.feedback
  FOR ALL USING (public.has_any_role(ARRAY['super_admin', 'coordinator']::public.admin_role_type[]));
CREATE POLICY "Wake-Up Coordinator view wakeup feedback" ON public.feedback
  FOR SELECT USING (
    public.has_any_role(ARRAY['wakeup_coordinator']::public.admin_role_type[])
    AND category = 'wakeup_support'
  );

-- SITE SETTINGS & AUDIT LOGS
CREATE POLICY "Public read safe site_settings" ON public.site_settings
  FOR SELECT USING (key IN ('registration_open', 'public_contact_notice'));
CREATE POLICY "Super Admin manage site_settings" ON public.site_settings
  FOR ALL USING (public.has_any_role(ARRAY['super_admin']::public.admin_role_type[]));

CREATE POLICY "Super Admin read audit_logs" ON public.audit_logs
  FOR SELECT USING (public.has_any_role(ARRAY['super_admin']::public.admin_role_type[]));
CREATE POLICY "Authenticated admins insert audit_logs" ON public.audit_logs
  FOR INSERT WITH CHECK (public.current_admin_role() IS NOT NULL AND actor_id = auth.uid());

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
