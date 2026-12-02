'use client';

import { useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth, useFirestore } from '@/firebase';
import { doc, setDoc, addDoc, collection, serverTimestamp, getDoc, query, where, getDocs, updateDoc } from 'firebase/firestore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { Logo } from '@/components/logo';
import { useBusinessSettings } from '@/lib/use-business-settings';
import { createUserWithEmailAndPassword, updateProfile, GoogleAuthProvider, signInWithPopup } from 'firebase/auth';

async function tryLinkTeacherAccount(
    firestore: ReturnType<typeof useFirestore>,
    uid: string,
    email: string,
    phone?: string
): Promise<boolean> {
    if (!firestore) return false;
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) return false;

    const staffSnap = await getDocs(
        query(collection(firestore, 'staff'), where('email', '==', normalizedEmail))
    );
    const teacherDoc = staffSnap.docs.find((snap) => {
        const data = snap.data();
        return data.role === 'teacher' && data.isActive !== false;
    });

    if (!teacherDoc) return false;

    await updateDoc(doc(firestore, 'staff', teacherDoc.id), {
        authUid: uid,
        ...(phone?.trim() ? { phone: phone.trim() } : {}),
    });
    return true;
}

function SignupFormInner() {
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [phone, setPhone] = useState('');
    const [password, setPassword] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    
    const router = useRouter();
    const searchParams = useSearchParams();
    const productId = searchParams.get('productId') || searchParams.get('product');
    const isTeacherInvite = searchParams.get('role') === 'teacher';
    
    const auth = useAuth();
    const firestore = useFirestore();
    const { toast } = useToast();
    const { config: businessConfig } = useBusinessSettings();

    // EMAIL & PASSWORD SIGN UP
    const handleSignup = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!auth || !firestore) return;
        
        setIsLoading(true);
        try {
            const userCred = await createUserWithEmailAndPassword(auth, email, password);
            await updateProfile(userCred.user, { displayName: name });

            // Check Teacher Invite / Pre-registered Teacher Email first
            const isLinkedTeacher = await tryLinkTeacherAccount(firestore, userCred.user.uid, email, phone);
            if (isLinkedTeacher) {
                toast({
                    title: 'Teacher Account Activated!',
                    description: `Welcome to ${businessConfig.business.name} Teacher Portal.`,
                });
                router.push('/teacher');
                return;
            }
            
            // SMART LINKING
            const membersRef = collection(firestore, 'members');
            const emailQuery = query(membersRef, where('email', '==', email.toLowerCase()));
            const emailSnap = await getDocs(emailQuery);
            const phoneQuery = query(membersRef, where('phone', '==', phone));
            const phoneSnap = await getDocs(phoneQuery);

            let existingMemberId = null;
            if (!emailSnap.empty) {
                existingMemberId = emailSnap.docs[0].id;
            } else if (!phoneSnap.empty) {
                existingMemberId = phoneSnap.docs[0].id;
            }

            if (existingMemberId) {
                await updateDoc(doc(firestore, 'members', existingMemberId), {
                    authUid: userCred.user.uid,
                    name: name,
                    email: email.toLowerCase(),
                    phone: phone
                });
            } else {
                await setDoc(doc(firestore, 'members', userCred.user.uid), {
                    id: userCred.user.uid,
                    authUid: userCred.user.uid,
                    name,
                    email: email.toLowerCase(),
                    phone,
                    role: 'student',
                    studentStatus: 'active',
                    loyaltyPoints: 0,
                    createdAt: serverTimestamp()
                });
            }

            // ENROLLMENT INTEREST / FEE RESERVATION
            if (productId) {
                const productRef = doc(firestore, 'saleableItems', productId);
                const productSnap = await getDoc(productRef);
                
                if (productSnap.exists()) {
                    const productData = productSnap.data();
                    const targetId = existingMemberId || userCred.user.uid;
                    
                    await addDoc(collection(firestore, 'sales'), {
                        memberId: targetId,
                        memberName: name,
                        phone: phone,
                        amount: productData.price,
                        description: `Enrollment Request: ${productData.name}`,
                        paymentMethod: 'Pending',
                        status: 'pending',
                        timestamp: serverTimestamp(),
                        cart: [{ productId, name: productData.name, quantity: 1, price: productData.price }]
                    });
                    toast({ title: "Account & Enrollment Requested!", description: "Please complete tuition payment at the center desk." });
                }
            } else if (isTeacherInvite) {
                toast({
                    title: 'Signed In as Student',
                    description: 'No active teacher profile matched this email. Ask your admin to verify your teacher email.',
                });
            } else {
                toast({ title: existingMemberId ? "Account Linked!" : "Account Created", description: `Welcome to ${businessConfig.business.name}!` });
            }

            router.push('/portal');
        } catch (error: any) {
            toast({ variant: "destructive", title: "Error", description: error.message });
        } finally {
            setIsLoading(false);
        }
    };

    // GOOGLE SIGN UP
    const handleGoogleSignUp = async () => {
        if (!auth || !firestore) return;
        setIsLoading(true);
        const provider = new GoogleAuthProvider();
        
        try {
            const userCred = await signInWithPopup(auth, provider);
            const userEmail = userCred.user.email?.toLowerCase() || '';
            const userName = userCred.user.displayName || 'Student';

            const isLinkedTeacher = await tryLinkTeacherAccount(firestore, userCred.user.uid, userEmail);
            if (isLinkedTeacher) {
                toast({
                    title: 'Teacher Account Activated!',
                    description: `Welcome to ${businessConfig.business.name} Teacher Portal.`,
                });
                router.push('/teacher');
                return;
            }

            // SMART LINKING
            const membersRef = collection(firestore, 'members');
            const emailQuery = query(membersRef, where('email', '==', userEmail));
            const emailSnap = await getDocs(emailQuery);

            let existingMemberId = null;
            if (!emailSnap.empty) {
                existingMemberId = emailSnap.docs[0].id;
            }

            if (existingMemberId) {
                await updateDoc(doc(firestore, 'members', existingMemberId), {
                    authUid: userCred.user.uid,
                    name: userName,
                    email: userEmail,
                    role: 'student',
                    studentStatus: 'active',
                });
            } else {
                await setDoc(doc(firestore, 'members', userCred.user.uid), {
                    id: userCred.user.uid,
                    authUid: userCred.user.uid,
                    name: userName,
                    email: userEmail,
                    phone: '',
                    role: 'student',
                    studentStatus: 'active',
                    loyaltyPoints: 0,
                    createdAt: serverTimestamp()
                });
            }

            if (productId) {
                const productRef = doc(firestore, 'saleableItems', productId);
                const productSnap = await getDoc(productRef);
                if (productSnap.exists()) {
                    const productData = productSnap.data();
                    await addDoc(collection(firestore, 'sales'), {
                        memberId: existingMemberId || userCred.user.uid,
                        memberName: userName,
                        amount: productData.price,
                        description: `Enrollment Request: ${productData.name}`,
                        paymentMethod: 'Pending',
                        status: 'pending',
                        timestamp: serverTimestamp(),
                        cart: [{ productId, name: productData.name, quantity: 1, price: productData.price }]
                    });
                }
            }

            if (isTeacherInvite) {
                toast({
                    title: 'Signed In as Student',
                    description: 'No active teacher profile matched your Google email. Ask your admin to link it in Teachers.',
                });
            } else {
                toast({ title: existingMemberId ? "Account Linked!" : "Success", description: "Signed up with Google!" });
            }
            router.push('/portal');
        } catch (error: any) {
            toast({ variant: "destructive", title: "Error", description: error.message });
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <form onSubmit={handleSignup} className="space-y-4">
            {isTeacherInvite && (
                <div className="bg-indigo-50 text-indigo-900 p-3 rounded-lg text-sm font-medium border border-indigo-200 mb-4">
                    <strong>Teacher Account Setup:</strong> Sign up using the email your center admin registered for you to access the Teacher Dashboard.
                </div>
            )}
            {productId && (
                <div className="bg-primary/10 text-primary p-3 rounded-lg text-sm font-semibold border border-primary/20 mb-4">
                    Create your student account to complete enrollment.
                </div>
            )}
            <div className="space-y-2">
                <Label htmlFor="name">Full Name</Label>
                <Input id="name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Jane Doe" className="h-12 bg-slate-50" />
            </div>
            <div className="space-y-2">
                <Label htmlFor="phone">Phone Number</Label>
                <Input id="phone" type="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="50 123 456" className="h-12 bg-slate-50" />
            </div>
            <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" className="h-12 bg-slate-50" />
            </div>
            <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <Input id="password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} className="h-12 bg-slate-50" />
            </div>
            
            <Button type="submit" className="w-full h-12 text-base font-bold mt-2 shadow-md hover:scale-[1.02] transition-transform" disabled={isLoading}>
                {isLoading ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : "Sign Up"}
            </Button>
            
            <div className="relative my-4">
                <div className="absolute inset-0 flex items-center"><span className="w-full border-t" /></div>
                <div className="relative flex justify-center text-xs uppercase"><span className="bg-white px-2 text-muted-foreground">Or</span></div>
            </div>
            
            <Button type="button" variant="outline" className="w-full h-12 text-base font-bold shadow-sm" onClick={handleGoogleSignUp} disabled={isLoading}>
               <svg className="mr-3 h-5 w-5" viewBox="0 0 24 24"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/></svg>
               Sign up with Google
            </Button>
        </form>
    );
}

export default function SignupPage() {
    const { config: businessConfig } = useBusinessSettings();

    return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
            <Card className="w-full max-w-md shadow-2xl border-0 rounded-2xl">
                <CardHeader className="space-y-3 items-center text-center pt-8">
                    <Logo className="w-14 h-14 text-primary" />
                    <CardTitle className="text-2xl font-black tracking-tight">Create an Account</CardTitle>
                    <CardDescription className="text-sm font-medium">Join {businessConfig.business.name} to access your courses, coaching schedule, and attendance.</CardDescription>
                </CardHeader>
                <CardContent>
                    <Suspense fallback={<div className="flex justify-center p-8"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>}>
                        <SignupFormInner />
                    </Suspense>
                </CardContent>
                <CardFooter className="flex justify-center pb-8">
                    <p className="text-sm text-slate-500 font-medium">
                        Already have an account? <Link href="/login" className="text-primary font-black hover:underline tracking-wide">LOG IN</Link>
                    </p>
                </CardFooter>
            </Card>
        </div>
    );
}