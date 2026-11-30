import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { ArrowRight } from 'lucide-react';
import { createSupabasePublicClient } from '@/lib/supabase/public';
import { PrayerTimetableCard } from '@/components/shared/PrayerTimetableCard';
import { getBrandConfig, type AppLocale } from '@/lib/i18n/brand';

export const revalidate = 10;

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const typedLocale = locale as AppLocale;
  const t = await getTranslations({ locale: typedLocale });
  const supabase = createSupabasePublicClient();

  const [
    { data: halls, error: hallsError },
    { data: prayerTimes, error: prayerTimesError },
    { data: events, error: eventsError },
  ] = await Promise.all([
    supabase
      .from('halls')
      .select('id, code, name_en, name_bn, name_ar')
      .eq('code', 'YKSG-2')
      .eq('is_active', true)
      .order('code'),
    supabase
      .from('prayer_times')
      .select(
        'hall_id, fajr_start_time, fajr_jamaat_time, zuhr_time, asr_time, maghrib_note_en, maghrib_note_bn, maghrib_note_ar, isha_time, verification_status, updated_at'
      )
      .eq('verification_status', 'verified'),
    supabase
      .from('events')
      .select('id, title_en, title_bn, title_ar, event_date, event_time, location_en, location_bn, location_ar')
      .eq('is_published', true)
      .in('status', ['planned', 'active'])
      .order('event_date', { ascending: true })
      .limit(3),
  ]);

  const timetableError = hallsError ?? prayerTimesError;

  if (hallsError) console.error('Unable to load active prayer locations:', hallsError.code, hallsError.message);
  if (prayerTimesError) console.error('Unable to load prayer timetables:', prayerTimesError.code, prayerTimesError.message);
  if (eventsError) console.error('Unable to load upcoming events:', eventsError.code);

  const locations = (halls ?? []).map((hall) => ({
    ...hall,
    timetable: prayerTimes?.find((prayerTime) => prayerTime.hall_id === hall.id) ?? null,
  })).filter((location) => location.timetable?.verification_status === 'verified');

  const timetableLabels = {
    title: t('timetable.title'),
    location: t('timetable.location'),
    notConfiguredYet: t('timetable.notConfiguredYet'),
    verified: t('timetable.verified'),
    unverifiedWarning: t('timetable.unverifiedWarning'),
    fajrStart: t('timetable.fajrStart'),
    fajrJamaat: t('timetable.fajrJamaat'),
    zuhr: t('timetable.zuhr'),
    asr: t('timetable.asr'),
    maghrib: t('timetable.maghrib'),
    isha: t('timetable.isha'),
    lastUpdated: t('timetable.lastUpdated'),
  };
  const faqItems = [1, 2, 3, 4, 5].map((item) => ({
    question: t(`faq.question${item}`),
    answer: t(`faq.answer${item}`),
  }));

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-14">
      {/* Hero + Admin-Managed Prayer Timetable */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-7 rounded-3xl bg-forest text-parchment p-8 sm:p-10 flex flex-col justify-between border border-gold/30 shadow-md">
          <div className="space-y-4">
            <span className="inline-block rounded-full bg-forest-light border border-gold/60 px-4 py-2 text-sm font-extrabold tracking-wider uppercase text-gold shadow-sm">
              {getBrandConfig(typedLocale).chapterLabel}
            </span>
            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight">
              {t('hero.title')}
            </h1>
            <p className="text-lg sm:text-xl font-semibold text-gold">
              {t('hero.subtitle')}
            </p>
            <p className="text-base font-medium text-parchment/95">
              {t('hero.tagline')}
            </p>
            <p className="text-sm sm:text-base text-parchment/80 max-w-xl leading-relaxed">
              {t('hero.description')}
            </p>
          </div>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href={`/${typedLocale}/join`}
              prefetch={true}
              className="inline-flex items-center gap-2 rounded-xl bg-gold px-6 py-3 text-sm font-bold text-forest hover:bg-gold-muted transition-colors duration-100 active:scale-95"
            >
              <span>{t('hero.ctaJoin')}</span>
              <ArrowRight className="h-4 w-4 rtl:rotate-180" />
            </Link>
            <Link
              href={`/${typedLocale}/activities`}
              prefetch={true}
              className="rounded-xl border border-gold/40 bg-forest-light px-5 py-3 text-sm font-semibold text-parchment hover:bg-olive/30 transition-colors duration-100 active:scale-95"
            >
              {t('hero.ctaActivities')}
            </Link>
            <Link
              href={`/${typedLocale}/guidelines`}
              prefetch={true}
              className="rounded-xl px-4 py-3 text-sm font-semibold text-gold hover:underline transition-transform duration-100 active:scale-95"
            >
              {t('hero.ctaGuidelines')}
            </Link>
          </div>
        </div>

        <div className="lg:col-span-5">
          {timetableError ? (
            <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-900">
              {t('timetable.loadError')} ({timetableError.code}: {timetableError.message})
            </p>
          ) : (
            <PrayerTimetableCard
              locations={locations}
              locale={typedLocale}
              labels={timetableLabels}
            />
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-gold/40 bg-forest p-5 sm:p-6 text-parchment shadow-sm">
        <h2 className="text-lg font-bold text-gold">{t('hadith.title')}</h2>
        {typedLocale !== 'ar' && (
          <p dir="rtl" className="mt-3 text-start text-xl sm:text-2xl font-bold leading-relaxed">
            {t('hadith.arabic')}
          </p>
        )}
        <p
          dir={typedLocale === 'ar' ? 'rtl' : 'auto'}
          className="mt-3 text-start text-sm sm:text-base leading-relaxed text-parchment/90"
        >
          {t('hadith.text')}
        </p>
        <a
          href="https://sunnah.com/muslim:657b"
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-block text-xs text-gold/90 underline underline-offset-2"
        >
          {t('hadith.source')}
        </a>
      </section>

      {/* Concise Introduction & Wake-Up Overview */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-white border border-parchment-border p-6 sm:p-8 space-y-3">
          <h2 className="text-xl font-bold text-forest">{t('home.introHeading')}</h2>
          <p className="text-sm sm:text-base text-forest/80 leading-relaxed">
            {t('home.introBody')}
          </p>
          <Link
            href={`/${typedLocale}/activities`}
            prefetch={true}
            className="inline-flex items-center gap-1.5 text-sm font-bold text-olive hover:text-forest pt-1 transition-transform duration-100 active:scale-95"
          >
            <span>{t('home.viewAllActivities')}</span>
            <ArrowRight className="h-4 w-4 rtl:rotate-180" />
          </Link>
        </div>

        <div className="rounded-2xl bg-white border border-parchment-border p-6 sm:p-8 space-y-3">
          <h2 className="text-xl font-bold text-forest">{t('home.wakeupHeading')}</h2>
          <p className="text-sm sm:text-base text-forest/80 leading-relaxed">
            {t('home.wakeupBody')}
          </p>
          <Link
            href={`/${typedLocale}/wake-up`}
            prefetch={true}
            className="inline-flex items-center gap-1.5 text-sm font-bold text-olive hover:text-forest pt-1 transition-transform duration-100 active:scale-95"
          >
            <span>{t('home.learnWakeup')}</span>
            <ArrowRight className="h-4 w-4 rtl:rotate-180" />
          </Link>
        </div>
      </section>

      {/* Upcoming Events (Real DB data or honest empty state) */}
      <section className="rounded-2xl bg-white border border-parchment-border p-6 sm:p-8 space-y-4">
        <h2 className="text-xl font-bold text-forest">{t('home.eventsHeading')}</h2>
        {eventsError ? (
          <p role="alert" className="text-sm text-red-800">{t('home.eventsLoadError')}</p>
        ) : !events || events.length === 0 ? (
          <p className="text-sm text-forest/75">{t('home.noEventsYet')}</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {events.map((ev) => (
              <div key={ev.id} className="rounded-xl bg-parchment p-4 space-y-1.5">
                <p className="text-xs font-semibold text-olive" dir="ltr">
                  {ev.event_date} • {ev.event_time}
                </p>
                <h3 className="font-bold text-forest">
                  {typedLocale === 'bn' ? ev.title_bn : typedLocale === 'ar' ? ev.title_ar : ev.title_en}
                </h3>
                <p className="text-xs text-forest/75">
                  {typedLocale === 'bn' ? ev.location_bn : typedLocale === 'ar' ? ev.location_ar : ev.location_en}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Join & Contact Callout */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-forest text-parchment p-6 sm:p-8 space-y-3">
          <h2 className="text-xl font-bold text-gold">{t('home.joinHeading')}</h2>
          <p className="text-sm text-parchment/85">{t('home.joinBody')}</p>
          <Link
            href={`/${typedLocale}/join`}
            prefetch={true}
            className="inline-block rounded-xl bg-gold px-5 py-2.5 text-sm font-bold text-forest transition-transform duration-100 active:scale-95"
          >
            {t('hero.ctaJoin')}
          </Link>
        </div>
        <div className="rounded-2xl bg-white border border-parchment-border p-6 sm:p-8 space-y-3">
          <h2 className="text-xl font-bold text-forest">{t('home.contactHeading')}</h2>
          <p className="text-sm text-forest/80">{t('home.contactBody')}</p>
          <Link
            href={`/${typedLocale}/contact`}
            prefetch={true}
            className="inline-block rounded-xl border border-forest px-5 py-2.5 text-sm font-bold text-forest hover:bg-parchment transition-transform duration-100 active:scale-95"
          >
            {t('nav.contact')}
          </Link>
        </div>
      </section>

      <section aria-labelledby="faq-heading" className="space-y-5">
        <div>
          <h2 id="faq-heading" className="text-2xl font-bold text-forest">{t('faq.heading')}</h2>
          <p className="mt-1 text-sm text-forest/70">{t('faq.subtitle')}</p>
        </div>
        <div className="space-y-3">
          {faqItems.map(({ question, answer }) => (
            <details key={question} className="rounded-2xl border border-parchment-border bg-white p-5 shadow-sm">
              <summary className="cursor-pointer font-bold text-forest marker:text-olive focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-olive">
                {question}
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-forest/80">{answer}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
