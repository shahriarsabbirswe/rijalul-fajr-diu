'use client';

import { useState } from 'react';
import type { AppLocale } from '@/lib/i18n/brand';

export interface HadithSectionLabels {
  title: string;
  excerptLabel: string;
  coreMeaning: string;
  reference: string;
  expand: string;
  collapse: string;
  fullArabic: string;
  fullTranslation: string;
  narrator: string;
  sourceLink: string;
}

export function HadithSection({
  locale,
  labels,
}: {
  locale: AppLocale;
  labels: HadithSectionLabels;
}) {
  const [expanded, setExpanded] = useState(false);
  const isArabic = locale === 'ar';

  return (
    <section className="rounded-2xl border border-gold/40 bg-forest p-6 sm:p-8 text-parchment shadow-sm">
      <h2 className="text-center text-lg font-bold text-gold">{labels.title}</h2>
      <p
        className={`mt-5 text-center text-xs font-semibold text-parchment/70 ${
          isArabic ? 'font-arabic' : 'uppercase tracking-wide'
        }`}
      >
        {labels.excerptLabel}
      </p>
      <p
        lang={locale}
        dir={isArabic ? 'rtl' : 'auto'}
        className={`mx-auto mt-2 max-w-4xl text-center text-2xl font-bold leading-relaxed sm:text-3xl ${
          isArabic ? 'leading-[2.1]' : 'leading-relaxed'
        } ${
          locale === 'bn' ? 'font-bengali' : isArabic ? 'font-arabic' : ''
        }`}
      >
        {labels.coreMeaning}
      </p>
      <p className="mt-3 text-center text-sm text-parchment/65">{labels.reference}</p>

      <div className="mt-4 flex justify-center">
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls="hadith-full-details"
          onClick={() => setExpanded((current) => !current)}
          className="rounded-lg border border-gold/40 px-4 py-2 text-sm font-semibold text-gold transition-colors hover:bg-forest-light focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
        >
          {expanded ? labels.collapse : labels.expand}
        </button>
      </div>

      <div
        id="hadith-full-details"
        aria-hidden={!expanded}
        inert={!expanded}
        className={`grid transition-[grid-template-rows,opacity] duration-500 ease-in-out ${
          expanded ? 'mt-5 grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="overflow-hidden">
          <div className="space-y-4 border-t border-gold/25 pt-5">
            <p
              lang="ar"
              dir="rtl"
              className="text-right text-2xl leading-loose sm:text-3xl sm:leading-[2.1] font-arabic"
            >
              {labels.fullArabic}
            </p>
            {!isArabic && (
              <p
                lang={locale}
                dir="auto"
                className={`text-start text-sm leading-relaxed text-parchment/90 sm:text-base ${
                  locale === 'bn' ? 'font-bengali' : ''
                }`}
              >
                {labels.fullTranslation}
              </p>
            )}
            <p
              lang={locale}
              dir={isArabic ? 'rtl' : 'auto'}
              className={`text-start text-xs text-parchment/65 ${
                locale === 'bn' ? 'font-bengali' : isArabic ? 'font-arabic' : ''
              }`}
            >
              {labels.narrator}
            </p>
            <a
              href="https://sunnah.com/muslim:657b"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block text-xs text-gold underline underline-offset-2"
            >
              {labels.sourceLink}
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
