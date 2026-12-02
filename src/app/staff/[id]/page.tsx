'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useFirestore, useMemoFirebase, useCollection } from '@/firebase';
import { doc, collection, query, where, addDoc, serverTimestamp, onSnapshot, orderBy, deleteDoc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { Staff, ScheduleEntry, ShiftType, ShiftAssignment } from '@/lib/types';
import { calculateWorkedMinutes, formatMinutesToHours, calculateOvertime } from '@/lib/staff-helpers';
import {
  startOfWeek, endOfWeek, startOfMonth, endOfMonth,
  format, isToday, eachDayOfInterval, isSameMonth, isBefore, addDays, isAfter, startOfDay
} from 'date-fns';
import { Clock, Calendar, Briefcase, PlusCircle, AlertCircle, LogOut, Trash2, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const COLOR_STYLES: Record<string, { bg: string; text: string; border: string; chip: string }> = {
  blue:   { bg: 'bg-blue-50',   text: 'text-blue-800',   border: 'border-blue-200',   chip: 'bg-blue-100 text-blue-800'   },
  green:  { bg: 'bg-green-50',  text: 'text-green-800',  border: 'border-green-200',  chip: 'bg-green-100 text-green-800'  },
  purple: { bg: 'bg-purple-50', text: 'text-purple-800', border: 'border-purple-200', chip: 'bg-purple-100 text-purple-800' },
  orange: { bg: 'bg-orange-50', text: 'text-orange-800', border: 'border-orange-200', chip: 'bg-orange-100 text-orange-800' },
  pink:   { bg: 'bg-pink-50',   text: 'text-pink-800',   border: 'border-pink-200',   chip: 'bg-pink-100 text-pink-800'   },
  teal:   { bg: 'bg-teal-50',   text: 'text-teal-800',   border: 'border-teal-200',   chip: 'bg-teal-100 text-teal-800'   },
};
function getColors(color: string) { return COLOR_STYLES[color] || COLOR_STYLES['blue']; }

export default function StaffDashboardPage() {
  const { id } = useParams();
  const staffId = id as string;
  const firestore = useFirestore();
  const { toast } = useToast();
  const router = useRouter();

  const [staff, setStaff] = useState<Staff | null>(null);
  const [loading, setLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [requestDialogOpen, setRequestDialogOpen] = useState(false);
  const [requestNote, setRequestNote] = useState('');
  const [exceptionType, setExceptionType] = useState('missed_day');
  const [extraDuration, setExtraDuration] = useState('60');
  const [exceptionDate, setExceptionDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [calendarMonth, setCalendarMonth] = useState(new Date());

  // All schedules (exceptions + one-off shifts) for this staff member
  const scheduleQuery = useMemoFirebase(
    () => (firestore ? query(collection(firestore, 'schedules'), where('staffId', '==', staffId), orderBy('date', 'desc')) : null),
    [firestore, staffId]
  );
  const { data: schedules } = useCollection<ScheduleEntry>(scheduleQuery);

  // Recurring shift assignments for this staff member
  const assignmentQuery = useMemoFirebase(
    () => (firestore ? query(collection(firestore, 'shiftAssignments'), where('staffId', '==', staffId)) : null),
    [firestore, staffId]
  );
  const { data: shiftAssignments } = useCollection<ShiftAssignment>(assignmentQuery);

  // All shift types
  const shiftTypesQuery = useMemoFirebase(
    () => (firestore ? query(collection(firestore, 'shiftTypes'), orderBy('order')) : null),
    [firestore]
  );
  const { data: shiftTypes } = useCollection<ShiftType>(shiftTypesQuery);

  useEffect(() => {
    if (!firestore || !staffId) return;
    const staffRef = doc(firestore, 'staff', staffId);
    const unsubscribeStaff = onSnapshot(staffRef, (docSnap) => {
      if (docSnap.exists()) {
        setStaff({ id: docSnap.id, ...docSnap.data() } as Staff);
      } else {
        toast({ variant: 'destructive', title: 'Staff Not Found' });
        router.push('/staff');
      }
      setLoading(false);
    });
    return () => unsubscribeStaff();
  }, [firestore, staffId, router, toast]);

  // Separate exceptions from one-off shift assignments
  const exceptions = schedules?.filter(s => ['missed_day', 'half_day', 'request_off', 'extra_hours', 'late_early'].includes(s.type)) || [];
  const oneOffShifts = schedules?.filter(s => s.type === 'shift' && s.shiftTypeId) || [];

  const getExceptionForDate = (dateStr: string) => exceptions.find(s => s.date === dateStr);
  const getOneOffShiftForDate = (dateStr: string) => oneOffShifts.find(s => s.date === dateStr);
  const getRecurringAssignmentForDate = (dateStr: string): { assignment: ShiftAssignment; shiftType: ShiftType } | null => {
    const dayName = format(new Date(dateStr + 'T12:00:00'), 'EEEE').toLowerCase();
    const assignment = shiftAssignments?.find(a =>
      a.activeDays.includes(dayName) &&
      a.startDate <= dateStr &&
      (!a.endDate || a.endDate >= dateStr)
    );
    if (!assignment) return null;
    const shiftType = shiftTypes?.find(st => st.id === assignment.shiftTypeId);
    return shiftType ? { assignment, shiftType } : null;
  };

  const getShiftTypeById = (id?: string) => shiftTypes?.find(st => st.id === id);

  const handleLogException = async () => {
    if (!firestore || !staff) return;
    setIsProcessing(true);
    try {
      const existingException = getExceptionForDate(exceptionDate);
      if (existingException) {
        await deleteDoc(doc(firestore, 'schedules', existingException.id));
      }
      const status = exceptionType === 'request_off' ? 'pending' : 'approved';
      const data: any = {
        staffId, date: exceptionDate, type: exceptionType,
        status, note: requestNote, createdAt: serverTimestamp(),
      };
       if (exceptionType === 'extra_hours' || exceptionType === 'late_early') {
        data.duration = parseInt(extraDuration) || 0;
      }
      await addDoc(collection(firestore, 'schedules'), data);
      toast({ title: 'Saved', description: 'Exception logged.' });
      setRequestDialogOpen(false);
      setRequestNote('');
      setExceptionType('missed_day');
    } catch {
      toast({ variant: 'destructive', title: 'Error', description: 'Failed to save exception.' });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDeleteException = async (entryId: string) => {
    if (!firestore) return;
    await deleteDoc(doc(firestore, 'schedules', entryId));
    toast({ title: 'Removed' });
  };

  const openExceptionDialog = (dateString: string) => {
    setExceptionDate(dateString);
    const existing = getExceptionForDate(dateString);
    setExceptionType(existing?.type || 'missed_day');
    setExtraDuration(existing?.duration?.toString() || '60');
    setRequestNote(existing?.note || '');
    setRequestDialogOpen(true);
  };

  // ── Calculations using shift assignments + exceptions ──────────────
  const now = new Date();
  const weekStart = startOfWeek(now, { weekStartsOn: 1 });
  const weekEnd = endOfWeek(now, { weekStartsOn: 1 });
  const monthStart = startOfMonth(now);
  const monthEnd = endOfMonth(now);

  const weeklyMinutes = staff
    ? calculateWorkedMinutes(staff, schedules || [], weekStart, weekEnd, shiftAssignments || [], shiftTypes || [])
    : 0;
  const monthlyMinutes = staff
    ? calculateWorkedMinutes(staff, schedules || [], monthStart, monthEnd, shiftAssignments || [], shiftTypes || [])
    : 0;
  const overtimeMinutes = calculateOvertime(weeklyMinutes, staff?.overtimeThreshold || 40);

  // Calendar helpers
  const calMonthStart = startOfMonth(calendarMonth);
  const calMonthEnd = endOfMonth(calendarMonth);
  const calDays = eachDayOfInterval({
    start: startOfWeek(calMonthStart),
    end: endOfWeek(calMonthEnd),
  });

  // Upcoming shifts (next 14 days from recurring assignments + one-offs)
  const upcomingDays = eachDayOfInterval({ start: startOfDay(now), end: addDays(now, 14) });
  const upcomingShifts: { date: string; shiftType: ShiftType; isRecurring: boolean }[] = [];
  for (const day of upcomingDays) {
    const dateStr = format(day, 'yyyy-MM-dd');
    const ex = getExceptionForDate(dateStr);
    if (ex && ['missed_day', 'request_off'].includes(ex.type)) continue;

    const oneOff = getOneOffShiftForDate(dateStr);
    if (oneOff) {
      const st = getShiftTypeById(oneOff.shiftTypeId);
      if (st) upcomingShifts.push({ date: dateStr, shiftType: st, isRecurring: false });
      continue;
    }
    const recurring = getRecurringAssignmentForDate(dateStr);
    if (recurring) {
      upcomingShifts.push({ date: dateStr, shiftType: recurring.shiftType, isRecurring: true });
    }
  }

  const pendingRequests = exceptions.filter(s => s.type === 'request_off' && s.status === 'pending');

  // My recurring assignments summary
  const myAssignments = (shiftAssignments || []).map(a => ({
    assignment: a,
    shiftType: getShiftTypeById(a.shiftTypeId),
  })).filter(x => x.shiftType);

  if (loading) {
    return (
      <div className="p-8 space-y-6 max-w-5xl mx-auto">
        <Skeleton className="h-12 w-64" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-32" />)}
        </div>
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  return (
    <div className="p-4 md:p-8 space-y-6 max-w-6xl mx-auto bg-slate-50 min-h-screen">

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 tracking-tight">Staff Portal</h1>
          <p className="text-slate-500 font-medium">Welcome back, {staff?.name}</p>
        </div>
        <div className="flex gap-2 items-center flex-wrap">
          {pendingRequests.length > 0 && (
            <Badge className="bg-amber-100 text-amber-700 border border-amber-200 px-3 py-1 font-semibold">
              {pendingRequests.length} pending request{pendingRequests.length > 1 ? 's' : ''}
            </Badge>
          )}
          <Button variant="outline" className="h-11 shadow-sm font-semibold text-primary border-primary/20 hover:bg-primary/5" onClick={() => router.push('/cashbox')}>
            <Briefcase className="w-4 h-4 mr-2" /> Cashbox POS
          </Button>
          <Button variant="outline" className="h-11 shadow-sm font-semibold" onClick={() => router.push('/staff')}>
            <LogOut className="w-4 h-4 mr-2" /> Exit Session
          </Button>
        </div>
      </div>

      {/* Recurring Schedule Summary */}
      {myAssignments.length > 0 && (
        <div className="flex flex-wrap gap-2 items-center">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
            <RefreshCw className="w-3 h-3" /> My Regular Shifts:
          </span>
          {myAssignments.map(({ assignment, shiftType }) => {
            if (!shiftType) return null;
            const c = getColors(shiftType.color);
            return (
              <div key={assignment.id} className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${c.bg} ${c.border} ${c.text}`}>
                <RefreshCw className="w-2.5 h-2.5" />
                {shiftType.name} · {shiftType.startTime}–{shiftType.endTime}
                <span className="opacity-60">· {assignment.activeDays.map(d => d.slice(0, 3)).join(', ')}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-none shadow-sm bg-white ring-1 ring-slate-200">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500 uppercase tracking-wider flex items-center justify-between">
              Weekly Hours <Clock className="w-4 h-4 text-blue-500" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900">{formatMinutesToHours(weeklyMinutes)}</div>
            <p className="text-xs text-slate-400 mt-1">Goal: {staff?.overtimeThreshold}h</p>
          </CardContent>
        </Card>

        <Card className="border-none shadow-sm bg-white ring-1 ring-slate-200">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500 uppercase tracking-wider flex items-center justify-between">
              Monthly Total <Calendar className="w-4 h-4 text-indigo-500" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900">{formatMinutesToHours(monthlyMinutes)}</div>
            <p className="text-xs text-slate-400 mt-1">{format(now, 'MMMM yyyy')}</p>
          </CardContent>
        </Card>

        <Card className="border-none shadow-sm bg-white ring-1 ring-slate-200">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500 uppercase tracking-wider flex items-center justify-between">
              Overtime <AlertCircle className="w-4 h-4 text-amber-500" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className={`text-2xl font-bold ${overtimeMinutes > 0 ? 'text-amber-600' : 'text-slate-400'}`}>
              +{formatMinutesToHours(overtimeMinutes)}
            </div>
            <p className="text-xs text-slate-400 mt-1">This week</p>
          </CardContent>
        </Card>

        <Card className="border-none shadow-sm bg-white ring-1 ring-slate-200">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500 uppercase tracking-wider flex items-center justify-between">
              Balances <Briefcase className="w-4 h-4 text-emerald-500" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-base font-bold text-slate-900">{staff?.vacationBalance ?? '—'} <span className="text-xs font-normal text-slate-500">Vacation days</span></div>
            <div className="text-base font-bold text-slate-900 mt-1">{staff?.sickBalance ?? '—'} <span className="text-xs font-normal text-slate-500">Sick days</span></div>
          </CardContent>
        </Card>
      </div>

      {/* Upcoming Shifts */}
      {upcomingShifts.length > 0 && (
        <Card className="border-none shadow-sm ring-1 ring-slate-200 bg-white">
          <CardHeader className="pb-2 pt-4 px-4">
            <CardTitle className="text-sm font-bold text-slate-700 flex items-center gap-2">
              <Clock className="w-4 h-4 text-primary" /> Upcoming Shifts (next 14 days)
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <div className="flex flex-wrap gap-2">
              {upcomingShifts.map(({ date, shiftType, isRecurring }) => {
                const c = getColors(shiftType.color);
                const ex = getExceptionForDate(date);
                return (
                  <div key={date} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all
                    ${ex ? 'bg-red-50 border-red-200 line-through text-red-500' : c.bg + ' ' + c.border + ' ' + c.text}`}>
                    {isRecurring && <RefreshCw className="w-2.5 h-2.5 opacity-60" />}
                    <span className="font-bold">{format(new Date(date + 'T12:00:00'), 'EEE, MMM d')}</span>
                    <span className="opacity-70">· {shiftType.name} · {shiftType.startTime}–{shiftType.endTime}</span>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Calendar + Exception Log */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

        {/* Calendar */}
        <Card className="lg:col-span-2 border-none shadow-sm ring-1 ring-slate-200">
          <CardHeader className="flex flex-row items-center justify-between border-b bg-slate-50/50 pb-4">
            <div>
              <CardTitle className="text-lg font-bold text-slate-900">Schedule Calendar</CardTitle>
              <CardDescription>Click a working day to log an absence or request time off.</CardDescription>
            </div>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" className="h-8 w-8"
                onClick={() => setCalendarMonth(prev => new Date(prev.getFullYear(), prev.getMonth() - 1))}>
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <span className="text-sm font-semibold text-slate-700 min-w-[110px] text-center">
                {format(calendarMonth, 'MMMM yyyy')}
              </span>
              <Button variant="ghost" size="icon" className="h-8 w-8"
                onClick={() => setCalendarMonth(prev => new Date(prev.getFullYear(), prev.getMonth() + 1))}
                disabled={calendarMonth.getMonth() >= now.getMonth() && calendarMonth.getFullYear() >= now.getFullYear()}>
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-4">
            <div className="grid grid-cols-7 gap-1 mb-2 text-center text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              <div>Sun</div><div>Mon</div><div>Tue</div><div>Wed</div><div>Thu</div><div>Fri</div><div>Sat</div>
            </div>
            <div className="grid grid-cols-7 gap-1">
              {calDays.map(day => {
                const isCurrentMonth = isSameMonth(day, calMonthStart);
                const dayStr = format(day, 'yyyy-MM-dd');
                const isPastOrToday = isBefore(day, now) || isToday(day);
                const dayName = format(day, 'EEEE').toLowerCase() as keyof NonNullable<Staff['recurringSchedule']>;
                const isWorkingDay = staff?.recurringSchedule?.[dayName]?.isWorking;

                const exception = getExceptionForDate(dayStr);
                const oneOffEntry = getOneOffShiftForDate(dayStr);
                const recurring = getRecurringAssignmentForDate(dayStr);

                // Determine which shift is active
                const activeShiftType = oneOffEntry
                  ? getShiftTypeById(oneOffEntry.shiftTypeId)
                  : recurring?.shiftType || null;
                const isWorker = activeShiftType || isWorkingDay;
                const shiftColors = activeShiftType ? getColors(activeShiftType.color) : null;
                const isRecurringDay = !oneOffEntry && !!recurring;

                let bg = 'bg-white border-slate-100';
                let text = 'text-slate-400';
                let label = '';

                if (!isCurrentMonth) {
                  bg = 'bg-transparent border-transparent';
                  text = 'text-slate-200';
                } else if (exception) {
                  if (exception.type === 'missed_day') { bg = 'bg-red-50 border-red-200'; text = 'text-red-800'; label = 'Absent'; }
                  else if (exception.type === 'half_day') { bg = 'bg-amber-50 border-amber-200'; text = 'text-amber-800'; label = 'Half Day'; }
                  else if (exception.type === 'extra_hours') { bg = 'bg-green-50 border-green-200'; text = 'text-green-800'; label = `+${formatMinutesToHours(exception.duration || 0)}`; }
                  else if (exception.type === 'late_early') { bg = 'bg-red-50 border-red-200'; text = 'text-red-800'; label = `-${formatMinutesToHours(exception.duration || 0)}`; }
                  else if (exception.type === 'request_off') {
                    bg = exception.status === 'approved' ? 'bg-blue-50 border-blue-200' : 'bg-purple-50 border-purple-200';
                    text = exception.status === 'approved' ? 'text-blue-800' : 'text-purple-800';
                    label = exception.status === 'approved' ? 'Time Off' : 'Pending';
                  }
                } else if (isWorker && isPastOrToday) {
                  bg = 'bg-green-50 border-green-200'; text = 'text-green-800'; label = 'Worked';
                } else if (isWorker) {
                  bg = 'bg-slate-50 border-slate-200'; text = 'text-slate-700'; label = 'Sched.';
                } else {
                  bg = 'bg-slate-50/30 border-slate-100'; text = 'text-slate-300';
                }

                const todayRing = isToday(day) ? 'ring-2 ring-primary' : '';
                const clickable = isCurrentMonth && !!isWorker;

                return (
                  <div
                    key={dayStr}
                    onClick={() => clickable && openExceptionDialog(dayStr)}
                    className={`relative flex flex-col h-[72px] sm:h-20 p-1.5 rounded-lg border text-xs transition-all ${bg} ${text} ${todayRing} ${clickable ? 'cursor-pointer hover:shadow-md hover:scale-[1.02]' : 'cursor-default'}`}
                  >
                    <span className="font-bold text-sm">{format(day, 'd')}</span>
                    <div className="mt-auto flex flex-col gap-0.5">
                      {activeShiftType && shiftColors && isCurrentMonth && (
                        <span className={`text-[9px] font-bold px-1 py-0.5 rounded flex items-center gap-0.5 ${exception ? 'opacity-40 line-through' : ''} ${shiftColors.chip}`}>
                          {isRecurringDay && <RefreshCw className="w-2 h-2 inline" />}
                          {activeShiftType.name}
                        </span>
                      )}
                      {label && (
                        <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wide leading-tight">{label}</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            {/* Legend */}
            <div className="flex flex-wrap gap-3 mt-4 pt-3 border-t text-[11px] text-slate-500">
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-green-100 border border-green-200 inline-block" />Worked</span>
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-red-100 border border-red-200 inline-block" />Absent / Late Arrival</span>
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-amber-100 border border-amber-200 inline-block" />Half Day</span>
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-green-100 border border-green-200 inline-block" />Extra Hours / Early Arrival</span>
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-blue-100 border border-blue-200 inline-block" />Time Off</span>
              <span className="flex items-center gap-1"><RefreshCw className="w-2.5 h-2.5" /> Recurring shift</span>
              {shiftTypes?.map(st => {
                const c = getColors(st.color);
                return <span key={st.id} className="flex items-center gap-1"><span className={`w-3 h-3 rounded-sm border inline-block ${c.chip}`} />{st.name}</span>;
              })}
            </div>
          </CardContent>
        </Card>

        {/* Sidebar */}
        <Card className="border-none shadow-sm ring-1 ring-slate-200 flex flex-col">
          <CardHeader className="border-b bg-slate-50/50">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base font-bold text-slate-900">Exception Log</CardTitle>
                <CardDescription>Absences, half-days & time-off requests</CardDescription>
              </div>
              <Dialog open={requestDialogOpen} onOpenChange={(open) => {
                setRequestDialogOpen(open);
                if (!open) { setRequestNote(''); setExceptionType('missed_day'); }
              }}>
                <DialogTrigger asChild>
                  <Button size="sm" variant="outline" className="font-semibold">
                    <PlusCircle className="w-4 h-4 mr-1" /> Log
                  </Button>
                </DialogTrigger>
                <DialogContent className="sm:max-w-md">
                  <DialogHeader>
                    <DialogTitle>Log Schedule Exception</DialogTitle>
                    <DialogDescription>Record an absence, half-day, or request time off.</DialogDescription>
                  </DialogHeader>
                  <div className="space-y-4 py-4">
                    <div className="space-y-2">
                      <Label>Date</Label>
                      <Input type="date" value={exceptionDate} onChange={e => setExceptionDate(e.target.value)} max={format(new Date(), 'yyyy-MM-dd')} />
                    </div>
                    <div className="space-y-2">
                      <Label>Type</Label>
                      <Select value={exceptionType} onValueChange={setExceptionType}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="missed_day">Absent — Full Day</SelectItem>
                          <SelectItem value="half_day">Half Day / Left Early</SelectItem>
                          <SelectItem value="extra_hours">Extra Hours / Arrived Early</SelectItem>
                          <SelectItem value="late_early">Arrived Late / Hours Off</SelectItem>
                          <SelectItem value="request_off">Vacation / Time Off Request</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    {(exceptionType === 'extra_hours' || exceptionType === 'late_early') && (
                      <div className="space-y-2">
                        <Label>{exceptionType === 'extra_hours' ? 'Extra Minutes Worked / Early Arrival' : 'Minutes Late / Taken Off'}</Label>
                        <Input type="number" value={extraDuration} onChange={e => setExtraDuration(e.target.value)} placeholder="60" />
                        <p className="text-[10px] text-muted-foreground italic">e.g. 60 = 1 hour, 90 = 1.5 hours</p>
                      </div>
                    )}
                    <div className="space-y-2">
                      <Label>Note / Reason</Label>
                      <Textarea placeholder="e.g. Doctor's appointment, sick…" value={requestNote} onChange={e => setRequestNote(e.target.value)} />
                    </div>
                    {exceptionType === 'request_off' && (
                      <p className="text-xs text-amber-600 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
                        ℹ Vacation requests require admin approval before they are applied.
                      </p>
                    )}
                  </div>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setRequestDialogOpen(false)}>Cancel</Button>
                    <Button className="bg-primary" onClick={handleLogException} disabled={isProcessing}>Save</Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </div>
          </CardHeader>

          <CardContent className="p-0 flex-1 overflow-y-auto max-h-[380px]">
            <div className="divide-y divide-slate-100">
              {exceptions.length > 0 ? exceptions.map(entry => {
                const typeLabels: Record<string, string> = {
                  missed_day: 'Absent', half_day: 'Half Day', extra_hours: 'Extra', late_early: 'Late/Off', request_off: 'Time Off',
                };
                const typeColors: Record<string, string> = {
                  missed_day: 'bg-red-100 text-red-700',
                  half_day: 'bg-amber-100 text-amber-700',
                  extra_hours: 'bg-green-100 text-green-700',
                  late_early: 'bg-rose-100 text-rose-700',
                  request_off: 'bg-blue-100 text-blue-700',
                };
                return (
                  <div key={entry.id} className="p-3 flex items-start justify-between gap-3 hover:bg-slate-50 transition-colors">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-slate-800 text-sm">
                          {format(new Date(entry.date + 'T12:00:00'), 'EEE, MMM d, yyyy')}
                        </span>
                        <Badge className={`text-[10px] px-2 py-0.5 font-bold ${typeColors[entry.type] || 'bg-slate-100 text-slate-600'}`}>
                          {typeLabels[entry.type] || entry.type}
                        </Badge>
                        {entry.type === 'request_off' && (
                          <Badge className={`text-[10px] px-2 py-0.5 font-bold ${entry.status === 'approved' ? 'bg-green-100 text-green-700' : entry.status === 'declined' ? 'bg-red-100 text-red-700' : 'bg-purple-100 text-purple-700'}`}>
                            {entry.status}
                          </Badge>
                        )}
                        {entry.type === 'extra_hours' && (
                          <span className="text-xs font-bold text-green-600">+{formatMinutesToHours(entry.duration || 0)}</span>
                        )}
                        {entry.type === 'late_early' && (
                          <span className="text-xs font-bold text-red-600">-{formatMinutesToHours(entry.duration || 0)}</span>
                        )}
                      </div>
                      {entry.note && <p className="text-xs text-slate-400 mt-0.5 truncate">{entry.note}</p>}
                    </div>
                    <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={() => handleDeleteException(entry.id)}>
                      <Trash2 className="w-3.5 h-3.5 text-red-400" />
                    </Button>
                  </div>
                );
              }) : (
                <div className="p-8 text-center text-slate-400">
                  <Calendar className="w-8 h-8 mx-auto mb-2 opacity-20" />
                  <p className="text-sm font-medium">No exceptions logged.</p>
                  <p className="text-xs mt-1">All working days count as worked.</p>
                </div>
              )}
            </div>
          </CardContent>

          {/* Recurring assignments summary */}
          {myAssignments.length > 0 && (
            <>
              <div className="border-t bg-slate-50/70 px-4 py-2">
                <p className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">
                  <RefreshCw className="w-3 h-3" /> Recurring Assignments
                </p>
              </div>
              <div className="divide-y divide-slate-100 max-h-[200px] overflow-y-auto">
                {myAssignments.map(({ assignment, shiftType }) => {
                  if (!shiftType) return null;
                  const c = getColors(shiftType.color);
                  return (
                    <div key={assignment.id} className="p-3 flex items-center gap-3 hover:bg-slate-50">
                      <div className={`w-2 h-2 rounded-full flex-shrink-0 ${c.chip.split(' ')[0].replace('100', '500')}`} />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <Badge className={`text-[10px] px-2 font-bold ${c.chip}`}>{shiftType.name}</Badge>
                          <span className="text-xs text-slate-500">{shiftType.startTime}–{shiftType.endTime}</span>
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5 capitalize">
                          {assignment.activeDays.join(', ')}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
