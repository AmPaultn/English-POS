'use client';

import { useState, useEffect, useRef } from 'react';
import {
    Card,
    CardContent,
    CardHeader,
    CardTitle,
    CardDescription,
} from '@/components/ui/card';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import PageHeader from '@/components/layout/page-header';
import {
    Users,
    Monitor,
    Calendar,
    Clock,
    AlertCircle,
    CheckCircle2,
    TrendingUp,
    Search,
    Building2,
} from 'lucide-react';
import type { Sale, Member, Reservation, ScheduleEntry, Staff, ShiftType, ShiftAssignment, Product } from '@/lib/types';
import SalesChart from '@/components/dashboard/sales-chart';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, orderBy, onSnapshot, doc, where, updateDoc, increment, writeBatch } from 'firebase/firestore';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { format, startOfDay, endOfDay, addDays, isSameDay, isWithinInterval, subDays } from 'date-fns';
import { useToast } from '@/hooks/use-toast';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { MapPin } from 'lucide-react';
import { useDeskAreas } from '@/lib/use-desk-areas';

// Helper to safely parse Firestore Timestamps or ISO strings
const formatDashboardDate = (timestamp: any) => {
    if (!timestamp) return 'N/A';
    if (typeof timestamp.toDate === 'function') return format(timestamp.toDate(), 'MMM d, p');
    try { return format(new Date(timestamp), 'MMM d, p'); } catch { return 'Invalid'; }
};

