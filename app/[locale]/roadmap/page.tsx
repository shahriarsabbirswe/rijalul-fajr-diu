import { getTranslations } from 'next-intl/server';
import type { AppLocale } from '@/lib/i18n/brand';

interface StageItem {
  badge: string;
  title: string;
  desc: string;
}

export default async function RoadmapPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as AppLocale, namespace: 'roadmap' });
  const stages = t.raw('stages') as StageItem[];

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold text-forest">{t('heading')}</h1>
        <p className="text-sm sm:text-base text-forest/80">{t('subtitle')}</p>
      </div>

      <div className="space-y-4">
        {stages.map((st, idx) => (
          <div
            key={idx}
            className={`rounded-2xl p-6 space-y-2 border ${
              idx === 0
                ? 'bg-forest text-parchment border-gold'
                : 'bg-white text-forest border-parchment-border'
            }`}
          >
            <span
              className={`inline-block rounded-full px-3 py-0.5 text-xs font-bold ${
                idx === 0 ? 'bg-gold text-forest' : 'bg-parchment text-olive'
              }`}
            >
              {st.badge}
            </span>
            <h2 className="text-lg font-bold">{st.title}</h2>
            <p className={`text-sm ${idx === 0 ? 'text-parchment/85' : 'text-forest/80'}`}>
              {st.desc}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
