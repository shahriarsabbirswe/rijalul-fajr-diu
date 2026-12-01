import { cookies } from 'next/headers';
import { Amiri, Inter, Noto_Naskh_Arabic, Noto_Sans_Bengali } from 'next/font/google';
import { getAdminLocale, getAdminMessages } from '@/lib/i18n/admin';
import { getBrandConfig } from '@/lib/i18n/brand';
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

export async function generateMetadata() {
  const locale = getAdminLocale((await cookies()).get('admin_locale')?.value);
  const messages = getAdminMessages(locale);
  return {
    title: messages.portalTitle,
    description: messages.login.description,
  };
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const locale = getAdminLocale((await cookies()).get('admin_locale')?.value);
  const brand = getBrandConfig(locale);

  return (
    <html
      lang={brand.htmlLang}
      dir={brand.dir}
      className={`${inter.variable} ${notoBengali.variable} ${amiri.variable} ${notoNaskhArabic.variable}`}
    >
      <body className={`${brand.fontClass} min-h-screen bg-parchment text-forest antialiased leading-relaxed`}>
        {children}
      </body>
    </html>
  )
}
