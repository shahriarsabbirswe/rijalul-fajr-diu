'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import type { AppLocale } from '@/lib/i18n/brand';

export default function NotFound() {
  const locale = useLocale() as AppLocale;
  const t = useTranslations('notFound');

  return (
    <section className="mx-auto flex min-h-[50vh] max-w-3xl flex-col items-center justify-center gap-4 px-4 py-16 text-center">
      <p className="text-sm font-bold uppercase tracking-widest text-olive">404</p>
      <h1 className="text-3xl font-bold text-forest">{t('title')}</h1>
      <p className="text-sm text-forest/75">{t('body')}</p>
      <Link
        href={`/${locale}`}
        prefetch={true}
        className="rounded-xl bg-forest px-5 py-3 text-sm font-bold text-gold transition-transform duration-100 active:scale-95"
      >
        {t('home')}
      </Link>
    </section>
  );
}
