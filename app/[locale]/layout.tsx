import type { Metadata } from 'next';
import { Inter, Noto_Sans_Bengali, Amiri, Noto_Naskh_Arabic } from 'next/font/google';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { getBrandConfig, SUPPORTED_LOCALES, type AppLocale } from '@/lib/i18n/brand';
import { Navbar } from '@/components/navigation/Navbar';
import { Footer } from '@/components/navigation/Footer';
import '@/app/globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const notoBengali = Noto_Sans_Bengali({
  subsets: ['bengali'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-noto-bengali',
  display: 'swap',
});
const amiri = Amiri({
  subsets: ['arabic'],
  weight: ['400', '700'],
  variable: '--font-amiri',
  display: 'swap',
});
const notoNaskhArabic = Noto_Naskh_Arabic({
  subsets: ['arabic'],
  weight: ['400', '700'],
  variable: '--font-noto-naskh-arabic',
  display: 'swap',
});

export function generateStaticParams() {
  return SUPPORTED_LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const brand = getBrandConfig(locale);

  return {
    metadataBase: new URL(
      process.env.NEXT_PUBLIC_SITE_URL ?? 'https://rijalul-fajr-diu.vercel.app'
    ),
    title: {
      default: `${brand.primaryBrandName} — ${brand.chapterLabel}`,
      template: `%s | ${brand.primaryBrandName}`,
    },
    description: brand.tagline,
    openGraph: {
      title: `${brand.primaryBrandName} — ${brand.chapterLabel}`,
      description: brand.tagline,
      url: `/${locale}`,
      siteName: `${brand.primaryBrandName} — ${brand.chapterLabel}`,
      locale: locale === 'bn' ? 'bn_BD' : locale === 'ar' ? 'ar' : 'en_US',
      type: 'website',
    },
    alternates: {
      languages: {
        en: '/en',
        bn: '/bn',
        ar: '/ar',
      },
    },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  if (!SUPPORTED_LOCALES.includes(locale as AppLocale)) {
    notFound();
  }

  const typedLocale = locale as AppLocale;
  setRequestLocale(typedLocale);
  const brand = getBrandConfig(typedLocale);
  const messages = await getMessages({ locale: typedLocale });

  return (
    <html
      lang={typedLocale}
      dir={typedLocale === 'ar' ? 'rtl' : 'ltr'}
      className={`${inter.variable} ${notoBengali.variable} ${amiri.variable} ${notoNaskhArabic.variable}`}
      suppressHydrationWarning
    >
      <body className={`${brand.fontClass} min-h-screen flex flex-col bg-parchment text-forest antialiased leading-relaxed`}>
        <NextIntlClientProvider locale={typedLocale} messages={messages}>
          <Navbar locale={typedLocale} />
          <main className="flex-1">{children}</main>
          <Footer locale={typedLocale} />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
