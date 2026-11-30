export const SUPPORTED_LOCALES = ['en', 'bn', 'ar'] as const;
export type AppLocale = (typeof SUPPORTED_LOCALES)[number];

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
    chapterLabel: 'DIU CHAPTER',
    subtitle: 'Men of Fajr',
    tagline: 'Rise Together. Pray Together. Grow Together.',
    fontClass: 'font-sans',
  },
  bn: {
    locale: 'bn',
    dir: 'ltr',
    htmlLang: 'bn',
    primaryBrandName: 'রিজালুল ফজর',
    chapterLabel: 'ডিআইইউ চ্যাপ্টার',
    subtitle: 'ফজরের সাথী, ভ্রাতৃত্ব ও আত্মগঠনের যাত্রা',
    tagline: 'একসাথে জাগরণ। একসাথে সালাত। একসাথে আত্মগঠন।',
    fontClass: 'font-bengali',
  },
  ar: {
    locale: 'ar',
    dir: 'rtl',
    htmlLang: 'ar',
    primaryBrandName: 'رجال الفجر',
    chapterLabel: 'فرع جامعة دافوديل الدولية',
    subtitle: 'مبادرة طلابية تطوعية لصلاة الفجر والأخوّة',
    tagline: 'معًا للفجر، معًا للأخوّة، معًا للنمو.',
    fontClass: 'font-arabic',
  },
};

export function getBrandConfig(locale: string): LocaleBrandConfig {
  if (locale === 'bn' || locale === 'ar' || locale === 'en') {
    return BRAND_BY_LOCALE[locale];
  }
  return BRAND_BY_LOCALE.en;
}
