import type { MetadataRoute } from 'next';
import { SUPPORTED_LOCALES } from '@/lib/i18n/brand';

export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://rijalul-fajr-diu.vercel.app';
  const paths = ['', '/about', '/activities', '/wake-up', '/guidelines', '/roadmap', '/events', '/join', '/contact', '/privacy'];

  return SUPPORTED_LOCALES.flatMap((locale) =>
    paths.map((p) => ({
      url: `${siteUrl}/${locale}${p}`,
      lastModified: new Date(),
    }))
  );
}
