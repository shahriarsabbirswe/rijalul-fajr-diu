import { getTranslations } from 'next-intl/server';
import type { AppLocale } from '@/lib/i18n/brand';

export default async function GuidelinesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as AppLocale, namespace: 'guidelines' });
  const rules = t.raw('rules') as string[];

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold text-forest">{t('heading')}</h1>
        <p className="text-sm sm:text-base text-forest/80">{t('subtitle')}</p>
      </div>

      <ol className="space-y-3">
        {rules.map((rule, idx) => (
          <li key={idx} className="rounded-2xl bg-white border border-parchment-border p-5 flex items-start gap-3 text-sm sm:text-base">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-forest text-gold text-xs font-bold">
              {idx + 1}
            </span>
            <span>{rule}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
