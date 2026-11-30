'use client';

import { usePathname, useRouter } from 'next/navigation';
import { SUPPORTED_LOCALES, type AppLocale } from '@/lib/i18n/brand';

const LOCALE_LABELS: Record<AppLocale, string> = {
  en: 'EN',
  bn: 'বাংলা',
  ar: 'العربية',
};

export function LocaleSwitcher({ currentLocale }: { currentLocale: AppLocale }) {
  const pathname = usePathname();
  const router = useRouter();

  const handleSwitch = (nextLocale: AppLocale) => {
    if (nextLocale === currentLocale) return;
    const segments = pathname.split('/').filter(Boolean);
    if (SUPPORTED_LOCALES.includes(segments[0] as AppLocale)) {
      segments[0] = nextLocale;
    } else {
      segments.unshift(nextLocale);
    }
    const targetPath = `/${segments.join('/')}`;
    document.cookie = `NEXT_LOCALE=${nextLocale}; path=/; max-age=31536000; SameSite=Lax`;
    router.push(targetPath);
    router.refresh();
  };

  return (
    <div
      role="group"
      aria-label="Language switcher"
      className="inline-flex items-center rounded-lg border border-gold/30 bg-forest-light/60 p-0.5 text-xs font-medium"
    >
      {SUPPORTED_LOCALES.map((loc) => {
        const isActive = loc === currentLocale;
        return (
          <button
            key={loc}
            type="button"
            onClick={() => handleSwitch(loc)}
            aria-current={isActive ? 'true' : undefined}
            className={`px-2.5 py-1 rounded-md transition-colors ${
              isActive
                ? 'bg-gold text-forest font-semibold'
                : 'text-parchment/85 hover:text-parchment'
            }`}
          >
            {LOCALE_LABELS[loc]}
          </button>
        );
      })}
    </div>
  );
}
