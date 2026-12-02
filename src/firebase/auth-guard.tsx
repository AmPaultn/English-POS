'use client';

import { useUser } from '@/firebase';
import { useRouter, usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const { user, isUserLoading } = useUser();
  const router = useRouter();
  const pathname = usePathname();
  const [isChecking, setIsChecking] = useState(true);

  useEffect(() => {
    if (isUserLoading) return;

    const isAuthPage = pathname === '/login' || pathname === '/signup';
    const isPublicPage = isAuthPage || pathname.startsWith('/forgot-password') || pathname.startsWith('/book') || pathname.startsWith('/display') || pathname.startsWith('/portal/wifi') || pathname.startsWith('/staff') || pathname === '/';
    const isPortalPage = pathname.startsWith('/portal');

    // 1. Kick out unauthenticated users from protected routes
    if (!user && !isPublicPage) {
      const redirectQuery = pathname && pathname !== '/' && !pathname.startsWith('/login')
        ? `?redirect=${encodeURIComponent(pathname)}`
        : '';
      router.replace(`/login${redirectQuery}`);
      return;
    }

    if (user) {
      // 2. Prevent the race condition: Push newly logged-in users to the Portal by default
      if (isAuthPage) {
        router.replace('/portal');
        return;
      }

      // 3. SECURITY: Admin Route Protection
      // Checks if the user's email is in your authorized admins list from the .env file
      const adminEmailsString = process.env.NEXT_PUBLIC_ADMIN_EMAILS || '';
      const adminEmails = adminEmailsString.split(',').map(e => e.trim().toLowerCase());
      const isAdmin = adminEmails.includes(user.email?.toLowerCase() || '');

      // If a regular member tries to access /dashboard, /memberships, /invoicing, etc.
      if (!isAdmin && !isPublicPage && !isPortalPage) {
        router.replace('/portal');
        return;
      }
    }

    // Passed all security checks!
    setIsChecking(false);
  }, [user, isUserLoading, router, pathname]);

  // Show a loading spinner while checking permissions to prevent UI flickering
  if (isUserLoading || isChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
      </div>
    );
  }

  return <>{children}</>;
}