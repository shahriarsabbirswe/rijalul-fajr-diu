'use client';

import { useRef, useState, type FormEvent } from 'react';
import { requestParticipantBuddyChange } from '@/app/actions/participant-dashboard';
import type { AppLocale } from '@/lib/i18n/brand';

interface BuddyChangeRequestDialogProps {
  locale: AppLocale;
  matchId: string;
  title: string;
  reasonLabel: string;
  submitLabel: string;
  cancelLabel: string;
  successLabel: string;
  pendingLabel: string;
  errorLabel: string;
}

export function BuddyChangeRequestDialog({
  locale,
  matchId,
  title,
  reasonLabel,
  submitLabel,
  cancelLabel,
  successLabel,
  pendingLabel,
  errorLabel,
}: BuddyChangeRequestDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);

  async function submitRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setPending(true);
    setMessage('');
    const formData = new FormData(form);
    try {
      const result = await requestParticipantBuddyChange(formData);
      setMessage(
        result.ok
          ? successLabel
          : result.error === 'already_pending'
            ? pendingLabel
            : errorLabel
      );
      if (result.ok) form.reset();
    } catch (error) {
      console.error('Unable to submit buddy-change request:', error);
      setMessage(errorLabel);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setMessage('');
          dialogRef.current?.showModal();
        }}
        className="min-h-11 rounded-lg border border-forest px-4 py-2 text-sm font-semibold text-forest hover:bg-parchment"
      >
        {title}
      </button>
      <dialog
        ref={dialogRef}
        aria-labelledby={`buddy-change-title-${matchId}`}
        className="w-[calc(100%-2rem)] max-w-lg rounded-2xl border border-parchment-border bg-parchment p-0 text-start text-forest shadow-xl backdrop:bg-forest/60"
      >
        <div className="p-5 sm:p-7">
          <div className="flex items-start justify-between gap-4">
            <h2 id={`buddy-change-title-${matchId}`} className="text-xl font-bold">
              {title}
            </h2>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label={cancelLabel}
              className="min-h-11 min-w-11 rounded-lg border border-parchment-border px-3 text-lg"
            >
              ×
            </button>
          </div>
          <form onSubmit={submitRequest} className="mt-5 space-y-4">
            <input type="hidden" name="locale" value={locale} />
            <input type="hidden" name="matchId" value={matchId} />
            <label className="block space-y-2 text-sm font-medium">
              <span>{reasonLabel}</span>
              <textarea
                name="reason"
                required
                minLength={3}
                maxLength={2000}
                rows={5}
                className="w-full rounded-lg border border-parchment-border bg-white p-3"
              />
            </label>
            {message && (
              <p role="status" className="text-sm font-medium text-forest">
                {message}
              </p>
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                className="min-h-11 rounded-lg border border-parchment-border px-4 py-2 text-sm font-semibold"
              >
                {cancelLabel}
              </button>
              <button
                type="submit"
                disabled={pending}
                className="min-h-11 rounded-lg bg-forest px-4 py-2 text-sm font-semibold text-gold disabled:opacity-60"
              >
                {submitLabel}
              </button>
            </div>
          </form>
        </div>
      </dialog>
    </>
  );
}
