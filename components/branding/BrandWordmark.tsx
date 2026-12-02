import Link from 'next/link';
import { getBrandConfig, type AppLocale } from '@/lib/i18n/brand';

interface BrandWordmarkProps {
  locale: AppLocale;
  inverted?: boolean;
}

export function BrandWordmark({ locale, inverted = false }: BrandWordmarkProps) {
  const brand = getBrandConfig(locale);

  return (
    <Link
      href={`/${locale}`}
      prefetch={true}
      className="group inline-flex items-center gap-2 sm:gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold rounded-md transition-transform duration-100 active:scale-95"
      aria-label={`${brand.primaryBrandName} — ${brand.chapterLabel}`}
    >
      <span
        aria-hidden="true"
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-gold/60 bg-forest-light text-gold font-bold text-sm"
      >
        RF
      </span>
      <div className="flex flex-col leading-tight">
        <span
          className={`text-base sm:text-lg font-bold leading-tight ${
            locale === 'en' ? 'font-sans tracking-[0.04em]' : ''
          } ${inverted ? 'text-parchment' : 'text-forest'}`}
        >
          {brand.primaryBrandName}
        </span>
        <span
          className={`w-fit rounded-full border border-gold/40 px-2 py-0.5 text-[9px] sm:text-[11px] font-extrabold leading-tight whitespace-nowrap ${
            locale === 'ar' ? '' : 'uppercase'
          } ${
            inverted ? 'text-gold' : 'text-olive'
          }`}
        >
          {brand.chapterLabel}
        </span>
      </div>
    </Link>
  );
}
