import { getTranslations } from 'next-intl/server';
import { createSupabasePublicClient } from '@/lib/supabase/public';
import type { AppLocale } from '@/lib/i18n/brand';

export const revalidate = 60;

interface ActivityCatalogItem {
  slug: string;
  category: 'core' | 'future';
  title: string;
  description: string;
}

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

  if (error) console.error('Unable to load public activities:', error.code, error.message);

  const catalog = t.raw('catalog') as ActivityCatalogItem[];
  const publishedActivities = activities ?? [];
  const activitiesBySlug = new Map(
    publishedActivities.map((activity) => [activity.slug, activity])
  );
  const catalogSlugs = new Set(catalog.map((activity) => activity.slug));
  const displayActivities = [
    ...catalog.map((item) => {
      const activity = activitiesBySlug.get(item.slug);
      return {
        id: activity?.id ?? item.slug,
        category: activity?.category ?? item.category,
        status: activity?.status ?? 'planned',
        title: activity
          ? typedLocale === 'bn'
            ? activity.title_bn
            : typedLocale === 'ar'
              ? activity.title_ar
              : activity.title_en
          : item.title,
        description: activity
          ? typedLocale === 'bn'
            ? activity.description_bn
            : typedLocale === 'ar'
              ? activity.description_ar
              : activity.description_en
          : item.description,
      };
    }),
    ...publishedActivities
      .filter((activity) => !catalogSlugs.has(activity.slug))
      .map((activity) => ({
        id: activity.id,
        category: activity.category,
        status: activity.status,
        title:
          typedLocale === 'bn'
            ? activity.title_bn
            : typedLocale === 'ar'
              ? activity.title_ar
              : activity.title_en,
        description:
          typedLocale === 'bn'
            ? activity.description_bn
            : typedLocale === 'ar'
              ? activity.description_ar
              : activity.description_en,
      })),
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold text-forest">{t('heading')}</h1>
        <p className="text-sm sm:text-base text-forest/80">{t('subtitle')}</p>
      </div>

      {error && (
        <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-900">
          {t('loadError')}
        </p>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {displayActivities.map((activity) => (
          <article key={activity.id} className="rounded-2xl bg-white border border-parchment-border p-6 space-y-3 shadow-sm">
            <div className="flex items-center justify-between gap-2 text-xs font-bold">
              <span className="rounded-full bg-parchment px-3 py-1 text-olive">
                {activity.category === 'core' ? t('coreLabel') : t('futureLabel')}
              </span>
              <span className="rounded-full bg-forest text-gold px-3 py-1">
                {t(`statuses.${activity.status}`)}
              </span>
            </div>
            <h2 className="text-lg font-bold text-forest">{activity.title}</h2>
            <p className="text-sm text-forest/80 leading-relaxed">{activity.description}</p>
          </article>
        ))}
      </div>
    </div>
  );
}
