INSERT INTO public.halls (code, name_en, name_bn, name_ar, is_active)
VALUES
  (
    'YKSG-1',
    'Younus Khan Scholars'' Garden 1 (YKSG-1)',
    'ইউনুস খান স্কলারস গার্ডেন-১ (YKSG-1)',
    'سكن يونس خان للعلماء ١ (YKSG-1)',
    TRUE
  ),
  (
    'YKSG-3',
    'Younus Khan Scholars'' Garden 3 (YKSG-3)',
    'ইউনুস খান স্কলারস গার্ডেন-৩ (YKSG-3)',
    'سكن يونس خان للعلماء ٣ (YKSG-3)',
    TRUE
  ),
  (
    'CENTRAL-MOSQUE',
    'Central Mosque',
    'কেন্দ্রীয় মসজিদ',
    'المسجد المركزي',
    TRUE
  )
ON CONFLICT (code) DO NOTHING;

ALTER TABLE public.registrations DROP COLUMN student_id;
ALTER TABLE public.event_registrations DROP COLUMN student_id;
ALTER TABLE public.feedback DROP COLUMN student_id;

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
