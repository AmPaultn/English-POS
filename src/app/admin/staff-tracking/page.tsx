'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, addDoc, serverTimestamp, setDoc, doc, deleteDoc, orderBy, where, getDocs } from 'firebase/firestore';
import { Staff, TimeLog, ScheduleEntry, ShiftType, DaySchedule } from '@/lib/types';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { Edit2, Trash2, Clock, History, Save, X, UserPlus, Fingerprint, DollarSign, Calendar } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { format, startOfWeek, endOfWeek } from 'date-fns';
import { calculateWorkedMinutes, formatMinutesToHours } from '@/lib/staff-helpers';

const COLOR_CHIP: Record<string, string> = {
  blue: 'bg-blue-100 text-blue-800', green: 'bg-green-100 text-green-800',
  purple: 'bg-purple-100 text-purple-800', orange: 'bg-orange-100 text-orange-800',
  pink: 'bg-pink-100 text-pink-800', teal: 'bg-teal-100 text-teal-800',
};

const defaultRecurringSchedule: Record<'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday', DaySchedule> = {
  monday: { isWorking: true, startTime: '09:00', endTime: '17:00' },
  tuesday: { isWorking: true, startTime: '09:00', endTime: '17:00' },
  wednesday: { isWorking: true, startTime: '09:00', endTime: '17:00' },
  thursday: { isWorking: true, startTime: '09:00', endTime: '17:00' },
  friday: { isWorking: true, startTime: '09:00', endTime: '17:00' },
  saturday: { isWorking: false, startTime: '09:00', endTime: '17:00' },
  sunday: { isWorking: false, startTime: '09:00', endTime: '17:00' },
};

