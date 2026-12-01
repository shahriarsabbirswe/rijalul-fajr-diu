import type { AppLocale } from '@/lib/i18n/brand';
import en from '@/messages/en.json';
import bn from '@/messages/bn.json';
import ar from '@/messages/ar.json';

export type WakeupNotificationEvent =
  | 'matchSuggested'
  | 'matchApproved'
  | 'matchRejected'
  | 'matchCancelled'
  | 'matchPaused'
  | 'matchCompleted'
  | 'matchStatusChanged'
  | 'changeResolved'
  | 'changeRejected'
  | 'inPersonPreferenceChanged'
  | 'inPersonMatchSuggested'
  | 'inPersonMatchEnded'
  | 'inPersonRequestQueued';

const localizedMessages: Record<AppLocale, typeof en.wakeupNotifications> = {
  en: en.wakeupNotifications,
  bn: bn.wakeupNotifications,
  ar: ar.wakeupNotifications,
};

export function getWakeupNotification(
  locale: AppLocale,
  event: WakeupNotificationEvent,
  statusLabel?: string,
  values: Record<string, string> = {}
) {
  const message = localizedMessages[locale][event];
  const replacements = { status: statusLabel ?? '', ...values };
  const localizedMessage = Object.entries(replacements).reduce(
    (result, [key, value]) => result.replaceAll(`{${key}}`, value),
    message.message
  );
  return {
    title: message.title,
    message: localizedMessage,
    type: `wakeup_${event.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)}`,
  };
}
