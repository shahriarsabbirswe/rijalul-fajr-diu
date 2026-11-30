'use client';

import { useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { createHall, upsertPrayerTimetable } from '@/app/actions/admin-actions';

interface TimetableLocation {
  id: string;
  code: string;
  name_en: string;
  name_bn: string;
  name_ar: string;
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
}: {
  locations: TimetableLocation[];
  timetables: SavedTimetable[];
  initialLocationCode: string;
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
        error instanceof Error ? error.message : 'Unable to save the timetable. Please try again.'
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="rounded-2xl bg-white border border-parchment-border p-6 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 className="text-lg font-bold">Manage Prayer Timetable (Asia/Dhaka)</h2>
        {locations.length > 0 && (
          <div className="text-sm">
            <label htmlFor="prayerLocation" className="block text-xs font-semibold mb-1">Location</label>
            <select
              id="prayerLocation"
              value={selectedLocationCode}
              onChange={(event) => selectLocation(event.target.value)}
              className="rounded-xl border border-parchment-border bg-parchment px-3 py-2"
            >
              {locations.map((location) => (
                <option key={location.id} value={location.code}>
                  {location.code} — {location.name_en}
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
            <label className="block text-xs font-semibold mb-1">Fajr Start Time</label>
            <input type="time" name="fajrStartTime" value={values.fajrStartTime} onChange={(event) => setValues({ ...values, fajrStartTime: event.target.value })} className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Fajr Jamaat Time</label>
            <input type="time" name="fajrJamaatTime" value={values.fajrJamaatTime} onChange={(event) => setValues({ ...values, fajrJamaatTime: event.target.value })} className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Zuhr Time</label>
            <input type="time" name="zuhrTime" value={values.zuhrTime} onChange={(event) => setValues({ ...values, zuhrTime: event.target.value })} className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Asr Time</label>
            <input type="time" name="asrTime" value={values.asrTime} onChange={(event) => setValues({ ...values, asrTime: event.target.value })} className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Maghrib Note (EN)</label>
            <input type="text" name="maghribNoteEn" value={values.maghribNoteEn} onChange={(event) => setValues({ ...values, maghribNoteEn: event.target.value })} className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Maghrib Note (BN)</label>
            <input type="text" name="maghribNoteBn" value={values.maghribNoteBn} onChange={(event) => setValues({ ...values, maghribNoteBn: event.target.value })} className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Maghrib Note (AR)</label>
            <input type="text" name="maghribNoteAr" value={values.maghribNoteAr} onChange={(event) => setValues({ ...values, maghribNoteAr: event.target.value })} className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Isha Time</label>
            <input type="time" name="ishaTime" value={values.ishaTime} onChange={(event) => setValues({ ...values, ishaTime: event.target.value })} className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Verification Status</label>
            <select
              name="verificationStatus"
              value={values.verificationStatus}
              onChange={(event) => setValues({ ...values, verificationStatus: event.target.value as TimetableFormValues['verificationStatus'] })}
              className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2"
            >
              <option value="unverified">Unverified</option>
              <option value="verified">Verified</option>
            </select>
          </div>
          <div className="sm:col-span-3 space-y-3">
            {saved && (
              <p role="status" className="rounded-xl border border-green-300 bg-green-50 px-4 py-3 font-semibold text-green-900">
                ✓ Prayer timetable for {selectedLocation.name_en} saved successfully!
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
              {isSaving ? 'Saving...' : 'Save Prayer Timetable'}
            </button>
          </div>
        </form>
      ) : (
        <p className="text-sm text-forest/70">Add an active location before managing its timetable.</p>
      )}

      <div className="border-t border-parchment-border pt-5">
        <h3 className="font-bold">Add New Location / Hall</h3>
        <form action={createHall} className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
          <div>
            <label className="block text-xs font-semibold mb-1">Code</label>
            <input name="code" required placeholder="CENTRAL-MOSQUE" className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Name (EN)</label>
            <input name="nameEn" required className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Name (BN)</label>
            <input name="nameBn" required className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Name (AR)</label>
            <input name="nameAr" required dir="rtl" className="w-full rounded-xl border border-parchment-border bg-parchment px-3 py-2" />
          </div>
          <button type="submit" className="sm:col-span-2 lg:col-span-4 justify-self-start rounded-xl bg-forest px-5 py-2.5 text-xs font-bold text-gold">
            Add Location
          </button>
        </form>
      </div>
    </section>
  );
}
