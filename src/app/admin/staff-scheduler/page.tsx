'use client';

import { useState } from 'react';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, addDoc, serverTimestamp, setDoc, doc, deleteDoc, orderBy } from 'firebase/firestore';
import { Staff, ScheduleEntry, ShiftType, ShiftAssignment } from '@/lib/types';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { Trash2, Calendar, Check, X, AlertCircle, Save, Eye, ChevronLeft, ChevronRight, Plus, Edit2, Users, Settings, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { format, startOfWeek, addDays, addWeeks, eachDayOfInterval, endOfWeek, isSameDay } from 'date-fns';
import { useRouter } from 'next/navigation';

function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d);
}

const DAYS_OF_WEEK = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const;

// Predefined color options for shift types
const SHIFT_COLORS = [
  { label: 'Blue',   value: 'blue' },
  { label: 'Green',  value: 'green' },
  { label: 'Purple', value: 'purple' },
  { label: 'Orange', value: 'orange' },
  { label: 'Pink',   value: 'pink' },
  { label: 'Teal',   value: 'teal' },
];

const COLOR_STYLES: Record<string, { bg: string; text: string; border: string; chip: string; open: string; header: string }> = {
  blue:   { bg: 'bg-blue-50',   text: 'text-blue-800',   border: 'border-blue-200',   chip: 'bg-blue-100 text-blue-800',   open: 'bg-blue-50/80 border-dashed border-blue-300 text-blue-400',   header: 'bg-blue-600' },
  green:  { bg: 'bg-green-50',  text: 'text-green-800',  border: 'border-green-200',  chip: 'bg-green-100 text-green-800',  open: 'bg-green-50/80 border-dashed border-green-300 text-green-400',  header: 'bg-green-600' },
  purple: { bg: 'bg-purple-50', text: 'text-purple-800', border: 'border-purple-200', chip: 'bg-purple-100 text-purple-800', open: 'bg-purple-50/80 border-dashed border-purple-300 text-purple-400', header: 'bg-purple-600' },
  orange: { bg: 'bg-orange-50', text: 'text-orange-800', border: 'border-orange-200', chip: 'bg-orange-100 text-orange-800', open: 'bg-orange-50/80 border-dashed border-orange-300 text-orange-400', header: 'bg-orange-500' },
  pink:   { bg: 'bg-pink-50',   text: 'text-pink-800',   border: 'border-pink-200',   chip: 'bg-pink-100 text-pink-800',   open: 'bg-pink-50/80 border-dashed border-pink-300 text-pink-400',   header: 'bg-pink-600' },
  teal:   { bg: 'bg-teal-50',   text: 'text-teal-800',   border: 'border-teal-200',   chip: 'bg-teal-100 text-teal-800',   open: 'bg-teal-50/80 border-dashed border-teal-300 text-teal-400',   header: 'bg-teal-600' },
};
const defaultColors = COLOR_STYLES['blue'];

function getColors(color: string) { return COLOR_STYLES[color] || defaultColors; }

// ── Default shift type form ──────────────────────────────
const defaultShiftForm = {
  name: '',
  startTime: '09:00',
  endTime: '17:00',
  color: 'blue',
  requiredStaff: 1,
  activeDays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'] as string[],
  order: 0,
};

