import { getTranslations } from 'next-intl/server';
import { createSupabasePublicClient } from '@/lib/supabase/public';
import type { AppLocale } from '@/lib/i18n/brand';

export const revalidate = 60;

export default async function ActivitiesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const typedLocale = locale as AppLocale;
  const t = await getTranslations({ locale: typedLocale, namespace: 'activities' });
  const supabase = createSupabasePublicClient();

  const { data: activities, error } = await supabase
    .from('activities')
    .select('*')
    .eq('is_published', true)
    .order('display_order', { ascending: true });

  if (error) console.error('Unable to load public activities:', error.code);

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold text-forest">{t('heading')}</h1>
        <p className="text-sm sm:text-base text-forest/80">{t('subtitle')}</p>
      </div>

      {error ? (
        <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-900">
          {t('loadError')}
        </p>
      ) : !activities || activities.length === 0 ? (
        <div className="rounded-2xl bg-white border border-parchment-border p-8 text-sm text-forest/75">
          {t('emptyState')}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {activities.map((act) => (
            <article key={act.id} className="rounded-2xl bg-white border border-parchment-border p-6 space-y-3 shadow-sm">
              <div className="flex items-center justify-between gap-2 text-xs font-bold">
                <span className="rounded-full bg-parchment px-3 py-1 text-olive">
                  {act.category === 'core' ? t('coreLabel') : t('futureLabel')}
                </span>
                <span className="rounded-full bg-forest text-gold px-3 py-1">
                  {t(`statuses.${act.status}`)}
                </span>
              </div>
              <h2 className="text-lg font-bold text-forest">
                {typedLocale === 'bn' ? act.title_bn : typedLocale === 'ar' ? act.title_ar : act.title_en}
              </h2>
              <p className="text-sm text-forest/80 leading-relaxed">
                {typedLocale === 'bn' ? act.description_bn : typedLocale === 'ar' ? act.description_ar : act.description_en}
              </p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
