'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useFirestore, useMemoFirebase } from '@/firebase';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { Logo } from '@/components/logo';
import { APP_CONFIG } from '@/lib/app-config';
import { Loader2, Delete, Check } from 'lucide-react';
import { Staff } from '@/lib/types';

export default function StaffPinPage() {
  const [pin, setPin] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const firestore = useFirestore();
  const { toast } = useToast();
  const router = useRouter();

  const handleNumberClick = (num: string) => {
    if (pin.length < 6) {
      setPin(prev => prev + num);
    }
  };

  const handleDelete = () => {
    setPin(prev => prev.slice(0, -1));
  };

  const handleVerify = async () => {
    if (pin.length < 4) {
      toast({ variant: 'destructive', title: 'Invalid PIN', description: 'PIN must be at least 4 digits.' });
      return;
    }

    if (!firestore) return;

    setIsVerifying(true);
    try {
      const q = query(collection(firestore, 'staff'), where('pinCode', '==', pin), where('isActive', '==', true));
      const querySnapshot = await getDocs(q);

      if (!querySnapshot.empty) {
        const staffData = querySnapshot.docs[0].data() as Staff;
        const staffId = querySnapshot.docs[0].id;
        toast({ title: 'Welcome', description: `Hello, ${staffData.name}!` });
        router.push(`/staff/${staffId}`);
      } else {
        toast({ variant: 'destructive', title: 'Access Denied', description: 'Incorrect PIN. Please try again.' });
        setPin('');
      }
    } catch (error: any) {
      console.error('Error verifying PIN:', error);
      toast({ variant: 'destructive', title: 'Error', description: 'An error occurred during verification.' });
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <Card className="w-full max-w-md shadow-2xl border-none">
        <CardHeader className="text-center pb-2">
          <div className="flex items-center gap-2 justify-center mb-4">
            <Logo />
            <h1 className="text-2xl font-bold text-slate-900">{APP_CONFIG.business.name}</h1>
          </div>
          <CardTitle className="text-xl">Staff Access</CardTitle>
          <CardDescription>Enter your personal PIN to clock in/out or view stats</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex justify-center gap-2">
            {[...Array(6)].map((_, i) => (
              <div
                key={i}
                className={`w-10 h-10 rounded-full border-2 flex items-center justify-center text-xl font-bold transition-all ${
                  pin.length > i ? 'bg-primary border-primary text-white scale-110' : 'border-slate-200 text-slate-300'
                }`}
              >
                {pin.length > i ? '•' : ''}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-3">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => (
              <Button
                key={num}
                variant="outline"
                className="h-16 text-2xl font-semibold hover:bg-primary hover:text-white transition-colors"
                onClick={() => handleNumberClick(num.toString())}
              >
                {num}
              </Button>
            ))}
            <Button
              variant="outline"
              className="h-16 text-slate-500"
              onClick={handleDelete}
            >
              <Delete className="w-6 h-6" />
            </Button>
            <Button
              variant="outline"
              className="h-16 text-2xl font-semibold hover:bg-primary hover:text-white transition-colors"
              onClick={() => handleNumberClick('0')}
            >
              0
            </Button>
            <Button
              className="h-16 bg-primary text-white shadow-lg"
              onClick={handleVerify}
              disabled={isVerifying || pin.length < 4}
            >
              {isVerifying ? <Loader2 className="animate-spin" /> : <Check className="w-6 h-6" />}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
