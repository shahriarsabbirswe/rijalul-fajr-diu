import type { AppLocale } from '@/lib/i18n/brand';

export const DIU_LOCATION_CODES = [
  'YKSG-1',
  'YKSG-2',
  'YKSG-3',
  'DIU-CENTRAL-MOSQUE',
] as const;

export const RESIDENTIAL_HALL_CODES = ['YKSG-1', 'YKSG-2', 'YKSG-3'] as const;

export function isDiuLocationCode(code: string): boolean {
  return DIU_LOCATION_CODES.some((supportedCode) => supportedCode === code);
}

export function sortDiuLocations<T extends { code: string }>(locations: readonly T[]): T[] {
  const orderOf = (code: string) => {
    const index = DIU_LOCATION_CODES.findIndex((supportedCode) => supportedCode === code);
    return index === -1 ? DIU_LOCATION_CODES.length : index;
  };

  return [...locations].sort((left, right) => orderOf(left.code) - orderOf(right.code));
}

export function getDiuLocationLabel(code: string, locale: AppLocale): string {
  if (code === 'DIU-CENTRAL-MOSQUE') {
    if (locale === 'bn') return 'DIU কেন্দ্রীয় মসজিদ';
    if (locale === 'ar') return 'مسجد DIU المركزي';
    return 'DIU Central Mosque';
  }

  return code;
}
