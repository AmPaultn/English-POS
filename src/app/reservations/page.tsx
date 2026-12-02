'use client';
import { useState, useMemo, useEffect } from 'react';
import PageHeader from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription } from "@/components/ui/dialog";
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useCollection, useFirestore, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy, addDoc, doc, updateDoc, deleteDoc, where, getDocs, serverTimestamp, writeBatch } from 'firebase/firestore';
import { PlusCircle, CheckCircle, FileText, Loader2, Pencil, Trash2, Search, Link as LinkIcon, User, Clock as ClockIcon } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormDescription } from '@/components/ui/form';
import { Resource, Reservation, Member, Product } from '@/lib/types';
import { getNextInvoiceNumber } from '@/lib/invoice-helpers';
import { Badge } from '@/components/ui/badge';
import { startOfWeek, endOfWeek, startOfDay, endOfDay, startOfMonth, endOfMonth, format } from 'date-fns';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';

const getDefaultStartTime = () => {
    const now = new Date();
    let hours = now.getHours();
    if (hours < 8 || hours >= 20) return "09:00";
    return `${hours.toString().padStart(2, '0')}:00`;
};

const DURATION_OPTIONS = [
    { v: '0.5', l: '30m' }, { v: '1', l: '1h' }, { v: '1.5', l: '1.5h' },
    { v: '2', l: '2h' }, { v: '3', l: '3h' }, { v: '4', l: '4h' },
    { v: '5', l: '5h' }, { v: '6', l: 'Full Day' }, { v: 'open', l: 'Open (Until Close)' }
];

// --- COMPACT TIMELINE COMPONENT ---
function StartTimeTimeline({ startTime, duration, onTimeChange, timeSlots }: { startTime: string, duration: string, onTimeChange: (st: string) => void, timeSlots: string[] }) {
    const blocks = Array.from({length: 49}).map((_, i) => 8 + (i * 0.25));

    const startTotal = parseInt(startTime.split(':')[0]) + parseInt(startTime.split(':')[1]) / 60;
    const durNum = duration === 'open' ? Math.max(0.25, 20 - startTotal) : parseFloat(duration) || 1;
    const endTotal = startTotal + durNum;

    const formatTime = (val: number) => {
        const h = Math.floor(val);
        const m = Math.round((val % 1) * 60);
        return `${h.toString().padStart(2,'0')}:${m.toString().padStart(2,'0')}`;
    };

    return (
        <div className="space-y-1 w-full">
            <div className="text-xs font-semibold text-slate-700 flex justify-between">
                <span>{startTime} - {duration === 'open' ? '20:00 (Close)' : formatTime(endTotal)}</span>
                <span className="text-[10px] font-normal text-slate-400 uppercase tracking-wider">Tap to change</span>
            </div>
            <div className="w-full overflow-x-auto touch-pan-x cursor-pointer rounded-lg border bg-slate-50 shadow-inner" style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
                <div className="flex min-w-[600px] h-10">
                    {blocks.map(val => {
                        if (val > 20) return null;
                        
                        const timeStr = formatTime(val);
                        const isAvailable = val < 20 && timeSlots.includes(timeStr);
                        const isSelectedStart = val === startTotal;
                        const isWithinDuration = val >= startTotal && val < endTotal;
                        const isHour = val % 1 === 0;

                        return (
                            <div 
                                key={val}
                                onClick={() => { if (isAvailable) onTimeChange(timeStr); }}
                                className={cn(
                                    "flex-1 relative border-r border-slate-200/50 transition-colors group",
                                    !isAvailable ? "bg-slate-200/40 cursor-not-allowed opacity-60" : "hover:bg-primary/20",
                                    isAvailable && isWithinDuration && !isSelectedStart && "bg-primary/20 border-primary/20",
                                    isSelectedStart && "bg-primary text-primary-foreground shadow-sm z-10 rounded-l-sm",
                                    duration === 'open' && isWithinDuration && !isSelectedStart && "bg-amber-500/20 border-amber-500/20",
                                    duration === 'open' && isSelectedStart && "bg-amber-500 text-white shadow-sm z-10 rounded-l-sm"
                                )}
                                title={timeStr}
                            >
                                {isHour && !isSelectedStart && (
                                    <div className="absolute top-0.5 left-1 text-[9px] font-bold text-slate-400 select-none pointer-events-none z-0">
                                        {Math.floor(val)}:00
                                    </div>
                                )}
                                {isSelectedStart && (
                                    <div className="absolute top-0.5 left-1 text-[9px] font-bold text-white select-none pointer-events-none z-10">
                                        {timeStr}
                                    </div>
                                )}
                            </div>
                        )
                    })}
                </div>
            </div>
        </div>
    )
}

