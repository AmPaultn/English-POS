'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/firebase';
import { sendPasswordResetEmail } from 'firebase/auth';
import { useToast } from '@/hooks/use-toast';
import { Loader2, MailCheck } from 'lucide-react';
import Link from 'next/link';
import { Logo } from '@/components/logo';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSent, setIsSent] = useState(false);
  const auth = useAuth();
  const { toast } = useToast();

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!auth || !cleanEmail) return;
    
    setIsLoading(true);
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      setIsSent(true);
      toast({ 
        title: 'Reset Email Sent!', 
        description: 'Check your inbox for further instructions.' 
      });
    } catch (error: any) {
      console.error('Password reset error:', error);
      let message = 'Failed to send password reset email. Please try again.';
      if (error?.code === 'auth/user-not-found') {
        message = 'No account was found with that email address.';
      } else if (error?.code === 'auth/invalid-email') {
        message = 'Please enter a valid email address.';
      } else if (error?.code === 'auth/too-many-requests') {
        message = 'Too many requests. Please wait a few minutes and try again.';
      } else if (error?.code === 'auth/network-request-failed') {
        message = 'Network error. Please check your internet connection.';
      } else if (error?.message) {
        message = error.message;
      }
      toast({
        variant: 'destructive',
        title: 'Error',
        description: message,
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-sm shadow-xl border-0 rounded-2xl">
        <CardHeader className="text-center pt-8">
          <div className="flex items-center gap-2 justify-center mb-4">
            <Logo className="w-10 h-10 text-primary" />
          </div>
          <CardTitle className="text-2xl font-black">Reset Password</CardTitle>
          <CardDescription className="font-medium mt-2">
            {isSent 
              ? "We've sent you an email with a link to reset your password." 
              : "Enter your email and we'll send you a reset link."}
          </CardDescription>
        </CardHeader>
        
        <CardContent>
          {isSent ? (
            <div className="flex flex-col items-center gap-6 py-4">
              <div className="w-16 h-16 bg-green-100 text-green-600 rounded-full flex items-center justify-center">
                <MailCheck className="w-8 h-8" />
              </div>
              <p className="text-center text-sm text-slate-600">
                A password reset link has been sent to{' '}
                <span className="font-semibold text-slate-900">{email.trim()}</span>.
              </p>
              <div className="w-full space-y-2">
                <Button asChild className="w-full h-12 font-bold" variant="default">
                  <Link href="/login">Return to Login</Link>
                </Button>
                <Button 
                  type="button" 
                  variant="outline" 
                  className="w-full h-10 text-xs font-semibold text-slate-600"
                  onClick={() => setIsSent(false)}
                >
                  Didn&apos;t receive it? Try again
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleReset} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">Email Address</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="name@example.com"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-12 bg-slate-50"
                />
              </div>
              <Button type="submit" className="w-full h-12 font-bold shadow-md mt-2" disabled={isLoading || !email}>
                {isLoading ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : "Send Reset Link"}
              </Button>
            </form>
          )}
        </CardContent>
        
        {!isSent && (
          <CardFooter className="flex justify-center pb-8">
            <p className="text-sm text-slate-500 font-medium">
              Remember your password?{' '}
              <Link href="/login" className="text-primary font-black hover:underline tracking-wide">
                LOG IN
              </Link>
            </p>
          </CardFooter>
        )}
      </Card>
    </div>
  );
}