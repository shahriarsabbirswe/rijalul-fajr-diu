BEGIN;

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON public.halls, public.prayer_times TO anon, authenticated;

ALTER TABLE public.halls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prayer_times ENABLE ROW LEVEL SECURITY;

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

COMMIT;
