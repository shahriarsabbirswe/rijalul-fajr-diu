INSERT INTO public.halls (code, name_en, name_bn, name_ar, is_active)
VALUES
  (
    'YKSG-1',
    'YKSG-1',
    'YKSG-1',
    'YKSG-1',
    TRUE
  ),
  (
    'YKSG-3',
    'YKSG-3',
    'YKSG-3',
    'YKSG-3',
    TRUE
  ),
  (
    'DIU-CENTRAL-MOSQUE',
    'DIU Central Mosque',
    'DIU কেন্দ্রীয় মসজিদ',
    'مسجد DIU المركزي',
    TRUE
  )
ON CONFLICT (code) DO NOTHING;

DROP POLICY IF EXISTS "Super Admin manage halls" ON public.halls;
CREATE POLICY "Super Admin & Coordinator manage halls" ON public.halls
  FOR ALL
  USING (public.has_any_role(ARRAY['super_admin', 'coordinator']::public.admin_role_type[]))
  WITH CHECK (public.has_any_role(ARRAY['super_admin', 'coordinator']::public.admin_role_type[]));

DROP POLICY IF EXISTS "Authorized wakeup management: requests" ON public.wakeup_requests;
CREATE POLICY "Authorized wakeup management: requests" ON public.wakeup_requests
  FOR ALL
  USING (public.has_any_role(ARRAY['super_admin', 'coordinator', 'wakeup_coordinator']::public.admin_role_type[]))
  WITH CHECK (public.has_any_role(ARRAY['super_admin', 'coordinator', 'wakeup_coordinator']::public.admin_role_type[]));

DROP POLICY IF EXISTS "Authorized wakeup management: matches" ON public.buddy_matches;
CREATE POLICY "Authorized wakeup management: matches" ON public.buddy_matches
  FOR ALL
  USING (public.has_any_role(ARRAY['super_admin', 'coordinator', 'wakeup_coordinator']::public.admin_role_type[]))
  WITH CHECK (public.has_any_role(ARRAY['super_admin', 'coordinator', 'wakeup_coordinator']::public.admin_role_type[]));
