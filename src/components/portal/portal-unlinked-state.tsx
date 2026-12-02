'use client';

import { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth, useFirestore } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import {
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { signOut, User } from 'firebase/auth';
import { Loader2, LogOut, UserPlus } from 'lucide-react';
import { useRouter } from 'next/navigation';

export function UnlinkedMemberCard({ user }: { user: User }) {
  const firestore = useFirestore();
  const auth = useAuth();
  const { toast } = useToast();
  const router = useRouter();

  const [name, setName] = useState(user.displayName || '');
  const [phone, setPhone] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleLinkOrCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firestore) return;

    const normalizedEmail = (user.email || '').trim().toLowerCase();
    const cleanPhone = phone.trim();
    const cleanName = name.trim() || normalizedEmail.split('@')[0] || 'Member';

    setIsSubmitting(true);
    try {
      const membersRef = collection(firestore, 'members');
      let existingId: string | null = null;

      if (cleanPhone) {
        const phoneSnap = await getDocs(
          query(membersRef, where('phone', '==', cleanPhone))
        );
        if (!phoneSnap.empty) {
          existingId = phoneSnap.docs[0].id;
        }
      }

      if (!existingId && normalizedEmail) {
        const emailSnap = await getDocs(
          query(membersRef, where('email', '==', normalizedEmail))
        );
        if (!emailSnap.empty) {
          existingId = emailSnap.docs[0].id;
        }
      }

      if (existingId) {
        await updateDoc(doc(firestore, 'members', existingId), {
          authUid: user.uid,
          email: normalizedEmail,
          role: 'student',
          studentStatus: 'active',
          ...(cleanName ? { name: cleanName } : {}),
          ...(cleanPhone ? { phone: cleanPhone } : {}),
        });
        toast({
          title: 'Account Linked',
          description: 'Your existing student profile has been linked to your login.',
        });
      } else {
        await setDoc(doc(firestore, 'members', user.uid), {
          id: user.uid,
          authUid: user.uid,
          name: cleanName,
          email: normalizedEmail,
          phone: cleanPhone,
          role: 'student',
          studentStatus: 'active',
          loyaltyPoints: 0,
          createdAt: serverTimestamp(),
        });
        toast({
          title: 'Profile Created',
          description: 'Welcome! Your student portal profile is now ready.',
        });
      }
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Setup Failed',
        description: error.message || 'Could not link your member profile.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    if (!auth) return;
    await signOut(auth);
    router.push('/login');
  };

  return (
    <div className="max-w-md mx-auto py-8">
      <Card className="border-slate-200 shadow-lg">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-xl">
            <UserPlus className="h-5 w-5 text-primary" />
            Complete Your Student Profile
          </CardTitle>
          <CardDescription>
            We couldn&apos;t find a student profile matching <strong>{user.email}</strong>. Enter your phone number to link an existing enrollment or create your student profile.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleLinkOrCreate} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="portal-link-name">Full Name</Label>
              <Input
                id="portal-link-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your full name"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="portal-link-phone">Phone Number</Label>
              <Input
                id="portal-link-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g. +216 55 000 000"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Signed-In Email</Label>
              <Input value={user.email || ''} disabled className="bg-muted" />
            </div>
            <div className="flex flex-col gap-2 pt-2">
              <Button type="submit" disabled={isSubmitting} className="w-full font-bold">
                {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Link / Create Profile
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={handleSignOut}
                className="w-full text-muted-foreground"
              >
                <LogOut className="mr-2 h-4 w-4" />
                Sign Out &amp; Switch Account
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
