'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Menu, X } from 'lucide-react';
import { BrandWordmark } from '@/components/branding/BrandWordmark';
import { LocaleSwitcher } from '@/components/navigation/LocaleSwitcher';
import type { AppLocale } from '@/lib/i18n/brand';

export function Navbar({ locale }: { locale: AppLocale }) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [optimisticHref, setOptimisticHref] = useState<string | null>(null);

  useEffect(() => {
    setOptimisticHref(null);
    setOpen(false);
  }, [pathname]);

  const links = [
    { href: `/${locale}`, label: t('home') },
    { href: `/${locale}/about`, label: t('about') },
    { href: `/${locale}/activities`, label: t('activities') },
    { href: `/${locale}/events`, label: t('events') },
    { href: `/${locale}/join`, label: t('join') },
    { href: `/${locale}/dashboard`, label: t('participantDashboard') },
    { href: `/${locale}/contact`, label: t('contact') },
  ];

  return (
    <header className="sticky top-0 z-40 bg-forest text-parchment border-b border-gold/25">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between gap-3">
          <BrandWordmark locale={locale} inverted />

          <nav aria-label="Primary" className="hidden xl:flex items-center gap-1 text-sm whitespace-nowrap">
            {links.map((item) => {
              const active = optimisticHref === item.href || (!optimisticHref && pathname === item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={true}
                  onClick={() => setOptimisticHref(item.href)}
                  aria-current={active ? 'page' : undefined}
                  className={`px-2.5 py-1.5 rounded-lg transition-transform duration-100 active:scale-95 whitespace-nowrap ${
                    active
                      ? 'bg-gold text-forest font-semibold'
                      : 'text-parchment/90 hover:bg-forest-light hover:text-parchment'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 whitespace-nowrap">
            <LocaleSwitcher currentLocale={locale} />
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              aria-label="Toggle Menu"
              className="xl:hidden rounded-lg border border-gold/30 p-2 text-parchment hover:bg-forest-light transition-transform duration-100 active:scale-95"
            >
              {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </div>

      {open && (
        <div className="xl:hidden border-t border-gold/20 bg-forest px-4 py-4 space-y-2">
          <nav className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-sm">
            {links.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                onClick={() => {
                  setOptimisticHref(item.href);
                  setOpen(false);
                }}
                aria-current={
                  optimisticHref === item.href || (!optimisticHref && pathname === item.href)
                    ? 'page'
                    : undefined
                }
                className={`px-3 py-2 rounded-lg transition-transform duration-100 active:scale-95 ${
                  optimisticHref === item.href || (!optimisticHref && pathname === item.href)
                    ? 'bg-gold text-forest font-semibold'
                    : 'text-parchment/90 hover:bg-forest-light'
                }`}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      )}
    </header>
  );
}
