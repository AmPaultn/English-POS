'use client';

import { useEffect } from 'react';
import { useLandingSettings } from '@/lib/use-landing-settings';
import { useBusinessConfig } from '@/lib/use-business-config';

/**
 * DynamicHead - Client component that dynamically updates document head elements
 * (favicon, title, meta description, OG tags) based on Firestore landing page settings.
 * Place this inside any page that needs dynamic SEO/favicon from the CMS.
 */
export function DynamicHead() {
  const { content } = useLandingSettings();
  const { config } = useBusinessConfig();

  useEffect(() => {
    // --- Favicon ---
    if (content.faviconUrl) {
      let faviconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (!faviconLink) {
        faviconLink = document.createElement('link');
        faviconLink.rel = 'icon';
        document.head.appendChild(faviconLink);
      }
      faviconLink.href = content.faviconUrl;
      // Support SVG favicons
      faviconLink.type = content.faviconUrl.endsWith('.svg') || content.faviconUrl.includes('.svg?')
        ? 'image/svg+xml'
        : 'image/x-icon';
    }

    // --- Page Title ---
    const seoTitle = content.seoTitle || `${config.business.name} | Coworking Space`;
    if (seoTitle) {
      document.title = seoTitle;
    }

    // --- Meta Description ---
    const seoDescription = content.seoDescription || config.business.tagline;
    if (seoDescription) {
      let metaDesc = document.querySelector<HTMLMetaElement>('meta[name="description"]');
      if (!metaDesc) {
        metaDesc = document.createElement('meta');
        metaDesc.name = 'description';
        document.head.appendChild(metaDesc);
      }
      metaDesc.content = seoDescription;
    }

    // --- Open Graph Tags ---
    const ogTags: Record<string, string> = {
      'og:title': content.seoTitle || config.business.name,
      'og:description': content.seoDescription || config.business.tagline,
      'og:site_name': config.business.name,
      'og:type': 'website',
    };

    if (content.seoOgImage) {
      ogTags['og:image'] = content.seoOgImage;
    }

    if (config.business.websiteUrl) {
      ogTags['og:url'] = config.business.websiteUrl;
    }

    Object.entries(ogTags).forEach(([property, value]) => {
      if (!value) return;
      let meta = document.querySelector<HTMLMetaElement>(`meta[property="${property}"]`);
      if (!meta) {
        meta = document.createElement('meta');
        meta.setAttribute('property', property);
        document.head.appendChild(meta);
      }
      meta.content = value;
    });

  }, [content, config]);

  return null; // This component renders nothing visible
}
