'use client';

import { useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { upsertPrayerTimetable } from '@/app/actions/admin-actions';
import { getDiuLocationLabel } from '@/lib/i18n/locations';
import type { AdminMessages } from '@/lib/i18n/admin';
import type { AppLocale } from '@/lib/i18n/brand';

interface TimetableLocation {
  id: string;
  code: string;
}

interface SavedTimetable {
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
}

interface TimetableFormValues {
  fajrStartTime: string;
  fajrJamaatTime: string;
  zuhrTime: string;
  asrTime: string;
  maghribNoteEn: string;
  maghribNoteBn: string;
  maghribNoteAr: string;
  ishaTime: string;
  verificationStatus: 'unverified' | 'verified';
}

function getTimetableValues(timetable?: SavedTimetable): TimetableFormValues {
  return {
    fajrStartTime: timetable?.fajr_start_time ?? '',
    fajrJamaatTime: timetable?.fajr_jamaat_time ?? '',
    zuhrTime: timetable?.zuhr_time ?? '',
    asrTime: timetable?.asr_time ?? '',
    maghribNoteEn: timetable?.maghrib_note_en ?? '',
    maghribNoteBn: timetable?.maghrib_note_bn ?? '',
    maghribNoteAr: timetable?.maghrib_note_ar ?? '',
    ishaTime: timetable?.isha_time ?? '',
    verificationStatus: timetable?.verification_status ?? 'unverified',
  };
}

export function TimetableManager({
  locations,
  timetables,
  initialLocationCode,
  locale,
  labels,
}: {
  locations: TimetableLocation[];
  timetables: SavedTimetable[];
  initialLocationCode: string;
  locale: AppLocale;
  labels: AdminMessages['timetable'];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const initialCode = locations.some((location) => location.code === initialLocationCode)
    ? initialLocationCode
    : locations[0]?.code ?? '';
  const [selectedLocationCode, setSelectedLocationCode] = useState(initialCode);
  const selectedLocation = locations.find((location) => location.code === selectedLocationCode);
  const selectedTimetable = timetables.find(
    (timetable) => timetable.hall_id === selectedLocation?.id
  );
  const [values, setValues] = useState(() => getTimetableValues(selectedTimetable));
  const [isSaving, setIsSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  function selectLocation(locationCode: string) {
    const location = locations.find((item) => item.code === locationCode);
    const timetable = timetables.find((item) => item.hall_id === location?.id);

    setSelectedLocationCode(locationCode);
    setValues(getTimetableValues(timetable));
    setSaved(false);
    setSaveError(null);
    router.replace(
      locationCode ? `${pathname}?location=${encodeURIComponent(locationCode)}` : pathname,
      { scroll: false }
    );
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    setSaved(false);
    setSaveError(null);

    const formData = new FormData(event.currentTarget);
    formData.set('locationCode', selectedLocationCode);

    try {
      await upsertPrayerTimetable(formData);
      setSaved(true);
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : labels.saveError
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="rounded-2xl bg-white border border-parchment-border p-6 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 className="text-lg font-bold">{labels.title}</h2>
        {locations.length > 0 && (
          <div className="text-sm">
            <label htmlFor="prayerLocation" className="block text-xs font-semibold mb-1">{labels.location}</label>
            <select
              id="prayerLocation"
              value={selectedLocationCode}
              onChange={(event) => selectLocation(event.target.value)}
              className="rounded-xl border border-parchment-border bg-parchment px-3 py-2"
            >
              {locations.map((location) => (
                <option key={location.id} value={location.code}>
                  {getDiuLocationLabel(location.code, locale)}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {selectedLocation ? (
        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
          <input type="hidden" name="locationCode" value={selectedLocationCode} />
          <div>
            <label className="block text-xs font-semibold mb-1">{labels.fajrStart}</label>
            <input type="time" name="fajrStartTime" value={values.fajrStartTime} onChange={(event) => setValues({ ...values, fajrStartTime: event.target.value })} className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{labels.fajrJamaat}</label>
            <input type="time" name="fajrJamaatTime" value={values.fajrJamaatTime} onChange={(event) => setValues({ ...values, fajrJamaatTime: event.target.value })} className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{labels.zuhr}</label>
            <input type="time" name="zuhrTime" value={values.zuhrTime} onChange={(event) => setValues({ ...values, zuhrTime: event.target.value })} className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{labels.asr}</label>
            <input type="time" name="asrTime" value={values.asrTime} onChange={(event) => setValues({ ...values, asrTime: event.target.value })} className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{labels.maghribEn}</label>
            <input type="text" name="maghribNoteEn" value={values.maghribNoteEn} onChange={(event) => setValues({ ...values, maghribNoteEn: event.target.value })} className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{labels.maghribBn}</label>
            <input type="text" name="maghribNoteBn" value={values.maghribNoteBn} onChange={(event) => setValues({ ...values, maghribNoteBn: event.target.value })} className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{labels.maghribAr}</label>
            <input type="text" name="maghribNoteAr" value={values.maghribNoteAr} onChange={(event) => setValues({ ...values, maghribNoteAr: event.target.value })} className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{labels.isha}</label>
            <input type="time" name="ishaTime" value={values.ishaTime} onChange={(event) => setValues({ ...values, ishaTime: event.target.value })} className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{labels.verification}</label>
            <select
              name="verificationStatus"
              value={values.verificationStatus}
              onChange={(event) => setValues({ ...values, verificationStatus: event.target.value as TimetableFormValues['verificationStatus'] })}
              className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2"
            >
              <option value="unverified">{labels.unverified}</option>
              <option value="verified">{labels.verified}</option>
            </select>
          </div>
          <div className="sm:col-span-3 space-y-3">
            {saved && (
              <p role="status" className="rounded-xl border border-green-300 bg-green-50 px-4 py-3 font-semibold text-green-900">
                ✓ {labels.saved.replace('{location}', getDiuLocationLabel(selectedLocation.code, locale))}
              </p>
            )}
            {saveError && (
              <p role="alert" className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-red-900">
                {saveError}
              </p>
            )}
            <button
              type="submit"
              disabled={isSaving}
              className="rounded-xl bg-forest px-5 py-2.5 text-xs font-bold text-gold disabled:opacity-60"
            >
              {isSaving ? labels.saving : labels.save}
            </button>
          </div>
        </form>
      ) : (
        <p className="text-sm text-forest/70">{labels.noLocations}</p>
      )}
    </section>
  );
}
