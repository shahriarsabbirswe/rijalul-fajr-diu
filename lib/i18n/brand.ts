export const SUPPORTED_LOCALES = ['en', 'bn'] as const;
export type ActiveLocale = (typeof SUPPORTED_LOCALES)[number];
export type AppLocale = ActiveLocale | 'ar';

export function isSupportedLocale(locale: string): locale is ActiveLocale {
  return SUPPORTED_LOCALES.some((supportedLocale) => supportedLocale === locale);
}

export interface LocaleBrandConfig {
  locale: AppLocale;
  dir: 'ltr' | 'rtl';
  htmlLang: string;
  primaryBrandName: string;
  chapterLabel: string;
  subtitle: string;
  tagline: string;
  fontClass: string;
}

export const BRAND_BY_LOCALE: Record<AppLocale, LocaleBrandConfig> = {
  en: {
    locale: 'en',
    dir: 'ltr',
    htmlLang: 'en',
    primaryBrandName: 'RIJALUL FAJR',
    chapterLabel: 'RIJALUL FAJR AT DIU',
    subtitle: 'Men of Fajr',
    tagline: 'Rise Together. Pray Together. Grow Together.',
    fontClass: 'font-sans',
  },
  bn: {
    locale: 'bn',
    dir: 'ltr',
    htmlLang: 'bn',
    primaryBrandName: 'রিজালুল ফজর',
    chapterLabel: 'রিজালুল ফজর অ্যাট ডিআইইউ',
    subtitle: 'ফজরের বীর',
    tagline: 'একসাথে জাগি, একসাথে সালাত আদায় করি, একসাথে এগিয়ে যাই।',
    fontClass: 'font-bengali',
  },
  ar: {
    locale: 'ar',
    dir: 'rtl',
    htmlLang: 'ar',
    primaryBrandName: 'رجال الفجر',
    chapterLabel: 'رجال الفجر في DIU',
    subtitle: 'رجال الفجر',
    tagline: 'نستيقظ معًا، ونصلي معًا، ونرتقي معًا.',
    fontClass: 'font-arabic',
  },
};

export function getBrandConfig(locale: string): LocaleBrandConfig {
  if (locale === 'bn' || locale === 'ar' || locale === 'en') {
    return BRAND_BY_LOCALE[locale];
  }
  return BRAND_BY_LOCALE.en;
}
