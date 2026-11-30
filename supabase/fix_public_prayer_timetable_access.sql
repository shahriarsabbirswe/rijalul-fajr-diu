BEGIN;

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON
  public.halls,
  public.prayer_times,
  public.activities,
  public.events,
  public.announcements,
  public.site_settings
  TO anon, authenticated;

ALTER TABLE public.halls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prayer_times ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read active halls" ON public.halls;
CREATE POLICY "Public read active halls" ON public.halls
  FOR SELECT TO anon, authenticated
  USING (is_active = TRUE);

DROP POLICY IF EXISTS "Public read prayer_times" ON public.prayer_times;
DROP POLICY IF EXISTS "Public read verified prayer_times" ON public.prayer_times;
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

DROP POLICY IF EXISTS "Public read published activities" ON public.activities;
CREATE POLICY "Public read published activities" ON public.activities
  FOR SELECT TO anon, authenticated
  USING (is_published = TRUE);

DROP POLICY IF EXISTS "Public read published events" ON public.events;
CREATE POLICY "Public read published events" ON public.events
  FOR SELECT TO anon, authenticated
  USING (is_published = TRUE);

DROP POLICY IF EXISTS "Public read published announcements" ON public.announcements;
CREATE POLICY "Public read published announcements" ON public.announcements
  FOR SELECT TO anon, authenticated
  USING (is_published = TRUE);

DROP POLICY IF EXISTS "Public read safe site_settings" ON public.site_settings;
CREATE POLICY "Public read safe site_settings" ON public.site_settings
  FOR SELECT TO anon, authenticated
  USING (key IN ('registration_open', 'public_contact_notice'));

COMMIT;
