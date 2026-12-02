'use client';

import Link from 'next/link';
import { useAuth, useUser } from '@/firebase';
import { signOut } from 'firebase/auth';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Logo } from '@/components/logo';
import { APP_CONFIG } from '@/lib/app-config';
import { LogOut, Rocket, User as UserIcon } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

export function PortalLayout({ children }: { children: React.ReactNode }) {
  const auth = useAuth();
  const { user } = useUser();
  const router = useRouter();
  const { toast } = useToast();

  const handleLogout = async () => {
    try {
      if (!auth) return;
      await signOut(auth);
      toast({ title: 'Logged Out', description: 'See you next time!' });
      router.push('/login');
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Logout Failed', description: error.message });
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-body">
      <header className="bg-white border-b sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link href="/portal" className="flex items-center gap-2">
            <Logo />
            <span className="font-black text-xl tracking-widest uppercase text-slate-900 ml-2 hidden sm:block">{APP_CONFIG.business.name}</span>
          </Link>
          
          <div className="flex items-center gap-4">
            
            <div className="flex items-center gap-3 border-l pl-4">
              <span className="text-sm font-bold text-slate-600 hidden sm:block">{user?.displayName || user?.email}</span>
              <Button variant="ghost" size="icon" onClick={handleLogout} className="text-slate-500 hover:text-red-600">
                <LogOut className="w-5 h-5" />
              </Button>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl mx-auto w-full p-4 sm:p-6 lg:p-8">
        {children}
      </main>
    </div>
  );
}