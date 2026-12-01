'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { submitRegistration } from '@/app/actions/register';
import type { AppLocale } from '@/lib/i18n/brand';
import { getDiuLocationLabel } from '@/lib/i18n/locations';

interface HallOption {
  id: string;
  code: string;
  location_kind: 'residential_hall' | 'central_mosque';
}

export function RegistrationForm({
  locale,
  halls,
}: {
  locale: AppLocale;
  halls: HallOption[];
}) {
  const t = useTranslations('join');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [duplicateRegistration, setDuplicateRegistration] = useState(false);
  const [referenceId, setReferenceId] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [department, setDepartment] = useState('');
  const [hallId, setHallId] = useState(
    halls.find((hall) => hall.code === 'YKSG-2')?.id ?? halls[0]?.id ?? ''
  );
  const [hallBlock, setHallBlock] = useState('');
  const [floorNumber, setFloorNumber] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [preferredLocale, setPreferredLocale] = useState<AppLocale>(locale);
  const [participationPreference, setParticipationPreference] =
    useState<'regular' | 'volunteer' | 'both'>('regular');
  const [wakeupPreference, setWakeupPreference] =
    useState<'caller' | 'receiver' | 'both' | 'none'>('none');
  const [preferredWakeupTime, setPreferredWakeupTime] = useState('');
  const [preferredContactMethod, setPreferredContactMethod] = useState<
    '' | 'phone_call' | 'whatsapp' | 'in_person_room'
  >('');
  const [roomNumber, setRoomNumber] = useState('');
  const [privacyConsent, setPrivacyConsent] = useState(false);
  const selectedHall = halls.find((hall) => hall.id === hallId);
  const isMosque = selectedHall?.location_kind === 'central_mosque';

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setDuplicateRegistration(false);
    setSubmitting(true);

    try {
      const res = await submitRegistration({
        fullName,
        department,
        hallId,
        hallBlock: !isMosque ? hallBlock : undefined,
        floorNumber: isMosque || floorNumber === '' ? undefined : Number(floorNumber),
        phoneNumber,
        preferredLocale,
        participationPreference,
        wakeupPreference: isMosque ? 'none' : wakeupPreference,
        preferredWakeupTime: !isMosque && wakeupPreference !== 'none' ? preferredWakeupTime : undefined,
        preferredContactMethod:
          !isMosque && wakeupPreference !== 'none' ? preferredContactMethod : undefined,
        roomNumber: !isMosque ? roomNumber : undefined,
        privacyConsent,
      });

      if (!res.ok) {
        if (res.errorCode === 'DUPLICATE_PHONE') {
          setDuplicateRegistration(true);
          setErrorMsg(t('errors.DUPLICATE_PHONE'));
          return;
        }
        if (res.errorCode === 'VALIDATION_ERROR' && res.fieldErrors) {
          const firstKey = Object.values(res.fieldErrors).flat()[0];
          setErrorMsg(firstKey ? t(`errors.${firstKey}`) : t('errors.SERVER_ERROR'));
        } else {
          setErrorMsg(t(`errors.${res.errorCode}`));
        }
        return;
      }

      setReferenceId(res.referenceId);
    } catch {
      setErrorMsg(t('errors.SERVER_ERROR'));
    } finally {
      setSubmitting(false);
    }
  }

  if (referenceId) {
    return (
      <div className="rounded-2xl bg-forest text-parchment p-8 space-y-4 border border-gold/40">
        <span className="inline-block rounded-full bg-gold px-3 py-1 text-xs font-bold text-forest">
          {referenceId}
        </span>
        <h2 className="text-2xl font-bold">{t('successTitle')}</h2>
        <p className="text-sm text-parchment/85">{t('successBody')}</p>
        <p className="font-mono text-lg font-bold text-gold">{referenceId}</p>
        <Link
          href={`/${locale}/dashboard/login`}
          className="inline-flex rounded-xl bg-gold px-4 py-2 text-sm font-bold text-forest hover:bg-gold-muted"
        >
          {t('participantDashboardLogin')}
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="rounded-2xl bg-white border border-parchment-border p-6 sm:p-8 space-y-5 shadow-sm">
      {errorMsg && (
        <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-900">
          {errorMsg}
          {duplicateRegistration && (
            <p className="mt-2">
              <Link href={`/${locale}/dashboard/login`} className="font-bold underline">
                {t('duplicatePhoneLoginLink')}
              </Link>
            </p>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="registration-name" className="block text-sm font-semibold mb-1">{t('fullName')} *</label>
          <input
            id="registration-name"
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full rounded-xl border border-parchment-border bg-parchment px-3.5 py-2.5 text-sm"
          />
        </div>
        <div>
          <label htmlFor="registration-department" className="block text-sm font-semibold mb-1">{t('department')} *</label>
          <input
            id="registration-department"
            type="text"
            required
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            className="w-full rounded-xl border border-parchment-border bg-parchment px-3.5 py-2.5 text-sm"
          />
        </div>
        <div>
          <label htmlFor="registration-hall" className="block text-sm font-semibold mb-1">{t('hall')} *</label>
          <select
            id="registration-hall"
            required
            value={hallId}
            onChange={(e) => setHallId(e.target.value)}
            className="w-full rounded-xl border border-parchment-border bg-parchment px-3.5 py-2.5 text-sm"
          >
            {!halls.length && <option value="">{t('noLocations')}</option>}
            {halls.map((h) => (
              <option key={h.id} value={h.id}>
                {getDiuLocationLabel(h.code, locale)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="registration-phone" className="block text-sm font-semibold mb-1">{t('phoneNumber')} *</label>
          <input
            id="registration-phone"
            type="tel"
            required
            dir="ltr"
            placeholder={t('phonePlaceholder')}
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(e.target.value)}
            className="w-full rounded-xl border border-parchment-border bg-parchment px-3.5 py-2.5 text-sm"
          />
        </div>
        {!isMosque && (
          <>
            <div>
              <label htmlFor="registration-hall-block" className="block text-sm font-semibold mb-1">
                {t('hallBlock')} *
              </label>
              <select
                id="registration-hall-block"
                required
                value={hallBlock}
                onChange={(event) => setHallBlock(event.target.value)}
                className="w-full rounded-xl border border-parchment-border bg-parchment px-3.5 py-2.5 text-sm"
              >
                <option value="">{t('selectHallBlock')}</option>
                <option value="A">A</option>
                <option value="B">B</option>
                <option value="C">C</option>
              </select>
            </div>
            <div>
              <label htmlFor="registration-floor" className="block text-sm font-semibold mb-1">{t('floorNumber')} *</label>
              <input
                id="registration-floor"
                type="number"
                required
                min="1"
                max="25"
                step="1"
                inputMode="numeric"
                value={floorNumber}
                onChange={(e) => setFloorNumber(e.target.value)}
                className="w-full rounded-xl border border-parchment-border bg-parchment px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="registration-room-number" className="block text-sm font-semibold mb-1">
                {t('roomNumber')} *
              </label>
              <input
                id="registration-room-number"
                type="text"
                required
                maxLength={20}
                value={roomNumber}
                onChange={(event) => setRoomNumber(event.target.value)}
                className="w-full rounded-xl border border-parchment-border bg-parchment px-3.5 py-2.5 text-sm"
              />
            </div>
          </>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label htmlFor="registration-locale" className="block text-sm font-semibold mb-1">{t('preferredLanguage')}</label>
          <select
            id="registration-locale"
            value={preferredLocale}
            onChange={(e) => setPreferredLocale(e.target.value as AppLocale)}
            className="w-full rounded-xl border border-parchment-border bg-parchment px-3.5 py-2.5 text-sm"
          >
            <option value="en">English</option>
            <option value="bn">বাংলা</option>
            <option value="ar">العربية</option>
          </select>
        </div>
        <div>
          <label htmlFor="participation-preference" className="block text-sm font-semibold mb-1">{t('participationPreference')}</label>
          <select
            id="participation-preference"
            value={participationPreference}
            onChange={(e) => setParticipationPreference(e.target.value as 'regular' | 'volunteer' | 'both')}
            className="w-full rounded-xl border border-parchment-border bg-parchment px-3.5 py-2.5 text-sm"
          >
            <option value="regular">{t('regular')}</option>
            <option value="volunteer">{t('volunteer')}</option>
            <option value="both">{t('both')}</option>
          </select>
        </div>

        {!isMosque && (
          <fieldset className="space-y-3 sm:col-span-3">
            <legend className="block text-sm font-semibold mb-1">{t('wakeupPreference')}</legend>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {([
                ['caller', t('caller')],
                ['receiver', t('receiver')],
                ['both', t('wakeupBoth')],
              ] as const).map(([value, label]) => (
                <label key={value} className="flex items-start gap-2 rounded-xl border border-parchment-border bg-parchment px-3 py-3 text-sm cursor-pointer">
                  <input
                    type="radio"
                    name="wakeup-preference"
                    value={value}
                    checked={wakeupPreference === value}
                    onChange={() => setWakeupPreference(value)}
                    className="mt-0.5"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
            <p className="text-xs text-forest/70">{t('wakeupConsentNote')}</p>
            {wakeupPreference !== 'none' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="preferred-wakeup-time" className="block text-sm font-semibold mb-1">{t('preferredWakeupTime')}</label>
                  <input
                    id="preferred-wakeup-time"
                    type="time"
                    required
                    value={preferredWakeupTime}
                    onChange={(event) => setPreferredWakeupTime(event.target.value)}
                    className="w-full rounded-xl border border-parchment-border bg-parchment px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="preferred-contact-method" className="block text-sm font-semibold mb-1">{t('preferredContactMethod')}</label>
                  <select
                    id="preferred-contact-method"
                    required
                    value={preferredContactMethod}
                    onChange={(event) =>
                      setPreferredContactMethod(
                        event.target.value as '' | 'phone_call' | 'whatsapp' | 'in_person_room'
                      )
                    }
                    className="w-full rounded-xl border border-parchment-border bg-parchment px-3.5 py-2.5 text-sm"
                  >
                    <option value="">{t('selectContactMethod')}</option>
                    <option value="phone_call">{t('phoneCall')}</option>
                    <option value="whatsapp">{t('whatsappMessage')}</option>
                    <option value="in_person_room">{t('inPersonRoom')}</option>
                  </select>
                </div>
                {preferredContactMethod === 'in_person_room' && (
                  <div className="sm:col-span-2">
                    <p className="mt-2 text-xs text-forest/70">{t('roomSharingNote')}</p>
                  </div>
                )}
              </div>
            )}
          </fieldset>
        )}
      </div>

      <div className="space-y-3 pt-2">
        <label className="flex items-start gap-2.5 text-sm cursor-pointer">
          <input
            type="checkbox"
            required
            checked={privacyConsent}
            onChange={(e) => setPrivacyConsent(e.target.checked)}
            className="mt-1 h-4 w-4 rounded border-parchment-border"
          />
          <span>{t('privacyConsent')} *</span>
        </label>
      </div>

      <button
        type="submit"
        disabled={submitting || halls.length === 0}
        className="w-full rounded-xl bg-forest px-6 py-3 text-sm font-bold text-gold hover:bg-forest-light disabled:opacity-60 transition-colors"
      >
        {submitting ? t('submitting') : t('submit')}
      </button>
    </form>
  );
}
