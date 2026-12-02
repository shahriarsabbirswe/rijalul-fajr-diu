'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import {
  isSupportedLocale,
  SUPPORTED_LOCALES,
  type ActiveLocale,
  type AppLocale,
} from '@/lib/i18n/brand';

const LOCALE_LABELS: Record<ActiveLocale, string> = {
  en: 'EN',
  bn: 'বাংলা',
};

export function LocaleSwitcher({ currentLocale }: { currentLocale: AppLocale }) {
  const pathname = usePathname();
  const [optimisticLocale, setOptimisticLocale] = useState(currentLocale);

  useEffect(() => {
    setOptimisticLocale(currentLocale);
  }, [currentLocale]);

  const localizedPath = (nextLocale: AppLocale) => {
    const segments = pathname.split('/').filter(Boolean);
    if (segments[0] && isSupportedLocale(segments[0])) {
      segments[0] = nextLocale;
    } else {
      segments.unshift(nextLocale);
    }
    return `/${segments.join('/')}`;
  };

  return (
    <div
      role="group"
      aria-label="Language switcher"
      className="inline-flex items-center rounded-lg border border-gold/30 bg-forest-light/60 p-0.5 text-xs font-medium"
    >
      {SUPPORTED_LOCALES.map((loc) => {
        const isActive = loc === optimisticLocale;
        return (
          <Link
            key={loc}
            href={localizedPath(loc)}
            prefetch={true}
            onClick={() => {
              setOptimisticLocale(loc);
              document.cookie = `NEXT_LOCALE=${loc}; path=/; max-age=31536000; SameSite=Lax`;
            }}
            aria-current={isActive ? 'page' : undefined}
            className={`px-2.5 py-1 rounded-md transition-transform duration-100 active:scale-95 ${
              isActive
                ? 'bg-gold text-forest font-semibold'
                : 'text-parchment/85 hover:text-parchment'
            }`}
          >
            {LOCALE_LABELS[loc]}
          </Link>
        );
      })}
    </div>
  );
}
