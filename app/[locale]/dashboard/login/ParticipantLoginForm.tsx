'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { loginParticipant } from '@/app/actions/participant-auth';
import type { AppLocale } from '@/lib/i18n/brand';

export function ParticipantLoginForm({ locale }: { locale: AppLocale }) {
  const t = useTranslations('participantLogin');
  const router = useRouter();
  const [phoneNumber, setPhoneNumber] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const result = await loginParticipant({ phoneNumber });
      if (!result.ok) {
        setError(
          result.error === 'rate_limited'
            ? t('rateLimited')
            : result.error === 'invalid_credentials'
              ? t('invalidCredentials')
              : t('serverError')
        );
        return;
      }

      router.replace(`/${locale}/dashboard`);
      router.refresh();
    } catch {
      setError(t('serverError'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="rounded-2xl border border-parchment-border bg-white p-6 sm:p-8 shadow-sm space-y-5"
    >
      {error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          {error}
        </p>
      )}
      <div>
        <label htmlFor="participant-phone-number" className="mb-1 block text-sm font-semibold">
          {t('phoneNumber')}
        </label>
        <input
          id="participant-phone-number"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          dir="ltr"
          placeholder={t('phonePlaceholder')}
          required
          value={phoneNumber}
          onChange={(event) => setPhoneNumber(event.target.value)}
          className="w-full rounded-xl border border-parchment-border bg-parchment px-3.5 py-2.5 text-sm"
        />
      </div>
      <button
        type="submit"
        disabled={submitting}
        className="w-full rounded-xl bg-forest px-6 py-3 text-sm font-bold text-gold hover:bg-forest-light disabled:opacity-60"
      >
        {submitting ? t('submitting') : t('submit')}
      </button>
    </form>
  );
}
