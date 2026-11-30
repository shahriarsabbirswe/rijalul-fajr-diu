import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://rijalul-fajr-diu.vercel.app';
  return {
    rules: {
      userAgent: '*',
      allow: ['/', '/en', '/bn', '/ar'],
      disallow: ['/admin', '/api'],
    },
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
