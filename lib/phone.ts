const BD_MOBILE_PATTERN = /^01[3-9]\d{8}$/;

function toLatinDigits(value: string) {
  return value.replace(/[০-৯٠-٩۰-۹]/g, (digit) => {
    const code = digit.charCodeAt(0);
    if (code >= 0x09e6 && code <= 0x09ef) return String(code - 0x09e6);
    if (code >= 0x0660 && code <= 0x0669) return String(code - 0x0660);
    return String(code - 0x06f0);
  });
}

export function normalizeBdPhone(phone: string): string | null {
  const compact = toLatinDigits(phone).trim().replace(/[\s-]/g, '');
  const localNumber = compact.startsWith('+880')
    ? `0${compact.slice(4)}`
    : compact.startsWith('880')
      ? `0${compact.slice(3)}`
      : compact;

  return BD_MOBILE_PATTERN.test(localNumber) ? localNumber : null;
}

export function bdPhoneLookupValues(phone: string): string[] {
  const normalized = normalizeBdPhone(phone);
  if (!normalized) return [];

  return [
    normalized,
    `+880${normalized.slice(1)}`,
    `880${normalized.slice(1)}`,
  ];
}
