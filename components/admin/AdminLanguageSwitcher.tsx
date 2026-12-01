'use client';

import type { AppLocale } from '@/lib/i18n/brand';
import type { AdminMessages } from '@/lib/i18n/admin';

export function AdminLanguageSwitcher({
  locale,
  messages,
}: {
  locale: AppLocale;
  messages: AdminMessages['locale'];
}) {
  function changeLocale(nextLocale: AppLocale) {
    document.cookie = `admin_locale=${nextLocale}; path=/; max-age=31536000; samesite=lax`;
    window.location.reload();
  }

  return (
    <label className="flex items-center gap-2 text-xs">
      <span className="sr-only">{messages.label}</span>
      <select
        aria-label={messages.label}
        value={locale}
        onChange={(event) => changeLocale(event.target.value as AppLocale)}
        className="rounded-lg border border-gold/40 bg-forest px-2 py-1.5 text-parchment"
      >
        {(['en', 'bn', 'ar'] as const).map((value) => (
          <option key={value} value={value}>
            {messages.names[value]}
          </option>
        ))}
      </select>
    </label>
  );
}
