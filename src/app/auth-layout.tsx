'use client';

import { usePathname } from 'next/navigation';
import { AuthGuard } from '@/firebase/auth-guard';
import { MainLayout } from '@/components/layout/main-layout';
import { PortalLayout } from '@/components/layout/portal-layout';
import { TeacherLayout } from '@/components/layout/teacher-layout';

const unprotectedRoutes = ['/login', '/signup', '/forgot-password', '/', '/staff'];

export function AuthLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  // Check if the current route is public
  const isUnprotected =
    unprotectedRoutes.includes(pathname) ||
    pathname.startsWith('/forgot-password') ||
    pathname.startsWith('/staff');

  // Check role-specific workspaces
  const isPortal = pathname.startsWith('/portal');
  const isTeacher = pathname.startsWith('/teacher');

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

  if (isTeacher) {
    return (
      <AuthGuard>
        <TeacherLayout>{children}</TeacherLayout>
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