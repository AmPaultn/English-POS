'use client';

import { useUser } from '@/firebase';
import { useUserRole } from '@/hooks/use-user-role';
import { useRouter, usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const { user, isUserLoading } = useUser();
  const { isAdmin, isTeacher, isRoleLoading } = useUserRole();
  const router = useRouter();
  const pathname = usePathname();
  const [isChecking, setIsChecking] = useState(true);

  useEffect(() => {
    if (isUserLoading || isRoleLoading) {
      setIsChecking(true);
      return;
    }

    const isAuthPage = pathname === '/login' || pathname === '/signup';
    const isPublicPage =
      isAuthPage ||
      pathname.startsWith('/forgot-password') ||
      pathname.startsWith('/staff') ||
      pathname === '/';
    const isPortalPage = pathname.startsWith('/portal');
    const isTeacherPage = pathname.startsWith('/teacher');

    // 1. Require authentication on protected routes
    if (!user && !isPublicPage) {
      const redirectQuery =
        pathname && pathname !== '/' && !pathname.startsWith('/login')
          ? `?redirect=${encodeURIComponent(pathname)}`
          : '';
      router.replace(`/login${redirectQuery}`);
      return;
    }

    if (user) {
      const defaultRoute = isAdmin ? '/dashboard' : isTeacher ? '/teacher' : '/portal';

      // 2. Push authenticated users away from auth pages to their workspace
      if (isAuthPage) {
        router.replace(defaultRoute);
        return;
      }

      // 3. Teacher route gating: only admins and matched teachers may view /teacher
      if (isTeacherPage && !isAdmin && !isTeacher) {
        router.replace('/portal');
        return;
      }

      // 4. Admin route protection: non-admins stay inside public, portal, or teacher pages
      if (!isAdmin && !isPublicPage && !isPortalPage && !isTeacherPage) {
        router.replace(isTeacher ? '/teacher' : '/portal');
        return;
      }
    }

    setIsChecking(false);
  }, [user, isUserLoading, isRoleLoading, isAdmin, isTeacher, router, pathname]);

  if (isUserLoading || isRoleLoading || isChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
      </div>
    );
  }

  return <>{children}</>;
}