async function checkQuota(firestore: any, member: Member, resource: Resource, date: Date, duration: number, excludeId?: string): Promise<string | null> {
    if (!member.passType) return null; 

    const passStart = member.passStartDate ? new Date(member.passStartDate) : new Date(0);
    const passEnd = member.passExpiryDate ? new Date(member.passExpiryDate) : new Date(8640000000000000);

    if (date < startOfDay(passStart) || date > endOfDay(passEnd)) {
         return `Pass Inactive: ${member.name}'s pass is not valid on ${format(date, 'MMM d, yyyy')}. (Pass Expires: ${format(passEnd, 'MMM d, yyyy')}).`;
    }

    const pQ = query(collection(firestore, 'saleableItems'), where('name', '==', member.passType));
    const pSnap = await getDocs(pQ);
    if (pSnap.empty) return null;
    
    const product = pSnap.docs[0].data() as Product;
    
    let limit = 0;
    let typeName = '';
    let startBound, endBound;

    if (resource.type === 'booth') {
        limit = product.includedBoothHoursPerDay || 0;
        typeName = 'Call Box (Daily)';
        startBound = startOfDay(date);
        endBound = endOfDay(date);
    } else if (resource.type === 'meeting') {
        limit = product.includedMeetingRoomHoursPerWeek || 0;
        typeName = 'Meeting Room (Weekly)';
        startBound = startOfWeek(date, { weekStartsOn: 1 });
        endBound = endOfWeek(date, { weekStartsOn: 1 });
    } else if (resource.type === 'conference') {
        limit = product.includedConferenceRoomHoursPerPass || 0;
        typeName = 'Conference Room (Per Pass)';
        startBound = passStart;
        endBound = passEnd;
    } else {
        return null;
    }

    if (limit === 0) return null;

    const q = query(
        collection(firestore, 'reservations'), 
        where('memberId', '==', member.id), 
        where('startTime', '>=', startBound.toISOString()), 
        where('startTime', '<=', endBound.toISOString())
    );
    const snapshot = await getDocs(q);

    const resQ = query(collection(firestore, 'resources'), where('type', '==', resource.type));
    const resSnap = await getDocs(resQ);
    const validResourceIds = new Set(resSnap.docs.map(d => d.id));

    let usedHours = 0;
    snapshot.forEach(doc => {
        if (doc.id === excludeId) return; 
        const data = doc.data();
        if (validResourceIds.has(data.resourceId) && data.status !== 'cancelled' && data.status !== 'refunded') {
            usedHours += (new Date(data.endTime).getTime() - new Date(data.startTime).getTime()) / 36e5;
        }
    });

    if (usedHours + duration > limit) {
         return `Quota Exceeded: The ${member.passType} includes ${limit} hrs for ${typeName}. Used: ${usedHours.toFixed(1)} hrs.`;
    }

    return null;
}

const bookingSchema = z.object({
    phone: z.string().min(1, "Phone number is required"),
    guestName: z.string().optional(),
    resourceId: z.string().min(1),
    date: z.string().min(1),
    startTime: z.string().min(1),
    duration: z.string().min(1),
});

