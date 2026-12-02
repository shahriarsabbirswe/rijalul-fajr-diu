ALTER TABLE public.registrations DROP COLUMN IF EXISTS student_id;
ALTER TABLE public.event_registrations DROP COLUMN IF EXISTS student_id;
ALTER TABLE public.feedback DROP COLUMN IF EXISTS student_id;

CREATE UNIQUE INDEX IF NOT EXISTS idx_registrations_phone_number_unique
  ON public.registrations (phone_number);

INSERT INTO public.activities (
  slug,
  category,
  status,
  title_en,
  title_bn,
  title_ar,
  description_en,
  description_bn,
  description_ar,
  display_order,
  is_published
)
VALUES
  (
    'fajr-together',
    'core',
    'planned',
    'Fajr Together',
    'একসাথে ফজর',
    'الفجر معًا',
    'Planned: a voluntary YKSG-2 Hall pilot activity centered on praying Fajr together.',
    'পরিকল্পিত: YKSG-2 হল পাইলটের একটি স্বেচ্ছামূলক কার্যক্রম, যার কেন্দ্রবিন্দু একসাথে ফজর আদায়।',
    'مخطط له: نشاط تطوعي ضمن المرحلة التجريبية في سكن YKSG-2، يركز على أداء صلاة الفجر جماعة.',
    1,
    TRUE
  ),
  (
    'after-fajr-circle',
    'core',
    'planned',
    'After Fajr Circle',
    'ফজরের পর সার্কেল',
    'حلقة ما بعد الفجر',
    'Planned: an optional, brief circle for reflection and beneficial learning after Fajr.',
    'পরিকল্পিত: ফজরের পর চিন্তা-ভাবনা ও উপকারী জ্ঞানচর্চার জন্য সংক্ষিপ্ত ঐচ্ছিক আলোচনা।',
    'مخطط له: حلقة قصيرة اختيارية للتأمل والتعلم النافع بعد صلاة الفجر.',
    2,
    TRUE
  ),
  (
    'brotherhood-breakfast',
    'core',
    'planned',
    'Mutual Support Breakfast',
    'পারস্পরিক সহায়তার নাশতা',
    'إفطار الدعم المتبادل',
    'Planned: an optional shared breakfast that encourages kindness and fellowship.',
    'পরিকল্পিত: সৌহার্দ্য ও পারস্পরিক সহায়তা বাড়াতে ঐচ্ছিকভাবে একসাথে নাশতা।',
    'مخطط له: إفطار جماعي اختياري يعزز الألفة والدعم المتبادل.',
    3,
    TRUE
  ),
  (
    'fajr-and-focus',
    'core',
    'planned',
    'Fajr & Focus',
    'ফজর ও মনোযোগ',
    'الفجر والتركيز',
    'Planned: a quiet, optional post-Fajr period for study and setting daily intentions.',
    'পরিকল্পিত: পড়াশোনা ও দিনের লক্ষ্য নির্ধারণের জন্য ফজরের পর শান্ত, ঐচ্ছিক সময়।',
    'مخطط له: وقت هادئ واختياري بعد الفجر للدراسة وتحديد أهداف اليوم.',
    4,
    TRUE
  ),
  (
    'sunrise-walk',
    'future',
    'planned',
    'Sunrise Walk',
    'সূর্যোদয়ের পদযাত্রা',
    'مسيرة الشروق',
    'Planned future activity: a walk after sunrise, subject to safety and participant interest.',
    'ভবিষ্যৎ পরিকল্পনা: নিরাপত্তা ও অংশগ্রহণকারীদের আগ্রহ সাপেক্ষে সূর্যোদয়ের পর হাঁটা।',
    'نشاط مستقبلي مخطط له: نزهة بعد الشروق وفقًا لمتطلبات السلامة واهتمام المشاركين.',
    5,
    TRUE
  ),
  (
    'skill-sharing-circle',
    'future',
    'planned',
    'Skill Sharing & Knowledge Circle',
    'দক্ষতা বিনিময় ও জ্ঞানচক্র',
    'حلقة تبادل المهارات والمعرفة',
    'Planned future activity: participants share useful skills and knowledge voluntarily.',
    'ভবিষ্যৎ পরিকল্পনা: অংশগ্রহণকারীরা স্বেচ্ছায় উপকারী দক্ষতা ও জ্ঞান বিনিময় করবেন।',
    'نشاط مستقبلي مخطط له: يتبادل المشاركون المهارات والمعارف النافعة طوعًا.',
    6,
    TRUE
  ),
  (
    'good-deeds-challenge',
    'future',
    'planned',
    'Good Deeds Challenge',
    'সৎকাজের উদ্যোগ',
    'تحدي الأعمال الصالحة',
    'Planned future activity: a voluntary prompt to practice and reflect on good deeds.',
    'ভবিষ্যৎ পরিকল্পনা: সৎকাজ অনুশীলন ও তা নিয়ে ভাবনার একটি স্বেচ্ছামূলক উদ্যোগ।',
    'نشاط مستقبلي مخطط له: مبادرة تطوعية لممارسة الأعمال الصالحة والتأمل فيها.',
    7,
    TRUE
  ),
  (
    'monthly-brotherhood-gathering',
    'future',
    'planned',
    'Monthly Mutual Support Gathering',
    'মাসিক পারস্পরিক সহায়তা সমাবেশ',
    'لقاء الدعم المتبادل الشهري',
    'Planned future activity: an optional monthly gathering for fellowship and reflection.',
    'ভবিষ্যৎ পরিকল্পনা: পারস্পরিক সহায়তা ও ভাববিনিময়ের জন্য ঐচ্ছিক মাসিক সমাবেশ।',
    'نشاط مستقبلي مخطط له: لقاء شهري اختياري للتآلف والتأمل.',
    8,
    TRUE
  )
ON CONFLICT (slug) DO NOTHING;