// --- SUB-COMPONENT: Flex Pass Tracker ---
function FlexPassTracker({ members }: { members: Member[] }) {
    const firestore = useFirestore();
    const { toast } = useToast();
    const [search, setSearch] = useState('');

    const now = new Date();
    const filtered = members.filter(m => {
        const isFlex = m.passType?.toLowerCase().includes('flex') || m.passType?.toLowerCase().includes('pack');
        if (!isFlex) return false;
        // Only show active (non-expired) flex members
        const expiry = m.passExpiryDate ? new Date(m.passExpiryDate) : null;
        if (!expiry || expiry < now) return false;
        return m.name.toLowerCase().includes(search.toLowerCase());
    }).slice(0, 10);

    const handleMarkDay = async (member: Member) => {
        if (!firestore) return;
        if ((member.remainingPasses || 0) <= 0) {
            toast({ variant: 'destructive', title: 'No Passes Left', description: `${member.name} has exhausted their pass.` });
            return;
        }

        try {
            await updateDoc(doc(firestore, 'members', member.id), {
                remainingPasses: increment(-1),
                isCheckedIn: true,
                checkInTime: new Date().toISOString(),
                checkedInAt: new Date().toISOString(),
                roomAssignment: 'open_space' // Default for flex
            });
            toast({ title: 'Success', description: `Marked day for ${member.name}. ${(member.remainingPasses || 0) - 1} left.` });
        } catch (e: any) {
            toast({ variant: 'destructive', title: 'Error', description: e.message });
        }
    };

    return (
        <Card className="flex flex-col h-full border-none shadow-md bg-white/50 ring-1 ring-slate-200 overflow-hidden">
            <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                    <div>
                        <CardTitle className="text-lg flex items-center gap-2">
                            <CheckCircle2 className="w-5 h-5 text-indigo-500" /> Flex Pass Tracker
                        </CardTitle>
                        <CardDescription>Mark usage for flex members.</CardDescription>
                    </div>
                </div>
                <div className="relative mt-2">
                    <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                        placeholder="Search flex members..."
                        className="pl-8 h-9 text-sm bg-white/80 border-slate-200"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                </div>
            </CardHeader>
            <CardContent className="p-0 flex-grow">
                <ScrollArea className="h-[240px]">
                    <Table>
                        <TableBody>
                            {filtered.length === 0 ? (
                                <TableRow><TableCell className="text-center py-8 text-muted-foreground italic">No flex members found.</TableCell></TableRow>
                            ) : filtered.map(m => (
                                <TableRow key={m.id} className="hover:bg-slate-50/50">
                                    <TableCell className="py-2">
                                        <div className="font-semibold text-sm">{m.name}</div>
                                        <div className="text-[10px] text-muted-foreground uppercase tracking-wider">{m.passType}</div>
                                    </TableCell>
                                    <TableCell className="py-2 text-center">
                                        <Badge variant="outline" className="bg-white font-bold text-indigo-600">
                                            {m.remainingPasses ?? 0}
                                        </Badge>
                                    </TableCell>
                                    <TableCell className="py-2 text-right text-xs">
                                        <Button
                                            size="sm"
                                            variant="ghost"
                                            className="h-8 text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 font-bold"
                                            onClick={() => handleMarkDay(m)}
                                            disabled={m.isCheckedIn}
                                        >
                                            {m.isCheckedIn ? 'In' : 'Mark'}
                                        </Button>
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </ScrollArea>
            </CardContent>
        </Card>
    );
}

// --- SUB-COMPONENT: 5-Hour Month Pass Tracker ---
function FiveHourPassTracker({ members, products }: { members: Member[]; products: Product[] }) {
    const firestore = useFirestore();
    const { toast } = useToast();
    const { deskAreas, promptAfterCheckout, getDeskAreaName } = useDeskAreas();
    const [roomSelectMember, setRoomSelectMember] = useState<Member | null>(null);

    const now = new Date();
    const activeMembers = members.filter(m => {
        // Match month pass members with "5 Hour" or "5 Hr" in their pass name
        const is5Hour = m.passType?.toLowerCase().includes('5 hour') || m.passType?.toLowerCase().includes('5 hr') || m.passType?.toLowerCase().includes('5h') || m.passType?.toLowerCase().includes('half') || m.passType?.toLowerCase().includes('part');
        const isMonthlyOrTwoWeek = m.passType?.toLowerCase().includes('month') || m.passType?.toLowerCase().includes('two') || m.passType?.toLowerCase().includes('week');
        if (!(is5Hour && isMonthlyOrTwoWeek)) return false;
        const expiry = m.passExpiryDate ? new Date(m.passExpiryDate) : null;
        return expiry && expiry > now;
    });

    const handleCheckInWithRoom = async (member: Member, room: string) => {
        if (!firestore) return;
        try {
            await updateDoc(doc(firestore, 'members', member.id), {
                isCheckedIn: true,
                checkInTime: new Date().toISOString(),
                checkedInAt: new Date().toISOString(),
                roomAssignment: room,
            });
            toast({ title: 'Checked In', description: `${member.name} assigned to ${getDeskAreaName(room)}.` });
        } catch (e: any) {
            toast({ variant: 'destructive', title: 'Error', description: e.message });
        } finally {
            setRoomSelectMember(null);
        }
    };

    const handleCheckOut = async (member: Member) => {
        if (!firestore) return;
        try {
            await updateDoc(doc(firestore, 'members', member.id), {
                isCheckedIn: false,
                roomAssignment: null,
            });
            toast({ title: 'Checked Out', description: `${member.name} has been checked out.` });
        } catch (e: any) {
            toast({ variant: 'destructive', title: 'Error', description: e.message });
        }
    };

    return (
        <>
            <Card className="flex flex-col h-full border-none shadow-md bg-white/50 ring-1 ring-slate-200 overflow-hidden">
                <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                        <div>
                            <CardTitle className="text-lg flex items-center gap-2">
                                <Clock className="w-5 h-5 text-amber-500" /> 5-Hour Members
                            </CardTitle>
                            <CardDescription>Monthly 5-hour pass holders.</CardDescription>
                        </div>
                        <Badge variant="outline" className="font-bold">{activeMembers.length}</Badge>
                    </div>
                </CardHeader>
                <CardContent className="p-0 flex-grow">
                    <ScrollArea className="h-[240px]">
                        <Table>
                            <TableBody>
                                {activeMembers.length === 0 ? (
                                    <TableRow><TableCell className="text-center py-8 text-muted-foreground italic">No active 5-hour members.</TableCell></TableRow>
                                ) : activeMembers.map(m => (
                                    <TableRow key={m.id} className="hover:bg-slate-50/50">
                                        <TableCell className="py-2">
                                            <div className="font-semibold text-sm">{m.name}</div>
                                            <div className="text-[10px] text-muted-foreground uppercase tracking-wider">{m.passType}</div>
                                        </TableCell>
                                        <TableCell className="py-2 text-center">
                                            {m.roomAssignment ? (
                                                <Badge variant="secondary" className="text-[9px]">
                                                    {getDeskAreaName(m.roomAssignment)}
                                                </Badge>
                                            ) : (
                                                <Badge variant="outline" className="text-[9px] text-slate-400">—</Badge>
                                            )}
                                        </TableCell>
                                        <TableCell className="py-2 text-right text-xs">
                                            {m.isCheckedIn ? (
                                                <div className="flex items-center justify-end gap-2">
                                                    <Badge variant="default" className="text-[9px] bg-green-600">In</Badge>
                                                    <Button
                                                        size="sm"
                                                        variant="ghost"
                                                        className="h-6 px-2 text-slate-500 hover:text-slate-700 hover:bg-slate-100 text-[10px]"
                                                        onClick={() => handleCheckOut(m)}
                                                    >
                                                        Out
                                                    </Button>
                                                </div>
                                            ) : (
                                                <Button
                                                    size="sm"
                                                    variant="ghost"
                                                    className="h-8 text-amber-600 hover:text-amber-700 hover:bg-amber-50 font-bold"
                                                    onClick={() => {
                                                        const matchedProd = products.find(p => p.name === m.passType);
                                                        if (matchedProd?.defaultDeskAreaId) {
                                                            handleCheckInWithRoom(m, matchedProd.defaultDeskAreaId);
                                                        } else if (!promptAfterCheckout || deskAreas.length <= 1) {
                                                            handleCheckInWithRoom(m, deskAreas[0]?.id || 'open_space');
                                                        } else {
                                                            setRoomSelectMember(m);
                                                        }
                                                    }}
                                                >
                                                    Check In
                                                </Button>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </ScrollArea>
                </CardContent>
            </Card>
            <Dialog open={!!roomSelectMember} onOpenChange={(o) => !o && setRoomSelectMember(null)}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Select Desk Location</DialogTitle>
                        <DialogDescription>
                            Where would {roomSelectMember?.name} like to sit?
                        </DialogDescription>
                    </DialogHeader>
                    <div className="grid grid-cols-2 gap-3 py-4">
                        {deskAreas.map((area, idx) => (
                            <Button
                                key={area.id}
                                variant="outline"
                                className="h-24 flex flex-col gap-1.5 border-2 hover:border-primary hover:bg-primary/5"
                                onClick={() => roomSelectMember && handleCheckInWithRoom(roomSelectMember, area.id)}
                            >
                                <MapPin className={`w-5 h-5 ${idx % 2 === 0 ? 'text-blue-500' : 'text-purple-500'}`} />
                                <span className="text-base font-bold truncate max-w-full">{area.name}</span>
                                <span className="text-[10px] text-muted-foreground uppercase tracking-widest truncate max-w-full">
                                    {area.subtitle || `${area.capacity} Desks`}
                                </span>
                            </Button>
                        ))}
                    </div>
                    <DialogFooter>
                        <Button variant="ghost" onClick={() => setRoomSelectMember(null)}>Cancel</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}

// --- SUB-COMPONENT: Staff Calendar (14 Days) ---
function StaffCalendarMini({ staff, schedules, shiftTypes, assignments }: { staff: Staff[], schedules: ScheduleEntry[], shiftTypes: ShiftType[], assignments: ShiftAssignment[] }) {
    const today = startOfDay(new Date());
    const days = Array.from({ length: 14 }).map((_, i) => addDays(today, i));

    const COLOR_STYLES: Record<string, string> = {
        blue: 'bg-blue-100/50 text-blue-700 border-blue-200',
        green: 'bg-green-100/50 text-green-700 border-green-200',
        purple: 'bg-purple-100/50 text-purple-700 border-purple-200',
        orange: 'bg-orange-100/50 text-orange-700 border-orange-200',
        pink: 'bg-pink-100/50 text-pink-700 border-pink-200',
        teal: 'bg-teal-100/50 text-teal-700 border-teal-200',
    };

    const getAssignmentsForDay = (day: Date) => {
        const dateStr = format(day, 'yyyy-MM-dd');
        const dayName = format(day, 'EEEE').toLowerCase();

        // One-off shifts
        const oneOffs = schedules.filter(s => s.date === dateStr && s.type === 'shift' && s.status === 'approved');

        // Recurring shifts
        const recurring = assignments.filter(a =>
            a.activeDays.includes(dayName) &&
            a.startDate <= dateStr &&
            (!a.endDate || a.endDate >= dateStr)
        );

        // Deduplicate by staffId
        const result: { staffId: string, shiftTypeId: string, isRecurring: boolean }[] = [];

        recurring.forEach(r => result.push({ staffId: r.staffId, shiftTypeId: r.shiftTypeId, isRecurring: true }));
        oneOffs.forEach(o => {
            if (!result.find(r => r.staffId === o.staffId)) {
                result.push({ staffId: o.staffId, shiftTypeId: o.shiftTypeId!, isRecurring: false });
            }
        });

        return result;
    };

    return (
        <Card className="border-none shadow-md bg-white/50 ring-1 ring-slate-200 overflow-hidden h-full">
            <CardHeader className="pb-2 flex flex-row items-center justify-between">
                <div>
                    <CardTitle className="text-lg flex items-center gap-2">
                        <Clock className="w-5 h-5 text-orange-500" /> 14-Day Shift Outlook
                    </CardTitle>
                    <CardDescription>Upcoming staff coverage.</CardDescription>
                </div>
            </CardHeader>
            <CardContent className="p-0 overflow-hidden">
                <ScrollArea className="h-[400px]">
                    <div className="overflow-x-auto">
                        <div className="min-w-[700px]">
                            <Table className="border-collapse table-fixed">
                                <TableHeader>
                                    <TableRow className="bg-slate-50/50">
                                        {days.map(day => (
                                            <TableHead key={day.toISOString()} className="p-2 text-center border-r border-slate-100 last:border-0 min-w-[70px]">
                                                <div className="text-[9px] font-bold text-slate-400 uppercase tracking-tight">{format(day, 'EEE')}</div>
                                                <div className={`text-sm font-bold ${isSameDay(day, today) ? 'text-primary' : 'text-slate-700'}`}>{format(day, 'd')}</div>
                                            </TableHead>
                                        ))}
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    <TableRow>
                                        {days.map(day => {
                                            const assigned = getAssignmentsForDay(day);
                                            return (
                                                <TableCell key={day.toISOString()} className="p-1 border-r border-slate-100 last:border-0 align-top h-32">
                                                    <div className="flex flex-col gap-1">
                                                        {assigned.map(a => {
                                                            const s = staff.find(st => st.id === a.staffId);
                                                            const type = shiftTypes.find(t => t.id === a.shiftTypeId);
                                                            const colorStyle = type ? COLOR_STYLES[type.color] : 'bg-slate-100 text-slate-600';
                                                            return (
                                                                <div key={a.staffId} className={`text-[8px] font-bold px-1 py-0.5 rounded border leading-tight ${colorStyle}`}>
                                                                    {s?.name?.split(' ')[0]}
                                                                </div>
                                                            );
                                                        })}
                                                        {assigned.length === 0 && (
                                                            <div className="w-full text-center text-[10px] text-slate-200 mt-4">—</div>
                                                        )}
                                                    </div>
                                                </TableCell>
                                            );
                                        })}
                                    </TableRow>
                                </TableBody>
                            </Table>
                        </div>
                    </div>
                </ScrollArea>
            </CardContent>
        </Card>
    );
}

// --- MAIN PAGE ---
export default function DashboardPage() {
    const firestore = useFirestore();
    const { user } = useUser();
    const { toast } = useToast();
    const now = new Date();
    const [viewingList, setViewingList] = useState<'active' | 'open' | 'focus' | null>(null);

    // Settings State for Capacity
    const { deskAreas } = useDeskAreas();
    const primaryArea = deskAreas[0] || { id: 'open_space', name: 'Open Space', capacity: 26 };
    const secondaryArea = deskAreas[1] || { id: 'focus_room', name: 'Focus Room', capacity: 0 };
    const totalConfiguredDesks = deskAreas.reduce((sum, a) => sum + (Number(a.capacity) || 0), 0);
    const capacity = {
        openSpace: primaryArea.capacity ?? 26,
        focusRoom: secondaryArea.capacity ?? 12,
    };

    // Queries
    const membersQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'members')) : null, [firestore]);
    const salesQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'sales'), orderBy('timestamp', 'desc')) : null, [firestore]);
    const reservationsQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'reservations'), where('status', 'in', ['active', 'confirmed', 'pending'])) : null, [firestore]);
    const schedulesQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'schedules')) : null, [firestore]);
    const staffQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'staff')) : null, [firestore]);
    const shiftTypesQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'shiftTypes'), orderBy('order')) : null, [firestore]);
    const shiftAssignmentsQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'shiftAssignments')) : null, [firestore]);
    const resourcesQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'resources')) : null, [firestore]);
    const productsQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'saleableItems')) : null, [firestore]);

    const { data: members, isLoading: loadingMembers } = useCollection<Member>(membersQuery);
    const { data: sales } = useCollection<Sale>(salesQuery);
    const { data: reservations } = useCollection<Reservation>(reservationsQuery);
    const { data: scheduleEntries } = useCollection<ScheduleEntry>(schedulesQuery);
    const { data: staffMembers } = useCollection<Staff>(staffQuery);
    const { data: shiftTypes } = useCollection<ShiftType>(shiftTypesQuery);
    const { data: assignments } = useCollection<ShiftAssignment>(shiftAssignmentsQuery);
    const { data: resources } = useCollection<any>(resourcesQuery);
    const { data: products } = useCollection<Product>(productsQuery);
    // --- AUTO-CHECKOUT STALE SESSIONS ---
    const hasRunCleanup = useRef(false);
    useEffect(() => {
        if (!firestore || !members || members.length === 0 || hasRunCleanup.current) return;
        hasRunCleanup.current = true;

        const now = new Date();
        const today = now.toDateString();
        const checkedIn = members.filter(m => m.isCheckedIn);
        const staleMembers = checkedIn.filter(member => {
            if (!member.checkInTime) return true;
            if (new Date(member.checkInTime).toDateString() !== today) return true;
            if (member.passExpiryDate && new Date(member.passExpiryDate) < now) return true;
            return false;
        });

        if (staleMembers.length > 0) {
            const batch = writeBatch(firestore);
            staleMembers.forEach(member => {
                const memberRef = doc(firestore, 'members', member.id);
                batch.update(memberRef, { isCheckedIn: false, roomAssignment: null });
            });
            batch.commit().then(() => {
                toast({ title: 'Cleanup Complete', description: `Automatically checked out ${staleMembers.length} stale session(s).` });
            }).catch(err => console.error("Failed to auto-cleanup sessions", err));
        }
    }, [firestore, members, toast]);

    // --- DERIVED DATA & ANALYTICS ---

    // Row 1 Logic
    const activeMembersList = members?.filter(m => {
        const expiry = m.passExpiryDate ? new Date(m.passExpiryDate) : null;
        return expiry && expiry > now;
    }) ?? [];
    const activeMembersTotal = activeMembersList.length;

    const expiringSoon = members?.filter(m => {
        const expiry = m.passExpiryDate ? new Date(m.passExpiryDate) : null;
        return expiry && expiry > now && expiry <= addDays(now, 3);
    }).slice(0, 3) ?? [];

    const recentlyExpired = members?.filter(m => {
        const expiry = m.passExpiryDate ? new Date(m.passExpiryDate) : null;
        // Expired in last 7 days
        return expiry && expiry < now && expiry >= subDays(now, 7);
    }).slice(0, 3) ?? [];

    // Row 2 Logic: Desk Occupancy
    // Permanent members ALWAYS occupy a guaranteed desk, no check-in required.
    const permanentMembers = members?.filter(m => {
        const expiry = m.passExpiryDate ? new Date(m.passExpiryDate) : null;
        const isActive = expiry && expiry > now;
        if (!isActive) return false;

        const pt = m.passType?.toLowerCase() || '';
        const isFullTermPass = (pt.includes('month') || pt.includes('week')) &&
            !pt.includes('5 hour') && !pt.includes('5 hr') && !pt.includes('5h') && !pt.includes('half') && !pt.includes('Part');

        const isDayPass = pt.includes('day pass');

        return isFullTermPass || isDayPass;
    }) ?? [];

    // Transient members (flex, 5-hour month passes, etc.) only count when checked in.
    const checkedInTransient = members?.filter(m => {
        if (!m.isCheckedIn) return false;

        const pt = m.passType?.toLowerCase() || '';
        const isFullTermPass = (pt.includes('month') || pt.includes('week')) &&
            !pt.includes('5 hour') && !pt.includes('5 hr') && !pt.includes('5h') && !pt.includes('half') && !pt.includes('Part');
        const isDayPass = pt.includes('day pass');

        // Only count them here if they weren't already counted as a permanent member
        return !(isFullTermPass || isDayPass);
    }) ?? [];

    // Combined: permanent desks + checked-in transient desks
    const allOccupants = [...permanentMembers, ...checkedInTransient];

    const getEffectiveRoomId = (m: Member) => {
        if (m.roomAssignment) return m.roomAssignment;
        const matchedProd = products?.find(p => p.name === m.passType);
        if (matchedProd?.defaultDeskAreaId) return matchedProd.defaultDeskAreaId;
        if (m.passType?.toLowerCase().includes('focus')) return 'focus_room';
        return primaryArea.id;
    };

    const openSpaceMembersList = allOccupants.filter(m => getEffectiveRoomId(m) === primaryArea.id);
    const focusRoomMembersList = allOccupants.filter(m => getEffectiveRoomId(m) === secondaryArea.id);
    const openSpaceUsed = openSpaceMembersList.length;
    const focusRoomUsed = focusRoomMembersList.length;

    const openSpaceAvailable = Math.max(0, capacity.openSpace - openSpaceUsed);
    const focusRoomAvailable = Math.max(0, capacity.focusRoom - focusRoomUsed);

    // Row 3 Logic
    const todayStart = startOfDay(now);
    const todayEnd = endOfDay(now);

    const todayReservations = reservations?.filter(res => {
        const resStart = res.startTime instanceof Date ? res.startTime : (res.startTime?.seconds ? new Date(res.startTime.seconds * 1000) : new Date(res.startTime));
        return isWithinInterval(resStart, { start: todayStart, end: todayEnd });
    }).sort((a, b) => {
        const startA = a.startTime?.seconds || new Date(a.startTime).getTime();
        const startB = b.startTime?.seconds || new Date(b.startTime).getTime();
        return startA - startB;
    }) ?? [];

    const todayShifts = scheduleEntries?.filter(s => s.date === format(now, 'yyyy-MM-dd') && s.type === 'shift' && s.status === 'approved') ?? [];

    const handleMoveRoom = async (member: Member, newRoom: string) => {
        if (!firestore) return;
        try {
            await updateDoc(doc(firestore, 'members', member.id), {
                roomAssignment: newRoom
            });
            const areaLabel = deskAreas.find(a => a.id === newRoom)?.name || newRoom;
            toast({ title: 'Moved', description: `${member.name} moved to ${areaLabel}.` });
        } catch (e: any) {
            toast({ variant: 'destructive', title: 'Error', description: e.message });
        }
    };

    return (
        <div className="flex flex-col gap-6 animate-in fade-in duration-700">
            <PageHeader title="Dashboard" />

            {/* ROW 1: CORE METRICS & ALERTS */}
            <div className="grid gap-4 md:grid-cols-3">
                {/* Total Desks Card */}
                <Card className="border-none shadow-md bg-gradient-to-br from-blue-500 to-sky-600 text-white">
                    <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-medium uppercase tracking-wider opacity-80">Workspace Capacity</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="flex items-center justify-between">
                            <div>
                                <div className="text-4xl font-black">{totalConfiguredDesks}</div>
                                <p className="text-xs opacity-70 mt-1">Total combined desks</p>
                            </div>
                            <Building2 className="w-12 h-12 opacity-20" />
                        </div>
                        <div className="mt-4 flex flex-wrap gap-2 text-[10px] font-bold">
                            {deskAreas.map((area) => (
                                <span key={area.id} className="bg-white/20 px-2 py-1 rounded-md">
                                    {area.capacity} {area.name}
                                </span>
                            ))}
                        </div>
                    </CardContent>
                </Card>

                {/* Active Members Card */}
                <Card className="border-none shadow-md bg-gradient-to-br from-emerald-500 to-teal-600 text-white">
                    <CardHeader className="pb-2 text-white">
                        <CardTitle className="text-sm font-medium uppercase tracking-wider opacity-80">Active Community</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="flex items-center justify-between">
                            <div>
                                <div 
                                    className="text-4xl font-black cursor-pointer hover:underline hover:opacity-80 transition-all"
                                    onClick={() => setViewingList('active')}
                                >
                                    {activeMembersTotal}
                                </div>
                                <p className="text-xs opacity-70 mt-1">Members with valid passes</p>
                            </div>
                            <Users className="w-12 h-12 opacity-20" />
                        </div>
                        <div className="mt-4 flex gap-2 overflow-hidden">
                            {members?.slice(0, 5).map(m => (
                                <div key={m.id} className="w-6 h-6 rounded-full bg-white/20 flex items-center justify-center text-[10px] font-bold ring-2 ring-emerald-400">
                                    {m.name.charAt(0)}
                                </div>
                            ))}
                            {activeMembersTotal > 5 && <span className="text-xs opacity-70 flex items-center">+{activeMembersTotal - 5} more</span>}
                        </div>
                    </CardContent>
                </Card>

                {/* Pass Status Alerts */}
                <Card className="border-none shadow-md ring-1 ring-red-100 bg-red-50/30">
                    <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-bold text-red-600 flex items-center gap-2">
                            <AlertCircle className="w-4 h-4" /> Pass Alerts
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                        {expiringSoon.length > 0 && (
                            <div>
                                <p className="text-[9px] font-black uppercase text-red-400 tracking-widest mb-1">Expiring in 3 Days</p>
                                <div className="space-y-1">
                                    {expiringSoon.map(m => (
                                        <div key={m.id} className="flex justify-between items-center text-[11px]">
                                            <span className="font-semibold text-slate-700 truncate max-w-[120px]">{m.name}</span>
                                            <Badge variant="outline" className="text-[8px] h-4 border-amber-200 text-amber-700 bg-white">
                                                {format(new Date(m.passExpiryDate as string), 'MMM d')}
                                            </Badge>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                        {recentlyExpired.length > 0 && (
                            <div>
                                <p className="text-[9px] font-black uppercase text-slate-400 tracking-widest mb-1">Expired (Last 7d)</p>
                                <div className="space-y-1 text-[11px]">
                                    {recentlyExpired.map(m => (
                                        <div key={m.id} className="flex justify-between items-center opacity-70 grayscale">
                                            <span className="text-slate-500 truncate max-w-[120px]">{m.name}</span>
                                            <span className="text-[9px] font-medium">{m.passExpiryDate ? format(new Date(m.passExpiryDate as string), 'MMM d') : 'N/A'}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                        {expiringSoon.length === 0 && recentlyExpired.length === 0 && (
                            <div className="py-4 text-center text-slate-300 italic text-xs">No alerts.</div>
                        )}
                    </CardContent>
                </Card>
            </div>

            {/* ROW 2: ROOM CAPACITY, DAY PASS & FLEX TRACKER */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                {/* Primary Desk Area Card */}
                <Card className="border-none shadow-md bg-white/50 ring-1 ring-slate-200">
                    <CardHeader className="pb-2">
                        <CardTitle className="text-lg flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <Monitor className="w-5 h-5 text-blue-500" /> {primaryArea.name}
                            </div>
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="flex flex-col items-center justify-center p-2">
                            <div 
                                className="text-5xl font-black text-slate-800 cursor-pointer hover:underline hover:opacity-80 transition-all"
                                onClick={() => setViewingList('open')}
                            >
                                {openSpaceUsed}
                            </div>
                            <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mt-1">Occupied</div>
                            <div className="w-full h-2 bg-slate-100 rounded-full mt-6 overflow-hidden">
                                <div
                                    className="h-full bg-blue-500 transition-all duration-1000"
                                    style={{ width: `${(openSpaceUsed / (capacity.openSpace || 1)) * 100}%` }}
                                />
                            </div>
                            <div className="w-full flex justify-between text-[9px] font-bold text-slate-400 mt-2">
                                <span>{openSpaceUsed} Used</span>
                                <span>{capacity.openSpace} Total</span>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                {/* Secondary Desk Area Card */}
                <Card className="border-none shadow-md bg-white/50 ring-1 ring-slate-200">
                    <CardHeader className="pb-2">
                        <CardTitle className="text-lg flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <Monitor className="w-5 h-5 text-purple-500" /> {secondaryArea.name}
                            </div>
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="flex flex-col items-center justify-center p-2">
                            <div 
                                className="text-5xl font-black text-slate-800 cursor-pointer hover:underline hover:opacity-80 transition-all"
                                onClick={() => setViewingList('focus')}
                            >
                                {focusRoomUsed}
                            </div>
                            <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mt-1">Occupied</div>
                            <div className="w-full h-2 bg-slate-100 rounded-full mt-6 overflow-hidden">
                                <div
                                    className="h-full bg-purple-500 transition-all duration-1000"
                                    style={{ width: `${(focusRoomUsed / (capacity.focusRoom || 1)) * 100}%` }}
                                />
                            </div>
                            <div className="w-full flex justify-between text-[9px] font-bold text-slate-400 mt-2">
                                <span>{focusRoomUsed} Used</span>
                                <span>{capacity.focusRoom} Total</span>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                {/* 5-Hour Month Pass Tracker */}
                <FiveHourPassTracker members={members || []} products={products || []} />

                {/* Flex Pass Tracking Card */}
                <FlexPassTracker members={members || []} />
            </div>

            {/* ROW 3: RESERVATIONS & SHIFTS */}
            <div className="grid gap-4 md:grid-cols-2">
                {/* Today's Reservations */}
                <Card className="border-none shadow-md bg-white/50 ring-1 ring-slate-200">
                    <CardHeader className="pb-2">
                        <div className="flex items-center justify-between">
                            <div>
                                <CardTitle className="text-lg flex items-center gap-2">
                                    <Calendar className="w-5 h-5 text-pink-500" /> Reservations Today
                                </CardTitle>
                                <CardDescription>Meeting room bookings.</CardDescription>
                            </div>
                            <Badge variant="outline">{todayReservations.length}</Badge>
                        </div>
                    </CardHeader>
                    <CardContent className="p-0">
                        <ScrollArea className="h-[200px]">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead className="text-[10px] font-bold uppercase">Time</TableHead>
                                        <TableHead className="text-[10px] font-bold uppercase">Customer</TableHead>
                                        <TableHead className="text-[10px] font-bold uppercase">Space</TableHead>
                                        <TableHead className="text-[10px] font-bold uppercase text-right">Status</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {todayReservations.length === 0 ? (
                                        <TableRow><TableCell colSpan={4} className="text-center py-12 text-slate-300 italic text-sm">No reservations.</TableCell></TableRow>
                                    ) : todayReservations.map(res => {
                                        const m = members?.find(member => member.id === res.memberId);
                                        const resource = resources?.find((r: any) => r.id === res.resourceId);
                                        return (
                                            <TableRow key={res.id}>
                                                <TableCell className="py-2 text-[11px] font-bold">
                                                    {formatDashboardDate(res.startTime).split(',')[1]}
                                                </TableCell>
                                                <TableCell className="py-2 text-[11px]">{m?.name || res.guestName || 'Guest'}</TableCell>
                                                <TableCell className="py-2 text-[10px] text-slate-500">{resource?.name || 'Meeting Space'}</TableCell>
                                                <TableCell className="py-2 text-right">
                                                    <Badge variant={res.status === 'active' || (res.status as string) === 'confirmed' ? 'default' : 'secondary'} className="text-[8px] uppercase h-4 px-1">
                                                        {res.status}
                                                    </Badge>
                                                </TableCell>
                                            </TableRow>
                                        );
                                    })}
                                </TableBody>
                            </Table>
                        </ScrollArea>
                    </CardContent>
                </Card>

                {/* Daily Shifts */}
                <Card className="border-none shadow-md bg-white/50 ring-1 ring-slate-200">
                    <CardHeader className="pb-2">
                        <div className="flex items-center justify-between">
                            <div>
                                <CardTitle className="text-lg flex items-center gap-2">
                                    <Clock className="w-5 h-5 text-emerald-500" /> Staff on Deck
                                </CardTitle>
                                <CardDescription>Scheduled shifts for today.</CardDescription>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="p-0">
                        <ScrollArea className="h-[200px]">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead className="text-[10px] font-bold uppercase">Staff</TableHead>
                                        <TableHead className="text-[10px] font-bold uppercase">Time</TableHead>
                                        <TableHead className="text-[10px] font-bold uppercase text-right">Shift</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {todayShifts.length === 0 ? (
                                        <TableRow><TableCell colSpan={3} className="text-center py-12 text-slate-300 italic text-sm">No staff.</TableCell></TableRow>
                                    ) : todayShifts.map(s => {
                                        const staff = staffMembers?.find(sm => sm.id === s.staffId);
                                        const type = shiftTypes?.find(st => st.id === s.shiftTypeId);
                                        return (
                                            <TableRow key={s.id}>
                                                <TableCell className="py-3 flex items-center gap-2">
                                                    <div className="w-6 h-6 rounded-full bg-emerald-500 text-white flex items-center justify-center font-bold text-[10px]">
                                                        {staff?.name?.charAt(0)}
                                                    </div>
                                                    <span className="font-semibold text-[11px]">{staff?.name}</span>
                                                </TableCell>
                                                <TableCell className="py-3 text-[10px] text-slate-500">
                                                    {s.startTime} — {s.endTime}
                                                </TableCell>
                                                <TableCell className="py-3 text-right">
                                                    <Badge variant="outline" className="text-[9px] h-4 border-emerald-100 text-emerald-700 bg-emerald-50">
                                                        {type?.name || 'Shift'}
                                                    </Badge>
                                                </TableCell>
                                            </TableRow>
                                        );
                                    })}
                                </TableBody>
                            </Table>
                        </ScrollArea>
                    </CardContent>
                </Card>
            </div>

            {/* ROW 4: SALES CHART & TWO WEEK CALENDAR */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-7">
                <Card className="lg:col-span-4 border-none shadow-md bg-white/50 ring-1 ring-slate-200">
                    <CardHeader>
                        <div className="flex items-center justify-between">
                            <div>
                                <CardTitle className="text-lg flex items-center gap-2">
                                    <TrendingUp className="w-5 h-5 text-emerald-500" /> Sales Trend
                                </CardTitle>
                                <CardDescription>Monthly comparison.</CardDescription>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="pl-2 pb-6">
                        <SalesChart />
                    </CardContent>
                </Card>

                <div className="lg:col-span-3 h-full">
                    <StaffCalendarMini
                        staff={staffMembers || []}
                        schedules={scheduleEntries || []}
                        shiftTypes={shiftTypes || []}
                        assignments={assignments || []}
                    />
                </div>
            </div>

            {/* View List Dialog */}
            <Dialog open={!!viewingList} onOpenChange={(o) => !o && setViewingList(null)}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>
                            {viewingList === 'active' ? 'Active Community' : viewingList === 'open' ? `${primaryArea.name} Occupants` : `${secondaryArea.name} Occupants`}
                        </DialogTitle>
                        <DialogDescription>
                            Currently included in this tally.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="py-2">
                        <ScrollArea className="h-[300px]">
                            <div className="space-y-2 pr-4">
                                {(viewingList === 'active' ? activeMembersList : viewingList === 'open' ? openSpaceMembersList : focusRoomMembersList).map(m => (
                                    <div key={m.id} className="flex justify-between items-center py-2 border-b last:border-0">
                                        <div>
                                            <div className="font-medium text-sm">{m.name}</div>
                                            <div className="text-[10px] text-slate-500 uppercase">{m.passType}</div>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            {viewingList !== 'active' && m.roomAssignment && (
                                                <Badge variant="secondary" className="text-[9px]">
                                                    {deskAreas.find(a => a.id === m.roomAssignment)?.name || m.roomAssignment}
                                                </Badge>
                                            )}
                                            {viewingList === 'open' && deskAreas.length > 1 && (
                                                <Button size="sm" variant="outline" className="h-6 text-[10px] px-2 py-0" onClick={() => handleMoveRoom(m, secondaryArea.id)}>
                                                    Move to {secondaryArea.name}
                                                </Button>
                                            )}
                                            {viewingList === 'focus' && (
                                                <Button size="sm" variant="outline" className="h-6 text-[10px] px-2 py-0" onClick={() => handleMoveRoom(m, primaryArea.id)}>
                                                    Move to {primaryArea.name}
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                ))}
                                {(viewingList === 'active' ? activeMembersList : viewingList === 'open' ? openSpaceMembersList : focusRoomMembersList).length === 0 && (
                                    <div className="text-center text-sm text-slate-500 italic py-8">No members found.</div>
                                )}
                            </div>
                        </ScrollArea>
                    </div>
                    <DialogFooter>
                        <Button variant="ghost" onClick={() => setViewingList(null)}>Close</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}