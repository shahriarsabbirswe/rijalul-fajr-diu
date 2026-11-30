import { getTranslations } from 'next-intl/server';
import type { AppLocale } from '@/lib/i18n/brand';

export default async function AboutPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as AppLocale, namespace: 'about' });
  const values = t.raw('values') as string[];

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="space-y-3">
        <h1 className="text-3xl font-bold text-forest">{t('heading')}</h1>
        <p className="text-sm sm:text-base text-forest/80 leading-relaxed">
          {t('linguisticNote')}
        </p>
      </div>

      <div className="rounded-2xl bg-forest text-parchment p-6 space-y-2 border border-gold/30">
        <h2 className="text-base font-bold text-gold">{t('nonPoliticalTitle')}</h2>
        <p className="text-sm text-parchment/85 leading-relaxed">{t('nonPoliticalBody')}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-white border border-parchment-border p-6 space-y-2">
          <h2 className="text-lg font-bold text-forest">{t('visionTitle')}</h2>
          <p className="text-sm text-forest/80 leading-relaxed">{t('visionBody')}</p>
        </div>
        <div className="rounded-2xl bg-white border border-parchment-border p-6 space-y-2">
          <h2 className="text-lg font-bold text-forest">{t('missionTitle')}</h2>
          <p className="text-sm text-forest/80 leading-relaxed">{t('missionBody')}</p>
        </div>
      </div>

      <div className="rounded-2xl bg-white border border-parchment-border p-6 space-y-3">
        <h2 className="text-lg font-bold text-forest">{t('valuesTitle')}</h2>
        <ul className="space-y-2 text-sm text-forest/85 list-disc list-inside">
          {values.map((v, i) => (
            <li key={i}>{v}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