export default function AdminStaffTrackingPage() {
  const router = useRouter();
  const firestore = useFirestore();
  const { toast } = useToast();
  
  const staffQuery = useMemoFirebase(() => (firestore ? query(collection(firestore, 'staff'), orderBy('name')) : null), [firestore]);
  const { data: staffList, isLoading: staffLoading } = useCollection<Staff>(staffQuery);

  const shiftTypesQuery = useMemoFirebase(() => (firestore ? query(collection(firestore, 'shiftTypes'), orderBy('order')) : null), [firestore]);
  const { data: shiftTypes } = useCollection<ShiftType>(shiftTypesQuery);

  const schedulesQuery = useMemoFirebase(() => (firestore ? query(collection(firestore, 'schedules'), orderBy('date', 'desc')) : null), [firestore]);
  const { data: allSchedules } = useCollection<ScheduleEntry>(schedulesQuery);

  // Helpers for per-staff shift lookup
  const now = new Date();
  const todayStr = format(now, 'yyyy-MM-dd');
  const weekStart = format(startOfWeek(now, { weekStartsOn: 1 }), 'yyyy-MM-dd');
  const weekEnd = format(endOfWeek(now, { weekStartsOn: 1 }), 'yyyy-MM-dd');

  const getTodayShift = (staffId: string) => {
    const entry = allSchedules?.find(s => s.staffId === staffId && s.date === todayStr && s.type === 'shift' && s.shiftTypeId);
    return entry ? shiftTypes?.find(st => st.id === entry.shiftTypeId) : null;
  };

  const getWeekShiftCount = (staffId: string) => {
    return allSchedules?.filter(s => s.staffId === staffId && s.type === 'shift' && s.shiftTypeId && s.date >= weekStart && s.date <= weekEnd).length || 0;
  };

  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<Staff | null>(null);
  const [isLogsDialogOpen, setIsLogsDialogOpen] = useState(false);
  const [selectedStaffForLogs, setSelectedStaffForLogs] = useState<Staff | null>(null);
  const [currentStaffLogs, setCurrentStaffLogs] = useState<TimeLog[]>([]);
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);

  const [formData, setFormData] = useState({
    name: '',
    pinCode: '',
    role: 'staff' as 'admin' | 'teacher' | 'staff',
    hourlyRate: 20,
    vacationBalance: 15,
    sickBalance: 5,
    overtimeThreshold: 40,
    isActive: true,
    recurringSchedule: defaultRecurringSchedule,
  });

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value, type } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'number' ? parseFloat(value) : value
    }));
  };

  const handleSaveStaff = async () => {
    if (!firestore) return;
    if (!formData.name || !formData.pinCode) {
      toast({ variant: 'destructive', title: 'Error', description: 'Name and PIN are required.' });
      return;
    }

    try {
      if (editingStaff) {
        await setDoc(doc(firestore, 'staff', editingStaff.id), {
          ...formData,
          updatedAt: serverTimestamp(),
        }, { merge: true });
        toast({ title: 'Success', description: 'Staff record updated.' });
      } else {
        await addDoc(collection(firestore, 'staff'), {
          ...formData,
          createdAt: serverTimestamp(),
          status: 'clocked_out',
        });
        toast({ title: 'Success', description: 'New staff member added.' });
      }
      setIsAddDialogOpen(false);
      setEditingStaff(null);
      resetForm();
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Error', description: 'Failed to save staff member.' });
    }
  };

  const resetForm = () => {
    setFormData({
      name: '',
      pinCode: '',
      role: 'staff' as 'admin' | 'teacher' | 'staff',
      hourlyRate: 20,
      vacationBalance: 15,
      sickBalance: 5,
      overtimeThreshold: 40,
      isActive: true,
      recurringSchedule: defaultRecurringSchedule,
    });
  };

  const handleEdit = (staff: Staff) => {
    setEditingStaff(staff);
    setFormData({
      name: staff.name,
      pinCode: staff.pinCode,
      role: staff.role,
      hourlyRate: staff.hourlyRate,
      vacationBalance: staff.vacationBalance,
      sickBalance: staff.sickBalance,
      overtimeThreshold: staff.overtimeThreshold,
      isActive: staff.isActive,
      recurringSchedule: staff.recurringSchedule || defaultRecurringSchedule,
    });
    setIsAddDialogOpen(true);
  };

  const handleDeleteStaff = async (id: string) => {
    if (!firestore || !confirm('Are you sure you want to delete this staff member?')) return;
    try {
      await deleteDoc(doc(firestore, 'staff', id));
      toast({ title: 'Deleted', description: 'Staff member removed.' });
    } catch (error) {
      toast({ variant: 'destructive', title: 'Error', description: 'Failed to delete.' });
    }
  };

  const fetchLogs = async (staff: Staff) => {
    if (!firestore) return;
    setIsLoadingLogs(true);
    setSelectedStaffForLogs(staff);
    try {
      const q = query(collection(firestore, 'time_logs'), where('staffId', '==', staff.id), orderBy('timestamp', 'desc'));
      const snapshot = await getDocs(q);
      const logs = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as TimeLog));
      setCurrentStaffLogs(logs);
      setIsLogsDialogOpen(true);
    } catch (error) {
      toast({ variant: 'destructive', title: 'Error', description: 'Failed to fetch logs.' });
    } finally {
      setIsLoadingLogs(false);
    }
  };

  const handleDeleteLog = async (logId: string) => {
    if (!firestore || !confirm('Delete this log entry?')) return;
    try {
      await deleteDoc(doc(firestore, 'time_logs', logId));
      setCurrentStaffLogs(prev => prev.filter(l => l.id !== logId));
      toast({ title: 'Success', description: 'Log entry deleted.' });
    } catch (error) {
      toast({ variant: 'destructive', title: 'Error', description: 'Failed to delete log.' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Staff Management</h1>
          <p className="text-muted-foreground">Manage employee records, PIN codes, and time tracking.</p>
        </div>
        <Dialog open={isAddDialogOpen} onOpenChange={(open) => { setIsAddDialogOpen(open); if(!open) { setEditingStaff(null); resetForm(); } }}>
          <DialogTrigger asChild>
            <Button className="h-11 font-bold shadow-lg bg-primary hover:bg-primary/90">
              <UserPlus className="w-5 h-5 mr-2" /> Add Staff Member
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-[600px]">
            <DialogHeader>
              <DialogTitle>{editingStaff ? 'Edit Staff Member' : 'Add New Staff Member'}</DialogTitle>
              <DialogDescription>Enter the details for the staff member below. PIN codes are used for clocking in/out.</DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-2 gap-4 py-4">
              <div className="space-y-2 col-span-2">
                <Label htmlFor="name">Full Name</Label>
                <Input id="name" name="name" value={formData.name} onChange={handleInputChange} placeholder="John Doe" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="pinCode">PIN Code (4-6 digits)</Label>
                <div className="relative">
                    <Fingerprint className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                    <Input id="pinCode" name="pinCode" value={formData.pinCode} onChange={handleInputChange} className="pl-9" placeholder="1234" />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="role">Role</Label>
                <Select value={formData.role} onValueChange={(v: any) => setFormData(prev => ({ ...prev, role: v }))}>
                  <SelectTrigger><SelectValue placeholder="Select role" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="staff">Staff</SelectItem>
                    <SelectItem value="admin">Administrator</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="hourlyRate">Hourly Rate ($)</Label>
                <div className="relative">
                    <DollarSign className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                    <Input id="hourlyRate" name="hourlyRate" type="number" value={formData.hourlyRate} onChange={handleInputChange} className="pl-9" />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="overtimeThreshold">OT Threshold (Hrs/Wk)</Label>
                <Input id="overtimeThreshold" name="overtimeThreshold" type="number" value={formData.overtimeThreshold} onChange={handleInputChange} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="vacationBalance">Vacation Days</Label>
                <Input id="vacationBalance" name="vacationBalance" type="number" value={formData.vacationBalance} onChange={handleInputChange} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="sickBalance">Sick Days</Label>
                <Input id="sickBalance" name="sickBalance" type="number" value={formData.sickBalance} onChange={handleInputChange} />
              </div>
            </div>
            
            <div className="space-y-4 py-4 border-t mt-4">
              <Label className="text-base">Recurring Schedule</Label>
              <div className="space-y-3">
                {Object.entries(formData.recurringSchedule || defaultRecurringSchedule).map(([day, schedule]) => (
                  <div key={day} className="flex items-center gap-4">
                    <div className="w-24 capitalize font-medium text-sm">{day}</div>
                    <Switch 
                      checked={schedule.isWorking} 
                      onCheckedChange={(checked) => setFormData(prev => ({
                        ...prev,
                        recurringSchedule: { ...prev.recurringSchedule, [day]: { ...schedule, isWorking: checked } }
                      }))}
                    />
                    <Input 
                      type="time" 
                      value={schedule.startTime} 
                      disabled={!schedule.isWorking}
                      className="w-32"
                      onChange={(e) => setFormData(prev => ({
                        ...prev,
                        recurringSchedule: { ...prev.recurringSchedule, [day]: { ...schedule, startTime: e.target.value } }
                      }))}
                    />
                    <span className="text-muted-foreground">-</span>
                    <Input 
                      type="time" 
                      value={schedule.endTime} 
                      disabled={!schedule.isWorking}
                      className="w-32"
                      onChange={(e) => setFormData(prev => ({
                        ...prev,
                        recurringSchedule: { ...prev.recurringSchedule, [day]: { ...schedule, endTime: e.target.value } }
                      }))}
                    />
                  </div>
                ))}
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setIsAddDialogOpen(false)}>Cancel</Button>
              <Button onClick={handleSaveStaff} className="bg-primary font-bold"><Save className="w-4 h-4 mr-2" /> Save Member</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <Card className="border-none shadow-xl bg-white/50 backdrop-blur-sm">
        <CardHeader>
          <CardTitle>Employee List</CardTitle>
          <CardDescription>All active and inactive staff members.</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead className="font-bold">Name</TableHead>
                <TableHead className="font-bold">Role</TableHead>
                <TableHead className="font-bold">PIN</TableHead>
                <TableHead className="font-bold">Today's Shift</TableHead>
                <TableHead className="font-bold">Shifts This Week</TableHead>
                <TableHead className="font-bold text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {staffList?.map((s) => {
                const todayShift = getTodayShift(s.id);
                const weekCount = getWeekShiftCount(s.id);
                return (
                  <TableRow key={s.id} className="hover:bg-muted/30 transition-colors">
                    <TableCell>
                      <div className="font-semibold">{s.name}</div>
                      <div className="text-xs text-muted-foreground capitalize">{s.role}</div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={s.role === 'admin' ? 'default' : 'secondary'} className="capitalize">{s.role}</Badge>
                    </TableCell>
                    <TableCell className="font-mono text-muted-foreground">••••</TableCell>
                    <TableCell>
                      {todayShift ? (
                        <Badge className={`font-semibold ${COLOR_CHIP[todayShift.color] || 'bg-slate-100 text-slate-700'}`}>
                          {todayShift.name} · {todayShift.startTime}–{todayShift.endTime}
                        </Badge>
                      ) : (
                        <span className="text-xs text-muted-foreground">No shift today</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <span className={`text-sm font-bold ${weekCount > 0 ? 'text-slate-800' : 'text-slate-300'}`}>
                        {weekCount} shift{weekCount !== 1 ? 's' : ''}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button variant="ghost" size="icon" onClick={() => router.push(`/staff/${s.id}`)} title="View Calendar Dashboard">
                          <Calendar className="w-4 h-4 text-primary" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => fetchLogs(s)} title="View Logs">
                          <History className="w-4 h-4 text-blue-600" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => handleEdit(s)}>
                          <Edit2 className="w-4 h-4 text-slate-600" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => handleDeleteStaff(s.id)}>
                          <Trash2 className="w-4 h-4 text-red-600" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
              {staffList?.length === 0 && !staffLoading && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-12 text-muted-foreground">
                    No staff members found. Add your first member to get started.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Logs Dialog */}
      <Dialog open={isLogsDialogOpen} onOpenChange={setIsLogsDialogOpen}>
        <DialogContent className="sm:max-w-[700px] max-h-[80vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
                <Clock className="w-5 h-5 text-primary" />
                Time Logs: {selectedStaffForLogs?.name}
            </DialogTitle>
            <DialogDescription>Recent clocking activity for this staff member.</DialogDescription>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto pr-2 py-4">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead className="font-bold">Type</TableHead>
                  <TableHead className="font-bold">Date & Time</TableHead>
                  <TableHead className="font-bold text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {currentStaffLogs.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell>
                      <Badge className={log.type === 'clock_in' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}>
                        {log.type === 'clock_in' ? 'IN' : 'OUT'}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-medium">
                      {format(log.timestamp?.toDate ? log.timestamp.toDate() : new Date(log.timestamp), 'PPP p')}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon" onClick={() => handleDeleteLog(log.id)}>
                        <X className="w-4 h-4 text-red-500" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {currentStaffLogs.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={3} className="text-center py-8 text-muted-foreground">No logs found.</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <DialogFooter className="bg-muted/20 p-4 -m-6 mt-2 border-t">
            <Button variant="outline" onClick={() => setIsLogsDialogOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
