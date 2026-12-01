ALTER TYPE public.admin_role_type ADD VALUE IF NOT EXISTS 'diu_wide_coordinator';
ALTER TYPE public.admin_role_type ADD VALUE IF NOT EXISTS 'hall_coordinator';
ALTER TYPE public.admin_role_type ADD VALUE IF NOT EXISTS 'central_mosque_coordinator';

ALTER TABLE public.halls
  ADD COLUMN IF NOT EXISTS location_kind TEXT NOT NULL DEFAULT 'residential_hall'
    CHECK (location_kind IN ('residential_hall', 'central_mosque')),
  ADD COLUMN IF NOT EXISTS launch_status TEXT NOT NULL DEFAULT 'planned'
    CHECK (launch_status IN ('planned', 'active', 'completed', 'cancelled'));

UPDATE public.halls AS legacy_location
SET code = 'DIU-CENTRAL-MOSQUE',
    name_en = 'DIU Central Mosque',
    name_bn = 'DIU কেন্দ্রীয় মসজিদ',
    name_ar = 'مسجد DIU المركزي'
WHERE legacy_location.code = 'CENTRAL-MOSQUE'
  AND NOT EXISTS (
    SELECT 1
    FROM public.halls AS current_location
    WHERE current_location.code = 'DIU-CENTRAL-MOSQUE'
  );

UPDATE public.halls AS legacy_location
SET is_active = FALSE
WHERE legacy_location.code = 'CENTRAL-MOSQUE'
  AND EXISTS (
    SELECT 1
    FROM public.halls AS current_location
    WHERE current_location.code = 'DIU-CENTRAL-MOSQUE'
  );

INSERT INTO public.halls (
  code,
  name_en,
  name_bn,
  name_ar,
  location_kind,
  launch_status,
  is_active
)
VALUES
  (
    'YKSG-1',
    'YKSG-1',
    'YKSG-1',
    'YKSG-1',
    'residential_hall',
    'planned',
    TRUE
  ),
  (
    'YKSG-3',
    'YKSG-3',
    'YKSG-3',
    'YKSG-3',
    'residential_hall',
    'planned',
    TRUE
  ),
  (
    'DIU-CENTRAL-MOSQUE',
    'DIU Central Mosque',
    'DIU কেন্দ্রীয় মসজিদ',
    'مسجد DIU المركزي',
    'central_mosque',
    'planned',
    TRUE
  )
ON CONFLICT (code) DO UPDATE SET
  name_en = EXCLUDED.name_en,
  name_bn = EXCLUDED.name_bn,
  name_ar = EXCLUDED.name_ar,
  location_kind = EXCLUDED.location_kind,
  is_active = TRUE;

UPDATE public.halls
SET name_en = code,
    name_bn = code,
    name_ar = code,
    location_kind = 'residential_hall'
WHERE code IN ('YKSG-1', 'YKSG-2', 'YKSG-3');

UPDATE public.halls
SET launch_status = 'planned'
WHERE code = 'YKSG-2';

UPDATE public.halls
SET location_kind = 'central_mosque',
    launch_status = 'planned',
    is_active = TRUE
WHERE code = 'DIU-CENTRAL-MOSQUE';

UPDATE public.halls
SET is_active = FALSE
WHERE code NOT IN ('YKSG-1', 'YKSG-2', 'YKSG-3', 'DIU-CENTRAL-MOSQUE');

CREATE TABLE IF NOT EXISTS public.activity_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  activity_id UUID NOT NULL REFERENCES public.activities(id) ON DELETE CASCADE,
  hall_id UUID NOT NULL REFERENCES public.halls(id) ON DELETE CASCADE,
  status public.lifecycle_status NOT NULL DEFAULT 'planned',
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (activity_id, hall_id)
);

ALTER TABLE public.activity_locations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read published activity locations" ON public.activity_locations;
CREATE POLICY "Public read published activity locations" ON public.activity_locations
  FOR SELECT TO anon, authenticated
  USING (
    is_published = TRUE
    AND EXISTS (
      SELECT 1
      FROM public.halls h
      WHERE h.id = activity_locations.hall_id
        AND h.is_active = TRUE
    )
  );

DROP POLICY IF EXISTS "Authorized manage activity locations" ON public.activity_locations;
CREATE POLICY "Authorized manage activity locations" ON public.activity_locations
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.admin_roles ar
      WHERE ar.user_id = auth.uid()
        AND ar.is_active = TRUE
        AND ar.role::TEXT IN (
          'super_admin',
          'diu_wide_coordinator',
          'coordinator',
          'hall_coordinator',
          'central_mosque_coordinator',
          'content_manager'
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.admin_roles ar
      WHERE ar.user_id = auth.uid()
        AND ar.is_active = TRUE
        AND ar.role::TEXT IN (
          'super_admin',
          'diu_wide_coordinator',
          'coordinator',
          'hall_coordinator',
          'central_mosque_coordinator',
          'content_manager'
        )
    )
  );

INSERT INTO public.activity_locations (activity_id, hall_id, status, is_published)
SELECT a.id, h.id, 'planned', TRUE
FROM public.activities a
CROSS JOIN public.halls h
WHERE h.code IN ('YKSG-1', 'YKSG-2', 'YKSG-3', 'DIU-CENTRAL-MOSQUE')
ON CONFLICT (activity_id, hall_id) DO NOTHING;

ALTER TABLE public.announcements
  ADD COLUMN IF NOT EXISTS hall_id UUID REFERENCES public.halls(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_registrations_hall_status
  ON public.registrations(hall_id, status);
CREATE INDEX IF NOT EXISTS idx_activity_locations_hall_status
  ON public.activity_locations(hall_id, status);
CREATE INDEX IF NOT EXISTS idx_announcements_hall_published
  ON public.announcements(hall_id, is_published);

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON
  public.halls,
  public.prayer_times,
  public.activities,
  public.activity_locations,
  public.events,
  public.announcements,
  public.site_settings
TO anon, authenticated;
