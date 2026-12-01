import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { ExternalLink } from 'lucide-react';
import { BrandWordmark } from '@/components/branding/BrandWordmark';
import type { AppLocale } from '@/lib/i18n/brand';

export async function Footer({ locale }: { locale: AppLocale }) {
  const t = await getTranslations({ locale });

  return (
    <footer className="mt-16 bg-forest text-parchment border-t border-gold/25">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 space-y-8">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-8">
          <div className="max-w-md space-y-3">
            <BrandWordmark locale={locale} inverted />
            <p className="text-xs text-parchment/80 leading-relaxed">
              {t('footer.disclaimer')}
            </p>
            <div className="space-y-1 text-xs text-parchment/80">
              <p className="font-semibold text-gold">{t('contact.mosqueTitle')}</p>
              <p>{t('contact.mosqueBody')}</p>
              <Link href={`/${locale}/contact`} className="inline-block font-semibold text-gold hover:underline">
                {t('nav.contact')}
              </Link>
            </div>
          </div>

          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-8 gap-y-3 text-sm">
            <div className="space-y-2">
              <Link href={`/${locale}/about`} className="block hover:text-gold">{t('nav.about')}</Link>
              <Link href={`/${locale}/wake-up`} className="block hover:text-gold">{t('nav.wakeup')}</Link>
              <Link href={`/${locale}/dashboard`} className="block hover:text-gold">{t('nav.participantDashboard')}</Link>
            </div>
            <div className="space-y-2">
              <Link href={`/${locale}/guidelines`} className="block hover:text-gold">{t('nav.guidelines')}</Link>
              <Link href={`/${locale}/roadmap`} className="block hover:text-gold">{t('nav.roadmap')}</Link>
            </div>
          </nav>
        </div>

        <div className="pt-6 border-t border-gold/20 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-parchment/70">
          <p>© {new Date().getFullYear()} {t('hero.title')}. {t('footer.rights')}</p>
          <p className="text-gold">{t('hero.tagline')}</p>
        </div>

        <div className="border-t border-gold/20 pt-6 text-center space-y-3">
          <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-sm text-parchment/80">
            <a
              href={t('footer.portfolioUrl')}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-gold hover:underline underline-offset-4"
            >
              {t('footer.creditName')}
            </a>
            <span aria-hidden="true">·</span>
            <span>{t('footer.creditRole')}</span>
            <span aria-hidden="true">·</span>
            <span className="font-medium">{t('footer.creditOrganization')}</span>
          </div>
          <a
            href={t('footer.portfolioUrl')}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex max-w-full flex-wrap items-center justify-center gap-2 rounded-full border border-gold/30 px-3 py-1.5 text-xs text-gold transition-colors hover:bg-gold/10 hover:underline underline-offset-4"
          >
            <span>{t('footer.portfolioLabel')}</span>
            <span className="break-all text-parchment/75">
              {t('footer.portfolioUrl').replace(/^https?:\/\//, '').replace(/\/$/, '')}
            </span>
            <ExternalLink size={14} aria-hidden="true" />
          </a>
        </div>
      </div>
    </footer>
  );
}
