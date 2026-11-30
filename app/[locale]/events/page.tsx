import { getTranslations } from 'next-intl/server';
import { createSupabasePublicClient } from '@/lib/supabase/public';
import type { AppLocale } from '@/lib/i18n/brand';

export const revalidate = 60;

export default async function EventsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const typedLocale = locale as AppLocale;
  const t = await getTranslations({ locale: typedLocale, namespace: 'events' });
  const supabase = createSupabasePublicClient();

  const [
    { data: announcements, error: announcementsError },
    { data: events, error: eventsError },
  ] = await Promise.all([
    supabase
      .from('announcements')
      .select('*')
      .eq('is_published', true)
      .order('is_pinned', { ascending: false })
      .order('created_at', { ascending: false }),
    supabase
      .from('events')
      .select('*')
      .eq('is_published', true)
      .order('event_date', { ascending: true }),
  ]);

  if (announcementsError) {
    console.error('Unable to load public announcements:', announcementsError.code);
  }
  if (eventsError) console.error('Unable to load public events:', eventsError.code);

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      <h1 className="text-3xl font-bold text-forest">{t('heading')}</h1>

      <section className="space-y-4">
        <h2 className="text-xl font-bold text-forest">{t('announcementsTitle')}</h2>
        {announcementsError ? (
          <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-900">
            {t('announcementsLoadError')}
          </p>
        ) : !announcements || announcements.length === 0 ? (
          <p className="rounded-2xl bg-white border border-parchment-border p-6 text-sm text-forest/75">
            {t('noAnnouncements')}
          </p>
        ) : (
          <div className="space-y-3">
            {announcements.map((a) => (
              <article key={a.id} className="rounded-2xl bg-white border border-parchment-border p-6 space-y-2">
                <h3 className="font-bold text-lg text-forest">
                  {typedLocale === 'bn' ? a.title_bn : typedLocale === 'ar' ? a.title_ar : a.title_en}
                </h3>
                <p className="text-sm text-forest/80 leading-relaxed">
                  {typedLocale === 'bn' ? a.body_bn : typedLocale === 'ar' ? a.body_ar : a.body_en}
                </p>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-bold text-forest">{t('eventsTitle')}</h2>
        {eventsError ? (
          <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-900">
            {t('eventsLoadError')}
          </p>
        ) : !events || events.length === 0 ? (
          <p className="rounded-2xl bg-white border border-parchment-border p-6 text-sm text-forest/75">
            {t('noEvents')}
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {events.map((ev) => (
              <article key={ev.id} className="rounded-2xl bg-white border border-parchment-border p-6 space-y-2">
                <p className="text-xs font-semibold text-olive" dir="ltr">
                  {ev.event_date} • {ev.event_time}
                </p>
                <h3 className="font-bold text-lg text-forest">
                  {typedLocale === 'bn' ? ev.title_bn : typedLocale === 'ar' ? ev.title_ar : ev.title_en}
                </h3>
                <p className="text-sm text-forest/80">
                  {typedLocale === 'bn' ? ev.description_bn : typedLocale === 'ar' ? ev.description_ar : ev.description_en}
                </p>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
