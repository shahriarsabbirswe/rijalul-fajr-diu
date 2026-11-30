'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { submitFeedback } from '@/app/actions/public-actions';

export function FeedbackForm() {
  const t = useTranslations('contact');
  const [category, setCategory] = useState<'suggestion' | 'question' | 'wakeup_support' | 'privacy_request'>('suggestion');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [senderName, setSenderName] = useState('');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await submitFeedback({
        category,
        isAnonymous,
        senderName,
        message,
      });
      if (!res.ok) {
        setError(t(`errors.${res.errorCode}`));
        return;
      }
      setSent(true);
    } catch {
      setError(t('errors.SERVER_ERROR'));
    } finally {
      setSubmitting(false);
    }
  }

  if (sent) {
    return (
      <div className="rounded-2xl bg-olive/15 border border-olive/30 p-6 text-sm font-semibold text-forest">
        {t('sentSuccess')}
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="rounded-2xl bg-white border border-parchment-border p-6 space-y-4 shadow-sm">
      <h2 className="text-xl font-bold text-forest">{t('formTitle')}</h2>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      <div>
        <label htmlFor="feedback-category" className="block text-sm font-semibold mb-1">{t('category')}</label>
        <select
          id="feedback-category"
          value={category}
          onChange={(e) => setCategory(e.target.value as 'suggestion' | 'question' | 'wakeup_support' | 'privacy_request')}
          className="w-full rounded-xl border border-parchment-border bg-parchment px-3.5 py-2.5 text-sm"
        >
          <option value="suggestion">{t('suggestion')}</option>
          <option value="question">{t('question')}</option>
          <option value="wakeup_support">{t('wakeupSupport')}</option>
          <option value="privacy_request">{t('privacyRequest')}</option>
        </select>
      </div>
      {category === 'privacy_request' && (
        <p className="text-xs text-forest/70">{t('requestHelp')}</p>
      )}
      {category === 'wakeup_support' && (
        <p className="text-xs text-forest/70">{t('wakeupRequestHelp')}</p>
      )}

      <label className="flex items-center gap-2 text-sm cursor-pointer">
        <input
          type="checkbox"
          checked={isAnonymous}
          onChange={(e) => setIsAnonymous(e.target.checked)}
          className="h-4 w-4 rounded"
        />
        <span>{t('anonymous')}</span>
      </label>

      {!isAnonymous && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="feedback-sender" className="block text-sm font-semibold mb-1">{t('senderName')}</label>
            <input
              id="feedback-sender"
              type="text"
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              className="w-full rounded-xl border border-parchment-border bg-parchment px-3.5 py-2.5 text-sm"
            />
          </div>
        </div>
      )}

      <div>
        <label htmlFor="feedback-message" className="block text-sm font-semibold mb-1">{t('message')} *</label>
        <textarea
          id="feedback-message"
          rows={4}
          required
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className="w-full rounded-xl border border-parchment-border bg-parchment px-3.5 py-2.5 text-sm"
        />
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="rounded-xl bg-forest px-6 py-2.5 text-sm font-bold text-gold hover:bg-forest-light disabled:opacity-60"
      >
        {submitting ? t('sending') : t('send')}
      </button>
    </form>
  );
}
