'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import type { AppLocale } from '@/lib/i18n/brand';

export interface PrayerTimetableRecord {
  hall_id: string;
  fajr_start_time: string | null;
  fajr_jamaat_time: string | null;
  zuhr_time: string | null;
  asr_time: string | null;
  maghrib_note_en: string | null;
  maghrib_note_bn: string | null;
  maghrib_note_ar: string | null;
  isha_time: string | null;
  verification_status: 'unverified' | 'verified';
  updated_at: string;
}

export interface PrayerTimetableLocation {
  id: string;
  code: string;
  name_en: string;
  name_bn: string;
  name_ar: string;
  timetable: PrayerTimetableRecord | null;
}

function formatTime12h(timeValue: string | null, locale: AppLocale): string {
  if (!timeValue) return '—';
  const [hours, minutes] = timeValue.split(':').map(Number);
  const localeTag = locale === 'bn' ? 'bn-BD' : locale === 'ar' ? 'ar' : 'en-US';
  return new Intl.DateTimeFormat(localeTag, {
    timeZone: 'UTC',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(Date.UTC(2000, 0, 1, hours, minutes)));
}

export function PrayerTimetableCard({
  locations,
  locale,
  labels,
}: {
  locations: PrayerTimetableLocation[];
  locale: AppLocale;
  labels: Record<string, string>;
}) {
  const [selectedLocationCode, setSelectedLocationCode] = useState(locations[0]?.code ?? '');
  const selectedLocation = locations.find((location) => location.code === selectedLocationCode);
  const timetable = selectedLocation?.timetable ?? null;

  useEffect(() => {
    const locationCode = new URLSearchParams(window.location.search).get('location');
    if (locationCode && locations.some((location) => location.code === locationCode)) {
      setSelectedLocationCode(locationCode);
    }
  }, [locations]);

  const selectLocation = (locationCode: string) => {
    setSelectedLocationCode(locationCode);
    const url = new URL(window.location.href);
    url.searchParams.set('location', locationCode);
    window.history.replaceState(window.history.state, '', url);
  };

  if (!timetable) {
    return (
      <section className="rounded-2xl border border-parchment-border bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2 text-forest font-bold">
          <Clock className="h-5 w-5 text-olive" />
          <h2>{labels.title}</h2>
        </div>
        {locations.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label={labels.location}>
            {locations.map((location) => (
              <button
                key={location.id}
                type="button"
                aria-pressed={selectedLocationCode === location.code}
                onClick={() => selectLocation(location.code)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-transform duration-100 active:scale-95 ${
                  selectedLocationCode === location.code
                    ? 'bg-forest text-gold'
                    : 'bg-parchment text-forest hover:bg-parchment-border'
                }`}
              >
                {locale === 'bn' ? location.name_bn : locale === 'ar' ? location.name_ar : location.name_en}
              </button>
            ))}
          </div>
        )}
        <p className="mt-3 text-sm text-forest/75 leading-relaxed">
          {labels.notConfiguredYet}
        </p>
      </section>
    );
  }

  const isVerified = timetable.verification_status === 'verified';
  const localeTag = locale === 'bn' ? 'bn-BD' : locale === 'ar' ? 'ar' : 'en-US';
  const updatedDhaka = new Intl.DateTimeFormat(localeTag, {
    timeZone: 'Asia/Dhaka',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(timetable.updated_at));

  const maghribNote =
    locale === 'bn'
      ? timetable.maghrib_note_bn
      : locale === 'ar'
      ? timetable.maghrib_note_ar
      : timetable.maghrib_note_en;

  return (
    <section className="rounded-2xl border border-parchment-border bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-forest">{labels.title}</h2>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
            isVerified
              ? 'bg-olive/15 text-forest'
              : 'bg-amber-100 text-amber-900'
          }`}
        >
          {isVerified ? (
            <CheckCircle2 className="h-3.5 w-3.5" />
          ) : (
            <AlertTriangle className="h-3.5 w-3.5" />
          )}
          {isVerified ? labels.verified : labels.unverifiedWarning}
        </span>
      </div>

      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label={labels.location}>
        {locations.map((location) => (
          <button
            key={location.id}
            type="button"
            aria-pressed={selectedLocationCode === location.code}
            onClick={() => selectLocation(location.code)}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-transform duration-100 active:scale-95 ${
              selectedLocationCode === location.code
                ? 'bg-forest text-gold'
                : 'bg-parchment text-forest hover:bg-parchment-border'
            }`}
          >
            {locale === 'bn' ? location.name_bn : locale === 'ar' ? location.name_ar : location.name_en}
          </button>
        ))}
      </div>

      <dl className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
        {timetable.fajr_start_time?.trim() && (
          <div className="rounded-xl bg-parchment p-3">
            <dt className="text-xs text-forest/70">{labels.fajrStart}</dt>
            <dd className="mt-1 font-semibold text-forest" dir="ltr">
              {formatTime12h(timetable.fajr_start_time, locale)}
            </dd>
          </div>
        )}
        <div className="rounded-xl bg-forest text-parchment p-3">
          <dt className="text-xs text-gold">{labels.fajrJamaat}</dt>
          <dd className="mt-1 font-bold" dir="ltr">
            {formatTime12h(timetable.fajr_jamaat_time, locale)}
          </dd>
        </div>
        <div className="rounded-xl bg-parchment p-3">
          <dt className="text-xs text-forest/70">{labels.zuhr}</dt>
          <dd className="mt-1 font-semibold" dir="ltr">{formatTime12h(timetable.zuhr_time, locale)}</dd>
        </div>
        <div className="rounded-xl bg-parchment p-3">
          <dt className="text-xs text-forest/70">{labels.asr}</dt>
          <dd className="mt-1 font-semibold" dir="ltr">{formatTime12h(timetable.asr_time, locale)}</dd>
        </div>
        <div className="rounded-xl bg-parchment p-3">
          <dt className="text-xs text-forest/70">{labels.maghrib}</dt>
          <dd className="mt-1 font-semibold">{maghribNote ?? '—'}</dd>
        </div>
        <div className="rounded-xl bg-parchment p-3">
          <dt className="text-xs text-forest/70">{labels.isha}</dt>
          <dd className="mt-1 font-semibold" dir="ltr">{formatTime12h(timetable.isha_time, locale)}</dd>
        </div>
      </dl>

      <p className="mt-4 text-xs text-forest/65">
        {labels.lastUpdated}: {updatedDhaka} (Asia/Dhaka)
      </p>
    </section>
  );
}
