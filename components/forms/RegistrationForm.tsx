'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { submitRegistration } from '@/app/actions/register';
import type { AppLocale } from '@/lib/i18n/brand';

interface HallOption {
  id: string;
  code: string;
  name_en: string;
  name_bn: string;
  name_ar: string;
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
  const [referenceId, setReferenceId] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [department, setDepartment] = useState('');
  const [hallId, setHallId] = useState(
    halls.find((hall) => hall.code === 'YKSG-2')?.id ?? halls[0]?.id ?? ''
  );
  const [floorNumber, setFloorNumber] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [preferredLocale, setPreferredLocale] = useState<AppLocale>(locale);
  const [participationPreference, setParticipationPreference] =
    useState<'regular' | 'volunteer' | 'both'>('regular');
  const [wakeupPreference, setWakeupPreference] =
    useState<'caller' | 'seeker' | 'both' | 'none'>('none');
  const [privacyConsent, setPrivacyConsent] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const res = await submitRegistration({
        fullName,
        department,
        hallId,
        floorNumber: floorNumber === '' ? undefined : Number(floorNumber),
        phoneNumber,
        preferredLocale,
        participationPreference,
        wakeupPreference,
        privacyConsent,
      });

      if (!res.ok) {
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
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="rounded-2xl bg-white border border-parchment-border p-6 sm:p-8 space-y-5 shadow-sm">
      {errorMsg && (
        <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-900">
          {errorMsg}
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
                {locale === 'bn' ? h.name_bn : locale === 'ar' ? h.name_ar : h.name_en}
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
            placeholder="01XXXXXXXXX"
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(e.target.value)}
            className="w-full rounded-xl border border-parchment-border bg-parchment px-3.5 py-2.5 text-sm"
          />
        </div>
        <div>
          <label htmlFor="registration-floor" className="block text-sm font-semibold mb-1">{t('floorNumber')}</label>
          <input
            id="registration-floor"
            type="number"
            min="1"
            max="25"
            step="1"
            inputMode="numeric"
            value={floorNumber}
            onChange={(e) => setFloorNumber(e.target.value)}
            className="w-full rounded-xl border border-parchment-border bg-parchment px-3.5 py-2.5 text-sm"
          />
        </div>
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

        <div>
          <label htmlFor="wakeup-preference" className="block text-sm font-semibold mb-1">{t('wakeupPreference')}</label>
          <select
            id="wakeup-preference"
            value={wakeupPreference}
            onChange={(e) => setWakeupPreference(e.target.value as 'caller' | 'seeker' | 'both' | 'none')}
            className="w-full rounded-xl border border-parchment-border bg-parchment px-3.5 py-2.5 text-sm"
          >
            <option value="none">{t('none')}</option>
            <option value="caller">{t('caller')}</option>
            <option value="seeker">{t('seeker')}</option>
            <option value="both">{t('wakeupBoth')}</option>
          </select>
          {wakeupPreference !== 'none' && (
            <p className="mt-1 text-xs text-forest/70">{t('wakeupConsentNote')}</p>
          )}
        </div>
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
