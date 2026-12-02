import type { Metadata, Viewport } from 'next';
import './globals.css';
import { cn } from '@/lib/utils';
import { Toaster } from '@/components/ui/toaster';
import { FirebaseClientProvider } from '@/firebase/client-provider';
import { AuthLayout } from './auth-layout'; 
import { firebaseConfig } from '@/firebase/config'; 

import { APP_CONFIG } from '@/lib/app-config';

export const viewport: Viewport = {
  themeColor: '#FAF8F5',
};

// HIGHLY OPTIMIZED SEO METADATA
export const metadata: Metadata = {
  title: `${APP_CONFIG.business.name} | English Center Management & POS`,
  description: `${APP_CONFIG.business.tagline} Courses, 1-on-1 coaching, attendance tracking, and tuition billing.`,
  keywords: 'english center management, language school pos, coaching, attendance tracking, student portal',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: `${APP_CONFIG.business.name} Portal`,
  },
  icons: {
    icon: '/icons/icon-192x192.png',
    apple: '/icons/apple-touch-icon.png',
  },
  openGraph: {
    title: APP_CONFIG.business.name,
    description: APP_CONFIG.business.tagline,
    type: 'website',
    locale: 'en_US',
    url: APP_CONFIG.business.websiteUrl,
    siteName: APP_CONFIG.business.name
  }
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode; }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400..700;1,9..144,400..600&family=Plus+Jakarta+Sans:ital,wght@0,400;0,500;0,600;0,700;1,400&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className={cn('font-body antialiased bg-[#FAF8F5] text-slate-900')}>
        <FirebaseClientProvider firebaseConfig={firebaseConfig}>
          <AuthLayout>{children}</AuthLayout>
          <Toaster />
        </FirebaseClientProvider>
      </body>
    </html>
  );
}