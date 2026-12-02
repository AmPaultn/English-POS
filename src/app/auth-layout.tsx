'use client';

import { usePathname } from 'next/navigation';
import { AuthGuard } from '@/firebase/auth-guard';
import { MainLayout } from '@/components/layout/main-layout';
import { PortalLayout } from '@/components/layout/portal-layout';

const unprotectedRoutes = ['/login', '/signup', '/forgot-password', '/book', '/display', '/', '/staff'];

export function AuthLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  // Check if the current route is public (including Guest Wi-Fi captive portal)
  const isUnprotected =
    unprotectedRoutes.includes(pathname) ||
    pathname.startsWith('/book') ||
    pathname.startsWith('/display') ||
    pathname.startsWith('/forgot-password') ||
    pathname.startsWith('/staff') ||
    pathname.startsWith('/portal/wifi');
  
  // Check if the current route is the client portal
  const isPortal = pathname.startsWith('/portal');

  if (isUnprotected) {
    return <>{children}</>;
  }

  if (isPortal) {
    return (
      <AuthGuard>
        <PortalLayout>{children}</PortalLayout>
      </AuthGuard>
    );
  }

  // Everything else defaults to the Admin Layout
  return (
    <AuthGuard>
      <MainLayout>{children}</MainLayout>
    </AuthGuard>
  );
}