import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { AppLocale } from '@/lib/i18n/brand';

export default async function WakeUpPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as AppLocale, namespace: 'wakeup' });
  const rules = t.raw('roomPolicyRules') as string[];

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold text-forest">{t('heading')}</h1>
        <p className="text-sm sm:text-base text-forest/80">{t('subtitle')}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="rounded-2xl bg-white border border-parchment-border p-6 space-y-2">
          <h2 className="font-bold text-lg text-forest">{t('callerTitle')}</h2>
          <p className="text-sm text-forest/80">{t('callerDesc')}</p>
        </div>
        <div className="rounded-2xl bg-white border border-parchment-border p-6 space-y-2">
          <h2 className="font-bold text-lg text-forest">{t('seekerTitle')}</h2>
          <p className="text-sm text-forest/80">{t('seekerDesc')}</p>
        </div>
        <div className="rounded-2xl bg-white border border-parchment-border p-6 space-y-2">
          <h2 className="font-bold text-lg text-forest">{t('bothTitle')}</h2>
          <p className="text-sm text-forest/80">{t('bothDesc')}</p>
        </div>
      </div>

      <section className="rounded-2xl border border-parchment-border bg-white p-6 space-y-3">
        <h2 className="text-lg font-bold text-forest">{t('flowTitle')}</h2>
        <p className="text-sm text-forest/80">{t('flowBody')}</p>
        <Link
          href={`/${locale}/contact`}
          prefetch={true}
          className="inline-flex rounded-lg bg-forest px-4 py-2 text-sm font-bold text-gold transition-transform duration-100 active:scale-95"
        >
          {t('contactLink')}
        </Link>
      </section>

      <div className="rounded-2xl bg-forest text-parchment p-6 sm:p-8 space-y-4 border border-gold/30">
        <h2 className="text-xl font-bold text-gold">{t('roomPolicyTitle')}</h2>
        <ul className="space-y-2 text-sm text-parchment/90 list-disc list-inside">
          {rules.map((r, i) => (
            <li key={i}>{r}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
