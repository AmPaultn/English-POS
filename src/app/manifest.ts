import type { MetadataRoute } from 'next';
import { APP_CONFIG } from '@/lib/app-config';

export default function manifest(): MetadataRoute.Manifest {
  const shortName = APP_CONFIG.business.name.split(' ')[0] || 'Portal';

  return {
    name: `${APP_CONFIG.business.name} — Student Portal`,
    short_name: `${shortName} Portal`,
    description: `${APP_CONFIG.business.tagline} View your classes, coaching schedule, attendance progress, and assignments.`,
    start_url: '/portal',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait-primary',
    background_color: '#0f172a',
    theme_color: '#0f172a',
    categories: ['business', 'productivity'],
    icons: [
      {
        src: '/icons/icon-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/icons/icon-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