export default function AdminStaffSchedulerPage() {
  const firestore = useFirestore();
  const { toast } = useToast();
  const router = useRouter();
  const today = new Date();

  // ── Firestore Data ────────────────────────────────────────
  const staffQuery = useMemoFirebase(
    () => (firestore ? query(collection(firestore, 'staff'), orderBy('name')) : null),
    [firestore]
  );
  const { data: staffMembers } = useCollection<Staff>(staffQuery);

  const scheduleQuery = useMemoFirebase(
    () => (firestore ? query(collection(firestore, 'schedules'), orderBy('date', 'desc')) : null),
    [firestore]
  );
  const { data: allSchedules, isLoading: scheduleLoading } = useCollection<ScheduleEntry>(scheduleQuery);

  const shiftTypesQuery = useMemoFirebase(
    () => (firestore ? query(collection(firestore, 'shiftTypes'), orderBy('order')) : null),
    [firestore]
  );
  const { data: shiftTypes } = useCollection<ShiftType>(shiftTypesQuery);

  const shiftAssignmentsQuery = useMemoFirebase(
    () => (firestore ? query(collection(firestore, 'shiftAssignments')) : null),
    [firestore]
  );
  const { data: shiftAssignments } = useCollection<ShiftAssignment>(shiftAssignmentsQuery);

  // ── UI State ──────────────────────────────────────────────
  const [weekOffset, setWeekOffset] = useState(0);

  // Recurring assignment dialog state
  const [recurringDialog, setRecurringDialog] = useState<{ open: boolean; editing: ShiftAssignment | null }>({ open: false, editing: null });
  const [recurringForm, setRecurringForm] = useState({
    staffId: '',
    shiftTypeId: '',
    activeDays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'] as string[],
    startDate: format(new Date(), 'yyyy-MM-dd'),
    endDate: '',
  });
  const toggleRecurringDay = (day: string) => {
    setRecurringForm(prev => ({
      ...prev,
      activeDays: prev.activeDays.includes(day) ? prev.activeDays.filter(d => d !== day) : [...prev.activeDays, day],
    }));
  };
  const handleSaveRecurring = async () => {
    if (!firestore || !recurringForm.staffId || !recurringForm.shiftTypeId || recurringForm.activeDays.length === 0) {
      toast({ variant: 'destructive', title: 'Error', description: 'Select staff, shift type, and at least one day.' });
      return;
    }
    try {
      const data = {
        staffId: recurringForm.staffId,
        shiftTypeId: recurringForm.shiftTypeId,
        activeDays: recurringForm.activeDays,
        startDate: recurringForm.startDate,
        ...(recurringForm.endDate ? { endDate: recurringForm.endDate } : {}),
      };
      if (recurringDialog.editing) {
        await setDoc(doc(firestore, 'shiftAssignments', recurringDialog.editing.id), data, { merge: true });
        toast({ title: 'Updated' });
      } else {
        await addDoc(collection(firestore, 'shiftAssignments'), { ...data, createdAt: serverTimestamp() });
        toast({ title: 'Recurring assignment created.' });
      }
      setRecurringDialog({ open: false, editing: null });
    } catch {
      toast({ variant: 'destructive', title: 'Error', description: 'Failed to save.' });
    }
  };
  const handleDeleteRecurring = async (id: string) => {
    if (!firestore || !confirm('Remove this recurring assignment?')) return;
    await deleteDoc(doc(firestore, 'shiftAssignments', id));
    toast({ title: 'Removed' });
  };

  // Assign staff dialog
  const [assignDialog, setAssignDialog] = useState<{
    open: boolean; shiftType: ShiftType | null; date: string; existingEntries: ScheduleEntry[];
  }>({ open: false, shiftType: null, date: '', existingEntries: [] });
  const [assignStaffId, setAssignStaffId] = useState('');

  // Shift type manage dialog
  const [shiftTypeDialog, setShiftTypeDialog] = useState<{ open: boolean; editing: ShiftType | null }>({ open: false, editing: null });
  const [shiftTypeForm, setShiftTypeForm] = useState(defaultShiftForm);

  // Exception Log filters
  const [filterStaffId, setFilterStaffId] = useState('all');
  const [filterType, setFilterType] = useState('all');

  // ── Calendar Week Computation ─────────────────────────────
  const viewWeekStart = startOfWeek(addWeeks(today, weekOffset), { weekStartsOn: 1 });
  const week1Days = eachDayOfInterval({ start: viewWeekStart, end: addDays(viewWeekStart, 6) });
  const week2Days = eachDayOfInterval({ start: addDays(viewWeekStart, 7), end: addDays(viewWeekStart, 13) });

  // ── Helpers ───────────────────────────────────────────────
  // Get recurring assignments for a shift type on a given day
  const getRecurringForShiftAndDay = (shiftTypeId: string, day: Date): ShiftAssignment[] => {
    const dayName = format(day, 'EEEE').toLowerCase();
    const dateStr = format(day, 'yyyy-MM-dd');
    return (shiftAssignments || []).filter(a =>
      a.shiftTypeId === shiftTypeId &&
      a.activeDays.includes(dayName) &&
      a.startDate <= dateStr &&
      (!a.endDate || a.endDate >= dateStr)
    );
  };

  // Get all assignments (recurring + one-off) for a shift on a day
  const getAssignments = (shiftTypeId: string, date: string): ScheduleEntry[] => {
    return allSchedules?.filter(s => s.shiftTypeId === shiftTypeId && s.date === date && s.type === 'shift' && s.status !== 'declined') || [];
  };

  // Get exception for a staff on a date (absent, time-off etc)
  const getException = (staffId: string, date: string): ScheduleEntry | undefined => {
    return allSchedules?.find(s => s.staffId === staffId && s.date === date && ['missed_day', 'half_day', 'request_off'].includes(s.type));
  };

  // Is a shift type active on a given day?
  const isShiftActiveOnDay = (shiftType: ShiftType, day: Date): boolean => {
    const dayName = format(day, 'EEEE').toLowerCase();
    return shiftType.activeDays.includes(dayName);
  };

  // ── Assign Staff to Shift ─────────────────────────────────
  const openAssignDialog = (shiftType: ShiftType, day: Date) => {
    const dateStr = format(day, 'yyyy-MM-dd');
    const existing = getAssignments(shiftType.id, dateStr);
    setAssignDialog({ open: true, shiftType, date: dateStr, existingEntries: existing });
    setAssignStaffId('');
  };

  const handleAssignStaff = async () => {
    if (!firestore || !assignDialog.shiftType || !assignStaffId) return;
    try {
      await addDoc(collection(firestore, 'schedules'), {
        staffId: assignStaffId,
        date: assignDialog.date,
        shiftTypeId: assignDialog.shiftType.id,
        type: 'shift',
        status: 'approved',
        startTime: assignDialog.shiftType.startTime,
        endTime: assignDialog.shiftType.endTime,
        note: `${assignDialog.shiftType.name} shift`,
        createdAt: serverTimestamp(),
      });
      toast({ title: 'Assigned', description: 'Staff added to shift.' });
      setAssignStaffId('');
      // Refresh existing entries in dialog
      const updated = getAssignments(assignDialog.shiftType.id, assignDialog.date);
      setAssignDialog(prev => ({ ...prev, existingEntries: updated }));
    } catch {
      toast({ variant: 'destructive', title: 'Error', description: 'Failed to assign staff.' });
    }
  };

  const handleUnassignStaff = async (entryId: string) => {
    if (!firestore) return;
    await deleteDoc(doc(firestore, 'schedules', entryId));
    toast({ title: 'Removed', description: 'Staff removed from shift.' });
  };

  // ── Shift Type CRUD ───────────────────────────────────────
  const openNewShiftType = () => {
    setShiftTypeForm({ ...defaultShiftForm, order: (shiftTypes?.length || 0) });
    setShiftTypeDialog({ open: true, editing: null });
  };

  const openEditShiftType = (st: ShiftType) => {
    setShiftTypeForm({
      name: st.name, startTime: st.startTime, endTime: st.endTime,
      color: st.color, requiredStaff: st.requiredStaff, activeDays: st.activeDays, order: st.order,
    });
    setShiftTypeDialog({ open: true, editing: st });
  };

  const handleSaveShiftType = async () => {
    if (!firestore || !shiftTypeForm.name) {
      toast({ variant: 'destructive', title: 'Error', description: 'Shift name is required.' });
      return;
    }
    try {
      if (shiftTypeDialog.editing) {
        await setDoc(doc(firestore, 'shiftTypes', shiftTypeDialog.editing.id), shiftTypeForm, { merge: true });
        toast({ title: 'Updated', description: 'Shift type updated.' });
      } else {
        await addDoc(collection(firestore, 'shiftTypes'), { ...shiftTypeForm, createdAt: serverTimestamp() });
        toast({ title: 'Created', description: `"${shiftTypeForm.name}" shift created.` });
      }
      setShiftTypeDialog({ open: false, editing: null });
    } catch {
      toast({ variant: 'destructive', title: 'Error', description: 'Failed to save shift type.' });
    }
  };

  const handleDeleteShiftType = async (id: string) => {
    if (!firestore || !confirm('Delete this shift type? All assignments for this shift will be orphaned.')) return;
    await deleteDoc(doc(firestore, 'shiftTypes', id));
    toast({ title: 'Deleted', description: 'Shift type removed.' });
  };

  const toggleActiveDay = (day: string) => {
    setShiftTypeForm(prev => ({
      ...prev,
      activeDays: prev.activeDays.includes(day)
        ? prev.activeDays.filter(d => d !== day)
        : [...prev.activeDays, day],
    }));
  };

  const handleStatusUpdate = async (entryId: string, status: 'approved' | 'declined') => {
    if (!firestore) return;
    await setDoc(doc(firestore, 'schedules', entryId), { status }, { merge: true });
    toast({ title: 'Updated', description: `Request ${status}.` });
  };

  const handleDeleteEntry = async (id: string) => {
    if (!firestore || !confirm('Delete this entry?')) return;
    await deleteDoc(doc(firestore, 'schedules', id));
    toast({ title: 'Deleted' });
  };

  const pendingRequests = allSchedules?.filter(s => s.type === 'request_off' && s.status === 'pending') || [];
  const filteredSchedules = allSchedules?.filter(s => {
    if (filterStaffId !== 'all' && s.staffId !== filterStaffId) return false;
    if (filterType !== 'all' && s.type !== filterType) return false;
    return true;
  }) || [];

  const renderShiftCell = (shiftType: ShiftType, day: Date) => {
    const dateStr = format(day, 'yyyy-MM-dd');
    const c = getColors(shiftType.color);
    const isActive = isShiftActiveOnDay(shiftType, day);

    if (!isActive) {
      return (
        <td key={dateStr} className="p-1 border-l border-slate-100 bg-slate-50/30">
          <div className="min-h-[72px] flex items-center justify-center">
            <span className="text-slate-200 text-xs">—</span>
          </div>
        </td>
      );
    }

    const oneOffAssignments = getAssignments(shiftType.id, dateStr);
    const recurringAssignments = getRecurringForShiftAndDay(shiftType.id, day);

    // Combine: recurring + one-off, deduplicate by staffId
    const recurringStaffIds = recurringAssignments.map(a => a.staffId);
    const additionalOneOff = oneOffAssignments.filter(o => !recurringStaffIds.includes(o.staffId));
    const totalAssigned = recurringAssignments.length + additionalOneOff.length;
    const openSlots = Math.max(0, shiftType.requiredStaff - totalAssigned);
    const isCovered = openSlots === 0;

    return (
      <td
        key={dateStr}
        className={`p-1.5 border-l border-slate-100 cursor-pointer hover:brightness-95 transition-all ${isSameDay(day, today) ? 'border-l-2 border-l-primary/30' : ''} ${isCovered ? c.bg : 'bg-red-50/40'}`}
        onClick={() => openAssignDialog(shiftType, day)}
      >
        <div className="min-h-[72px] flex flex-col gap-1">
          {/* Recurring staff chips */}
          {recurringAssignments.map(a => {
            const member = staffMembers?.find(s => s.id === a.staffId);
            const ex = getException(a.staffId, dateStr);
            return (
              <span key={a.staffId}
                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md flex items-center gap-1 ${ex ? 'bg-red-100 text-red-700 line-through' : c.chip}`}
                title={`${member?.name} (recurring)${ex ? ' — has exception' : ''}`}
              >
                <RefreshCw className="w-2 h-2 opacity-60" />
                {member?.name?.split(' ')[0] || '?'}
              </span>
            );
          })}
          {/* One-off staff chips */}
          {additionalOneOff.map(a => {
            const member = staffMembers?.find(s => s.id === a.staffId);
            const ex = getException(a.staffId, dateStr);
            return (
              <span key={a.id}
                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md flex items-center gap-1 ${ex ? 'bg-red-100 text-red-700 line-through' : c.chip}`}
                title={member?.name}
              >
                {ex && '⚠ '}{member?.name?.split(' ')[0] || '?'}
              </span>
            );
          })}
          {/* Open slots */}
          {Array.from({ length: openSlots }).map((_, i) => (
            <span key={`open-${i}`} className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md border ${c.open} flex items-center gap-1`}>
              <Plus className="w-2.5 h-2.5" /> OPEN
            </span>
          ))}
        </div>
      </td>
    );
  };

  // ── Render ────────────────────────────────────────────────
  return (
    <div className="space-y-6">

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Staff Scheduler</h1>
          <p className="text-muted-foreground">Manage shift coverage, assignments, and vacation requests.</p>
        </div>
        <div className="flex items-center gap-2">
          {pendingRequests.length > 0 && (
            <Badge className="bg-amber-100 text-amber-800 border border-amber-200 px-3 py-1.5 text-sm font-semibold">
              <AlertCircle className="w-4 h-4 mr-1.5 inline" />
              {pendingRequests.length} pending
            </Badge>
          )}
          <Button variant="outline" className="font-semibold" onClick={openNewShiftType}>
            <Settings className="w-4 h-4 mr-2" /> Manage Shifts
          </Button>
        </div>
      </div>

      {/* ── Shift Types Overview ── */}
      {shiftTypes && shiftTypes.length > 0 && (
        <div className="flex flex-wrap gap-3">
          {shiftTypes.map(st => {
            const c = getColors(st.color);
            return (
              <div key={st.id} className={`flex items-center gap-3 px-4 py-2 rounded-xl border ${c.bg} ${c.border}`}>
                <div className={`w-2.5 h-2.5 rounded-full ${c.header}`} />
                <div>
                  <span className={`font-bold text-sm ${c.text}`}>{st.name}</span>
                  <span className="text-xs text-slate-400 ml-2">{st.startTime}–{st.endTime}</span>
                </div>
                <span className="flex items-center gap-1 text-xs text-slate-500">
                  <Users className="w-3 h-3" /> ×{st.requiredStaff}
                </span>
                <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => openEditShiftType(st)}>
                  <Edit2 className="w-3 h-3 text-slate-400" />
                </Button>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Shift Calendar ── */}
      <Card className="border-none shadow-xl bg-white ring-1 ring-slate-200">
        <CardHeader className="flex flex-row items-center justify-between border-b pb-4">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Calendar className="w-5 h-5 text-primary" /> Shift Coverage Calendar
            </CardTitle>
            <CardDescription>
              Click any cell to assign or unassign staff. <span className="font-semibold text-red-500">Red cells = shift not fully covered.</span>
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" onClick={() => setWeekOffset(v => v - 1)}><ChevronLeft className="w-4 h-4" /></Button>
            <Button variant="ghost" className="text-sm font-semibold px-3" onClick={() => setWeekOffset(0)}>Today</Button>
            <Button variant="outline" size="icon" onClick={() => setWeekOffset(v => v + 1)}><ChevronRight className="w-4 h-4" /></Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {(!shiftTypes || shiftTypes.length === 0) ? (
            <div className="py-16 text-center text-slate-400">
              <Calendar className="w-12 h-12 mx-auto mb-3 opacity-20" />
              <p className="font-semibold">No shift types defined yet.</p>
              <p className="text-sm mt-1">Click <strong>Manage Shifts</strong> to create your Early, Mid, and Closing shifts.</p>
              <Button className="mt-4" onClick={openNewShiftType}><Plus className="w-4 h-4 mr-2" /> Create First Shift Type</Button>
            </div>
          ) : (
            <>
              {/* Week 1 */}
              <div className="px-4 pt-4 pb-2">
                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Week of {format(viewWeekStart, 'MMM d, yyyy')}</p>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr>
                        <th className="text-left p-2 w-28 font-semibold text-slate-400 border-b border-slate-100 text-xs uppercase tracking-wider">Shift</th>
                        {week1Days.map(day => (
                          <th key={day.toISOString()} className={`p-2 text-center border-b border-slate-100 min-w-[100px] ${isSameDay(day, today) ? 'bg-primary/5' : ''}`}>
                            <div className={`text-[10px] font-bold uppercase tracking-wider ${isSameDay(day, today) ? 'text-primary' : 'text-slate-400'}`}>{format(day, 'EEE')}</div>
                            <div className={`text-base font-bold ${isSameDay(day, today) ? 'text-primary' : 'text-slate-700'}`}>{format(day, 'd')}</div>
                            <div className="text-[10px] text-slate-400">{format(day, 'MMM')}</div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {shiftTypes.map(st => {
                        const c = getColors(st.color);
                        return (
                          <tr key={st.id}>
                            <td className="p-2 border-r border-slate-100">
                              <div className={`rounded-lg px-2 py-1.5 ${c.bg} ${c.border} border`}>
                                <div className={`font-bold text-xs ${c.text}`}>{st.name}</div>
                                <div className="text-[10px] text-slate-400">{st.startTime}–{st.endTime}</div>
                                <div className={`text-[10px] flex items-center gap-0.5 mt-0.5 ${c.text}`}>
                                  <Users className="w-2.5 h-2.5" /> ×{st.requiredStaff}
                                </div>
                              </div>
                            </td>
                            {week1Days.map(day => renderShiftCell(st, day))}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="border-t border-dashed border-slate-200 mx-4 my-1" />

              {/* Week 2 */}
              <div className="px-4 pb-4 pt-2">
                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Week of {format(addDays(viewWeekStart, 7), 'MMM d, yyyy')}</p>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr>
                        <th className="text-left p-2 w-28 font-semibold text-slate-400 border-b border-slate-100 text-xs uppercase tracking-wider">Shift</th>
                        {week2Days.map(day => (
                          <th key={day.toISOString()} className={`p-2 text-center border-b border-slate-100 min-w-[100px] ${isSameDay(day, today) ? 'bg-primary/5' : ''}`}>
                            <div className={`text-[10px] font-bold uppercase tracking-wider ${isSameDay(day, today) ? 'text-primary' : 'text-slate-400'}`}>{format(day, 'EEE')}</div>
                            <div className={`text-base font-bold ${isSameDay(day, today) ? 'text-primary' : 'text-slate-700'}`}>{format(day, 'd')}</div>
                            <div className="text-[10px] text-slate-400">{format(day, 'MMM')}</div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {shiftTypes.map(st => {
                        const c = getColors(st.color);
                        return (
                          <tr key={st.id}>
                            <td className="p-2 border-r border-slate-100">
                              <div className={`rounded-lg px-2 py-1.5 ${c.bg} ${c.border} border`}>
                                <div className={`font-bold text-xs ${c.text}`}>{st.name}</div>
                                <div className="text-[10px] text-slate-400">{st.startTime}–{st.endTime}</div>
                                <div className={`text-[10px] flex items-center gap-0.5 mt-0.5 ${c.text}`}>
                                  <Users className="w-2.5 h-2.5" /> ×{st.requiredStaff}
                                </div>
                              </div>
                            </td>
                            {week2Days.map(day => renderShiftCell(st, day))}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Legend */}
              <div className="flex flex-wrap items-center gap-4 px-4 pb-4 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
                <span className="font-bold text-slate-400 uppercase tracking-wider text-[10px]">Legend:</span>
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-green-50 border border-green-200 inline-block" />Covered</span>
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-red-50 border border-red-200 inline-block" />Uncovered / Open slots</span>
                <span className="flex items-center gap-1.5"><span className="font-bold text-red-400 line-through text-[11px]">Name</span> = has exception (absent/off)</span>
                <span className="flex items-center gap-1.5">— = shift not active that day</span>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* ── Recurring Shift Assignments ── */}
      <Card className="border-none shadow-xl bg-white ring-1 ring-slate-200">
        <CardHeader className="flex flex-row items-center justify-between border-b">
          <div>
            <CardTitle className="flex items-center gap-2"><RefreshCw className="w-5 h-5 text-primary" /> Recurring Shift Assignments</CardTitle>
            <CardDescription>Permanently assign staff to shifts on specific days. Hours are automatically counted each week.</CardDescription>
          </div>
          <Button variant="outline" className="font-semibold" onClick={() => {
            setRecurringForm({ staffId: '', shiftTypeId: '', activeDays: ['monday','tuesday','wednesday','thursday','friday'], startDate: format(new Date(), 'yyyy-MM-dd'), endDate: '' });
            setRecurringDialog({ open: true, editing: null });
          }}>
            <Plus className="w-4 h-4 mr-2" /> Add Assignment
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          {(!shiftAssignments || shiftAssignments.length === 0) ? (
            <div className="py-12 text-center text-slate-400">
              <RefreshCw className="w-10 h-10 mx-auto mb-3 opacity-20" />
              <p className="font-semibold">No recurring assignments yet.</p>
              <p className="text-sm mt-1">Add an assignment to automatically populate shifts each week.</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead className="font-bold">Staff Member</TableHead>
                  <TableHead className="font-bold">Shift</TableHead>
                  <TableHead className="font-bold">Hours</TableHead>
                  <TableHead className="font-bold">Days</TableHead>
                  <TableHead className="font-bold">From</TableHead>
                  <TableHead className="font-bold">Until</TableHead>
                  <TableHead className="text-right font-bold">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shiftAssignments.map(a => {
                  const member = staffMembers?.find(s => s.id === a.staffId);
                  const st = shiftTypes?.find(t => t.id === a.shiftTypeId);
                  const c = st ? getColors(st.color) : null;
                  return (
                    <TableRow key={a.id} className="hover:bg-muted/30 transition-colors">
                      <TableCell className="font-semibold">{member?.name || '—'}</TableCell>
                      <TableCell>
                        {st && c ? <Badge className={`${c.chip} font-bold text-xs`}>{st.name}</Badge> : '—'}
                      </TableCell>
                      <TableCell className="text-slate-600 text-xs">{st ? `${st.startTime}–${st.endTime}` : '—'}</TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {a.activeDays.map(d => (
                            <span key={d} className="text-[10px] font-bold bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded capitalize">{d.slice(0,3)}</span>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-slate-500">{format(new Date(a.startDate + 'T12:00:00'), 'MMM d, yyyy')}</TableCell>
                      <TableCell className="text-xs text-slate-500">{a.endDate ? format(new Date(a.endDate + 'T12:00:00'), 'MMM d, yyyy') : <span className="text-slate-300">Ongoing</span>}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => {
                            setRecurringForm({ staffId: a.staffId, shiftTypeId: a.shiftTypeId, activeDays: a.activeDays, startDate: a.startDate, endDate: a.endDate || '' });
                            setRecurringDialog({ open: true, editing: a });
                          }}>
                            <Edit2 className="w-3.5 h-3.5 text-slate-500" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => handleDeleteRecurring(a.id)}>
                            <Trash2 className="w-3.5 h-3.5 text-red-400" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* ── Pending Vacation Requests + Exception Log ── */}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-1 border-none shadow-xl bg-amber-50/50 ring-1 ring-amber-200">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-amber-900">
              <AlertCircle className="w-5 h-5" /> Vacation Requests
              {pendingRequests.length > 0 && <Badge className="bg-amber-200 text-amber-900 ml-auto">{pendingRequests.length}</Badge>}
            </CardTitle>
            <CardDescription>Time-off requests awaiting approval.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {pendingRequests.length > 0 ? (
              pendingRequests.map(req => {
                const member = staffMembers?.find(s => s.id === req.staffId);
                return (
                  <div key={req.id} className="p-4 rounded-xl bg-white shadow-sm border border-amber-100 space-y-3">
                    <div className="flex justify-between items-start">
                      <div>
                        <p className="font-bold text-slate-900">{member?.name || 'Unknown'}</p>
                        <p className="text-xs text-slate-500">{format(parseLocalDate(req.date), 'EEEE, MMM d, yyyy')}</p>
                      </div>
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => member && router.push(`/staff/${member.id}`)}>
                        <Eye className="w-3.5 h-3.5 text-slate-400" />
                      </Button>
                    </div>
                    {req.note && <p className="text-sm bg-slate-50 p-2 rounded text-slate-600 italic">"{req.note}"</p>}
                    <div className="flex gap-2">
                      <Button size="sm" className="w-full bg-green-600 hover:bg-green-700" onClick={() => handleStatusUpdate(req.id, 'approved')}>
                        <Check className="w-3.5 h-3.5 mr-1" /> Approve
                      </Button>
                      <Button size="sm" variant="outline" className="w-full border-red-200 text-red-600 hover:bg-red-50" onClick={() => handleStatusUpdate(req.id, 'declined')}>
                        <X className="w-3.5 h-3.5 mr-1" /> Decline
                      </Button>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="py-12 text-center text-amber-600/50 italic">No pending requests.</div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2 border-none shadow-xl bg-white/50 ring-1 ring-slate-200">
          <CardHeader>
            <CardTitle>All Schedule Exceptions</CardTitle>
            <CardDescription>Absences, half-days, time-off, and custom shift assignments.</CardDescription>
            <div className="flex flex-wrap gap-3 pt-2">
              <Select value={filterStaffId} onValueChange={setFilterStaffId}>
                <SelectTrigger className="w-44 h-9 text-sm"><SelectValue placeholder="All Staff" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Staff</SelectItem>
                  {staffMembers?.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={filterType} onValueChange={setFilterType}>
                <SelectTrigger className="w-44 h-9 text-sm"><SelectValue placeholder="All Types" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  <SelectItem value="missed_day">Absent</SelectItem>
                  <SelectItem value="half_day">Half Day</SelectItem>
                  <SelectItem value="request_off">Time Off</SelectItem>
                  <SelectItem value="shift">Shift Assignment</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead className="font-bold">Staff</TableHead>
                  <TableHead className="font-bold">Date</TableHead>
                  <TableHead className="font-bold">Type</TableHead>
                  <TableHead className="font-bold">Status</TableHead>
                  <TableHead className="font-bold">Note</TableHead>
                  <TableHead className="text-right font-bold">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredSchedules.map(entry => {
                  const member = staffMembers?.find(s => s.id === entry.staffId);
                  const shiftType = entry.shiftTypeId ? shiftTypes?.find(st => st.id === entry.shiftTypeId) : null;
                  const typeLabel = entry.type === 'shift' && shiftType ? shiftType.name : entry.type.replace('_', ' ');
                  return (
                    <TableRow key={entry.id} className="hover:bg-muted/30 transition-colors">
                      <TableCell className="font-semibold text-slate-900">{member?.name || '—'}</TableCell>
                      <TableCell className="text-slate-600">{format(parseLocalDate(entry.date), 'MMM d, yyyy')}</TableCell>
                      <TableCell>
                        <Badge className={`text-[10px] px-2 capitalize ${entry.type === 'missed_day' ? 'bg-red-100 text-red-700' : entry.type === 'half_day' ? 'bg-amber-100 text-amber-700' : entry.type === 'request_off' ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700'}`}>
                          {typeLabel}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {entry.type === 'request_off' ? (
                          <Badge className={`text-[10px] px-2 ${entry.status === 'approved' ? 'bg-green-100 text-green-700' : entry.status === 'declined' ? 'bg-red-100 text-red-700' : 'bg-purple-100 text-purple-700'}`}>
                            {entry.status}
                          </Badge>
                        ) : <span className="text-xs text-slate-400">—</span>}
                      </TableCell>
                      <TableCell className="max-w-[140px] truncate text-xs text-slate-500">{entry.note || '—'}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          {entry.type === 'request_off' && entry.status === 'pending' && (
                            <>
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-green-600" onClick={() => handleStatusUpdate(entry.id, 'approved')}><Check className="w-3.5 h-3.5" /></Button>
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-red-400" onClick={() => handleStatusUpdate(entry.id, 'declined')}><X className="w-3.5 h-3.5" /></Button>
                            </>
                          )}
                          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => handleDeleteEntry(entry.id)}>
                            <Trash2 className="w-3.5 h-3.5 text-red-400" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
                {filteredSchedules.length === 0 && !scheduleLoading && (
                  <TableRow><TableCell colSpan={6} className="text-center py-12 text-muted-foreground italic">No entries found.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      {/* ── Assign Staff Dialog ── */}
      <Dialog open={assignDialog.open} onOpenChange={(open) => setAssignDialog(prev => ({ ...prev, open }))}>
        <DialogContent className="sm:max-w-md">
          {assignDialog.shiftType && (() => {
            const c = getColors(assignDialog.shiftType.color);
            const assignments = getAssignments(assignDialog.shiftType.id, assignDialog.date);
            const openSlots = Math.max(0, assignDialog.shiftType.requiredStaff - assignments.length);
            const assignedIds = assignments.map(a => a.staffId);
            const availableStaff = staffMembers?.filter(s => !assignedIds.includes(s.id)) || [];
            return (
              <>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    <span className={`w-3 h-3 rounded-full ${c.header} inline-block`} />
                    {assignDialog.shiftType.name} Shift
                  </DialogTitle>
                  <DialogDescription>
                    {assignDialog.date ? format(parseLocalDate(assignDialog.date), 'EEEE, MMMM d, yyyy') : ''}
                    {' · '}{assignDialog.shiftType.startTime}–{assignDialog.shiftType.endTime}
                    {' · '}<span className="font-semibold">{assignDialog.shiftType.requiredStaff} required</span>
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4 py-2">
                  {/* Coverage indicator */}
                  <div className={`flex items-center gap-3 px-4 py-3 rounded-xl border ${openSlots === 0 ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'}`}>
                    <Users className={`w-5 h-5 ${openSlots === 0 ? 'text-green-600' : 'text-red-500'}`} />
                    <div>
                      <p className={`font-bold text-sm ${openSlots === 0 ? 'text-green-800' : 'text-red-700'}`}>
                        {assignments.length}/{assignDialog.shiftType.requiredStaff} staff assigned
                      </p>
                      <p className={`text-xs ${openSlots === 0 ? 'text-green-600' : 'text-red-500'}`}>
                        {openSlots === 0 ? '✓ Fully covered' : `${openSlots} open slot${openSlots > 1 ? 's' : ''}`}
                      </p>
                    </div>
                  </div>

                  {/* Assigned staff */}
                  {assignments.length > 0 && (
                    <div className="space-y-2">
                      <Label className="text-xs font-bold uppercase tracking-wider text-slate-500">Assigned</Label>
                      {assignments.map(a => {
                        const member = staffMembers?.find(s => s.id === a.staffId);
                        const ex = getException(a.staffId, assignDialog.date);
                        return (
                          <div key={a.id} className={`flex items-center justify-between px-3 py-2 rounded-lg border ${ex ? 'bg-red-50 border-red-200' : c.bg + ' ' + c.border}`}>
                            <div>
                              <span className={`font-semibold text-sm ${ex ? 'text-red-700 line-through' : c.text}`}>{member?.name}</span>
                              {ex && <span className="text-xs text-red-500 ml-2">⚠ {ex.type.replace('_', ' ')}</span>}
                            </div>
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-red-400 hover:bg-red-100" onClick={() => handleUnassignStaff(a.id)}>
                              <X className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Add staff */}
                  {availableStaff.length > 0 && (
                    <div className="space-y-2">
                      <Label className="text-xs font-bold uppercase tracking-wider text-slate-500">Add Staff Member</Label>
                      <div className="flex gap-2">
                        <Select value={assignStaffId} onValueChange={setAssignStaffId}>
                          <SelectTrigger className="flex-1"><SelectValue placeholder="Select staff…" /></SelectTrigger>
                          <SelectContent>
                            {availableStaff.map(s => {
                              const ex = getException(s.id, assignDialog.date);
                              return (
                                <SelectItem key={s.id} value={s.id}>
                                  {s.name} {ex ? `⚠ (${ex.type.replace('_', ' ')})` : ''}
                                </SelectItem>
                              );
                            })}
                          </SelectContent>
                        </Select>
                        <Button onClick={handleAssignStaff} disabled={!assignStaffId} className="bg-primary">
                          <Plus className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  )}
                  {availableStaff.length === 0 && (
                    <p className="text-sm text-slate-400 text-center py-2">All staff members are already assigned to this shift.</p>
                  )}
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setAssignDialog(prev => ({ ...prev, open: false }))}>Close</Button>
                </DialogFooter>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* ── Manage Shift Type Dialog ── */}
      <Dialog open={shiftTypeDialog.open} onOpenChange={(open) => setShiftTypeDialog(prev => ({ ...prev, open }))}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{shiftTypeDialog.editing ? `Edit "${shiftTypeDialog.editing.name}"` : 'Create Shift Type'}</DialogTitle>
            <DialogDescription>Define a shift (e.g. Early, Mid, Closing) with hours, required staff count, and active days.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2 col-span-2">
                <Label>Shift Name</Label>
                <Input placeholder="e.g. Early, Mid, Closing" value={shiftTypeForm.name} onChange={e => setShiftTypeForm(prev => ({ ...prev, name: e.target.value }))} />
              </div>
              <div className="space-y-2">
                <Label>Start Time</Label>
                <Input type="time" value={shiftTypeForm.startTime} onChange={e => setShiftTypeForm(prev => ({ ...prev, startTime: e.target.value }))} />
              </div>
              <div className="space-y-2">
                <Label>End Time</Label>
                <Input type="time" value={shiftTypeForm.endTime} onChange={e => setShiftTypeForm(prev => ({ ...prev, endTime: e.target.value }))} />
              </div>
              <div className="space-y-2">
                <Label>Staff Required Per Day</Label>
                <Input type="number" min={1} max={10} value={shiftTypeForm.requiredStaff} onChange={e => setShiftTypeForm(prev => ({ ...prev, requiredStaff: parseInt(e.target.value) || 1 }))} />
              </div>
              <div className="space-y-2">
                <Label>Color</Label>
                <Select value={shiftTypeForm.color} onValueChange={v => setShiftTypeForm(prev => ({ ...prev, color: v }))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SHIFT_COLORS.map(c => (
                      <SelectItem key={c.value} value={c.value}>
                        <span className="flex items-center gap-2">
                          <span className={`w-3 h-3 rounded-full inline-block ${COLOR_STYLES[c.value]?.header}`} />
                          {c.label}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label className="text-xs font-bold uppercase tracking-wider text-slate-500">Active Days</Label>
              <div className="flex flex-wrap gap-2">
                {DAYS_OF_WEEK.map(day => {
                  const active = shiftTypeForm.activeDays.includes(day);
                  const c = getColors(shiftTypeForm.color);
                  return (
                    <button
                      key={day}
                      onClick={() => toggleActiveDay(day)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border capitalize transition-all
                        ${active ? `${c.bg} ${c.border} ${c.text}` : 'bg-slate-50 border-slate-200 text-slate-400 hover:border-slate-300'}`}
                    >
                      {day.slice(0, 3)}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <DialogFooter className="flex items-center justify-between">
            <div>
              {shiftTypeDialog.editing && (
                <Button variant="ghost" className="text-red-500 hover:bg-red-50" onClick={() => { handleDeleteShiftType(shiftTypeDialog.editing!.id); setShiftTypeDialog({ open: false, editing: null }); }}>
                  <Trash2 className="w-4 h-4 mr-2" /> Delete
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setShiftTypeDialog({ open: false, editing: null })}>Cancel</Button>
              <Button className="bg-primary font-bold" onClick={handleSaveShiftType}>
                <Save className="w-4 h-4 mr-2" /> Save Shift Type
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Recurring Assignment Dialog ── */}
      <Dialog open={recurringDialog.open} onOpenChange={(open) => setRecurringDialog(prev => ({ ...prev, open }))}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <RefreshCw className="w-5 h-5 text-primary" />
              {recurringDialog.editing ? 'Edit Recurring Assignment' : 'New Recurring Assignment'}
            </DialogTitle>
            <DialogDescription>
              Permanently assign a staff member to a shift on selected days. Their hours will be automatically calculated each week.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2 col-span-2">
                <Label>Staff Member</Label>
                <Select value={recurringForm.staffId} onValueChange={v => setRecurringForm(prev => ({ ...prev, staffId: v }))}>
                  <SelectTrigger><SelectValue placeholder="Select staff…" /></SelectTrigger>
                  <SelectContent>
                    {staffMembers?.map(s => (
                      <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2 col-span-2">
                <Label>Shift Type</Label>
                <Select value={recurringForm.shiftTypeId} onValueChange={v => setRecurringForm(prev => ({ ...prev, shiftTypeId: v }))}>
                  <SelectTrigger><SelectValue placeholder="Select shift…" /></SelectTrigger>
                  <SelectContent>
                    {shiftTypes?.map(st => {
                      const c = getColors(st.color);
                      return (
                        <SelectItem key={st.id} value={st.id}>
                          <span className="flex items-center gap-2">
                            <span className={`w-2 h-2 rounded-full inline-block ${c.chip.split(' ')[0].replace('100','500')}`} />
                            {st.name} · {st.startTime}–{st.endTime}
                          </span>
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold uppercase tracking-wider text-slate-500">Working Days</Label>
              <div className="flex flex-wrap gap-2">
                {DAYS_OF_WEEK.map(day => {
                  const active = recurringForm.activeDays.includes(day);
                  const st = shiftTypes?.find(t => t.id === recurringForm.shiftTypeId);
                  const c = st ? getColors(st.color) : getColors('blue');
                  return (
                    <button
                      key={day}
                      onClick={() => toggleRecurringDay(day)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border capitalize transition-all
                        ${active ? `${c.bg} ${c.border} ${c.text}` : 'bg-slate-50 border-slate-200 text-slate-400 hover:border-slate-300'}`}
                    >
                      {day.slice(0, 3)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Effective From</Label>
                <Input type="date" value={recurringForm.startDate} onChange={e => setRecurringForm(prev => ({ ...prev, startDate: e.target.value }))} />
              </div>
              <div className="space-y-2">
                <Label>End Date <span className="text-slate-400 font-normal">(optional)</span></Label>
                <Input type="date" value={recurringForm.endDate} onChange={e => setRecurringForm(prev => ({ ...prev, endDate: e.target.value }))} />
              </div>
            </div>

            {recurringForm.staffId && recurringForm.shiftTypeId && recurringForm.activeDays.length > 0 && (() => {
              const st = shiftTypes?.find(t => t.id === recurringForm.shiftTypeId);
              const member = staffMembers?.find(s => s.id === recurringForm.staffId);
              const [sh, sm] = (st?.startTime || '0:0').split(':').map(Number);
              const [eh, em] = (st?.endTime || '0:0').split(':').map(Number);
              const hoursPerDay = ((eh * 60 + em) - (sh * 60 + sm)) / 60;
              const daysPerWeek = recurringForm.activeDays.length;
              const c = st ? getColors(st.color) : null;
              return (
                <div className={`p-3 rounded-xl border ${c?.bg || 'bg-slate-50'} ${c?.border || 'border-slate-200'}`}>
                  <p className={`text-sm font-bold ${c?.text || 'text-slate-700'}`}>
                    {member?.name} → {st?.name} shift
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {daysPerWeek} day{daysPerWeek !== 1 ? 's' : ''}/week × {hoursPerDay}h = <strong>{(daysPerWeek * hoursPerDay).toFixed(1)}h/week</strong>
                  </p>
                </div>
              );
            })()}
          </div>
          <DialogFooter className="flex items-center justify-between">
            <div>
              {recurringDialog.editing && (
                <Button variant="ghost" className="text-red-500 hover:bg-red-50" onClick={() => { handleDeleteRecurring(recurringDialog.editing!.id); setRecurringDialog({ open: false, editing: null }); }}>
                  <Trash2 className="w-4 h-4 mr-2" /> Remove
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setRecurringDialog({ open: false, editing: null })}>Cancel</Button>
              <Button className="bg-primary font-bold" onClick={handleSaveRecurring}>
                <Save className="w-4 h-4 mr-2" /> Save Assignment
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
