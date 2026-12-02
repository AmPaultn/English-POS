'use client';

import { useState, useMemo, useRef, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Progress } from '@/components/ui/progress';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { useCollection, useFirestore, useMemoFirebase, useUser, useAuth } from '@/firebase';
import { collection, query, where, orderBy, doc, updateDoc, addDoc, deleteDoc, serverTimestamp, increment } from 'firebase/firestore';
import { getStorage, ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { verifyBeforeUpdateEmail, updateProfile } from 'firebase/auth';
import { Member, Reservation, Resource, Product, Invoice, Sale, PrintJob, GalleryImage } from '@/lib/types';
import { Sparkles, Calendar, MapPin, XCircle, Loader2, ArrowRight, Phone, Users, Presentation, Receipt, CreditCard, Printer, UploadCloud, FileText, AlertCircle, CheckCircle2, UserCog, Wifi, Clock, Copy, Ticket, QrCode, Bell, BellRing, LogIn, LogOut, CalendarPlus, RefreshCw, Eye, Building2 } from 'lucide-react';
import { format, startOfDay, endOfDay, startOfWeek, endOfWeek, startOfMonth, endOfMonth } from 'date-fns';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import WalletPassButton from '@/components/WalletPassButton';
import { BookingForm } from '@/components/booking-form';
import { APP_CONFIG, formatCurrency } from '@/lib/app-config';
import { useDeskAreas } from '@/lib/use-desk-areas';
import { useResourceTypes } from '@/lib/use-resource-types';
import { useOmadaStatus } from '@/lib/use-omada-settings';
import { CountdownTimer } from '@/components/check-in/countdown-timer';
import { InstallAppButton } from '@/components/portal/install-app-card';
import { CheckInPassDialog } from '@/components/portal/portal-barcode-dialog';
import { PortalInvoiceDialog } from '@/components/portal/portal-invoice-dialog';
import { UnlinkedMemberCard } from '@/components/portal/portal-unlinked-state';
import { PrintReceiptDialog } from '@/components/cashbox/print-receipt-dialog';
import { parseHourlyPassDuration } from '@/hooks/useSale';
import Link from 'next/link';

export default function MemberPortalPage() {
    const { user } = useUser();
    const auth = useAuth();
    const firestore = useFirestore();
    const { toast } = useToast();
    const { getDeskAreaName, deskAreas, promptAfterCheckout } = useDeskAreas();
    const { resourceTypes } = useResourceTypes();
    const { isEnabled: omadaEnabled } = useOmadaStatus();
    
    // UI States
    const [isCancelling, setIsCancelling] = useState<string | null>(null);
    const [isBooking, setIsBooking] = useState(false);
    const [isProfileOpen, setIsProfileOpen] = useState(false);
    const [isUpdatingProfile, setIsUpdatingProfile] = useState(false);
    const [isBarcodeOpen, setIsBarcodeOpen] = useState(false);
    const [isRenewDialogOpen, setIsRenewDialogOpen] = useState(false);
    const [isDeskPickerOpen, setIsDeskPickerOpen] = useState(false);
    const [isCheckingIn, setIsCheckingIn] = useState(false);
    const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
    const [selectedReceiptSale, setSelectedReceiptSale] = useState<Sale | null>(null);
    const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | 'unsupported'>('default');
    const seenPrintedJobsRef = useRef<Set<string>>(new Set());
    const printWatcherInitializedRef = useRef(false);

    // Printing States
    const [printFile, setPrintFile] = useState<File | null>(null);
    const [printNotes, setPrintNotes] = useState('');
    const [isUploading, setIsUploading] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(0);
    const fileInputRef = useRef<HTMLInputElement>(null);

    // Profile Edit State
    const [editForm, setEditForm] = useState({ name: '', email: '', phone: '', address: '', matriculeFiscale: '' });

    // --- FETCH DATA ---
    const memberByUidQuery = useMemoFirebase(() =>
        (firestore && user?.uid) ? query(collection(firestore, 'members'), where('authUid', '==', user.uid)) : null,
    [firestore, user]);
    const { data: membersByUid, isLoading: isUidMemberLoading } = useCollection<Member>(memberByUidQuery);

    const memberQuery = useMemoFirebase(() => 
        (firestore && user?.email) ? query(collection(firestore, 'members'), where('email', '==', user.email.toLowerCase())) : null, 
    [firestore, user]);
    const { data: membersByEmail, isLoading: isEmailMemberLoading } = useCollection<Member>(memberQuery);
    const isMemberLoading = isUidMemberLoading || isEmailMemberLoading;
    const currentMember = membersByUid?.[0] || membersByEmail?.[0];

    const checkedInMembersQuery = useMemoFirebase(() =>
        firestore ? query(collection(firestore, 'members'), where('isCheckedIn', '==', true)) : null,
    [firestore]);
    const { data: checkedInMembers } = useCollection<Member>(checkedInMembersQuery);

    const galleryQuery = useMemoFirebase(() =>
        firestore ? query(collection(firestore, 'gallery'), orderBy('uploadedAt', 'desc')) : null,
    [firestore]);
    const { data: galleryImages } = useCollection<GalleryImage>(galleryQuery);

    const resQuery = useMemoFirebase(() => 
        (firestore && currentMember) ? query(collection(firestore, 'reservations'), where('memberId', '==', currentMember.id), orderBy('startTime', 'desc')) : null, 
    [firestore, currentMember]);
    const { data: reservations, isLoading: isResLoading } = useCollection<Reservation>(resQuery);

    const invQuery = useMemoFirebase(() => 
        (firestore && currentMember) ? query(collection(firestore, 'invoices'), where('customerId', '==', currentMember.id)) : null, 
    [firestore, currentMember]);
    const { data: invoices } = useCollection<Invoice>(invQuery);

    const salesQuery = useMemoFirebase(() => 
        (firestore && currentMember) ? query(collection(firestore, 'sales'), where('memberId', '==', currentMember.id)) : null, 
    [firestore, currentMember]);
    const { data: sales } = useCollection<Sale>(salesQuery);

    const printQuery = useMemoFirebase(() => 
        (firestore && currentMember) ? query(collection(firestore, 'printJobs'), where('memberId', '==', currentMember.id), orderBy('createdAt', 'desc')) : null, 
    [firestore, currentMember]);
    const { data: printJobs } = useCollection<PrintJob>(printQuery);

    const rscQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'resources')) : null, [firestore]);
    const { data: resources } = useCollection<Resource>(rscQuery);

    const prodQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'saleableItems')) : null, [firestore]);
    const { data: products } = useCollection<Product>(prodQuery);

    // --- COMPUTED DATA ---
    const getTimestampMs = (ts: any): number => {
        if (!ts) return 0;
        if (typeof ts.toDate === 'function') return ts.toDate().getTime();
        const parsed = new Date(ts).getTime();
        return Number.isNaN(parsed) ? 0 : parsed;
    };

    const sortedSales = useMemo(() => {
        if (!sales) return [];
        return [...sales].sort((a, b) => getTimestampMs(b.timestamp) - getTimestampMs(a.timestamp));
    }, [sales]);

    const pendingSales = sortedSales.filter(sale => sale.status === 'pending');
    const availablePasses = products?.filter(p => 
        p.isActive !== false && p.isPublic !== false &&
        (p.type?.toLowerCase().includes('pass') || p.type?.toLowerCase().includes('subscription') || p.type?.toLowerCase().includes('membership'))
    ) || [];

    // --- EFFECT: Sync notification permission & backfill authUid ---
    useEffect(() => {
        if (typeof window !== 'undefined') {
            if ('Notification' in window) {
                setNotificationPermission(Notification.permission);
            } else {
                setNotificationPermission('unsupported');
            }
        }
    }, []);

    useEffect(() => {
        if (firestore && currentMember && user?.uid && !currentMember.authUid) {
            updateDoc(doc(firestore, 'members', currentMember.id), { authUid: user.uid }).catch(() => {});
        }
    }, [firestore, currentMember, user]);

    useEffect(() => {
        if (!printJobs) return;
        if (!printWatcherInitializedRef.current) {
            printJobs.forEach(j => {
                if (j.status === 'printed') seenPrintedJobsRef.current.add(j.id);
            });
            printWatcherInitializedRef.current = true;
            return;
        }
        printJobs.forEach(job => {
            if (job.status === 'printed' && !seenPrintedJobsRef.current.has(job.id)) {
                seenPrintedJobsRef.current.add(job.id);
                if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
                    new Notification('Print Job Ready', {
                        body: `${job.fileName} has been printed and is ready at reception.`,
                        icon: '/icons/icon-192x192.png',
                    });
                }
            }
        });
    }, [printJobs]);

    // --- EFFECT: Populate Profile Form ---
    useEffect(() => {
        if (currentMember && isProfileOpen) {
            setEditForm({
                name: currentMember.name || '',
                email: currentMember.email || '',
                phone: currentMember.phone || '',
                address: currentMember.address || '',
                matriculeFiscale: currentMember.matriculeFiscale || ''
            });
        }
    }, [currentMember, isProfileOpen]);

    // --- HELPERS ---
    const getResourceName = (id: string) => resources?.find(r => r.id === id)?.name || 'Workspace';
    const parseDate = (timestamp: any) => {
        if (!timestamp) return 'N/A';
        if (typeof timestamp.toDate === 'function') return format(timestamp.toDate(), 'MMM d, yyyy HH:mm');
        try { return format(new Date(timestamp), 'MMM d, yyyy HH:mm'); } catch { return 'Invalid Date'; }
    };

    // --- ACTIONS ---
    const handleEnableNotifications = async () => {
        if (typeof window === 'undefined' || !('Notification' in window)) {
            toast({ variant: 'destructive', title: 'Not Supported', description: 'Your browser does not support push alerts.' });
            return;
        }
        const permission = await Notification.requestPermission();
        setNotificationPermission(permission);
        if (permission === 'granted') {
            toast({ title: 'Alerts Enabled', description: 'You will be notified when print jobs finish or passes near expiry.' });
        } else {
            toast({ variant: 'destructive', title: 'Alerts Blocked', description: 'Please enable notifications in your browser settings.' });
        }
    };

    const handleUpdateProfile = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!firestore || !currentMember || !auth?.currentUser) return;

        setIsUpdatingProfile(true);
        try {
            const nextEmail = editForm.email.trim().toLowerCase();
            const currentEmail = (auth.currentUser.email || '').toLowerCase();
            let verificationSent = false;

            if (auth.currentUser.displayName !== editForm.name) {
                await updateProfile(auth.currentUser, { displayName: editForm.name });
            }
            if (nextEmail && nextEmail !== currentEmail) {
                await verifyBeforeUpdateEmail(auth.currentUser, nextEmail);
                verificationSent = true;
            }

            await updateDoc(doc(firestore, 'members', currentMember.id), {
                authUid: auth.currentUser.uid,
                name: editForm.name,
                email: verificationSent ? currentEmail : nextEmail,
                phone: editForm.phone,
                address: editForm.address,
                matriculeFiscale: editForm.matriculeFiscale
            });

            toast({
                title: verificationSent ? 'Verification Email Sent' : 'Profile Updated',
                description: verificationSent
                    ? `A confirmation link was sent to ${nextEmail}. Your sign-in email will update once verified.`
                    : 'Your profile has been updated.',
            });
            setIsProfileOpen(false);
        } catch (error: any) {
            if (error.code === 'auth/requires-recent-login') {
                toast({ variant: 'destructive', title: 'Action Required', description: 'Changing your email requires a recent sign-in for security. Please log out, log back in, and try again.' });
            } else {
                toast({ variant: 'destructive', title: 'Error', description: error.message });
            }
        } finally {
            setIsUpdatingProfile(false);
        }
    };

    const handleReservePass = async (product: Product) => {
        if (!firestore || !currentMember) return;
        try {
            await addDoc(collection(firestore, 'sales'), {
                memberId: currentMember.id, memberName: currentMember.name, phone: currentMember.phone || '', amount: product.price,
                description: `Pass Reservation: ${product.name}`, paymentMethod: 'Pending', status: 'pending', timestamp: serverTimestamp(),
                cart: [{ productId: product.id, name: product.name, quantity: 1, price: product.price }]
            });
            setIsRenewDialogOpen(false);
            toast({ title: "Pass Reserved!", description: "Please pay at reception to activate your pass." });
        } catch (error: any) {
            toast({ variant: "destructive", title: "Error", description: error.message });
        }
    };

    const handleCancelPendingSale = async (saleId?: string) => {
        if (!firestore || !saleId || !confirm('Cancel this pending pass reservation?')) return;
        try {
            await deleteDoc(doc(firestore, 'sales', saleId));
            toast({ title: 'Reservation Cancelled', description: 'Your pending pass request has been removed.' });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        }
    };

    const performSelfCheckIn = async (areaId: string) => {
        if (!firestore || !currentMember) return;
        const matchedProduct = products?.find(p => p.name === currentMember.passType);
        const isFlexPass = currentMember.passType?.toLowerCase().includes('flex') ||
                           currentMember.passType?.toLowerCase().includes('pack') ||
                           currentMember.remainingPasses !== undefined;
        if (isFlexPass && (currentMember.remainingPasses || 0) <= 0) {
            toast({ variant: 'destructive', title: 'No Visits Remaining', description: 'Please reserve or renew a Flex Pass before checking in.' });
            return;
        }
        setIsCheckingIn(true);
        try {
            const nowDate = new Date();
            const checkInUpdate: Record<string, any> = {
                isCheckedIn: true,
                checkInTime: nowDate.toISOString(),
                checkedInAt: nowDate.toISOString(),
                roomAssignment: areaId,
            };
            const hourlyDuration = parseHourlyPassDuration(currentMember.passType, matchedProduct?.durationHours);
            if (hourlyDuration && hourlyDuration > 0 && !isFlexPass) {
                checkInUpdate.passExpiryDate = new Date(nowDate.getTime() + hourlyDuration * 3600000).toISOString();
            }
            if (isFlexPass) {
                checkInUpdate.remainingPasses = increment(-1);
            }
            await updateDoc(doc(firestore, 'members', currentMember.id), checkInUpdate);
            setIsDeskPickerOpen(false);
            toast({
                title: 'Checked In!',
                description: `You are now checked in to ${getDeskAreaName(areaId)}.`,
            });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Check-In Failed', description: error.message });
        } finally {
            setIsCheckingIn(false);
        }
    };

    const handleSelfCheckInClick = () => {
        if (!currentMember) return;
        const matchedProduct = products?.find(p => p.name === currentMember.passType);
        if (matchedProduct?.defaultDeskAreaId) {
            performSelfCheckIn(matchedProduct.defaultDeskAreaId);
            return;
        }
        if (promptAfterCheckout && deskAreas.length > 1) {
            setIsDeskPickerOpen(true);
            return;
        }
        performSelfCheckIn(deskAreas[0]?.id || 'open_space');
    };

    const handleSelfCheckOut = async () => {
        if (!firestore || !currentMember) return;
        setIsCheckingIn(true);
        try {
            await updateDoc(doc(firestore, 'members', currentMember.id), {
                isCheckedIn: false,
                roomAssignment: null,
            });
            toast({ title: 'Checked Out', description: 'See you next time!' });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsCheckingIn(false);
        }
    };

    const handleCancelPrintJob = async (jobId: string) => {
        if (!firestore || !confirm('Cancel this pending print job?')) return;
        try {
            await updateDoc(doc(firestore, 'printJobs', jobId), { status: 'cancelled' });
            toast({ title: 'Print Job Cancelled' });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        }
    };

    const handleDownloadIcs = (res: Reservation) => {
        const formatIcsDate = (date: Date) =>
            date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
        const start = new Date(res.startTime);
        const end = new Date(res.endTime);
        const resourceName = getResourceName(res.resourceId);
        const icsContent = [
            'BEGIN:VCALENDAR',
            'VERSION:2.0',
            'PRODID:-//English Center Management//Client Portal//EN',
            'BEGIN:VEVENT',
            `UID:${res.id}@english-center-portal`,
            `DTSTAMP:${formatIcsDate(new Date())}`,
            `DTSTART:${formatIcsDate(start)}`,
            `DTEND:${formatIcsDate(end)}`,
            `SUMMARY:${resourceName} — ${APP_CONFIG.business.name}`,
            `LOCATION:${APP_CONFIG.business.address}`,
            'DESCRIPTION:Workspace room booking via Client Portal.',
            'END:VEVENT',
            'END:VCALENDAR',
        ].join('\r\n');

        const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `booking-${format(start, 'yyyy-MM-dd-HHmm')}.ics`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
    };

    const handleCancelBooking = async (id: string) => {
        if (!firestore || !confirm("Are you sure you want to cancel this booking?")) return;
        setIsCancelling(id);
        try {
            await updateDoc(doc(firestore, 'reservations', id), { status: 'cancelled' });
            toast({ title: "Booking Cancelled", description: "Your reservation has been cancelled successfully." });
        } catch (error: any) {
            toast({ variant: "destructive", title: "Error", description: error.message });
        } finally {
            setIsCancelling(null);
        }
    };

    const handleUploadPrintJob = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!printFile || !currentMember || !firestore) return;
        setIsUploading(true);
        setUploadProgress(0);

        try {
            const storage = getStorage();
            const safeFileName = `${currentMember.id}_${Date.now()}.${printFile.name.split('.').pop()}`;
            const uploadTask = uploadBytesResumable(ref(storage, `print-jobs/${safeFileName}`), printFile);

            uploadTask.on('state_changed', 
                (snapshot) => setUploadProgress((snapshot.bytesTransferred / snapshot.totalBytes) * 100), 
                (error) => { throw error; }, 
                async () => {
                    const downloadURL = await getDownloadURL(uploadTask.snapshot.ref);
                    await addDoc(collection(firestore, 'printJobs'), {
                        memberId: currentMember.id, memberName: currentMember.name, fileName: printFile.name,
                        fileUrl: downloadURL, notes: printNotes, status: 'pending', createdAt: serverTimestamp()
                    });
                    toast({ title: "File Sent!", description: "Your document is in the print queue." });
                    setPrintFile(null); setPrintNotes('');
                    if (fileInputRef.current) fileInputRef.current.value = '';
                    setIsUploading(false); setUploadProgress(0);
                }
            );
        } catch (err: any) {
            toast({ variant: 'destructive', title: 'Upload Failed', description: err.message });
            setIsUploading(false);
        }
    };

    // --- QUOTA CALCULATIONS ---
    const productDef = products?.find(p => p.name === currentMember?.passType);
    const boothLimit = productDef?.includedBoothHoursPerDay || 0;
    const meetingLimit = productDef?.includedMeetingRoomHoursPerWeek || 0;
    const confLimit = productDef?.includedConferenceRoomHoursPerPass || 0;

    const now = new Date();
    const dayStart = startOfDay(now), dayEnd = endOfDay(now);
    const weekStart = startOfWeek(now, { weekStartsOn: 1 }), weekEnd = endOfWeek(now, { weekStartsOn: 1 });
    const passStart = currentMember?.passStartDate ? new Date(currentMember.passStartDate as string) : startOfMonth(now);
    const passEnd = currentMember?.passExpiryDate ? new Date(currentMember.passExpiryDate as string) : endOfMonth(now);

    let boothUsed = 0, meetingUsed = 0, confUsed = 0;

    reservations?.forEach(res => {
        if (res.status === 'cancelled' ) return;
        const resStart = new Date(res.startTime);
        const dur = (new Date(res.endTime).getTime() - resStart.getTime()) / 36e5;
        const rType = resources?.find(r => r.id === res.resourceId)?.type;
        const quotaCat = resourceTypes.find(t => t.id === rType)?.quotaCategory || rType;
        
        if (quotaCat === 'booth' && resStart >= dayStart && resStart <= dayEnd) boothUsed += dur;
        if (quotaCat === 'meeting' && resStart >= weekStart && resStart <= weekEnd) meetingUsed += dur;
        if (quotaCat === 'conference' && resStart >= passStart && resStart <= passEnd) confUsed += dur;
    });

    if (isBooking) {
        return (
            <BookingForm 
                onCancel={() => setIsBooking(false)} 
                initialPhone={currentMember?.phone || ''}
                initialName={currentMember?.name || ''}
                hideSidebar={true} 
                isPortal={true}
            />
        );
    }

    if (isMemberLoading) return <div className="flex justify-center items-center h-64"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>;
    if (!currentMember) {
        if (user) return <UnlinkedMemberCard user={user} />;
        return <div className="flex justify-center items-center h-64"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>;
    }

    const isPassActive = Boolean(currentMember.passExpiryDate && new Date(currentMember.passExpiryDate as string) > new Date());
    const hoursUntilExpiry = currentMember.passExpiryDate
        ? (new Date(currentMember.passExpiryDate as string).getTime() - Date.now()) / 36e5
        : null;
    const isExpiringSoon = isPassActive && hoursUntilExpiry !== null && hoursUntilExpiry > 0 && hoursUntilExpiry <= 72;
    const isFlexLow = Boolean(
        isPassActive &&
        currentMember.passType?.toLowerCase().includes('flex') &&
        typeof currentMember.remainingPasses === 'number' &&
        currentMember.remainingPasses <= 2
    );

    const occupancyByArea = deskAreas.map((area, idx) => {
        const occupied = (checkedInMembers || []).filter((m) => {
            if (m.roomAssignment) return m.roomAssignment === area.id;
            return idx === 0;
        }).length;
        const pct = area.capacity > 0 ? Math.min(100, Math.round((occupied / area.capacity) * 100)) : 0;
        return { ...area, occupied, pct };
    });

    const portalPhotos = (galleryImages || []).slice(0, 6);

    return (
        <div className="flex flex-col gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-12">
            
            {pendingSales.length > 0 && (
                <Alert variant="destructive" className="bg-amber-50 text-amber-900 border-amber-200 shadow-sm py-4 shrink-0">
                    <AlertCircle className="h-5 w-5 text-amber-600" />
                    <AlertTitle className="font-bold text-base">Action Required: Payment Pending</AlertTitle>
                    <AlertDescription className="font-medium mt-1 text-sm space-y-2">
                        <p>
                            You have {pendingSales.length} pending pass reservation(s) totaling <span className="font-black text-amber-700">{formatCurrency(pendingSales.reduce((sum, sale) => sum + sale.amount, 0))}</span>. Please visit reception to complete your payment and activate your requested passes.
                        </p>
                        <div className="flex flex-wrap gap-2 pt-1">
                            {pendingSales.map((ps) => (
                                <Badge key={ps.id} variant="outline" className="bg-white border-amber-300 text-amber-900 gap-1.5 py-1 px-2.5">
                                    <span>{ps.description} ({formatCurrency(ps.amount)})</span>
                                    {ps.id && (
                                        <button
                                            type="button"
                                            onClick={() => handleCancelPendingSale(ps.id)}
                                            className="text-red-600 hover:text-red-700 font-bold ml-1 underline"
                                        >
                                            Cancel
                                        </button>
                                    )}
                                </Badge>
                            ))}
                        </div>
                    </AlertDescription>
                </Alert>
            )}

            {(isExpiringSoon || isFlexLow) && (
                <Alert className="bg-blue-50 text-blue-950 border-blue-200 shadow-sm py-3.5">
                    <BellRing className="h-5 w-5 text-blue-600" />
                    <AlertTitle className="font-bold text-sm">Pass Renewal Reminder</AlertTitle>
                    <AlertDescription className="text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2 mt-1">
                        <span>
                            {isFlexLow
                                ? `You only have ${currentMember.remainingPasses} Flex Pass visit(s) remaining.`
                                : `Your ${currentMember.passType || 'current pass'} expires in ${Math.max(1, Math.ceil(hoursUntilExpiry || 0))} hour(s).`}
                        </span>
                        {availablePasses.length > 0 && (
                            <Button type="button" size="sm" onClick={() => setIsRenewDialogOpen(true)} className="shrink-0">
                                <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Renew Early
                            </Button>
                        )}
                    </AlertDescription>
                </Alert>
            )}
            
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div>
                    <h1 className="text-3xl font-black text-slate-900 tracking-tight">Welcome back, {currentMember.name.split(' ')[0]}!</h1>
                    <p className="text-slate-500 font-medium mt-1">Manage your workspace, bookings, and printing.</p>
                </div>
                <div className="flex flex-wrap gap-2 w-full md:w-auto">
                    <InstallAppButton size="lg" variant="outline" className="font-bold shadow-sm flex-1 md:flex-none border-2" />
                    {notificationPermission !== 'unsupported' && (
                        <Button
                            type="button"
                            size="lg"
                            variant="outline"
                            className={cn("font-bold shadow-sm border-2", notificationPermission === 'granted' && "border-emerald-300 text-emerald-700")}
                            onClick={handleEnableNotifications}
                            title={notificationPermission === 'granted' ? 'Browser alerts active' : 'Enable browser alerts'}
                        >
                            {notificationPermission === 'granted' ? <BellRing className="w-4 h-4 mr-2" /> : <Bell className="w-4 h-4 mr-2" />}
                            {notificationPermission === 'granted' ? 'Alerts On' : 'Alerts'}
                        </Button>
                    )}
                    <Button size="lg" variant="outline" className="font-bold shadow-sm flex-1 md:flex-none border-2" onClick={() => setIsProfileOpen(true)}>
                        <UserCog className="w-4 h-4 mr-2" /> Edit Profile
                    </Button>
                    <Button size="lg" className="font-bold shadow-lg hover:scale-105 transition-transform flex-1 md:flex-none" onClick={() => setIsBooking(true)}>
                        <Calendar className="w-4 h-4 mr-2" /> New Booking
                    </Button>
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <Card className={cn("md:col-span-2 border-0 shadow-lg relative overflow-hidden", isPassActive ? "bg-primary text-white" : "bg-white border border-slate-200")}>
                    {isPassActive && <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full blur-3xl -mr-10 -mt-10 pointer-events-none" />}
                    <CardHeader className="pb-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <CardTitle className={cn("text-sm font-bold uppercase tracking-widest", isPassActive ? "text-primary-foreground/80" : "text-slate-500")}>
                                Current Membership
                            </CardTitle>
                            <div className="flex flex-wrap items-center gap-2">
                                {currentMember.isCheckedIn && (
                                    <Badge className="bg-emerald-500/90 hover:bg-emerald-500 text-white border-0 gap-1">
                                        <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                                        Checked In{currentMember.roomAssignment ? ` · ${getDeskAreaName(currentMember.roomAssignment)}` : ''}
                                    </Badge>
                                )}
                                {currentMember.passType?.toLowerCase().includes('flex') && typeof currentMember.remainingPasses === 'number' && (
                                    <Badge variant="secondary" className="font-bold gap-1">
                                        <Ticket className="w-3 h-3" /> {currentMember.remainingPasses} Visits Left
                                    </Badge>
                                )}
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-6">
                        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                            <div>
                                <div className="text-3xl sm:text-4xl font-black tracking-tight">{currentMember.passType || 'No Active Pass'}</div>
                                {isPassActive && currentMember.passExpiryDate && (
                                    <div className={cn("text-xs font-medium mt-1.5 flex items-center gap-1.5", isPassActive ? "text-primary-foreground/85" : "text-slate-500")}>
                                        <Clock className="w-3.5 h-3.5" />
                                        <span>Remaining:</span>
                                        <CountdownTimer expiryDate={currentMember.passExpiryDate} />
                                    </div>
                                )}
                            </div>
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    className="font-bold shadow-sm bg-white/95 text-slate-900 hover:bg-white"
                                    onClick={() => setIsBarcodeOpen(true)}
                                >
                                    <QrCode className="w-4 h-4 mr-2" /> Check-In ID
                                </Button>
                                {isPassActive && (
                                    currentMember.isCheckedIn ? (
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            disabled={isCheckingIn}
                                            onClick={handleSelfCheckOut}
                                            className="font-bold shadow-sm bg-amber-100 text-amber-900 hover:bg-amber-200"
                                        >
                                            {isCheckingIn ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <LogOut className="w-4 h-4 mr-2" />}
                                            Check Out
                                        </Button>
                                    ) : (
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            disabled={isCheckingIn}
                                            onClick={handleSelfCheckInClick}
                                            className="font-bold shadow-sm bg-emerald-500 text-white hover:bg-emerald-600 border-0"
                                        >
                                            {isCheckingIn ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <LogIn className="w-4 h-4 mr-2" />}
                                            Check In
                                        </Button>
                                    )
                                )}
                                {isPassActive && availablePasses.length > 0 && (
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        onClick={() => setIsRenewDialogOpen(true)}
                                        className="font-bold shadow-sm bg-white/15 text-white hover:bg-white/25 border border-white/25"
                                    >
                                        <RefreshCw className="w-4 h-4 mr-2" /> Renew / Upgrade
                                    </Button>
                                )}
                                {isPassActive && (
                                    currentMember.walletUrl ? (
                                        <a href={currentMember.walletUrl} target="_blank" rel="noopener noreferrer">
                                            <Button variant="secondary" className="font-bold shadow-md bg-white text-primary hover:bg-slate-100">View Digital Pass <ArrowRight className="w-4 h-4 ml-2"/></Button>
                                        </a>
                                    ) : (
                                        <WalletPassButton memberId={currentMember.id} memberName={currentMember.name} memberTier={currentMember.passType || 'Member'} loyaltyPoints={currentMember.loyaltyPoints}/>
                                    )
                                )}
                            </div>
                        </div>
                        
                        <div className={cn("grid grid-cols-3 gap-4 pt-4 border-t", isPassActive ? "border-primary-foreground/20" : "border-slate-100")}>
                            <div className="flex flex-col">
                                <span className={cn("text-xs font-bold uppercase tracking-wider mb-1", isPassActive ? "text-primary-foreground/70" : "text-slate-400")}>Start Date</span>
                                <span className="text-sm font-semibold">{currentMember.passStartDate ? format(new Date(currentMember.passStartDate as string), 'MMM d, yyyy') : '—'}</span>
                            </div>
                            <div className="flex flex-col">
                                <span className={cn("text-xs font-bold uppercase tracking-wider mb-1", isPassActive ? "text-primary-foreground/70" : "text-slate-400")}>End Date</span>
                                <span className="text-sm font-semibold">{currentMember.passExpiryDate ? format(new Date(currentMember.passExpiryDate as string), 'MMM d, yyyy') : '—'}</span>
                            </div>
                            <div className="flex flex-col items-start">
                                <span className={cn("text-xs font-bold uppercase tracking-wider mb-1", isPassActive ? "text-primary-foreground/70" : "text-slate-400")}>Status</span>
                                {isPassActive ? (
                                    <Badge className="bg-green-500 hover:bg-green-600 border-0 text-white shadow-sm">ACTIVE</Badge>
                                ) : (
                                    <Badge variant="destructive" className="shadow-sm border-0">EXPIRED</Badge>
                                )}
                            </div>
                        </div>

                        {omadaEnabled && (currentMember.wifiCode || isPassActive) && (
                            <div className={cn("flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t", isPassActive ? "border-primary-foreground/20" : "border-slate-100")}>
                                <div className="flex items-center gap-3">
                                    <div className={cn("w-9 h-9 rounded-full flex items-center justify-center shrink-0", isPassActive ? "bg-white/15" : "bg-primary/10 text-primary")}>
                                        <Wifi className="w-4 h-4" />
                                    </div>
                                    <div>
                                        <div className={cn("text-[11px] font-bold uppercase tracking-wider", isPassActive ? "text-primary-foreground/75" : "text-slate-400")}>Workspace Wi-Fi Code</div>
                                        <div className="font-mono font-black tracking-widest text-base">
                                            {currentMember.wifiCode || 'Available after check-in / pass activation'}
                                        </div>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2">
                                    {currentMember.wifiCode && (
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant={isPassActive ? 'secondary' : 'outline'}
                                            onClick={() => {
                                                navigator.clipboard?.writeText(currentMember.wifiCode || '');
                                                toast({ title: 'Copied', description: 'Wi-Fi access code copied to clipboard.' });
                                            }}
                                        >
                                            <Copy className="w-3.5 h-3.5 mr-1.5" /> Copy
                                        </Button>
                                    )}
                                    <Link href="/portal/wifi">
                                        <Button type="button" size="sm" variant={isPassActive ? 'secondary' : 'default'}>
                                            Connect Wi-Fi <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                                        </Button>
                                    </Link>
                                </div>
                            </div>
                        )}
                    </CardContent>
                </Card>

                <Card className="border-0 shadow-md bg-white">
                    <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-bold uppercase tracking-widest text-slate-500">Loyalty Points</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="flex items-center gap-4">
                            <div className="w-14 h-14 bg-amber-100 rounded-full flex items-center justify-center text-amber-600 shadow-inner">
                                <Sparkles className="w-7 h-7" />
                            </div>
                            <div>
                                <div className="text-4xl font-black text-slate-800">{currentMember.loyaltyPoints?.toFixed(0) || '0'}</div>
                                <p className="text-xs font-bold text-amber-600 uppercase tracking-widest mt-1">Available</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>

            </div>

            {!isPassActive && availablePasses.length > 0 && (
                <div className="space-y-4 pt-4 border-t border-slate-200 border-dashed">
                    <div>
                        <h3 className="text-2xl font-black tracking-tight text-slate-800">Available Memberships</h3>
                        <p className="text-slate-500 text-sm mt-1">Choose a pass below to reserve your workspace access.</p>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-4 gap-4">
                        {availablePasses.map(pass => (
                            <Card key={pass.id} className="flex flex-col border-2 border-slate-200 hover:border-primary transition-all duration-300 hover:shadow-lg group">
                                <CardHeader className="pb-3">
                                    <CardTitle className="text-xl group-hover:text-primary transition-colors">{pass.name}</CardTitle>
                                    {pass.description && <CardDescription className="line-clamp-2 mt-1">{pass.description}</CardDescription>}
                                </CardHeader>
                                <CardContent className="flex-1 flex flex-col justify-end pt-0 mt-auto">
                                    <div className="text-3xl font-black text-slate-900 mb-6">{pass.price.toFixed(0)} <span className="text-lg text-slate-500 font-bold">{APP_CONFIG.currency.symbol}</span></div>
                                    <Button onClick={() => handleReservePass(pass)} className="w-full font-bold shadow-md hover:scale-[1.02] transition-transform">
                                        <CheckCircle2 className="w-4 h-4 mr-2"/> Reserve Pass
                                    </Button>
                                </CardContent>
                            </Card>
                        ))}
                    </div>
                </div>
            )}

            {(boothLimit > 0 || meetingLimit > 0 || confLimit > 0) && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    {boothLimit > 0 && (
                        <Card className="border-0 shadow-sm">
                            <CardContent className="p-5 flex flex-col justify-center h-full">
                                <div className="flex justify-between items-center mb-2">
                                    <p className="text-xs font-bold text-slate-500 uppercase tracking-widest flex items-center"><Phone className="w-3.5 h-3.5 mr-1.5"/> Phone Booth (Daily)</p>
                                    <span className="text-xs font-bold text-slate-700">{Math.max(0, boothLimit - boothUsed).toFixed(1)}h left</span>
                                </div>
                                <Progress value={(boothUsed/boothLimit)*100} className={cn("h-2.5 shadow-inner", boothUsed >= boothLimit ? "bg-red-100 *:bg-red-500" : "")} />
                                <p className="text-[10px] font-semibold text-slate-400 mt-2">{boothUsed.toFixed(1)}h used of {boothLimit}h total</p>
                            </CardContent>
                        </Card>
                    )}
                    {meetingLimit > 0 && (
                        <Card className="border-0 shadow-sm">
                            <CardContent className="p-5 flex flex-col justify-center h-full">
                                <div className="flex justify-between items-center mb-2">
                                    <p className="text-xs font-bold text-slate-500 uppercase tracking-widest flex items-center"><Users className="w-3.5 h-3.5 mr-1.5"/> Meeting Rm (Weekly)</p>
                                    <span className="text-xs font-bold text-slate-700">{Math.max(0, meetingLimit - meetingUsed).toFixed(1)}h left</span>
                                </div>
                                <Progress value={(meetingUsed/meetingLimit)*100} className={cn("h-2.5 shadow-inner", meetingUsed >= meetingLimit ? "bg-red-100 *:bg-red-500" : "")} />
                                <p className="text-[10px] font-semibold text-slate-400 mt-2">{meetingUsed.toFixed(1)}h used of {meetingLimit}h total</p>
                            </CardContent>
                        </Card>
                    )}
                    {confLimit > 0 && (
                        <Card className="border-0 shadow-sm">
                            <CardContent className="p-5 flex flex-col justify-center h-full">
                                <div className="flex justify-between items-center mb-2">
                                    <p className="text-xs font-bold text-slate-500 uppercase tracking-widest flex items-center"><Presentation className="w-3.5 h-3.5 mr-1.5"/> Conference (Per Pass)</p>
                                    <span className="text-xs font-bold text-slate-700">{Math.max(0, confLimit - confUsed).toFixed(1)}h left</span>
                                </div>
                                <Progress value={(confUsed/confLimit)*100} className={cn("h-2.5 shadow-inner", confUsed >= confLimit ? "bg-red-100 *:bg-red-500" : "")} />
                                <p className="text-[10px] font-semibold text-slate-400 mt-2">{confUsed.toFixed(1)}h used of {confLimit}h total</p>
                            </CardContent>
                        </Card>
                    )}
                </div>
            )}

            {(occupancyByArea.length > 0 || portalPhotos.length > 0) && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    {occupancyByArea.length > 0 && (
                        <Card className={cn("border-0 shadow-sm bg-white", portalPhotos.length > 0 ? "lg:col-span-2" : "lg:col-span-3")}>
                            <CardHeader className="pb-3">
                                <CardTitle className="text-sm font-bold uppercase tracking-widest text-slate-500 flex items-center gap-2">
                                    <Building2 className="w-4 h-4 text-primary" />
                                    Live Space Availability
                                </CardTitle>
                            </CardHeader>
                            <CardContent>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    {occupancyByArea.map((area) => (
                                        <div key={area.id} className="rounded-lg border p-3.5 space-y-2">
                                            <div className="flex items-center justify-between gap-2">
                                                <div>
                                                    <div className="font-bold text-slate-800 text-sm">{area.name}</div>
                                                    {area.subtitle && <div className="text-[11px] text-slate-400">{area.subtitle}</div>}
                                                </div>
                                                <Badge variant="outline" className={cn("text-xs font-bold", area.pct >= 85 ? "border-amber-300 text-amber-700 bg-amber-50" : "border-emerald-300 text-emerald-700 bg-emerald-50")}>
                                                    {Math.max(0, area.capacity - area.occupied)} free
                                                </Badge>
                                            </div>
                                            <Progress value={area.pct} className="h-2" />
                                            <div className="flex justify-between text-[11px] font-medium text-slate-500">
                                                <span>{area.occupied} / {area.capacity} desks occupied</span>
                                                <span>{area.pct}%</span>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </CardContent>
                        </Card>
                    )}

                    {portalPhotos.length > 0 && (
                        <Card className="border-0 shadow-sm bg-white">
                            <CardHeader className="pb-3">
                                <CardTitle className="text-sm font-bold uppercase tracking-widest text-slate-500">Space Highlights &amp; Amenities</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <div className="grid grid-cols-3 gap-2">
                                    {portalPhotos.map((img) => (
                                        <a
                                            key={img.id}
                                            href={img.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            title={img.title || img.category}
                                            className="group relative aspect-square rounded-lg overflow-hidden border bg-slate-100"
                                        >
                                            <img src={img.url} alt={img.title || 'Space photo'} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                                        </a>
                                    ))}
                                </div>
                            </CardContent>
                        </Card>
                    )}
                </div>
            )}

            <Card className="border-0 shadow-md bg-white overflow-hidden">
                <Tabs defaultValue="bookings" className="w-full">
                    <div className="bg-slate-50 border-b px-4 py-3 flex overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
                        <TabsList className="bg-slate-200/50">
                            <TabsTrigger value="bookings" className="font-bold"><Calendar className="w-4 h-4 mr-2"/> Bookings</TabsTrigger>
                            <TabsTrigger value="print" className="font-bold"><Printer className="w-4 h-4 mr-2"/> Print Hub</TabsTrigger>
                            <TabsTrigger value="invoices" className="font-bold"><Receipt className="w-4 h-4 mr-2"/> Invoices</TabsTrigger>
                            <TabsTrigger value="payments" className="font-bold"><CreditCard className="w-4 h-4 mr-2"/> Payments</TabsTrigger>
                        </TabsList>
                    </div>

                    <TabsContent value="bookings" className="m-0 p-0">
                        <Table>
                            <TableHeader>
                                <TableRow className="hover:bg-transparent">
                                    <TableHead className="w-[180px]">Date</TableHead>
                                    <TableHead>Time</TableHead>
                                    <TableHead>Space</TableHead>
                                    <TableHead>Status</TableHead>
                                    <TableHead className="text-right">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {isResLoading && <TableRow><TableCell colSpan={5} className="text-center py-8"><Loader2 className="w-6 h-6 animate-spin mx-auto text-slate-400"/></TableCell></TableRow>}
                                {!isResLoading && reservations?.length === 0 && <TableRow><TableCell colSpan={5} className="text-center py-12 text-slate-500 font-medium">No bookings found.</TableCell></TableRow>}
                                
                                {reservations?.map(res => {
                                    const start = new Date(res.startTime);
                                    const end = new Date(res.endTime);
                                    const isCancelable = ['active', 'pending'].includes(res.status);

                                    return (
                                        <TableRow key={res.id}>
                                            <TableCell className="font-bold text-slate-700">{format(start, 'MMM d, yyyy')}</TableCell>
                                            <TableCell className="font-medium text-slate-600">{format(start, 'HH:mm')} - {format(end, 'HH:mm')}</TableCell>
                                            <TableCell>
                                                <div className="flex items-center font-bold text-slate-800">
                                                    <MapPin className="w-3.5 h-3.5 mr-1.5 text-slate-400" />
                                                    {getResourceName(res.resourceId)}
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                <Badge variant={res.status === 'active' ? 'default' : res.status === 'completed' || res.status === 'billed' ? 'secondary' : res.status === 'cancelled' ? 'destructive' : 'outline'} className={res.status === 'active' ? 'bg-green-500 hover:bg-green-600' : ''}>
                                                    {res.status.toUpperCase()}
                                                </Badge>
                                            </TableCell>
                                            <TableCell className="text-right">
                                                <div className="flex items-center justify-end gap-1">
                                                    {end > new Date() && res.status !== 'cancelled' && (
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            onClick={() => handleDownloadIcs(res)}
                                                            className="text-slate-600 hover:text-primary font-semibold"
                                                            title="Download .ics calendar invite"
                                                        >
                                                            <CalendarPlus className="w-4 h-4 mr-1.5" /> .ics
                                                        </Button>
                                                    )}
                                                    {isCancelable ? (
                                                        <Button variant="ghost" size="sm" onClick={() => handleCancelBooking(res.id)} disabled={isCancelling === res.id} className="text-red-600 hover:text-red-700 hover:bg-red-50 font-bold">
                                                            {isCancelling === res.id ? <Loader2 className="w-4 h-4 animate-spin"/> : <><XCircle className="w-4 h-4 mr-1.5"/> Cancel</>}
                                                        </Button>
                                                    ) : (
                                                        end <= new Date() || res.status === 'cancelled'
                                                            ? <span className="text-xs text-slate-300 font-bold uppercase tracking-widest">—</span>
                                                            : null
                                                    )}
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    )
                                })}
                            </TableBody>
                        </Table>
                    </TabsContent>

                    <TabsContent value="print" className="m-0 p-6 bg-slate-50/50">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                            <div className="space-y-4">
                                <div>
                                    <h3 className="text-lg font-bold text-slate-800">Upload to Printer</h3>
                                    <p className="text-sm text-slate-500">Admins will receive your file instantly.</p>
                                </div>
                                <form onSubmit={handleUploadPrintJob} className="space-y-4">
                                    <div className="space-y-2">
                                        <Label>Select Document</Label>
                                        <div className="flex items-center justify-center w-full">
                                            <label htmlFor="dropzone-file" className={cn("flex flex-col items-center justify-center w-full h-32 border-2 border-dashed rounded-xl cursor-pointer bg-white transition-colors", printFile ? "border-primary bg-primary/5" : "border-slate-300 hover:bg-slate-50")}>
                                                <div className="flex flex-col items-center justify-center pt-5 pb-6">
                                                    <UploadCloud className={cn("w-8 h-8 mb-2", printFile ? "text-primary" : "text-slate-400")} />
                                                    <p className="text-sm text-slate-500 font-medium">
                                                        {printFile ? <span className="text-primary font-bold">{printFile.name}</span> : "Click to upload PDF, Image, or Word doc"}
                                                    </p>
                                                </div>
                                                <input ref={fileInputRef} id="dropzone-file" type="file" className="hidden" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" onChange={(e) => setPrintFile(e.target.files?.[0] || null)} />
                                            </label>
                                        </div>
                                    </div>
                                    <div className="space-y-2">
                                        <Label>Printing Instructions (Optional)</Label>
                                        <Input placeholder="E.g., 2 copies, double-sided, color" value={printNotes} onChange={e => setPrintNotes(e.target.value)} className="bg-white" />
                                    </div>

                                    {isUploading && (
                                        <div className="space-y-1 mt-2">
                                            <div className="flex justify-between text-xs font-medium text-slate-500">
                                                <span>Uploading...</span>
                                                <span>{Math.round(uploadProgress)}%</span>
                                            </div>
                                            <Progress value={uploadProgress} className="h-2" />
                                        </div>
                                    )}

                                    <Button type="submit" className="w-full font-bold shadow-md" disabled={!printFile || isUploading}>
                                        {isUploading ? <Loader2 className="w-5 h-5 animate-spin"/> : <><Printer className="w-4 h-4 mr-2"/> Send to Print Queue</>}
                                    </Button>
                                </form>
                            </div>

                            <div className="space-y-4">
                                <h3 className="text-lg font-bold text-slate-800">Recent Print Jobs</h3>
                                <div className="bg-white border rounded-xl overflow-hidden">
                                    <Table>
                                        <TableHeader className="bg-slate-50">
                                            <TableRow>
                                                <TableHead>File</TableHead>
                                                <TableHead>Time</TableHead>
                                                <TableHead className="text-right">Status</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {printJobs?.length === 0 && <TableRow><TableCell colSpan={3} className="text-center py-8 text-slate-500 text-sm font-medium">No print history.</TableCell></TableRow>}
                                            {printJobs?.map(job => (
                                                <TableRow key={job.id}>
                                                    <TableCell className="font-medium text-slate-700 flex items-center">
                                                        <FileText className="w-4 h-4 mr-2 text-slate-400 shrink-0"/>
                                                        <span className="truncate max-w-[120px] block" title={job.fileName}>{job.fileName}</span>
                                                    </TableCell>
                                                    <TableCell className="text-xs text-slate-500 whitespace-nowrap">{parseDate(job.createdAt)}</TableCell>
                                                    <TableCell className="text-right">
                                                        <div className="flex items-center justify-end gap-2">
                                                            <Badge variant={job.status === 'printed' ? 'default' : job.status === 'cancelled' ? 'destructive' : 'secondary'} className={job.status === 'printed' ? 'bg-green-500' : job.status === 'pending' ? 'bg-amber-100 text-amber-700 hover:bg-amber-100' : ''}>
                                                                {job.status.toUpperCase()}
                                                            </Badge>
                                                            {job.status === 'pending' && (
                                                                <Button
                                                                    type="button"
                                                                    variant="ghost"
                                                                    size="sm"
                                                                    className="h-7 px-2 text-xs text-red-600 hover:text-red-700 hover:bg-red-50"
                                                                    onClick={() => handleCancelPrintJob(job.id)}
                                                                >
                                                                    Cancel
                                                                </Button>
                                                            )}
                                                        </div>
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </div>
                            </div>
                        </div>
                    </TabsContent>

                    <TabsContent value="invoices" className="m-0 p-0">
                        <Table>
                            <TableHeader>
                                <TableRow className="hover:bg-transparent">
                                    <TableHead>Invoice #</TableHead>
                                    <TableHead>Date</TableHead>
                                    <TableHead>Status</TableHead>
                                    <TableHead className="text-right">Amount</TableHead>
                                    <TableHead className="text-right">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {invoices?.length === 0 && <TableRow><TableCell colSpan={5} className="text-center py-12 text-slate-500 font-medium">No invoices found.</TableCell></TableRow>}
                                {invoices?.sort((a,b) => b.id.localeCompare(a.id)).map(inv => (
                                    <TableRow key={inv.id}>
                                        <TableCell className="font-black text-slate-700">#{inv.id}</TableCell>
                                        <TableCell className="font-medium text-slate-600">{parseDate(inv.createdAt)}</TableCell>
                                        <TableCell>
                                            <Badge variant={inv.status === 'paid' ? 'default' : inv.status === 'overdue' ? 'destructive' : 'outline'} className={inv.status === 'paid' ? 'bg-green-500' : ''}>
                                                {inv.status.toUpperCase()}
                                            </Badge>
                                        </TableCell>
                                        <TableCell className="text-right font-black text-slate-800">{formatCurrency(inv.total)}</TableCell>
                                        <TableCell className="text-right">
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => setSelectedInvoice(inv)}
                                                className="font-bold text-primary"
                                            >
                                                <Eye className="w-4 h-4 mr-1.5" /> View / PDF
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </TabsContent>

                    <TabsContent value="payments" className="m-0 p-0">
                        <Table>
                            <TableHeader>
                                <TableRow className="hover:bg-transparent">
                                    <TableHead>Date</TableHead>
                                    <TableHead>Method</TableHead>
                                    <TableHead>Description</TableHead>
                                    <TableHead className="text-right">Amount</TableHead>
                                    <TableHead className="text-right">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {sortedSales.length === 0 && <TableRow><TableCell colSpan={5} className="text-center py-12 text-slate-500 font-medium">No payments found.</TableCell></TableRow>}
                                {sortedSales.map(sale => (
                                    <TableRow key={sale.id} className={sale.status === 'pending' ? 'bg-amber-50/50' : ''}>
                                        <TableCell className="font-medium text-slate-600">{parseDate(sale.timestamp)}</TableCell>
                                        <TableCell>
                                            <Badge variant={sale.status === 'pending' ? 'outline' : 'secondary'} className={cn("font-bold", sale.status === 'pending' && 'text-amber-600 border-amber-200 bg-amber-50')}>
                                                {sale.status === 'pending' ? 'PENDING' : sale.paymentMethod}
                                            </Badge>
                                        </TableCell>
                                        <TableCell className="text-slate-700 font-medium max-w-[260px]">
                                            <div className="truncate">{sale.description}</div>
                                            {sale.discountAmount && sale.discountAmount > 0 ? (
                                                <div className="text-[11px] font-semibold text-emerald-600 mt-0.5">
                                                    Discount: -{formatCurrency(sale.discountAmount)}
                                                    {sale.promoDiscountLabel ? ` (${sale.promoDiscountLabel})` : ''}
                                                </div>
                                            ) : null}
                                        </TableCell>
                                        <TableCell className={cn("text-right font-black", sale.status === 'pending' ? 'text-amber-600' : 'text-green-600')}>
                                            {sale.status === 'pending' ? '' : '+'}{formatCurrency(sale.amount)}
                                        </TableCell>
                                        <TableCell className="text-right">
                                            {sale.status === 'pending' ? (
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => handleCancelPendingSale(sale.id)}
                                                    className="text-red-600 hover:text-red-700 hover:bg-red-50 font-bold"
                                                >
                                                    <XCircle className="w-4 h-4 mr-1" /> Cancel
                                                </Button>
                                            ) : (
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => setSelectedReceiptSale(sale)}
                                                    className="text-slate-700 hover:text-primary font-bold"
                                                >
                                                    <Receipt className="w-4 h-4 mr-1.5" /> Receipt
                                                </Button>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </TabsContent>
                </Tabs>
            </Card>

            {/* --- NEW: EDIT PROFILE DIALOG --- */}
            <Dialog open={isProfileOpen} onOpenChange={setIsProfileOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Edit Profile</DialogTitle>
                        <DialogDescription>Update your personal information and billing details.</DialogDescription>
                    </DialogHeader>
                    <form onSubmit={handleUpdateProfile} className="space-y-4 py-4">
                        <div className="space-y-2">
                            <Label>Full Name</Label>
                            <Input value={editForm.name} onChange={e => setEditForm({...editForm, name: e.target.value})} required />
                        </div>
                        <div className="space-y-2">
                            <Label>Email Address</Label>
                            <Input type="email" value={editForm.email} onChange={e => setEditForm({...editForm, email: e.target.value})} required />
                        </div>
                        <div className="space-y-2">
                            <Label>Phone Number</Label>
                            <Input type="tel" value={editForm.phone} onChange={e => setEditForm({...editForm, phone: e.target.value})} />
                        </div>
                        <div className="space-y-2 pt-2 border-t">
                            <Label className="text-xs font-bold text-slate-500 uppercase tracking-widest">Billing Information (Optional)</Label>
                            <Input placeholder="Company / Home Address" value={editForm.address} onChange={e => setEditForm({...editForm, address: e.target.value})} />
                        </div>
                        <div className="space-y-2">
                            <Input placeholder="Matricule Fiscale" value={editForm.matriculeFiscale} onChange={e => setEditForm({...editForm, matriculeFiscale: e.target.value})} />
                        </div>
                        <DialogFooter className="pt-4">
                            <Button type="button" variant="outline" onClick={() => setIsProfileOpen(false)}>Cancel</Button>
                            <Button type="submit" disabled={isUpdatingProfile}>
                                {isUpdatingProfile ? <Loader2 className="w-4 h-4 animate-spin mr-2"/> : null} Save Changes
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            <CheckInPassDialog
                open={isBarcodeOpen}
                onOpenChange={setIsBarcodeOpen}
                member={currentMember}
                isPassActive={isPassActive}
                deskAreaName={currentMember.roomAssignment ? getDeskAreaName(currentMember.roomAssignment) : undefined}
            />

            <PortalInvoiceDialog
                open={!!selectedInvoice}
                onOpenChange={(open) => !open && setSelectedInvoice(null)}
                invoice={selectedInvoice}
                member={currentMember}
            />

            {selectedReceiptSale && (
                <PrintReceiptDialog
                    open={!!selectedReceiptSale}
                    onOpenChange={(open) => !open && setSelectedReceiptSale(null)}
                    sale={selectedReceiptSale}
                    cart={
                        selectedReceiptSale.cart && selectedReceiptSale.cart.length > 0
                            ? selectedReceiptSale.cart
                            : [{
                                productId: selectedReceiptSale.id || 'item',
                                name: selectedReceiptSale.description,
                                quantity: 1,
                                price: selectedReceiptSale.amount + (selectedReceiptSale.discountAmount || 0),
                              }]
                    }
                />
            )}

            <Dialog open={isDeskPickerOpen} onOpenChange={setIsDeskPickerOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Choose Your Workspace Area</DialogTitle>
                        <DialogDescription>Select where you will be sitting today to check in.</DialogDescription>
                    </DialogHeader>
                    <div className="grid grid-cols-2 gap-3 py-3">
                        {occupancyByArea.map((area) => (
                            <Button
                                key={area.id}
                                type="button"
                                variant="outline"
                                disabled={isCheckingIn}
                                onClick={() => performSelfCheckIn(area.id)}
                                className="h-24 flex flex-col gap-1 border-2 hover:border-primary hover:bg-primary/5"
                            >
                                <MapPin className="w-5 h-5 text-primary" />
                                <span className="font-bold text-sm">{area.name}</span>
                                <span className="text-[11px] text-muted-foreground">
                                    {Math.max(0, area.capacity - area.occupied)} / {area.capacity} free
                                </span>
                            </Button>
                        ))}
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={isRenewDialogOpen} onOpenChange={setIsRenewDialogOpen}>
                <DialogContent className="sm:max-w-3xl max-h-[85vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>Renew or Upgrade Pass</DialogTitle>
                        <DialogDescription>
                            Reserve your next pass ahead of time. Staff at reception will activate it once payment is completed.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-3">
                        {availablePasses.map((pass) => (
                            <Card key={pass.id} className="flex flex-col border-2 hover:border-primary transition-colors">
                                <CardHeader className="pb-2">
                                    <CardTitle className="text-lg">{pass.name}</CardTitle>
                                    {pass.description && <CardDescription>{pass.description}</CardDescription>}
                                </CardHeader>
                                <CardContent className="mt-auto flex items-center justify-between pt-2">
                                    <div className="text-2xl font-black text-slate-900">
                                        {formatCurrency(pass.price)}
                                    </div>
                                    <Button type="button" size="sm" onClick={() => handleReservePass(pass)}>
                                        <CheckCircle2 className="w-4 h-4 mr-1.5" /> Reserve
                                    </Button>
                                </CardContent>
                            </Card>
                        ))}
                    </div>
                </DialogContent>
            </Dialog>

        </div>
    );
}