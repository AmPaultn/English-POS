'use client';

import { useState, useEffect, Suspense } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { useAuth, useUser } from '@/firebase';
import { useUserRole } from '@/hooks/use-user-role';
import { useBusinessSettings } from '@/lib/use-business-settings';
import { useToast } from '@/hooks/use-toast';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { Logo } from '@/components/logo';
import { useRouter, useSearchParams } from 'next/navigation';
import { signInWithEmailAndPassword, GoogleAuthProvider, signInWithPopup } from 'firebase/auth';

const formSchema = z.object({
  email: z.string().email({ message: 'Please enter a valid email.' }),
  password: z.string().min(1, { message: 'Password is required.' }),
});

const isSandboxMode = process.env.NEXT_PUBLIC_SANDBOX_MODE === 'true';

const SANDBOX_ACCOUNTS = [
  {
    label: 'Admin Demo',
    role: 'Center Owner / Admin',
    email: 'admin@englishsandbox.demo',
    password: 'SandboxAdmin2026!',
  },
  {
    label: 'Teacher Demo',
    role: 'Instructor Roster & Tasks',
    email: 'teacher@englishsandbox.demo',
    password: 'SandboxTeacher2026!',
  },
  {
    label: 'Student Demo',
    role: 'Learner Portal & Billing',
    email: 'student@englishsandbox.demo',
    password: 'SandboxStudent2026!',
  },
] as const;

function LoginFormContent() {
  const [isLoading, setIsLoading] = useState(false);
  const auth = useAuth();
  const { toast } = useToast();
  const { user } = useUser();
  const { isAdmin, isTeacher, isRoleLoading } = useUserRole();
  const { config: businessConfig } = useBusinessSettings();
  const router = useRouter();
  const searchParams = useSearchParams();

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  });

  useEffect(() => {
    if (user && !isRoleLoading) {
      const defaultDest = isAdmin ? '/dashboard' : isTeacher ? '/teacher' : '/portal';
      const redirectParam = searchParams.get('redirect');
      const isSafeRedirect = Boolean(
        redirectParam &&
          redirectParam.startsWith('/') &&
          !redirectParam.startsWith('//') &&
          !redirectParam.startsWith('/login') &&
          !redirectParam.startsWith('/signup')
      );

      if (isSafeRedirect && redirectParam) {
        const isPortalPage = redirectParam.startsWith('/portal');
        const isTeacherPage = redirectParam.startsWith('/teacher');
        const isPublicPage =
          redirectParam.startsWith('/forgot-password') ||
          redirectParam.startsWith('/staff') ||
          redirectParam === '/';

        if (isAdmin) {
          router.replace(redirectParam);
        } else if (isTeacher) {
          router.replace(
            isTeacherPage || isPortalPage || isPublicPage ? redirectParam : '/teacher'
          );
        } else {
          router.replace(isPortalPage || isPublicPage ? redirectParam : '/portal');
        }
      } else {
        router.replace(defaultDest);
      }
    }
  }, [user, isRoleLoading, isAdmin, isTeacher, router, searchParams]);

  async function onSubmit(values: z.infer<typeof formSchema>) {
    setIsLoading(true);
    if (!auth) {
      toast({
        variant: 'destructive',
        title: 'Login Failed',
        description: 'Authentication service not available.',
      });
      setIsLoading(false);
      return;
    }
    try {
      await signInWithEmailAndPassword(auth, values.email, values.password);
      toast({
        title: 'Login Successful',
        description: "You've been successfully logged in.",
      });
      // DO NOT redirect here. The useEffect will handle it.
    } catch (error: any) {
      console.error('Login Error:', error);
      toast({
        variant: 'destructive',
        title: 'Login Failed',
        description: error.message || 'An unknown error occurred.',
      });
    } finally {
      setIsLoading(false);
    }
  }

  const handleGoogleSignIn = async () => {
    if (!auth) return;
    setIsLoading(true);
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
      toast({ title: 'Success', description: 'Logged in with Google!' });
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Error', description: error.message });
    } finally {
      setIsLoading(false);
    }
  };

  const fillSandboxAccount = (email: string, password: string, label: string) => {
    form.setValue('email', email, { shouldValidate: true });
    form.setValue('password', password, { shouldValidate: true });
    toast({
      title: `${label} filled`,
      description: 'Click Sign In to explore this portal role.',
    });
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-muted/40 p-4 gap-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
            <div className="flex items-center gap-2 justify-center mb-4">
                <Logo />
                <h1 className="text-3xl font-semibold">{businessConfig.business.name}</h1>
            </div>
          <CardTitle className="text-2xl">Login to Your Account</CardTitle>
          <CardDescription>
            Sign in to your Admin, Teacher, or Student account.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Email</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="admin@yourdomain.com"
                        {...field}
                        type="email"
                        autoComplete="email"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <div className="flex items-center justify-between">
                      <FormLabel>Password</FormLabel>
                      <Link href="/forgot-password" className="text-sm font-medium text-primary hover:underline">
                        Forgot password?
                      </Link>
                    </div>
                    <FormControl>
                      <Input placeholder="********" {...field} type="password" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <Button type="submit" className="w-full" disabled={isLoading}>
                {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Sign In
              </Button>
            </form>
          </Form>
          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center"><span className="w-full border-t" /></div>
            <div className="relative flex justify-center text-xs uppercase"><span className="bg-white px-2 text-muted-foreground">Or continue with</span></div>
          </div>
          <Button variant="outline" type="button" disabled={isLoading} className="w-full h-12 font-bold" onClick={handleGoogleSignIn}>
            <svg className="mr-2 h-5 w-5" viewBox="0 0 24 24"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/></svg>
            Google
          </Button>
           <p className="mt-4 text-center text-sm text-muted-foreground">
              Don&apos;t have an account?{' '}
              <Link href="/signup" className="font-semibold text-primary hover:underline">
                Sign up
              </Link>
            </p>
        </CardContent>
      </Card>

      {isSandboxMode && (
        <Card className="w-full max-w-sm border-primary/25 bg-white/95 shadow-sm">
          <CardHeader className="pb-2.5 pt-4">
            <CardTitle className="text-sm font-semibold">Sandbox Demo Accounts</CardTitle>
            <CardDescription className="text-xs">
              Select a role to prefill credentials, then click Sign In.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-2 pb-4">
            {SANDBOX_ACCOUNTS.map((acct) => (
              <Button
                key={acct.label}
                type="button"
                variant="outline"
                size="sm"
                disabled={isLoading}
                onClick={() => fillSandboxAccount(acct.email, acct.password, acct.label)}
                className="justify-between h-auto py-2 px-3 text-left"
              >
                <div>
                  <div className="font-semibold text-xs text-slate-900">{acct.label}</div>
                  <div className="text-[11px] text-muted-foreground">{acct.role}</div>
                </div>
                <span className="text-[11px] font-medium text-primary">Use</span>
              </Button>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-muted/40">
          <Loader2 className="h-10 w-10 animate-spin text-primary" />
        </div>
      }
    >
      <LoginFormContent />
    </Suspense>
  );
}