function BookingForm({ members, resources, onSuccess, reservationToEdit }: { members: Member[], resources: Resource[], onSuccess: () => void, reservationToEdit?: Reservation }) {
    const firestore = useFirestore();
    const { toast } = useToast();
    const [isLoading, setIsLoading] = useState(false);
    const [foundMember, setFoundMember] = useState<Member | null>(null);
    const [quotaStats, setQuotaStats] = useState<{
        booth: { used: number, limit: number },
        meeting: { used: number, limit: number },
        conference: { used: number, limit: number },
        isPassActive: boolean
    } | null>(null);

    const form = useForm<z.infer<typeof bookingSchema>>({
        resolver: zodResolver(bookingSchema),
        defaultValues: reservationToEdit ? {
            phone: reservationToEdit.guestPhone || members.find(m => m.id === reservationToEdit.memberId)?.phone || '',
            guestName: reservationToEdit.guestName || '',
            resourceId: reservationToEdit.resourceId || '',
            date: new Date(reservationToEdit.startTime).toISOString().split('T')[0],
            startTime: new Date(reservationToEdit.startTime).toLocaleTimeString('en-GB', {hour:'2-digit', minute:'2-digit'}),
            duration: String((new Date(reservationToEdit.endTime).getTime() - new Date(reservationToEdit.startTime).getTime()) / 36e5)
        } : { duration: "1", phone: '', guestName: '', resourceId: '', date: new Date().toISOString().split('T')[0], startTime: getDefaultStartTime() }
    });

    const phoneValue = form.watch('phone');
    const dateValue = form.watch('date');
    const startTimeValue = form.watch('startTime');

    const timeSlots = useMemo(() => {
        const now = new Date();
        const selectedDate = new Date(dateValue);
        const isToday = selectedDate.toDateString() === now.toDateString();
        const currentHour = now.getHours();
        const currentMinute = now.getMinutes();

        return Array.from({ length: 4 * 12 + 1 }).map((_, i) => {
            const totalMinutes = (8 * 60) + (i * 15);
            const hours = Math.floor(totalMinutes / 60);
            const minutes = totalMinutes % 60;
            if(hours >= 20 && minutes > 0) return null;

            if (isToday && !reservationToEdit) {
                if (hours < currentHour || (hours === currentHour && minutes <= currentMinute)) {
                    return null;
                }
            }
            return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
        }).filter(Boolean) as string[];
    }, [dateValue, reservationToEdit]);

    useEffect(() => {
        if (timeSlots.length > 0 && !timeSlots.includes(startTimeValue)) {
            form.setValue('startTime', timeSlots[0]);
        }
    }, [timeSlots, startTimeValue, form]);

    useMemo(() => {
        if (!phoneValue) { setFoundMember(null); return; }
        const cleanPhone = phoneValue.replace(/\s/g, '');
        const match = members.find(m => (m.phone || '').replace(/\s/g, '') === cleanPhone);
        setFoundMember(match || null);
    }, [phoneValue, members]);

    useEffect(() => {
        async function fetchQuotaStats() {
            if (!firestore || !foundMember || !foundMember.passType) { setQuotaStats(null); return; }

            const selectedDate = dateValue ? new Date(dateValue + 'T12:00:00') : new Date();
            const passStart = foundMember.passStartDate ? new Date(foundMember.passStartDate) : new Date(0);
            const passEnd = foundMember.passExpiryDate ? new Date(foundMember.passExpiryDate) : new Date(8640000000000000);

            const isPassActive = selectedDate >= startOfDay(passStart) && selectedDate <= endOfDay(passEnd);

            const pQ = query(collection(firestore, 'saleableItems'), where('name', '==', foundMember.passType));
            const pSnap = await getDocs(pQ);
            if (pSnap.empty) return;
            const product = pSnap.docs[0].data() as Product;

            const q = query(collection(firestore, 'reservations'), where('memberId', '==', foundMember.id));
            const resSnap = await getDocs(q);

            const rscQ = query(collection(firestore, 'resources'));
            const rscSnap = await getDocs(rscQ);
            const resourceMap = new Map(rscSnap.docs.map(d => [d.id, d.data().type]));

            let boothUsed = 0, meetingUsed = 0, confUsed = 0;
            
            const dayStart = startOfDay(selectedDate), dayEnd = endOfDay(selectedDate);
            const weekStart = startOfWeek(selectedDate, { weekStartsOn: 1 }), weekEnd = endOfWeek(selectedDate, { weekStartsOn: 1 });

            resSnap.forEach(doc => {
                if (reservationToEdit && doc.id === reservationToEdit.id) return;
                const data = doc.data();
                if (data.status !== 'cancelled' && data.status !== 'refunded') {
                    const resStart = new Date(data.startTime);
                    const dur = (new Date(data.endTime).getTime() - resStart.getTime()) / 36e5;
                    const rType = resourceMap.get(data.resourceId);

                    if (rType === 'booth' && resStart >= dayStart && resStart <= dayEnd) boothUsed += dur;
                    if (rType === 'meeting' && resStart >= weekStart && resStart <= weekEnd) meetingUsed += dur;
                    if (rType === 'conference' && resStart >= passStart && resStart <= passEnd) confUsed += dur;
                }
            });

            setQuotaStats({
                booth: { used: boothUsed, limit: product.includedBoothHoursPerDay || 0 },
                meeting: { used: meetingUsed, limit: product.includedMeetingRoomHoursPerWeek || 0 },
                conference: { used: confUsed, limit: product.includedConferenceRoomHoursPerPass || 0 },
                isPassActive
            });
        }
        fetchQuotaStats();
    }, [foundMember, dateValue, firestore, reservationToEdit]);

    const onSubmit = async (values: z.infer<typeof bookingSchema>) => {
        if(!firestore) return;
        setIsLoading(true);
        try {
            const startDateTime = new Date(`${values.date}T${values.startTime}`);
            
            let calculatedDuration = 1;
            if (values.duration === 'open') {
                const closingTime = new Date(`${values.date}T20:00:00`); 
                calculatedDuration = (closingTime.getTime() - startDateTime.getTime()) / 36e5;
                if (calculatedDuration <= 0) calculatedDuration = 1; 
            } else {
                calculatedDuration = parseFloat(values.duration) || 1;
            }

            const endDateTime = new Date(startDateTime.getTime() + calculatedDuration * 60 * 60 * 1000);
            
            const resource = resources.find(r => r.id === values.resourceId);
            if (!resource) throw new Error("Resource not found");

            let memberId = foundMember?.id || 'guest';
            let guestName = values.guestName || (foundMember ? foundMember.name : 'Unknown Guest');
            let guestPhone = values.phone;
            
            if (foundMember) {
                const quotaError = await checkQuota(firestore, foundMember, resource, startDateTime, calculatedDuration, reservationToEdit?.id);
                if (quotaError) {
                    const proceed = confirm(`${quotaError}\n\nDo you want to proceed anyway (billable)?`);
                    if (!proceed) {
                        setIsLoading(false);
                        return;
                    }
                }
            }

            const totalPrice = calculatedDuration * resource.ratePerHour;

            const reservationData = {
                resourceId: values.resourceId,
                memberId,
                guestName,
                guestPhone,
                startTime: startDateTime.toISOString(),
                endTime: endDateTime.toISOString(),
                status: 'active',
                totalPrice,
                invoiceId: null
            };

            if (reservationToEdit) {
                await updateDoc(doc(firestore, 'reservations', reservationToEdit.id), reservationData);
                toast({ title: "Updated", description: "Reservation updated." });
            } else {
                await addDoc(collection(firestore, 'reservations'), reservationData);
                toast({ title: "Booked", description: "Reservation created." });
            }
            onSuccess();
        } catch(e: any) {
            toast({ variant: "destructive", title: "Error", description: e.message });
        } finally {
            setIsLoading(false);
        }
    }

    return (
        <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4 bg-muted/50 p-4 rounded-xl border">
                    <FormField control={form.control} name="phone" render={({field}) => (
                        <FormItem>
                            <FormLabel className="text-xs uppercase">Phone</FormLabel>
                            <FormControl>
                                <div className="relative">
                                    <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-muted-foreground"/>
                                    <Input {...field} value={field.value ?? ''} placeholder="50 123 456" className="pl-8 h-9 text-sm bg-white" />
                                </div>
                            </FormControl>
                            <FormMessage/>
                        </FormItem>
                    )} />
                    
                    <FormField control={form.control} name="guestName" render={({field}) => (
                        <FormItem>
                            <FormLabel className="text-xs uppercase">Name</FormLabel>
                            <FormControl>
                                <Input {...field} value={field.value ?? ''} placeholder="Jane Doe" className="h-9 text-sm bg-white" disabled={!!foundMember} />
                            </FormControl>
                            <FormMessage/>
                        </FormItem>
                    )} />

                    <FormField control={form.control} name="resourceId" render={({field}) => (
                        <FormItem>
                            <FormLabel className="text-xs uppercase">Resource</FormLabel>
                            <Select onValueChange={field.onChange} defaultValue={field.value || undefined} value={field.value || undefined}>
                                <FormControl><SelectTrigger className="h-9 text-sm bg-white"><SelectValue placeholder="Select Space"/></SelectTrigger></FormControl>
                                <SelectContent>{resources.map(r => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}</SelectContent>
                            </Select>
                            <FormMessage/>
                        </FormItem>
                    )} />

                    <FormField control={form.control} name="date" render={({field}) => (
                        <FormItem>
                            <FormLabel className="text-xs uppercase">Date</FormLabel>
                            <FormControl>
                                <Input type="date" {...field} value={field.value ?? ''} className="h-9 text-sm bg-white" min={!reservationToEdit ? new Date().toISOString().split('T')[0] : undefined} />
                            </FormControl>
                            <FormMessage/>
                        </FormItem>
                    )} />
                </div>

                {/* Quota Alert Row */}
                {foundMember && quotaStats && (
                    <div className="flex gap-4 items-center bg-blue-50 border border-blue-100 p-2 rounded-lg px-4">
                        <CheckCircle className="w-4 h-4 text-blue-600"/>
                        <span className="text-sm font-medium text-blue-800">Member: {foundMember.name}</span>
                        {!quotaStats.isPassActive ? (
                            <Badge variant="destructive" className="ml-auto">Pass Inactive</Badge>
                        ) : (
                            <div className="flex gap-3 ml-auto">
                                {quotaStats.booth.limit > 0 && <span className="text-xs text-blue-700 font-medium">Booth: {quotaStats.booth.used.toFixed(1)}/{quotaStats.booth.limit}h</span>}
                                {quotaStats.meeting.limit > 0 && <span className="text-xs text-blue-700 font-medium">Meeting: {quotaStats.meeting.used.toFixed(1)}/{quotaStats.meeting.limit}h</span>}
                                {quotaStats.conference.limit > 0 && <span className="text-xs text-blue-700 font-medium">Conf: {quotaStats.conference.used.toFixed(1)}/{quotaStats.conference.limit}h</span>}
                            </div>
                        )}
                    </div>
                )}

                {/* Timeline Full Width */}
                <FormField control={form.control} name="startTime" render={({field}) => (
                    <FormItem>
                        <FormControl>
                            <StartTimeTimeline 
                                startTime={field.value} 
                                duration={form.watch('duration')} 
                                onTimeChange={field.onChange} 
                                timeSlots={timeSlots}
                            />
                        </FormControl>
                        <FormMessage/>
                    </FormItem>
                )} />

                {/* Duration Buttons */}
                <FormField control={form.control} name="duration" render={({field}) => (
                    <FormItem>
                        <div className="flex flex-wrap gap-2">
                            {DURATION_OPTIONS.map(opt => (
                                <Button
                                    key={opt.v}
                                    type="button"
                                    variant={String(field.value) === opt.v ? 'default' : 'outline'}
                                    className={cn("h-8 text-xs font-medium px-4 shadow-none transition-none", String(field.value) === opt.v ? "bg-primary text-primary-foreground" : "text-slate-600 border-slate-200 hover:bg-slate-50")}
                                    onClick={() => field.onChange(opt.v)}
                                >
                                    {opt.l}
                                </Button>
                            ))}
                            {field.value && !['0.5','1','1.5','2','3','4','5','6','open'].includes(String(field.value)) && (
                                <Button type="button" variant="default" className="h-8 text-xs font-medium">Custom ({Number(field.value).toFixed(2)} hrs)</Button>
                            )}
                        </div>
                        <FormMessage/>
                    </FormItem>
                )} />

                <div className="pt-2">
                    <Button type="submit" disabled={isLoading} className="w-full h-12 text-lg font-bold">
                        {isLoading ? <Loader2 className="animate-spin"/> : reservationToEdit ? 'Save Changes' : 'Create Reservation'}
                    </Button>
                </div>
            </form>
        </Form>
    )
}

// --- NEW COMPONENT: Checkout Confirmation Dialog ---
function CheckoutDialog({ reservation, resources, onClose }: { reservation: Reservation, resources: Resource[], onClose: () => void }) {
    const firestore = useFirestore();
    const { toast } = useToast();
    
    const start = new Date(reservation.startTime);
    const schedEnd = new Date(reservation.endTime);
    const resource = resources?.find((r) => r.id === reservation.resourceId);

    const [endDateTime, setEndDateTime] = useState<Date>(new Date());
    const [isSubmitting, setIsSubmitting] = useState(false);

    let actualHours = (endDateTime.getTime() - start.getTime()) / 36e5;
    if (actualHours < 0.25) actualHours = 0.25;

    // Preserve price logic: If it was free (quota), it stays free. Otherwise calculate exactly.
    let finalPrice = reservation.totalPrice;
    if (reservation.totalPrice > 0 && resource) {
        finalPrice = actualHours * resource.ratePerHour;
    }

    const handleCheckout = async () => {
        if (!firestore) return;
        setIsSubmitting(true);
        try {
             await updateDoc(doc(firestore, 'reservations', reservation.id), {
                 status: 'completed',
                 endTime: endDateTime.toISOString(),
                 totalPrice: finalPrice
             });
             toast({ title: 'Checked Out', description: `Final duration: ${actualHours.toFixed(2)} hrs.`});
             onClose();
        } catch (e: any) {
             toast({ variant: 'destructive', title: 'Error', description: e.message });
        } finally {
             setIsSubmitting(false);
        }
    };

    return (
        <DialogContent className="sm:max-w-[425px]">
            <DialogHeader>
                <DialogTitle>Check Out Reservation</DialogTitle>
                <DialogDescription>Confirm the final end time for this booking to calculate the correct invoice.</DialogDescription>
            </DialogHeader>

            <div className="grid gap-4 py-4">
                <div className="flex justify-between text-sm">
                    <span className="text-slate-500">Start Time:</span>
                    <span className="font-medium">{format(start, 'HH:mm')}</span>
                </div>

                <div className="space-y-2">
                    <Label>Final End Time</Label>
                    <div className="flex gap-2">
                        <Input
                            type="time"
                            value={format(endDateTime, 'HH:mm')}
                            onChange={(e) => {
                                if (!e.target.value) return;
                                const [h, m] = e.target.value.split(':');
                                const d = new Date(endDateTime);
                                d.setHours(parseInt(h), parseInt(m), 0, 0);
                                setEndDateTime(d);
                            }}
                            className="flex-1"
                        />
                        <Button variant="outline" onClick={() => setEndDateTime(schedEnd)} title="Scheduled">Sched ({format(schedEnd, 'HH:mm')})</Button>
                        <Button variant="outline" onClick={() => setEndDateTime(new Date())}>Now</Button>
                    </div>
                </div>

                <div className="bg-slate-50 p-4 rounded-lg space-y-2 border">
                    <div className="flex justify-between text-sm">
                        <span className="text-slate-500">Final Duration:</span>
                        <span className="font-medium">{actualHours.toFixed(2)} hrs</span>
                    </div>
                    <div className="flex justify-between text-sm">
                        <span className="text-slate-500">Final Cost:</span>
                        <span className="font-bold text-primary">{finalPrice.toFixed(2)} TND</span>
                    </div>
                </div>
            </div>

            <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={onClose}>Cancel</Button>
                <Button onClick={handleCheckout} disabled={isSubmitting}>
                    {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}
                    Complete & Check Out
                </Button>
            </div>
        </DialogContent>
    )
}

export default function ReservationsPage() {
    const firestore = useFirestore();
    const { toast } = useToast();
    const [isCreateOpen, setIsCreateOpen] = useState(false);
    const [editItem, setEditItem] = useState<Reservation | null>(null);
    const [checkoutItem, setCheckoutItem] = useState<Reservation | null>(null);

    const resQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'reservations'), orderBy('startTime', 'desc')) : null, [firestore]);
    const memQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'members')) : null, [firestore]);
    const rscQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'resources')) : null, [firestore]);

    const { data: reservations } = useCollection<Reservation>(resQuery);
    const { data: members } = useCollection<Member>(memQuery);
    const { data: resources } = useCollection<Resource>(rscQuery);

    const getResourceName = (id: string) => resources?.find(r => r.id === id)?.name || 'Unknown';
    
    const getDisplayName = (res: Reservation) => {
        if (res.memberId !== 'guest') {
            const mem = members?.find(m => m.id === res.memberId);
            if (mem) return { name: mem.name, type: 'member', sub: mem.phone };
        }
        return { name: res.guestName || 'Unknown Guest', type: 'guest', sub: res.guestPhone };
    };

    const findMemberMatch = (res: Reservation) => {
        if (!res.guestPhone || !members) return null;
        const cleanResPhone = res.guestPhone.replace(/\s/g, '');
        return members.find(m => (m.phone || '').replace(/\s/g, '') === cleanResPhone);
    };

    const handleConfirm = async (reservationToConfirm: Reservation) => {
        if(!firestore) return;
        
        const q = query(
            collection(firestore, 'reservations'),
            where('resourceId', '==', reservationToConfirm.resourceId),
            where('status', 'in', ['active', 'confirmed'])
        );
        
        const snapshot = await getDocs(q);
        
        const newStart = new Date(reservationToConfirm.startTime).getTime();
        const newEnd = new Date(reservationToConfirm.endTime).getTime();

        const conflicts = snapshot.docs.filter(d => {
            if (d.id === reservationToConfirm.id) return false; 
            const data = d.data();
            const existStart = new Date(data.startTime).getTime();
            const existEnd = new Date(data.endTime).getTime();
            return (newStart < existEnd) && (newEnd > existStart);
        });

        if (conflicts.length > 0) {
            toast({ variant: "destructive", title: "Conflict Detected", description: "This time slot is already occupied." });
            return;
        }

        let finalMemberId = reservationToConfirm.memberId;
        const potentialMatch = findMemberMatch(reservationToConfirm);

        if (reservationToConfirm.memberId === 'guest' && potentialMatch) {
            finalMemberId = potentialMatch.id;
            toast({ title: "Member Linked", description: `Reservation tied to ${potentialMatch.name}` });
        }

        await updateDoc(doc(firestore, 'reservations', reservationToConfirm.id), { 
            status: 'active',
            memberId: finalMemberId 
        });
        toast({ title: "Confirmed", description: "Reservation is now active." });
    }

    const handleBill = async (reservation: Reservation) => {
        if (!firestore) return;
        try {
            const newInvoiceId = await getNextInvoiceNumber();
            const batch = writeBatch(firestore);

            const invoiceRef = doc(firestore, 'invoices', newInvoiceId);
            batch.set(invoiceRef, {
                id: newInvoiceId,
                customerId: reservation.memberId === 'guest' ? '' : reservation.memberId,
                items: [{
                    description: `Reservation: ${getResourceName(reservation.resourceId)}`,
                    quantity: 1,
                    unitPrice: reservation.totalPrice,
                    productId: 'custom'
                }],
                subtotal: reservation.totalPrice,
                tax: 0,
                total: reservation.totalPrice,
                status: 'draft',
                createdAt: serverTimestamp(),
                dueDate: new Date().toISOString(),
            });

            const reservationRef = doc(firestore, 'reservations', reservation.id);
            batch.update(reservationRef, { status: 'billed', invoiceId: newInvoiceId });

            await batch.commit();
            toast({ title: "Invoiced", description: `Draft invoice #${newInvoiceId} created.` });
        } catch (e: any) {
            toast({ variant: "destructive", title: "Error", description: e.message });
        }
    };

    const handleDelete = async (id: string) => {
        if(!firestore || !confirm("Delete this reservation?")) return;
        await deleteDoc(doc(firestore, 'reservations', id));
        toast({ title: "Deleted", description: "Reservation removed." });
    }

    return (
        <div className="flex flex-col gap-4">
            <PageHeader title="Reservations & Bookings">
                <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
                    <DialogTrigger asChild><Button><PlusCircle className="mr-2"/> New Booking</Button></DialogTrigger>
                    <DialogContent className="max-w-4xl">
                        <DialogHeader><DialogTitle>New Reservation</DialogTitle></DialogHeader>
                        {members && resources && <BookingForm members={members} resources={resources} onSuccess={() => setIsCreateOpen(false)} />}
                    </DialogContent>
                </Dialog>
            </PageHeader>

            <Dialog open={!!editItem} onOpenChange={(open) => !open && setEditItem(null)}>
                <DialogContent className="max-w-4xl">
                    <DialogHeader><DialogTitle>Edit Reservation</DialogTitle></DialogHeader>
                    {editItem && members && resources && (
                        <BookingForm 
                            members={members} 
                            resources={resources} 
                            reservationToEdit={editItem} 
                            onSuccess={() => setEditItem(null)} 
                        />
                    )}
                </DialogContent>
            </Dialog>

            {/* NEW: Checkout Confirmation Dialog */}
            <Dialog open={!!checkoutItem} onOpenChange={(o) => !o && setCheckoutItem(null)}>
                {checkoutItem && resources && (
                    <CheckoutDialog 
                        reservation={checkoutItem} 
                        resources={resources} 
                        onClose={() => setCheckoutItem(null)} 
                    />
                )}
            </Dialog>

            <Card>
                <CardHeader><CardTitle>Booking History</CardTitle></CardHeader>
                <CardContent>
                    <Table>
                        <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Time</TableHead><TableHead>Resource</TableHead><TableHead>User</TableHead><TableHead>Cost</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
                        <TableBody>
                            {reservations?.map(res => {
                                const start = new Date(res.startTime);
                                const end = new Date(res.endTime);
                                const display = getDisplayName(res);
                                const potentialMatch = findMemberMatch(res);
                                
                                return (
                                    <TableRow key={res.id}>
                                        <TableCell>{start.toLocaleDateString()}</TableCell>
                                        <TableCell>{start.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})} - {end.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</TableCell>
                                        <TableCell>{getResourceName(res.resourceId)}</TableCell>
                                        <TableCell>
                                            <div className="flex flex-col">
                                                <span className="font-medium flex items-center gap-1">
                                                    {display.name}
                                                    {res.memberId === 'guest' && potentialMatch && (
                                                        <span className="text-xs bg-green-100 text-green-700 px-1 rounded flex items-center" title="Matches existing member!">
                                                            <LinkIcon className="w-3 h-3 mr-1"/> Match found
                                                        </span>
                                                    )}
                                                </span>
                                                <span className="text-xs text-muted-foreground">{display.sub}</span>
                                            </div>
                                        </TableCell>
                                        <TableCell>{res.totalPrice.toFixed(2)} TND</TableCell>
                                        <TableCell>
                                            <Badge variant={
                                                res.status === 'active' ? 'default' : 
                                                res.status === 'completed' ? 'secondary' : 
                                                res.status === 'billed' ? 'outline' : 
                                                'destructive'
                                            }>
                                                {res.status.toUpperCase()}
                                            </Badge>
                                        </TableCell>
                                        <TableCell className="text-right flex justify-end gap-2">
                                            {res.status === 'pending' && (
                                                <Button size="icon" variant="default" className="bg-green-600 hover:bg-green-700" onClick={() => handleConfirm(res)} title={potentialMatch ? "Link Member & Confirm" : "Confirm"}>
                                                    <CheckCircle className="w-4 h-4" />
                                                </Button>
                                            )}
                                            <Button size="icon" variant="ghost" onClick={() => setEditItem(res)} title="Edit"><Pencil className="w-4 h-4"/></Button>
                                            {res.status === 'active' && (
                                                <Button size="icon" variant="ghost" className="text-blue-600" onClick={() => setCheckoutItem(res)} title="Check Out / Stop Clock">
                                                    <CheckCircle className="w-4 h-4"/>
                                                </Button>                                            
                                            )}
                                            {res.status === 'completed' && !res.invoiceId && (
                                                <Button size="icon" variant="ghost" onClick={() => handleBill(res)} title="Create Invoice"><FileText className="w-4 h-4"/></Button>
                                            )}
                                            <Button size="icon" variant="ghost" className="text-red-500 hover:text-red-700" onClick={() => handleDelete(res.id)} title="Delete"><Trash2 className="w-4 h-4"/></Button>
                                        </TableCell>
                                    </TableRow>
                                )
                            })}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>
        </div>
    )
}