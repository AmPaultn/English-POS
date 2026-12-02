'use client';

import Link from 'next/link';
import { useAuth, useUser } from '@/firebase';
import { useUserRole } from '@/hooks/use-user-role';
import { useBusinessSettings } from '@/lib/use-business-settings';
import { signOut } from 'firebase/auth';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Logo } from '@/components/logo';
import { BookOpen, GraduationCap, LayoutDashboard, LogOut } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

export function PortalLayout({ children }: { children: React.ReactNode }) {
  const auth = useAuth();
  const { user } = useUser();
  const { isAdmin, isTeacher } = useUserRole();
  const { config: businessConfig } = useBusinessSettings();
  const router = useRouter();
  const { toast } = useToast();

  const handleLogout = async () => {
    try {
      if (!auth) return;
      await signOut(auth);
      toast({ title: 'Logged Out', description: 'See you next class!' });
      router.push('/login');
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Logout Failed', description: error.message });
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-body">
      <header className="bg-white border-b sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Link href="/portal" className="flex items-center gap-2 shrink-0">
              <Logo />
              <span className="font-black text-lg tracking-wider uppercase text-slate-900 hidden sm:block truncate max-w-[240px]">
                {businessConfig.business.name}
              </span>
            </Link>
            <Badge
              variant="outline"
              className="bg-blue-50 text-blue-700 border-blue-200 gap-1 shrink-0"
            >
              <BookOpen className="h-3.5 w-3.5" />
              Student Portal
            </Badge>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {isTeacher && (
              <Button variant="outline" size="sm" asChild>
                <Link href="/teacher">
                  <GraduationCap className="mr-1.5 h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Teacher Portal</span>
                </Link>
              </Button>
            )}
            {isAdmin && (
              <Button variant="outline" size="sm" asChild>
                <Link href="/dashboard">
                  <LayoutDashboard className="mr-1.5 h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Admin Dashboard</span>
                </Link>
              </Button>
            )}

            <div className="flex items-center gap-2 border-l pl-3">
              <span className="text-sm font-semibold text-slate-700 hidden md:block">
                {user?.displayName || user?.email}
              </span>
              <Button
                variant="ghost"
                size="icon"
                onClick={handleLogout}
                className="text-slate-500 hover:text-red-600"
                title="Sign Out"
                aria-label="Sign Out"
              >
                <LogOut className="w-5 h-5" />
              </Button>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl mx-auto w-full p-4 sm:p-6 lg:p-8">{children}</main>
    </div>
  );
}
