import { getTranslations } from 'next-intl/server';
import { FeedbackForm } from '@/components/forms/FeedbackForm';
import type { AppLocale } from '@/lib/i18n/brand';

export default async function ContactPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as AppLocale, namespace: 'contact' });

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold text-forest">{t('heading')}</h1>
        <p className="text-sm sm:text-base text-forest/80">{t('subtitle')}</p>
      </div>

      <div className="rounded-2xl bg-forest text-parchment p-6 space-y-2">
        <h2 className="text-lg font-bold text-gold">{t('mosqueTitle')}</h2>
        <p className="text-sm text-parchment/85">{t('mosqueBody')}</p>
      </div>

      <FeedbackForm />
    </div>
  );
}
