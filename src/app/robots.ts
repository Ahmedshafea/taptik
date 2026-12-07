import type { MetadataRoute } from 'next';

/** Public menus can be indexed; dashboards, cards and order pages can't. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: ['/m/', '/join/'],
      disallow: ['/api/', '/card/', '/invite/', '/reset-password/', '/receipt/', '/m/*/order/', '/dashboard', '/admin', '/login'],
    },
  };
}
