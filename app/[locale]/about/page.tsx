import { getTranslations } from 'next-intl/server';
import type { AppLocale } from '@/lib/i18n/brand';

interface JourneyStage {
  badge: string;
  title: string;
  desc: string;
}

export default async function AboutPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const typedLocale = locale as AppLocale;
  const [t, roadmap] = await Promise.all([
    getTranslations({ locale: typedLocale, namespace: 'about' }),
    getTranslations({ locale: typedLocale, namespace: 'roadmap' }),
  ]);
  const values = t.raw('values') as string[];
  const stages = roadmap.raw('stages') as JourneyStage[];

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

      <section className="rounded-2xl bg-white border border-parchment-border p-6 space-y-2">
        <h2 className="text-lg font-bold text-forest">{t('purposeTitle')}</h2>
        <p className="text-sm text-forest/80 leading-relaxed">{t('purposeBody')}</p>
      </section>

      <section className="rounded-2xl bg-white border border-parchment-border p-6 space-y-3">
        <h2 className="text-lg font-bold text-forest">{t('valuesTitle')}</h2>
        <ul className="space-y-2 text-sm text-forest/85 list-disc list-inside">
          {values.map((value, index) => (
            <li key={index}>{value}</li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl bg-white border border-parchment-border p-6 space-y-2">
        <h2 className="text-lg font-bold text-forest">{t('visionTitle')}</h2>
        <p className="text-sm text-forest/80 leading-relaxed">{t('visionBody')}</p>
      </section>

      <section className="space-y-4">
        <div className="space-y-2">
          <h2 className="text-lg font-bold text-forest">{t('journeyTitle')}</h2>
          <p className="text-sm sm:text-base text-forest/80 leading-relaxed">
            {roadmap('subtitle')}
          </p>
        </div>
        <div className="space-y-3">
          {stages.map((stage, index) => (
            <article
              key={stage.title}
              className={`rounded-2xl border p-5 space-y-2 ${
                index === 0
                  ? 'bg-forest text-parchment border-gold'
                  : 'bg-white text-forest border-parchment-border'
              }`}
            >
              <span
                className={`inline-block rounded-full px-3 py-0.5 text-xs font-bold ${
                  index === 0 ? 'bg-gold text-forest' : 'bg-parchment text-olive'
                }`}
              >
                {stage.badge}
              </span>
              <h3 className="font-bold">{stage.title}</h3>
              <p className={`text-sm leading-relaxed ${index === 0 ? 'text-parchment/85' : 'text-forest/80'}`}>
                {stage.desc}
              </p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
