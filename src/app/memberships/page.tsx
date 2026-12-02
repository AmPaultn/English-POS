'use client';
import { useState, useMemo } from 'react';
import PageHeader from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { PlusCircle, Wallet, Sparkles, Search, ArrowUpDown, User, Clock, AlertCircle, Calendar, FileText, Loader2, Trash2, ShieldAlert, CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, where, getDocs, doc, deleteDoc } from 'firebase/firestore';
import type { Member, Reservation, Invoice, Sale, Product, Resource, Quote } from '@/lib/types';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { NewMemberForm } from '@/components/cashbox/new-member-form';
import { DataTableRowActions } from '@/components/data-table-row-actions';
import { EditMemberForm } from '@/components/memberships/edit-member-form';
import { CountdownTimer } from '@/components/check-in/countdown-timer';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import WalletPassButton from '@/components/WalletPassButton';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Progress } from '@/components/ui/progress';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useToast } from '@/hooks/use-toast';
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { startOfWeek, endOfWeek, format, startOfDay, endOfDay, startOfMonth, endOfMonth } from 'date-fns';

// Import Shared Forms
import { BookingForm } from '@/components/booking-form';
import { InvoiceBuilder } from '@/components/invoicing/invoice-builder';

// --- SUB-COMPONENT: Member Profile View ---
function MemberProfileSheet({ member, onClose }: { member: Member | null, onClose: () => void }) {
    const firestore = useFirestore();

    const resQuery = useMemoFirebase(() => member && firestore ? query(collection(firestore, 'reservations'), where('memberId', '==', member.id)) : null, [firestore, member]);
    const invQuery = useMemoFirebase(() => member && firestore ? query(collection(firestore, 'invoices'), where('customerId', '==', member.id)) : null, [firestore, member]);
    const salesQuery = useMemoFirebase(() => member && firestore ? query(collection(firestore, 'sales'), where('memberId', '==', member.id)) : null, [firestore, member]);
    const productsQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'saleableItems')) : null, [firestore]);
    const resourcesQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'resources')) : null, [firestore]);

    const { data: reservations } = useCollection<Reservation>(resQuery);
    const { data: invoices } = useCollection<Invoice>(invQuery);
    const { data: sales } = useCollection<Sale>(salesQuery);
    const { data: products } = useCollection<Product>(productsQuery);
    const { data: resources } = useCollection<Resource>(resourcesQuery);

    if (!member) return null;

    const parseDate = (timestamp: any) => {
        if (!timestamp) return 'N/A';
        if (typeof timestamp.toDate === 'function') return format(timestamp.toDate(), 'PPP');
        try { return format(new Date(timestamp), 'PPP'); } catch { return 'Invalid'; }
    }

    const getResourceName = (id: string) => resources?.find(r => r.id === id)?.name || 'Unknown';
    const getDuration = (start: any, end: any) => ((new Date(end).getTime() - new Date(start).getTime()) / 36e5).toFixed(1);

    // Quota & Billing Logic
    const product = products?.find(p => p.name === member.passType);
    const boothLimit = product?.includedBoothHoursPerDay || 0;
    const meetingLimit = product?.includedMeetingRoomHoursPerWeek || 0;
    const confLimit = product?.includedConferenceRoomHoursPerPass || 0;

    const now = new Date();
    const dayStart = startOfDay(now), dayEnd = endOfDay(now);
    const weekStart = startOfWeek(now, { weekStartsOn: 1 }), weekEnd = endOfWeek(now, { weekStartsOn: 1 });
    const passStart = member.passStartDate ? new Date(member.passStartDate) : startOfMonth(now);
    const passEnd = member.passExpiryDate ? new Date(member.passExpiryDate) : endOfMonth(now);

    let boothUsed = 0, meetingUsed = 0, confUsed = 0;
    
    const unbilledBookings = reservations?.filter(res => {
        const isUnbilled = !res.invoiceId && ['active', 'completed'].includes(res.status) && res.totalPrice > 0;
        
        const resStart = new Date(res.startTime);
        if (res.status !== 'cancelled') {
            const dur = (new Date(res.endTime).getTime() - resStart.getTime()) / 36e5;
            const rType = resources?.find(r => r.id === res.resourceId)?.type;
            
            if (rType === 'booth' && resStart >= dayStart && resStart <= dayEnd) boothUsed += dur;
            if (rType === 'meeting' && resStart >= weekStart && resStart <= weekEnd) meetingUsed += dur;
            if (rType === 'conference' && resStart >= passStart && resStart <= passEnd) confUsed += dur;
        }

        return isUnbilled;
    }) || [];

    const unbilledAmount = unbilledBookings.reduce((sum, res) => sum + res.totalPrice, 0);

    return (
        <Sheet open={!!member} onOpenChange={(o) => !o && onClose()}>
            <SheetContent className="w-full sm:max-w-2xl md:max-w-3xl overflow-hidden flex flex-col p-0">
                <SheetHeader className="p-6 border-b bg-slate-50/50">
                    <SheetTitle className="text-2xl flex items-center gap-2">
                        <User className="h-6 w-6 text-primary" /> {member.name}
                    </SheetTitle>
                    <SheetDescription className="text-sm">
                        {member.email} • {member.phone || 'No phone'} {member.matriculeFiscale ? `• MF: ${member.matriculeFiscale}` : ''}
                    </SheetDescription>
                </SheetHeader>
                
                <ScrollArea className="flex-1 p-6">
                    <Tabs defaultValue="overview">
                        <TabsList className="mb-6 grid w-full grid-cols-4">
                            <TabsTrigger value="overview">Overview</TabsTrigger>
                            <TabsTrigger value="bookings">Bookings</TabsTrigger>
                            <TabsTrigger value="invoices">Invoices</TabsTrigger>
                            <TabsTrigger value="payments">Payments</TabsTrigger>
                        </TabsList>

                        <TabsContent value="overview" className="space-y-6 animate-in fade-in zoom-in-95">
                            <div className="grid grid-cols-2 gap-4">
                                <Card>
                                    <CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground uppercase tracking-widest">Active Pass</CardTitle></CardHeader>
                                    <CardContent>
                                        <div className="text-2xl font-bold">{member.passType || 'No Pass'}</div>
                                        <div className="text-sm text-muted-foreground mt-1">
                                            Expires: {member.passExpiryDate ? parseDate(member.passExpiryDate) : 'N/A'}
                                        </div>
                                    </CardContent>
                                </Card>
                                <Card>
                                    <CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground uppercase tracking-widest">Loyalty Points</CardTitle></CardHeader>
                                    <CardContent>
                                        <div className="text-2xl font-bold text-amber-500 flex items-center gap-2">
                                            <Sparkles className="h-5 w-5" /> {member.loyaltyPoints?.toFixed(2) || '0.00'}
                                        </div>
                                    </CardContent>
                                </Card>
                            </div>

                            {(boothLimit > 0 || meetingLimit > 0 || confLimit > 0) && (
                                <div className="grid grid-cols-2 gap-4">
                                    {boothLimit > 0 && (
                                        <Card>
                                            <CardHeader className="pb-2"><CardTitle className="text-sm flex items-center gap-2"><Clock className="w-4 h-4"/> Call Box (Daily)</CardTitle></CardHeader>
                                            <CardContent>
                                                <Progress value={(boothUsed / boothLimit) * 100} className={cn("h-2 mt-2", boothUsed >= boothLimit ? "bg-red-200 *:bg-red-600" : "")} />
                                                <p className="text-xs mt-2 font-medium">{boothUsed.toFixed(1)} / {boothLimit} hrs</p>
                                            </CardContent>
                                        </Card>
                                    )}
                                    {meetingLimit > 0 && (
                                        <Card>
                                            <CardHeader className="pb-2"><CardTitle className="text-sm flex items-center gap-2"><Clock className="w-4 h-4"/> Meeting Room (Weekly)</CardTitle></CardHeader>
                                            <CardContent>
                                                <Progress value={(meetingUsed / meetingLimit) * 100} className={cn("h-2 mt-2", meetingUsed >= meetingLimit ? "bg-red-200 *:bg-red-600" : "")} />
                                                <p className="text-xs mt-2 font-medium">{meetingUsed.toFixed(1)} / {meetingLimit} hrs</p>
                                            </CardContent>
                                        </Card>
                                    )}
                                    {confLimit > 0 && (
                                        <Card className="col-span-full sm:col-span-1">
                                            <CardHeader className="pb-2"><CardTitle className="text-sm flex items-center gap-2"><Clock className="w-4 h-4"/> Conference (Per Pass)</CardTitle></CardHeader>
                                            <CardContent>
                                                <Progress value={(confUsed / confLimit) * 100} className={cn("h-2 mt-2", confUsed >= confLimit ? "bg-red-200 *:bg-red-600" : "")} />
                                                <p className="text-xs mt-2 font-medium">{confUsed.toFixed(1)} / {confLimit} hrs</p>
                                            </CardContent>
                                        </Card>
                                    )}
                                </div>
                            )}

                            {unbilledBookings.length > 0 && (
                                <Alert className="border-amber-500 bg-amber-50 dark:bg-amber-950/20">
                                    <AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-500" />
                                    <AlertTitle className="text-amber-800 dark:text-amber-500 font-bold">Unbilled Bookings Alert</AlertTitle>
                                    <AlertDescription className="text-amber-700 dark:text-amber-400/90 mt-1">
                                        This member has <strong>{unbilledBookings.length}</strong> completed or active booking(s) that have not been invoiced yet, totaling <strong>{unbilledAmount.toFixed(2)} TND</strong>. 
                                    </AlertDescription>
                                </Alert>
                            )}
                        </TabsContent>

                        <TabsContent value="bookings" className="space-y-4">
                            <Card>
                                <Table>
                                    <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Space</TableHead><TableHead>Duration</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Cost</TableHead></TableRow></TableHeader>
                                    <TableBody>
                                        {reservations?.length === 0 ? <TableRow><TableCell colSpan={5} className="text-center py-4">No bookings found.</TableCell></TableRow> : 
                                            reservations?.sort((a,b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime()).map(res => (
                                                <TableRow key={res.id}>
                                                    <TableCell>{parseDate(res.startTime)}</TableCell>
                                                    <TableCell className="font-medium">{getResourceName(res.resourceId)}</TableCell>
                                                    <TableCell>{getDuration(res.startTime, res.endTime)} hrs</TableCell>
                                                    <TableCell>
                                                        <Badge variant="outline" className={!res.invoiceId && ['active', 'completed'].includes(res.status) && res.totalPrice > 0 ? "border-amber-500 text-amber-600" : ""}>
                                                            {res.status} {!res.invoiceId && res.totalPrice > 0 && ['active', 'completed'].includes(res.status) && '(Unbilled)'}
                                                        </Badge>
                                                    </TableCell>
                                                    <TableCell className="text-right">{res.totalPrice.toFixed(2)} TND</TableCell>
                                                </TableRow>
                                            ))
                                        }
                                    </TableBody>
                                </Table>
                            </Card>
                        </TabsContent>

                        <TabsContent value="invoices" className="space-y-4">
                            <Card>
                                <Table>
                                    <TableHeader><TableRow><TableHead>Invoice #</TableHead><TableHead>Date</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader>
                                    <TableBody>
                                        {invoices?.length === 0 ? <TableRow><TableCell colSpan={4} className="text-center py-4">No invoices found.</TableCell></TableRow> : 
                                            invoices?.sort((a,b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).map(inv => (
                                                <TableRow key={inv.id}>
                                                    <TableCell className="font-medium text-primary">#{inv.id}</TableCell>
                                                    <TableCell>{parseDate(inv.createdAt)}</TableCell>
                                                    <TableCell>
                                                        {inv.status === 'paid' ? (
                                                            <Badge className="bg-emerald-50 text-emerald-700 border-emerald-300 font-semibold text-xs">
                                                                Payée
                                                            </Badge>
                                                        ) : inv.status === 'overdue' ? (
                                                            <Badge className="bg-rose-50 text-rose-700 border-rose-300 font-semibold text-xs">
                                                                Non payée (Échue)
                                                            </Badge>
                                                        ) : (
                                                            <Badge className="bg-amber-50 text-amber-800 border-amber-300 font-semibold text-xs">
                                                                Non payée
                                                            </Badge>
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="text-right font-bold">{inv.total.toFixed(2)} TND</TableCell>
                                                </TableRow>
                                            ))
                                        }
                                    </TableBody>
                                </Table>
                            </Card>
                        </TabsContent>

                        <TabsContent value="payments" className="space-y-4">
                            <Card>
                                <Table>
                                    <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Method</TableHead><TableHead>Description</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader>
                                    <TableBody>
                                        {sales?.length === 0 ? <TableRow><TableCell colSpan={4} className="text-center py-4">No payments found.</TableCell></TableRow> : 
                                            sales?.sort((a,b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()).map(sale => (
                                                <TableRow key={sale.id}>
                                                    <TableCell>{parseDate(sale.timestamp)}</TableCell>
                                                    <TableCell><Badge variant="secondary">{sale.paymentMethod}</Badge></TableCell>
                                                    <TableCell className="truncate max-w-[200px]">{sale.description}</TableCell>
                                                    <TableCell className="text-right text-green-600 font-bold">+{sale.amount.toFixed(2)} TND</TableCell>
                                                </TableRow>
                                            ))
                                        }
                                    </TableBody>
                                </Table>
                            </Card>
                        </TabsContent>
                    </Tabs>
                </ScrollArea>
            </SheetContent>
        </Sheet>
    );
}

// --- MAIN PAGE ---
export default function MembershipsPage() {
    const firestore = useFirestore();
    const { user } = useUser();
    const { toast } = useToast();
    
    // Form & Dialog States
    const [isAddMemberOpen, setIsAddMemberOpen] = useState(false);
    const [editingMember, setEditingMember] = useState<Member | null>(null);
    const [viewingMember, setViewingMember] = useState<Member | null>(null);
    const [bookingMember, setBookingMember] = useState<Member | null>(null);
    const [invoiceMember, setInvoiceMember] = useState<Member | null>(null);

    // Safe Member Deletion States
    const [deletingMember, setDeletingMember] = useState<Member | null>(null);
    const [isCheckingDeleteSafety, setIsCheckingDeleteSafety] = useState(false);
    const [isDeletingMember, setIsDeletingMember] = useState(false);
    const [deleteSafetyReport, setDeleteSafetyReport] = useState<{
        invoicesCount: number;
        salesCount: number;
        quotesCount: number;
        reservationsCount: number;
        isCheckedIn: boolean;
        hasActivePass: boolean;
    } | null>(null);

    const openSafeDeleteDialog = async (member: Member) => {
        if (!firestore) return;
        setDeletingMember(member);
        setIsCheckingDeleteSafety(true);
        setDeleteSafetyReport(null);

        try {
            const [invSnap, salesSnap, quotesSnap, resSnap] = await Promise.all([
                getDocs(query(collection(firestore, 'invoices'), where('customerId', '==', member.id))),
                getDocs(query(collection(firestore, 'sales'), where('memberId', '==', member.id))),
                getDocs(query(collection(firestore, 'quotes'), where('customerId', '==', member.id))),
                getDocs(query(collection(firestore, 'reservations'), where('memberId', '==', member.id))),
            ]);

            const now = new Date();
            const expiry = member.passExpiryDate ? new Date(member.passExpiryDate as string) : null;
            const hasActivePass = Boolean((expiry && expiry > now) || (member.remainingPasses && member.remainingPasses > 0));

            setDeleteSafetyReport({
                invoicesCount: invSnap.size,
                salesCount: salesSnap.size,
                quotesCount: quotesSnap.size,
                reservationsCount: resSnap.size,
                isCheckedIn: Boolean(member.isCheckedIn),
                hasActivePass,
            });
        } catch (err: any) {
            toast({
                variant: 'destructive',
                title: 'Verification Error',
                description: err.message || 'Could not verify linked records for this member.',
            });
            setDeletingMember(null);
        } finally {
            setIsCheckingDeleteSafety(false);
        }
    };

    const handleConfirmDeleteMember = async () => {
        if (!firestore || !deletingMember || !deleteSafetyReport) return;
        const hasBlockingRecords =
            deleteSafetyReport.invoicesCount > 0 ||
            deleteSafetyReport.salesCount > 0 ||
            deleteSafetyReport.quotesCount > 0 ||
            deleteSafetyReport.reservationsCount > 0;

        if (hasBlockingRecords) {
            toast({
                variant: 'destructive',
                title: 'Cannot Delete Member',
                description: 'Members with linked invoices, sales, quotes, or reservations cannot be deleted.',
            });
            return;
        }

        setIsDeletingMember(true);
        try {
            await deleteDoc(doc(firestore, 'members', deletingMember.id));
            toast({
                title: 'Member Deleted',
                description: `${deletingMember.name} has been permanently removed from the directory.`,
            });
            setDeletingMember(null);
            setDeleteSafetyReport(null);
        } catch (err: any) {
            toast({
                variant: 'destructive',
                title: 'Error deleting member',
                description: err.message || 'Could not delete member.',
            });
        } finally {
            setIsDeletingMember(false);
        }
    };
    
    // Filter States
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState('All');
    const [hideExpiredGuests, setHideExpiredGuests] = useState(true); // NEW FILTER
    const [sortConfig, setSortConfig] = useState<{ key: 'name' | 'loyaltyPoints' | 'createdAt', direction: 'asc' | 'desc' }>({ key: 'createdAt', direction: 'desc' });

    // Data Fetching
    const membersQuery = useMemoFirebase(() => {
        if (!firestore || !user) return null;
        return query(collection(firestore, 'members'));
    }, [firestore, user]);
    const { data: members, isLoading } = useCollection<Member>(membersQuery);

    const productsQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'saleableItems')) : null, [firestore]);
    const { data: products } = useCollection<Product>(productsQuery);

    const getStatus = (member: Member) => {
        if (member.isCheckedIn) {
             const expiry = new Date(member.passExpiryDate as string);
             if (expiry > new Date()) {
                return { label: 'Checked In', className: 'bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-300', isDayPass: true, expiryDate: member.passExpiryDate };
             }
        }
        if (!member.passExpiryDate) return { label: 'No Pass', className: 'bg-gray-100 text-gray-800 dark:bg-gray-900/50 dark:text-gray-300', isDayPass: false };
        
        try {
            const expiryDate = new Date(member.passExpiryDate as string);
            if (expiryDate > new Date()) {
                return { label: 'Active', className: 'bg-green-100 text-green-800 dark:bg-green-900/50 dark:text-green-300', isDayPass: false, expiryDate: member.passExpiryDate };
            } else {
                return { label: 'Expired', className: 'bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-300', isDayPass: false };
            }
        } catch(e) {
             return { label: 'Invalid Date', className: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/50 dark:text-yellow-300', isDayPass: false };
        }
    };

    const parseDate = (timestamp: any) => {
        if (!timestamp) return 'N/A';
        if (typeof timestamp.toDate === 'function') return format(timestamp.toDate(), 'MMM d, yyyy');
        try { return format(new Date(timestamp), 'MMM d, yyyy'); } catch { return 'Invalid'; }
    };

    const processedMembers = useMemo(() => {
      if (!members) return [];

      let result = [...members];

      if (searchQuery) {
        const lowerQuery = searchQuery.toLowerCase();
        result = result.filter(m => 
          (m.name || '').toLowerCase().includes(lowerQuery) || 
          (m.email || '').toLowerCase().includes(lowerQuery)
        );
      }

      if (statusFilter !== 'All') {
        result = result.filter(m => {
          const status = getStatus(m);
          return status.label === statusFilter;
        });
      }

      // NEW FILTER LOGIC: Remove ghosts and expired day passes
      if (hideExpiredGuests) {
        result = result.filter(m => {
           const status = getStatus(m);
           const isDayPass = m.passType?.toLowerCase().includes('day pass') || m.passType?.toLowerCase().includes('week pass');
           const isDummyAccount = m.email?.includes('guest-') || m.email?.includes('@guest.local');

           // If they are an expired day pass OR an expired dummy account, hide them!
           if ((isDayPass || isDummyAccount) && status.label === 'Expired') {
               return false;
           }
           return true;
        });
      }

      result.sort((a, b) => {
        if (sortConfig.key === 'name') {
          const nameA = a.name || '';
          const nameB = b.name || '';
          return sortConfig.direction === 'asc' ? nameA.localeCompare(nameB) : nameB.localeCompare(nameA);
        } else if (sortConfig.key === 'loyaltyPoints') {
          const pointsA = a.loyaltyPoints || 0;
          const pointsB = b.loyaltyPoints || 0;
          return sortConfig.direction === 'asc' ? pointsA - pointsB : pointsB - pointsA;
        } else if (sortConfig.key === 'createdAt') {
          const timeA = a.createdAt?.toMillis?.() || new Date(a.createdAt || 0).getTime() || 0;
          const timeB = b.createdAt?.toMillis?.() || new Date(b.createdAt || 0).getTime() || 0;
          return sortConfig.direction === 'asc' ? timeA - timeB : timeB - timeA;
        }
        return 0;
      });

      return result;
    }, [members, searchQuery, statusFilter, sortConfig, hideExpiredGuests]);

    const handleSort = (key: 'name' | 'loyaltyPoints' | 'createdAt') => {
      setSortConfig(current => ({
        key,
        direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc'
      }));
    };

  return (
    <>
    <div className="flex flex-col gap-4">
      <PageHeader title="Memberships">
        <div className="flex gap-2">
            <Dialog open={isAddMemberOpen} onOpenChange={setIsAddMemberOpen}>
            <DialogTrigger asChild>
                <Button>
                <PlusCircle className="mr-2" />
                Add Member
                </Button>
            </DialogTrigger>
            <DialogContent>
                <DialogHeader>
                <DialogTitle>Add a New Member</DialogTitle>
                <DialogDescription>
                    Fill out the form below to add a new member to the system.
                </DialogDescription>
                </DialogHeader>
                <NewMemberForm onMemberCreated={() => setIsAddMemberOpen(false)} />
            </DialogContent>
            </Dialog>
        </div>
      </PageHeader>
      
      <Card>
        <CardHeader className="pb-3">
          <CardTitle>Member Directory</CardTitle>
          <CardDescription>Manage your coworking space members.</CardDescription>
        </CardHeader>
        <div className="px-6 pb-4 flex flex-col md:flex-row gap-4 items-center">
          <div className="relative flex-1 w-full">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by name or email..."
              className="pl-8"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-full md:w-[180px]">
              <SelectValue placeholder="Filter by Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="All">All Statuses</SelectItem>
              <SelectItem value="Active">Active</SelectItem>
              <SelectItem value="Checked In">Checked In</SelectItem>
              <SelectItem value="Expired">Expired</SelectItem>
              <SelectItem value="No Pass">No Pass</SelectItem>
            </SelectContent>
          </Select>
          
          {/* NEW: Hide Expired Guests Toggle */}
          <div className="flex items-center space-x-2 shrink-0 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 w-full md:w-auto justify-center md:justify-start">
            <Switch id="hide-guests" checked={hideExpiredGuests} onCheckedChange={setHideExpiredGuests} />
            <Label htmlFor="hide-guests" className="text-sm font-semibold cursor-pointer text-slate-600">Hide Expired Guests</Label>
          </div>

        </div>
        
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="cursor-pointer hover:bg-muted/50" onClick={() => handleSort('name')}>
                  <div className="flex items-center gap-1">
                    Name
                    {sortConfig.key === 'name' && <ArrowUpDown className="h-3 w-3" />}
                  </div>
                </TableHead>
                <TableHead>Pass Type</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="cursor-pointer hover:bg-muted/50" onClick={() => handleSort('loyaltyPoints')}>
                   <div className="flex items-center gap-1">
                    Points
                    {sortConfig.key === 'loyaltyPoints' && <ArrowUpDown className="h-3 w-3" />}
                  </div>
                </TableHead>
                <TableHead className="cursor-pointer hover:bg-muted/50" onClick={() => handleSort('createdAt')}>
                   <div className="flex items-center gap-1">
                    Joined Date
                    {sortConfig.key === 'createdAt' && <ArrowUpDown className="h-3 w-3" />}
                  </div>
                </TableHead>
                <TableHead>Pass Expiry</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && Array.from({length: 5}).map((_, i) => (
                <TableRow key={i}>
                    <TableCell colSpan={7} className="text-center py-4">Loading members...</TableCell>
                </TableRow>
              ))}
              {!isLoading && processedMembers.length === 0 && (
                 <TableRow>
                    <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                      No members found matching your filters.
                    </TableCell>
                </TableRow>
              )}
              {processedMembers.map((member) => {
                const status = getStatus(member);
                return (
                    <TableRow key={member.id}>
                    <TableCell className="font-medium">
                        <div>{member.name}</div>
                        <div className="text-sm text-muted-foreground">{member.email}</div>
                    </TableCell>
                    <TableCell>{member.passType ?? 'N/A'}</TableCell>
                    <TableCell>
                        <Badge
                        className={cn(status.className)}
                        variant="outline"
                        >
                        {status.label}
                        </Badge>
                    </TableCell>
                    <TableCell>
                        <div className="flex items-center gap-1">
                          <Sparkles className="w-4 h-4 text-amber-500" />
                          <span className="font-semibold">{member.loyaltyPoints?.toFixed(0) || '0'}</span>
                        </div>
                    </TableCell>
                    <TableCell className="text-slate-500 text-sm">
                        {parseDate(member.createdAt)}
                    </TableCell>
                    <TableCell>
                       {status.expiryDate ? (
                         status.isDayPass || status.label === 'Active' ? (
                            <CountdownTimer expiryDate={status.expiryDate} />
                         ) : (
                            new Date(status.expiryDate as string).toLocaleDateString()
                         )
                       ) : '—'}
                    </TableCell>
                    <TableCell className="text-right">
                      <DataTableRowActions
                        onEdit={() => setEditingMember(member)}
                        onDelete={null}
                        deleteLabel="Delete Member"
                        extraActions={
                          <>
                            <DropdownMenuItem onSelect={() => setViewingMember(member)}>
                                <User className="mr-2 h-4 w-4 text-primary" />
                                View Profile
                            </DropdownMenuItem>

                            <DropdownMenuItem onSelect={() => setBookingMember(member)}>
                                <Calendar className="mr-2 h-4 w-4 text-primary" />
                                Create Booking
                            </DropdownMenuItem>

                            <DropdownMenuItem onSelect={() => setInvoiceMember(member)}>
                                <FileText className="mr-2 h-4 w-4 text-primary" />
                                Create Invoice
                            </DropdownMenuItem>

                            {member.walletUrl ? (
                              <DropdownMenuItem asChild>
                                <a href={member.walletUrl} target="_blank" rel="noopener noreferrer">
                                  <Wallet className="mr-2 h-4 w-4" />
                                  View Wallet Pass
                                </a>
                              </DropdownMenuItem>
                            ) : (
                              <Dialog>
                                <DialogTrigger asChild>
                                  <DropdownMenuItem onSelect={(e) => e.preventDefault()}>
                                    <Wallet className="mr-2 h-4 w-4" />
                                    Generate Wallet Pass
                                  </DropdownMenuItem>
                                </DialogTrigger>
                                <DialogContent>
                                  <DialogHeader>
                                    <DialogTitle>Generate Wallet Pass for {member.name}</DialogTitle>
                                  </DialogHeader>
                                  <WalletPassButton memberId={member.id} memberName={member.name} memberTier={member.passType || 'N/A'} loyaltyPoints={member.loyaltyPoints} />
                                </DialogContent>
                              </Dialog>
                            )}

                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              className="text-red-600 focus:text-red-600 focus:bg-red-50"
                              onSelect={() => openSafeDeleteDialog(member)}
                            >
                              <Trash2 className="mr-2 h-4 w-4" />
                              Delete Member
                            </DropdownMenuItem>
                          </>
                        }
                       />
                    </TableCell>
                    </TableRow>
                )
            })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>

    {/* Edit Member Dialog */}
    <Dialog open={!!editingMember} onOpenChange={(isOpen) => !isOpen && setEditingMember(null)}>
        <DialogContent>
            <DialogHeader>
              <DialogTitle>Edit Member</DialogTitle>
              <DialogDescription>
                Update the details for {editingMember?.name}.
              </DialogDescription>
            </DialogHeader>
            {editingMember && <EditMemberForm member={editingMember} onMemberUpdated={() => setEditingMember(null)} />}
        </DialogContent>
    </Dialog>

    {/* View Member Sidebar */}
    <MemberProfileSheet member={viewingMember} onClose={() => setViewingMember(null)} />

    {/* Full-screen Booking Form Overlay */}
    {bookingMember && (
        <BookingForm 
            onCancel={() => setBookingMember(null)} 
            initialPhone={bookingMember.phone || ''}
            initialName={bookingMember.name || ''}
            hideSidebar={true} 
        />
    )}

    {/* Invoice Builder Dialog */}
    <Dialog open={!!invoiceMember} onOpenChange={(isOpen) => !isOpen && setInvoiceMember(null)}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto" style={{ scrollbarWidth: 'thin' }}>
            <DialogHeader>
                <DialogTitle>Create Invoice for {invoiceMember?.name}</DialogTitle>
                <DialogDescription>Generate a new invoice for this member.</DialogDescription>
            </DialogHeader>
            {invoiceMember && members && products && (
                <InvoiceBuilder 
                    members={members} 
                    products={products} 
                    onInvoiceCreated={() => setInvoiceMember(null)} 
                    mode="create" 
                    invoiceToEdit={{ 
                        id: '', 
                        customerId: invoiceMember.id, 
                        items: [], 
                        subtotal: 0, 
                        tax: 0, 
                        total: 0, 
                        discount: 0, 
                        status: 'draft',
                        dueDate: new Date().toISOString(),
                        createdAt: new Date().toISOString()
                    } as any}
                />
            )}
        </DialogContent>
    </Dialog>

    {/* Safe Member Deletion Verification Dialog */}
    <Dialog
      open={!!deletingMember}
      onOpenChange={(isOpen) => {
        if (!isOpen && !isDeletingMember) {
          setDeletingMember(null);
          setDeleteSafetyReport(null);
        }
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-primary shrink-0" />
            Delete Member — {deletingMember?.name}
          </DialogTitle>
          <DialogDescription>
            Checking accounting and booking records tied to this member before allowing deletion.
          </DialogDescription>
        </DialogHeader>

        {isCheckingDeleteSafety || !deleteSafetyReport ? (
          <div className="py-8 flex flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
            <span>Verifying linked invoices, sales, quotes, and reservations...</span>
          </div>
        ) : (
          (() => {
            const hasBlockingRecords =
              deleteSafetyReport.invoicesCount > 0 ||
              deleteSafetyReport.salesCount > 0 ||
              deleteSafetyReport.quotesCount > 0 ||
              deleteSafetyReport.reservationsCount > 0;

            return (
              <div className="space-y-4 py-2 text-sm">
                {/* Pre-Flight Audit Summary Grid */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div
                    className={cn(
                      'p-3 rounded-lg border flex items-center justify-between',
                      deleteSafetyReport.invoicesCount > 0
                        ? 'bg-rose-50 border-rose-200 text-rose-900'
                        : 'bg-emerald-50/60 border-emerald-200 text-emerald-900'
                    )}
                  >
                    <span className="text-xs font-medium">Tied Invoices</span>
                    <Badge
                      variant={deleteSafetyReport.invoicesCount > 0 ? 'destructive' : 'outline'}
                      className="font-mono"
                    >
                      {deleteSafetyReport.invoicesCount}
                    </Badge>
                  </div>
                  <div
                    className={cn(
                      'p-3 rounded-lg border flex items-center justify-between',
                      deleteSafetyReport.salesCount > 0
                        ? 'bg-rose-50 border-rose-200 text-rose-900'
                        : 'bg-emerald-50/60 border-emerald-200 text-emerald-900'
                    )}
                  >
                    <span className="text-xs font-medium">Previous Sales</span>
                    <Badge
                      variant={deleteSafetyReport.salesCount > 0 ? 'destructive' : 'outline'}
                      className="font-mono"
                    >
                      {deleteSafetyReport.salesCount}
                    </Badge>
                  </div>
                  <div
                    className={cn(
                      'p-3 rounded-lg border flex items-center justify-between',
                      deleteSafetyReport.quotesCount > 0
                        ? 'bg-rose-50 border-rose-200 text-rose-900'
                        : 'bg-emerald-50/60 border-emerald-200 text-emerald-900'
                    )}
                  >
                    <span className="text-xs font-medium">Tied Quotes / Devis</span>
                    <Badge
                      variant={deleteSafetyReport.quotesCount > 0 ? 'destructive' : 'outline'}
                      className="font-mono"
                    >
                      {deleteSafetyReport.quotesCount}
                    </Badge>
                  </div>
                  <div
                    className={cn(
                      'p-3 rounded-lg border flex items-center justify-between',
                      deleteSafetyReport.reservationsCount > 0
                        ? 'bg-rose-50 border-rose-200 text-rose-900'
                        : 'bg-emerald-50/60 border-emerald-200 text-emerald-900'
                    )}
                  >
                    <span className="text-xs font-medium">Room Bookings</span>
                    <Badge
                      variant={deleteSafetyReport.reservationsCount > 0 ? 'destructive' : 'outline'}
                      className="font-mono"
                    >
                      {deleteSafetyReport.reservationsCount}
                    </Badge>
                  </div>
                </div>

                {hasBlockingRecords ? (
                  <div className="rounded-lg border border-rose-300 bg-rose-50 p-4 text-rose-950 space-y-2">
                    <p className="font-bold text-rose-900 flex items-center gap-1.5">
                      <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
                      Deletion Blocked — Accounting & History Protection
                    </p>
                    <p className="text-xs text-rose-900/90 leading-relaxed">
                      <strong>{deletingMember?.name}</strong> has linked financial or booking records. To preserve double-entry accounting integrity, tax/invoice audit trails, and historical sales data, this member cannot be deleted while linked records exist.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3.5 text-emerald-950 flex items-start gap-2.5">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                      <div className="text-xs space-y-1">
                        <p className="font-bold text-emerald-900">
                          Safe to Delete — No Linked Financial Records
                        </p>
                        <p className="text-emerald-900/85">
                          No invoices, POS sales, quotes, or room bookings are tied to this profile.
                        </p>
                      </div>
                    </div>

                    {(deleteSafetyReport.isCheckedIn || deleteSafetyReport.hasActivePass) && (
                      <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                        <strong>Note:</strong> This member currently has an active pass or check-in status ({deletingMember?.passType || 'Pass'}). Deleting them will immediately revoke their pass and check them out.
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()
        )}

        <DialogFooter className="flex flex-col sm:flex-row sm:justify-between gap-2">
          <Button
            variant="ghost"
            onClick={() => {
              setDeletingMember(null);
              setDeleteSafetyReport(null);
            }}
            disabled={isDeletingMember}
          >
            Cancel
          </Button>

          {!isCheckingDeleteSafety && deleteSafetyReport && (
            <div className="flex gap-2">
              {deleteSafetyReport.invoicesCount > 0 ||
              deleteSafetyReport.salesCount > 0 ||
              deleteSafetyReport.quotesCount > 0 ||
              deleteSafetyReport.reservationsCount > 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    const target = deletingMember;
                    setDeletingMember(null);
                    setDeleteSafetyReport(null);
                    if (target) setViewingMember(target);
                  }}
                >
                  <User className="mr-2 h-4 w-4" />
                  View Linked Records in Profile
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="destructive"
                  disabled={isDeletingMember}
                  onClick={handleConfirmDeleteMember}
                >
                  {isDeletingMember ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Trash2 className="mr-2 h-4 w-4" />
                  )}
                  Permanently Delete Member
                </Button>
              )}
            </div>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}