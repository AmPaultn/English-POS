'use client';

import { usePathname } from 'next/navigation';
import { MainSidebar } from '@/components/layout/main-sidebar';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { useUser } from '@/firebase';

export function MainLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, isUserLoading } = useUser();

  // Don't render sidebar on login/signup pages or if there's no user
  const noUIPages = ['/login', '/signup', '/cashbox'];
  if (noUIPages.includes(pathname) || !user) {
    return <>{children}</>;
  }

  if (isUserLoading) {
    // You can return a global loading spinner here
    return (
        <div className="flex h-screen w-screen items-center justify-center">
            {/* You could add a logo or spinner here */}
        </div>
    );
  }

  return (
    <SidebarProvider>
      <MainSidebar />
      <SidebarInset>
        <div className="p-4">
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
