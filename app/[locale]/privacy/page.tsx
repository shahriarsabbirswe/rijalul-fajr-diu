import { getTranslations } from 'next-intl/server';
import type { AppLocale } from '@/lib/i18n/brand';

interface PrivacySection {
  title: string;
  body: string;
}

export default async function PrivacyPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as AppLocale, namespace: 'privacy' });
  const sections = t.raw('sections') as PrivacySection[];

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <h1 className="text-3xl font-bold text-forest">{t('heading')}</h1>
      <div className="space-y-4">
        {sections.map((sec, idx) => (
          <section key={idx} className="rounded-2xl bg-white border border-parchment-border p-6 space-y-2">
            <h2 className="text-lg font-bold text-forest">{sec.title}</h2>
            <p className="text-sm text-forest/80 leading-relaxed">{sec.body}</p>
          </section>
        ))}
      </div>
    </div>
  );
}
