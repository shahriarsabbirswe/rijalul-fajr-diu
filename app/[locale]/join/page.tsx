import { getTranslations } from 'next-intl/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { RegistrationForm } from '@/components/forms/RegistrationForm';
import type { AppLocale } from '@/lib/i18n/brand';
import { DIU_LOCATION_CODES, sortDiuLocations } from '@/lib/i18n/locations';

export default async function JoinPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const typedLocale = locale as AppLocale;
  const t = await getTranslations({ locale: typedLocale, namespace: 'join' });
  const supabase = await createSupabaseServerClient();

  const { data: halls, error } = await supabase
    .from('halls')
    .select('id, code, location_kind')
    .eq('is_active', true)
    .in('code', [...DIU_LOCATION_CODES])
    .order('code');

  if (error) {
    throw new Error(`Unable to load registration locations: ${error.message}`);
  }

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold text-forest">{t('heading')}</h1>
        <p className="text-sm sm:text-base text-forest/80">{t('subtitle')}</p>
      </div>

      <RegistrationForm locale={typedLocale} halls={sortDiuLocations(halls ?? [])} />
    </div>
  );
}
