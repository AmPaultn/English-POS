'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import PageHeader from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type {
  Course,
  CourseBillingModel,
  Enrollment,
  EnrollmentStatus,
  Member,
  Staff,
  TransactionCategory,
} from '@/lib/types';
import { useBusinessSettings } from '@/lib/use-business-settings';
import { formatMoney } from '@/lib/app-config';
import { useToast } from '@/hooks/use-toast';
import { format } from 'date-fns';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  Copy,
  CreditCard,
  Edit,
  Eye,
  GraduationCap,
  Loader2,
  Mail,
  Phone,
  Plus,
  Search,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';

type StudentStatus = NonNullable<Member['studentStatus']>;

function StudentsPageContent() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();
  const { config: businessConfig } = useBusinessSettings();
  const searchParams = useSearchParams();

  const membersQuery = useMemoFirebase(
    () => (firestore && user ? collection(firestore, 'members') : null),
    [firestore, user]
  );
  const coursesQuery = useMemoFirebase(
    () => (firestore && user ? collection(firestore, 'courses') : null),
    [firestore, user]
  );
  const enrollmentsQuery = useMemoFirebase(
    () => (firestore && user ? collection(firestore, 'enrollments') : null),
    [firestore, user]
  );
  const staffQuery = useMemoFirebase(
    () => (firestore && user ? collection(firestore, 'staff') : null),
    [firestore, user]
  );

  const { data: members, isLoading: loadingMembers } = useCollection<Member>(membersQuery);
  const { data: courses } = useCollection<Course>(coursesQuery);
  const { data: enrollments } = useCollection<Enrollment>(enrollmentsQuery);
  const { data: staff } = useCollection<Staff>(staffQuery);

  const [searchQuery, setSearchQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | StudentStatus>('all');

  // Student add/edit dialog
  const [isStudentFormOpen, setIsStudentFormOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Member | null>(null);
  const [isSavingStudent, setIsSavingStudent] = useState(false);

  const [sName, setSName] = useState('');
  const [sEmail, setSEmail] = useState('');
  const [sPhone, setSPhone] = useState('');
  const [sLevel, setSLevel] = useState(businessConfig.academic.levels[0] || 'A1 Beginner');
  const [sStatus, setSStatus] = useState<StudentStatus>('active');
  const [sDob, setSDob] = useState('');
  const [sGuardianName, setSGuardianName] = useState('');
  const [sGuardianPhone, setSGuardianPhone] = useState('');
  const [sGoals, setSGoals] = useState('');
  const [sPlacementNotes, setSPlacementNotes] = useState('');

  // Enroll Student dialog (existing course OR custom 1-on-1 coaching plan)
  const [enrollTargetStudent, setEnrollTargetStudent] = useState<Member | null>(null);
  const [enrollMode, setEnrollMode] = useState<'existing' | 'custom_coaching'>('existing');
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [enrStartDate, setEnrStartDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [enrEndDate, setEnrEndDate] = useState('');
  const [enrPlannedSessions, setEnrPlannedSessions] = useState(24);
  const [enrDurationMinutes, setEnrDurationMinutes] = useState(
    businessConfig.academic.defaultSessionMinutes || 90
  );
  const [enrTuitionFee, setEnrTuitionFee] = useState(0);

  // Custom 1-on-1 coaching fields inside enroll dialog
  const [coachTitle, setCoachTitle] = useState('');
  const [coachLevel, setCoachLevel] = useState(
    businessConfig.academic.levels[0] || 'B1 Intermediate'
  );
  const [coachTeacherId, setCoachTeacherId] = useState('unassigned');
  const [coachBillingModel, setCoachBillingModel] = useState<CourseBillingModel>('per_session');

  // Initial payment on enrollment
  const [initialPayment, setInitialPayment] = useState(0);
  const [payMethod, setPayMethod] = useState<'Cash' | 'Card' | 'Transfer' | 'Check'>('Cash');
  const [payAccount, setPayAccount] = useState<'Cash Box' | 'Bank Account'>('Cash Box');
  const [isEnrolling, setIsEnrolling] = useState(false);

  // Student Detail Dialog
  const [detailStudent, setDetailStudent] = useState<Member | null>(null);

  // Record Tuition Payment Dialog
  const [payingEnrollment, setPayingEnrollment] = useState<Enrollment | null>(null);
  const [paymentAmount, setPaymentAmount] = useState(0);
  const [tuitionPayMethod, setTuitionPayMethod] = useState<'Cash' | 'Card' | 'Transfer' | 'Check'>(
    'Cash'
  );
  const [tuitionPayAccount, setTuitionPayAccount] = useState<'Cash Box' | 'Bank Account'>(
    'Cash Box'
  );
  const [isRecordingPayment, setIsRecordingPayment] = useState(false);

  const teachersList = useMemo(
    () =>
      (staff || []).filter(
        (s) => s.isActive !== false && (s.role === 'teacher' || s.role === 'admin')
      ),
    [staff]
  );

  const courseMap = useMemo(
    () => new Map((courses || []).map((c) => [c.id, c])),
    [courses]
  );

  const availableCourses = useMemo(
    () => (courses || []).filter((c) => c.status === 'active' || c.status === 'draft'),
    [courses]
  );

  const enrollmentsByStudent = useMemo(() => {
    const map = new Map<string, Enrollment[]>();
    (enrollments || []).forEach((e) => {
      const list = map.get(e.studentId) || [];
      list.push(e);
      map.set(e.studentId, list);
    });
    return map;
  }, [enrollments]);

  const openAddStudent = () => {
    setEditingStudent(null);
    setSName('');
    setSEmail('');
    setSPhone('');
    setSLevel(businessConfig.academic.levels[0] || 'A1 Beginner');
    setSStatus('active');
    setSDob('');
    setSGuardianName('');
    setSGuardianPhone('');
    setSGoals('');
    setSPlacementNotes('');
    setIsStudentFormOpen(true);
  };

  useEffect(() => {
    if (searchParams.get('action') === 'new') {
      openAddStudent();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const openEditStudent = (student: Member) => {
    setEditingStudent(student);
    setSName(student.name);
    setSEmail(student.email || '');
    setSPhone(student.phone || '');
    setSLevel(student.currentLevel || businessConfig.academic.levels[0] || 'A1 Beginner');
    setSStatus(student.studentStatus || 'active');
    setSDob(student.dateOfBirth || '');
    setSGuardianName(student.guardianName || '');
    setSGuardianPhone(student.guardianPhone || '');
    setSGoals(student.goals || '');
    setSPlacementNotes(student.notes || '');
    setIsStudentFormOpen(true);
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firestore) return;
    if (!sName.trim()) {
      toast({ variant: 'destructive', title: 'Student name is required' });
      return;
    }

    setIsSavingStudent(true);
    try {
      const payload = {
        name: sName.trim(),
        email: sEmail.trim().toLowerCase(),
        phone: sPhone.trim(),
        role: 'student' as const,
        currentLevel: sLevel,
        studentStatus: sStatus,
        dateOfBirth: sDob,
        guardianName: sGuardianName.trim(),
        guardianPhone: sGuardianPhone.trim(),
        goals: sGoals.trim(),
        notes: sPlacementNotes.trim(),
      };

      if (editingStudent) {
        await updateDoc(doc(firestore, 'members', editingStudent.id), payload);
        toast({ title: 'Student Updated', description: `${payload.name} saved.` });
      } else {
        await addDoc(collection(firestore, 'members'), {
          ...payload,
          loyaltyPoints: 0,
          createdAt: serverTimestamp(),
        });
        toast({ title: 'Student Added', description: `${payload.name} registered.` });
      }
      setIsStudentFormOpen(false);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Save Failed', description: err.message });
    } finally {
      setIsSavingStudent(false);
    }
  };

  const openEnrollDialog = (student: Member) => {
    setEnrollTargetStudent(student);
    const firstCourse = availableCourses[0];
    setEnrollMode(firstCourse ? 'existing' : 'custom_coaching');
    setSelectedCourseId(firstCourse?.id || '');
    setEnrStartDate(firstCourse?.startDate || format(new Date(), 'yyyy-MM-dd'));
    setEnrEndDate(firstCourse?.endDate || '');
    setEnrPlannedSessions(firstCourse?.totalSessions || 12);
    setEnrDurationMinutes(
      firstCourse?.sessionDurationMinutes || businessConfig.academic.defaultSessionMinutes || 90
    );
    setEnrTuitionFee(firstCourse?.tuitionFee || 0);
    setCoachTitle(`1-on-1 Coaching — ${student.name}`);
    setCoachLevel(student.currentLevel || businessConfig.academic.levels[0] || 'B1 Intermediate');
    setCoachTeacherId('unassigned');
    setCoachBillingModel('per_session');
    setInitialPayment(0);
    setPayMethod('Cash');
    setPayAccount('Cash Box');
  };

  const handleSelectCourseForEnroll = (courseId: string) => {
    setSelectedCourseId(courseId);
    const c = courseMap.get(courseId);
    if (c) {
      setEnrStartDate(c.startDate || format(new Date(), 'yyyy-MM-dd'));
      setEnrEndDate(c.endDate || '');
      setEnrPlannedSessions(c.totalSessions || 1);
      setEnrDurationMinutes(c.sessionDurationMinutes || 60);
      setEnrTuitionFee(c.tuitionFee || 0);
    }
  };

  const handleCreateEnrollment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firestore || !enrollTargetStudent) return;

    setIsEnrolling(true);
    try {
      const batch = writeBatch(firestore);
      const fee = Math.max(0, Number(enrTuitionFee) || 0);
      const paid = Math.min(fee > 0 ? fee : Number(initialPayment) || 0, Math.max(0, Number(initialPayment) || 0));

      let targetCourseId = selectedCourseId;
      let targetCourseTitle = '';
      let isCoaching = enrollMode === 'custom_coaching';

      if (enrollMode === 'existing') {
        const existingCourse = courseMap.get(selectedCourseId);
        if (!existingCourse) {
          toast({
            variant: 'destructive',
            title: 'Select a Course',
            description: 'Choose an existing course or switch to Custom 1-on-1 Coaching.',
          });
          setIsEnrolling(false);
          return;
        }
        targetCourseTitle = existingCourse.title;
        isCoaching = existingCourse.type === 'coaching';
      } else {
        if (!coachTitle.trim()) {
          toast({ variant: 'destructive', title: 'Coaching plan title is required' });
          setIsEnrolling(false);
          return;
        }
        const newCourseRef = doc(collection(firestore, 'courses'));
        targetCourseId = newCourseRef.id;
        targetCourseTitle = coachTitle.trim();
        const teacher =
          coachTeacherId !== 'unassigned'
            ? teachersList.find((t) => t.id === coachTeacherId)
            : undefined;

        batch.set(newCourseRef, {
          title: targetCourseTitle,
          type: 'coaching',
          level: coachLevel,
          description: `Custom 1-on-1 coaching plan for ${enrollTargetStudent.name}`,
          teacherId: teacher?.id || '',
          teacherName: teacher?.name || '',
          classroomId: '',
          classroomName: '',
          startDate: enrStartDate || format(new Date(), 'yyyy-MM-dd'),
          endDate: enrEndDate || '',
          totalSessions: Math.max(1, Number(enrPlannedSessions) || 10),
          sessionDurationMinutes: Math.max(15, Number(enrDurationMinutes) || 60),
          isFlexibleSchedule: true,
          schedule: [],
          maxStudents: 1,
          tuitionFee: fee,
          billingModel: coachBillingModel,
          status: 'active',
          createdAt: serverTimestamp(),
        });
      }

      const paymentStatus: Enrollment['paymentStatus'] =
        fee === 0 || paid >= fee ? 'paid' : paid > 0 ? 'partial' : 'unpaid';

      const enrollmentRef = doc(collection(firestore, 'enrollments'));
      batch.set(enrollmentRef, {
        studentId: enrollTargetStudent.id,
        studentName: enrollTargetStudent.name,
        courseId: targetCourseId,
        courseTitle: targetCourseTitle,
        courseType: isCoaching ? 'coaching' : 'group',
        startDate: enrStartDate || format(new Date(), 'yyyy-MM-dd'),
        endDate: enrEndDate || '',
        plannedSessions: Math.max(1, Number(enrPlannedSessions) || 1),
        sessionDurationMinutes: Math.max(15, Number(enrDurationMinutes) || 60),
        sessionsAttended: 0,
        sessionsAbsent: 0,
        sessionsLate: 0,
        sessionsExcused: 0,
        tuitionFee: fee,
        amountPaid: paid,
        paymentStatus,
        status: 'active',
        createdAt: serverTimestamp(),
      });

      if (paid > 0) {
        const category: TransactionCategory = isCoaching
          ? 'Coaching Revenue'
          : 'Tuition Revenue';

        const saleRef = doc(collection(firestore, 'sales'));
        batch.set(saleRef, {
          memberId: enrollTargetStudent.id,
          memberName: enrollTargetStudent.name,
          phone: enrollTargetStudent.phone || '',
          amount: paid,
          description: `Enrollment Payment: ${targetCourseTitle}`,
          paymentMethod: payMethod,
          status: 'active',
          timestamp: serverTimestamp(),
          cart: [
            {
              productId: targetCourseId,
              name: targetCourseTitle,
              quantity: 1,
              price: paid,
            },
          ],
        });

        const txRef = doc(collection(firestore, 'transactions'));
        batch.set(txRef, {
          date: serverTimestamp(),
          amount: paid,
          type: 'credit',
          category,
          description: `Tuition (${enrollTargetStudent.name}) — ${targetCourseTitle}`,
          paymentMethod: payMethod,
          paymentAccount: payAccount,
          referenceId: enrollmentRef.id,
          reconciled: false,
        });
      }

      await batch.commit();
      toast({
        title: 'Enrollment Created',
        description: `${enrollTargetStudent.name} enrolled in ${targetCourseTitle}.`,
      });
      setEnrollTargetStudent(null);
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Enrollment Failed',
        description: err.message,
      });
    } finally {
      setIsEnrolling(false);
    }
  };

  const openPaymentModal = (enr: Enrollment) => {
    const remaining = Math.max(0, (enr.tuitionFee || 0) - (enr.amountPaid || 0));
    setPayingEnrollment(enr);
    setPaymentAmount(remaining);
    setTuitionPayMethod('Cash');
    setTuitionPayAccount('Cash Box');
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firestore || !payingEnrollment) return;
    const payAmt = Math.max(0, Number(paymentAmount) || 0);
    if (payAmt <= 0) {
      toast({ variant: 'destructive', title: 'Enter a positive payment amount' });
      return;
    }

    setIsRecordingPayment(true);
    try {
      const batch = writeBatch(firestore);
      const newPaid = (payingEnrollment.amountPaid || 0) + payAmt;
      const fee = payingEnrollment.tuitionFee || 0;
      const newStatus: Enrollment['paymentStatus'] =
        newPaid >= fee ? 'paid' : newPaid > 0 ? 'partial' : 'unpaid';

      batch.update(doc(firestore, 'enrollments', payingEnrollment.id), {
        amountPaid: newPaid,
        paymentStatus: newStatus,
      });

      const course = courseMap.get(payingEnrollment.courseId);
      const category: TransactionCategory =
        course?.type === 'coaching' ? 'Coaching Revenue' : 'Tuition Revenue';

      const studentName = payingEnrollment.studentName || 'Student';
      const courseTitle = payingEnrollment.courseTitle || course?.title || 'Course Tuition';

      const saleRef = doc(collection(firestore, 'sales'));
      batch.set(saleRef, {
        memberId: payingEnrollment.studentId,
        memberName: studentName,
        amount: payAmt,
        description: `Tuition Payment: ${courseTitle}`,
        paymentMethod: tuitionPayMethod,
        status: 'active',
        timestamp: serverTimestamp(),
        cart: [
          {
            productId: payingEnrollment.courseId,
            name: courseTitle,
            quantity: 1,
            price: payAmt,
          },
        ],
      });

      const txRef = doc(collection(firestore, 'transactions'));
      batch.set(txRef, {
        date: serverTimestamp(),
        amount: payAmt,
        type: 'credit',
        category,
        description: `Tuition Payment (${studentName}) — ${courseTitle}`,
        paymentMethod: tuitionPayMethod,
        paymentAccount: tuitionPayAccount,
        referenceId: payingEnrollment.id,
        reconciled: false,
      });

      await batch.commit();
      toast({
        title: 'Payment Recorded',
        description: `${formatMoney(payAmt, businessConfig)} logged to ${tuitionPayAccount}.`,
      });
      setPayingEnrollment(null);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Payment Failed', description: err.message });
    } finally {
      setIsRecordingPayment(false);
    }
  };

  const handleUpdateEnrollmentStatus = async (enr: Enrollment, nextStatus: EnrollmentStatus) => {
    if (!firestore) return;
    try {
      await updateDoc(doc(firestore, 'enrollments', enr.id), { status: nextStatus });
      toast({ title: 'Enrollment Status Updated', description: `Marked as ${nextStatus}.` });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Update Failed', description: err.message });
    }
  };

  const handleDeleteStudent = async (student: Member) => {
    if (!firestore) return;
    if (!confirm(`Delete student profile "${student.name}"?`)) return;
    try {
      await deleteDoc(doc(firestore, 'members', student.id));
      toast({ title: 'Student Deleted', description: `${student.name} removed.` });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Delete Failed', description: err.message });
    }
  };

  const handleCopyPortalInvite = async (student: Member) => {
    try {
      const inviteUrl = `${window.location.origin}/signup`;
      await navigator.clipboard.writeText(inviteUrl);
      toast({
        title: 'Portal Invite Link Copied',
        description: `Share this link with ${student.name} to sign up using ${student.email}.`,
      });
    } catch {
      toast({
        variant: 'destructive',
        title: 'Copy Failed',
        description: 'Could not copy portal invite link.',
      });
    }
  };

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (members || [])
      .filter((m) => {
        const stuStatus = m.studentStatus || 'active';
        if (statusFilter !== 'all' && stuStatus !== statusFilter) return false;
        if (levelFilter !== 'all' && (m.currentLevel || '') !== levelFilter) return false;
        if (!q) return true;
        return (
          m.name.toLowerCase().includes(q) ||
          (m.email || '').toLowerCase().includes(q) ||
          (m.phone || '').toLowerCase().includes(q) ||
          (m.guardianName || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [members, statusFilter, levelFilter, searchQuery]);

  const detailEnrollments = useMemo(() => {
    if (!detailStudent) return [];
    return enrollmentsByStudent.get(detailStudent.id) || [];
  }, [detailStudent, enrollmentsByStudent]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <PageHeader title="Students & Enrollments" />
          <p className="text-sm text-muted-foreground mt-1">
            Manage student placement levels, group/1-on-1 coaching enrollments, attendance progress, and tuition balances.
          </p>
        </div>
        <Button onClick={openAddStudent}>
          <UserPlus className="mr-2 h-4 w-4" />
          Add Student
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative w-full md:w-80">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search student, email, phone, guardian..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-8 bg-white"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Select value={levelFilter} onValueChange={setLevelFilter}>
            <SelectTrigger className="w-[180px] bg-white">
              <SelectValue placeholder="Filter Level" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Levels</SelectItem>
              {businessConfig.academic.levels.map((lvl) => (
                <SelectItem key={lvl} value={lvl}>
                  {lvl}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={statusFilter}
            onValueChange={(v) => setStatusFilter(v as 'all' | StudentStatus)}
          >
            <SelectTrigger className="w-[150px] bg-white">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="lead">Lead / Prospect</SelectItem>
              <SelectItem value="inactive">Inactive / Paused</SelectItem>
              <SelectItem value="graduated">Graduated / Alumni</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {loadingMembers ? (
        <div className="flex justify-center py-14">
          <Loader2 className="h-7 w-7 animate-spin text-primary" />
        </div>
      ) : filteredStudents.length === 0 ? (
        <Card className="p-12 text-center space-y-3">
          <Users className="h-9 w-9 text-muted-foreground mx-auto" />
          <p className="font-semibold text-slate-800">No student profiles found</p>
          <p className="text-sm text-muted-foreground">
            Add your first student to assign their English level, enroll them in classes or 1-on-1 coaching, and track attendance.
          </p>
          <Button size="sm" onClick={openAddStudent}>
            <UserPlus className="mr-1.5 h-4 w-4" /> Add Student
          </Button>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Student</TableHead>
                  <TableHead>Level &amp; Status</TableHead>
                  <TableHead>Active Courses / Coaching</TableHead>
                  <TableHead>Attendance</TableHead>
                  <TableHead className="text-right">Balance Due</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredStudents.map((student) => {
                  const stEnrollments = enrollmentsByStudent.get(student.id) || [];
                  const activeEnrollments = stEnrollments.filter((e) => e.status === 'active');
                  const totalAttended = stEnrollments.reduce(
                    (s, e) => s + (e.sessionsAttended || 0),
                    0
                  );
                  const totalPlanned = stEnrollments.reduce(
                    (s, e) => s + (e.plannedSessions || 0),
                    0
                  );
                  const balanceDue = stEnrollments
                    .filter((e) => e.status !== 'dropped')
                    .reduce(
                      (s, e) => s + Math.max(0, (e.tuitionFee || 0) - (e.amountPaid || 0)),
                      0
                    );

                  return (
                    <TableRow key={student.id}>
                      <TableCell>
                        <div className="font-semibold text-slate-900">{student.name}</div>
                        <div className="text-xs text-muted-foreground flex flex-wrap gap-2 mt-0.5">
                          {student.email && (
                            <span className="inline-flex items-center gap-1">
                              <Mail className="h-3 w-3" /> {student.email}
                            </span>
                          )}
                          {student.phone && (
                            <span className="inline-flex items-center gap-1">
                              <Phone className="h-3 w-3" /> {student.phone}
                            </span>
                          )}
                          {student.authUid && (
                            <Badge
                              variant="outline"
                              className="text-[10px] py-0 px-1.5 bg-emerald-50 text-emerald-700 border-emerald-200 gap-1"
                            >
                              <CheckCircle2 className="h-2.5 w-2.5" />
                              Portal Linked
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1.5">
                          <Badge variant="secondary">{student.currentLevel || 'Unplaced'}</Badge>
                          <Badge variant="outline" className="capitalize">
                            {student.studentStatus || 'active'}
                          </Badge>
                        </div>
                      </TableCell>
                      <TableCell>
                        {activeEnrollments.length === 0 ? (
                          <span className="text-xs text-muted-foreground">Not enrolled</span>
                        ) : (
                          <div className="space-y-1">
                            {activeEnrollments.slice(0, 2).map((enr) => (
                              <div key={enr.id} className="text-xs font-medium truncate max-w-[220px]">
                                {enr.courseTitle || courseMap.get(enr.courseId)?.title || 'Course'}
                              </div>
                            ))}
                            {activeEnrollments.length > 2 && (
                              <span className="text-[11px] text-muted-foreground">
                                + {activeEnrollments.length - 2} more
                              </span>
                            )}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {totalPlanned > 0 ? `${totalAttended} / ${totalPlanned} sessions` : '—'}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">
                        {balanceDue > 0 ? (
                          <Badge
                            variant="outline"
                            className="text-rose-700 bg-rose-50 border-rose-200 font-mono"
                          >
                            {formatMoney(balanceDue, businessConfig)}
                          </Badge>
                        ) : (
                          <span className="text-emerald-600 font-medium">Settled</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            size="sm"
                            variant="default"
                            onClick={() => openEnrollDialog(student)}
                          >
                            <Plus className="mr-1 h-3.5 w-3.5" /> Enroll
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            onClick={() => setDetailStudent(student)}
                            title="View Attendance & Tuition Details"
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            onClick={() => openEditStudent(student)}
                            title="Edit Student"
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8 text-rose-600"
                            onClick={() => handleDeleteStudent(student)}
                            title="Delete Student"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Add / Edit Student Dialog */}
      <Dialog open={isStudentFormOpen} onOpenChange={setIsStudentFormOpen}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingStudent ? 'Edit Student Profile' : 'Add New Student'}</DialogTitle>
            <DialogDescription>
              Capture student contact details, English placement level, guardian info, and goals.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveStudent} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="stu-name">Full Name *</Label>
                <Input
                  id="stu-name"
                  required
                  value={sName}
                  onChange={(e) => setSName(e.target.value)}
                  placeholder="Student full name"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="stu-email">Email (for Student Portal)</Label>
                <Input
                  id="stu-email"
                  type="email"
                  value={sEmail}
                  onChange={(e) => setSEmail(e.target.value)}
                  placeholder="student@email.com"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="stu-phone">Phone Number</Label>
                <Input
                  id="stu-phone"
                  value={sPhone}
                  onChange={(e) => setSPhone(e.target.value)}
                  placeholder="+1 (555) 123-4567"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Placement / Current Level</Label>
                <Select value={sLevel} onValueChange={setSLevel}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {businessConfig.academic.levels.map((lvl) => (
                      <SelectItem key={lvl} value={lvl}>
                        {lvl}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Student Status</Label>
                <Select value={sStatus} onValueChange={(v) => setSStatus(v as StudentStatus)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="lead">Lead / Prospect</SelectItem>
                    <SelectItem value="inactive">Inactive / Paused</SelectItem>
                    <SelectItem value="graduated">Graduated / Alumni</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="stu-dob">Date of Birth (Optional)</Label>
                <Input
                  id="stu-dob"
                  type="date"
                  value={sDob}
                  onChange={(e) => setSDob(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="stu-guardian">Parent / Guardian Name</Label>
                <Input
                  id="stu-guardian"
                  value={sGuardianName}
                  onChange={(e) => setSGuardianName(e.target.value)}
                  placeholder="Optional for minors"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="stu-guardian-phone">Guardian Phone</Label>
                <Input
                  id="stu-guardian-phone"
                  value={sGuardianPhone}
                  onChange={(e) => setSGuardianPhone(e.target.value)}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="stu-goals">Learning Goals</Label>
                <Input
                  id="stu-goals"
                  value={sGoals}
                  onChange={(e) => setSGoals(e.target.value)}
                  placeholder="e.g., IELTS 7.5 for university, Business fluency..."
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="stu-notes">Placement Test / Counselor Notes</Label>
                <Textarea
                  id="stu-notes"
                  rows={2}
                  value={sPlacementNotes}
                  onChange={(e) => setSPlacementNotes(e.target.value)}
                />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsStudentFormOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSavingStudent}>
                {isSavingStudent && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {editingStudent ? 'Save Changes' : 'Save Student'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Enroll Student Dialog */}
      <Dialog
        open={!!enrollTargetStudent}
        onOpenChange={(open) => !open && setEnrollTargetStudent(null)}
      >
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Enroll {enrollTargetStudent?.name}</DialogTitle>
            <DialogDescription>
              Enroll in an existing class or create a custom-length 1-on-1 coaching plan with optional initial tuition payment.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateEnrollment} className="space-y-4">
            <Tabs
              value={enrollMode}
              onValueChange={(v) => setEnrollMode(v as 'existing' | 'custom_coaching')}
            >
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="existing">Join Existing Course</TabsTrigger>
                <TabsTrigger value="custom_coaching">Custom 1-on-1 Coaching</TabsTrigger>
              </TabsList>

              <TabsContent value="existing" className="space-y-3 pt-3">
                <div className="space-y-1.5">
                  <Label>Select Course / Cohort *</Label>
                  <Select value={selectedCourseId} onValueChange={handleSelectCourseForEnroll}>
                    <SelectTrigger>
                      <SelectValue placeholder="Choose a course..." />
                    </SelectTrigger>
                    <SelectContent>
                      {availableCourses.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.title} ({c.type === 'coaching' ? '1-on-1' : 'Group'} · {c.level})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </TabsContent>

              <TabsContent value="custom_coaching" className="space-y-3 pt-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="coach-title">Coaching Plan Label *</Label>
                    <Input
                      id="coach-title"
                      value={coachTitle}
                      onChange={(e) => setCoachTitle(e.target.value)}
                      placeholder="e.g., Executive English Coaching — Alex"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Target Level</Label>
                    <Select value={coachLevel} onValueChange={setCoachLevel}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {businessConfig.academic.levels.map((lvl) => (
                          <SelectItem key={lvl} value={lvl}>
                            {lvl}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Coach / Teacher</Label>
                    <Select value={coachTeacherId} onValueChange={setCoachTeacherId}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="unassigned">Unassigned</SelectItem>
                        {teachersList.map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </TabsContent>
            </Tabs>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t pt-3">
              <div className="space-y-1.5">
                <Label htmlFor="enr-start">Start Date *</Label>
                <Input
                  id="enr-start"
                  type="date"
                  required
                  value={enrStartDate}
                  onChange={(e) => setEnrStartDate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="enr-end">End Date (Optional)</Label>
                <Input
                  id="enr-end"
                  type="date"
                  value={enrEndDate}
                  onChange={(e) => setEnrEndDate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="enr-sessions">Planned Sessions *</Label>
                <Input
                  id="enr-sessions"
                  type="number"
                  min={1}
                  required
                  value={enrPlannedSessions}
                  onChange={(e) => setEnrPlannedSessions(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="enr-mins">Minutes / Session *</Label>
                <Input
                  id="enr-mins"
                  type="number"
                  min={15}
                  step={15}
                  required
                  value={enrDurationMinutes}
                  onChange={(e) => setEnrDurationMinutes(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="enr-fee">
                  Total Tuition Fee ({businessConfig.currency.symbol})
                </Label>
                <Input
                  id="enr-fee"
                  type="number"
                  min={0}
                  step="0.01"
                  value={enrTuitionFee}
                  onChange={(e) => setEnrTuitionFee(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="enr-paid">
                  Initial Payment Today ({businessConfig.currency.symbol})
                </Label>
                <Input
                  id="enr-paid"
                  type="number"
                  min={0}
                  step="0.01"
                  value={initialPayment}
                  onChange={(e) => setInitialPayment(Number(e.target.value))}
                />
              </div>
            </div>

            {initialPayment > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg bg-emerald-50/70 border border-emerald-200">
                <div className="space-y-1.5">
                  <Label>Payment Method</Label>
                  <Select
                    value={payMethod}
                    onValueChange={(v) => setPayMethod(v as 'Cash' | 'Card' | 'Transfer' | 'Check')}
                  >
                    <SelectTrigger className="bg-white">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Cash">Cash</SelectItem>
                      <SelectItem value="Card">Card</SelectItem>
                      <SelectItem value="Transfer">Bank Transfer</SelectItem>
                      <SelectItem value="Check">Check</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Deposit Account</Label>
                  <Select
                    value={payAccount}
                    onValueChange={(v) => setPayAccount(v as 'Cash Box' | 'Bank Account')}
                  >
                    <SelectTrigger className="bg-white">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Cash Box">Cash Box</SelectItem>
                      <SelectItem value="Bank Account">Bank Account</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEnrollTargetStudent(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isEnrolling}>
                {isEnrolling && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Confirm Enrollment
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Student Detail & Enrollment Progress Dialog */}
      <Dialog open={!!detailStudent} onOpenChange={(open) => !open && setDetailStudent(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              {detailStudent?.name}
              <Badge variant="secondary">{detailStudent?.currentLevel || 'Unplaced'}</Badge>
              {detailStudent?.authUid ? (
                <Badge
                  variant="outline"
                  className="bg-emerald-50 text-emerald-700 border-emerald-200 gap-1 text-xs"
                >
                  <CheckCircle2 className="h-3 w-3" />
                  Portal Linked
                </Badge>
              ) : detailStudent?.email ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-xs text-primary"
                  onClick={() => handleCopyPortalInvite(detailStudent)}
                >
                  <Copy className="mr-1 h-3 w-3" />
                  Copy Portal Invite
                </Button>
              ) : null}
            </DialogTitle>
            <DialogDescription>
              {detailStudent?.email || 'No email'} · {detailStudent?.phone || 'No phone'}
              {detailStudent?.guardianName ? ` · Guardian: ${detailStudent.guardianName}` : ''}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Enrolled Courses &amp; Attendance</h3>
              {detailStudent && (
                <Button size="sm" onClick={() => openEnrollDialog(detailStudent)}>
                  <Plus className="mr-1.5 h-3.5 w-3.5" /> New Enrollment
                </Button>
              )}
            </div>

            {detailEnrollments.length === 0 ? (
              <div className="text-center py-8 border rounded-lg text-sm text-muted-foreground">
                No enrollments recorded for this student yet.
              </div>
            ) : (
              <div className="space-y-3">
                {detailEnrollments.map((enr) => {
                  const course = courseMap.get(enr.courseId);
                  const planned = enr.plannedSessions || 0;
                  const attended = enr.sessionsAttended || 0;
                  const pct =
                    planned > 0 ? Math.min(100, Math.round((attended / planned) * 100)) : 0;
                  const balance = Math.max(0, (enr.tuitionFee || 0) - (enr.amountPaid || 0));

                  return (
                    <div key={enr.id} className="p-4 border rounded-xl space-y-3 bg-white">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-sm">
                              {enr.courseTitle || course?.title || 'Course'}
                            </span>
                            <Badge variant="outline" className="capitalize">
                              {course?.type === 'coaching' ? '1-on-1 Coaching' : 'Group'}
                            </Badge>
                            <Badge variant="secondary" className="capitalize">
                              {enr.status}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1.5">
                            <Calendar className="h-3 w-3" />
                            {enr.startDate} &rarr; {enr.endDate || 'Ongoing'} ·{' '}
                            {enr.sessionDurationMinutes} min/session
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <Select
                            value={enr.status}
                            onValueChange={(v) =>
                              handleUpdateEnrollmentStatus(enr, v as EnrollmentStatus)
                            }
                          >
                            <SelectTrigger className="h-8 w-[125px] text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="active">Active</SelectItem>
                              <SelectItem value="completed">Completed</SelectItem>
                              <SelectItem value="dropped">Dropped</SelectItem>
                            </SelectContent>
                          </Select>
                          <Button size="sm" variant="outline" asChild>
                            <Link href={`/attendance?courseId=${enr.courseId}`}>Attendance</Link>
                          </Button>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span>
                            Attended: <strong>{attended}</strong> / {planned} sessions ({pct}%)
                          </span>
                          <span className="text-muted-foreground">
                            Absent: {enr.sessionsAbsent || 0} · Late: {enr.sessionsLate || 0} ·
                            Excused: {enr.sessionsExcused || 0}
                          </span>
                        </div>
                        <Progress value={pct} className="h-2" />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2.5 text-xs">
                        <div>
                          Paid:{' '}
                          <strong className="font-mono">
                            {formatMoney(enr.amountPaid || 0, businessConfig)}
                          </strong>{' '}
                          / Total:{' '}
                          <strong className="font-mono">
                            {formatMoney(enr.tuitionFee || 0, businessConfig)}
                          </strong>
                        </div>
                        <div className="flex items-center gap-2">
                          {balance > 0 ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => openPaymentModal(enr)}
                            >
                              <CreditCard className="mr-1.5 h-3.5 w-3.5" />
                              Record Payment ({formatMoney(balance, businessConfig)})
                            </Button>
                          ) : (
                            <Badge className="bg-emerald-600">Fully Paid</Badge>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Record Payment Dialog */}
      <Dialog
        open={!!payingEnrollment}
        onOpenChange={(open) => !open && setPayingEnrollment(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Record Tuition Payment</DialogTitle>
            <DialogDescription>
              {payingEnrollment?.studentName} — {payingEnrollment?.courseTitle}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRecordPayment} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="pay-amount">
                Amount ({businessConfig.currency.symbol})
              </Label>
              <Input
                id="pay-amount"
                type="number"
                step="0.01"
                min="0.01"
                required
                value={paymentAmount}
                onChange={(e) => setPaymentAmount(Number(e.target.value))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Method</Label>
                <Select
                  value={tuitionPayMethod}
                  onValueChange={(v) =>
                    setTuitionPayMethod(v as 'Cash' | 'Card' | 'Transfer' | 'Check')
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Cash">Cash</SelectItem>
                    <SelectItem value="Card">Card</SelectItem>
                    <SelectItem value="Transfer">Bank Transfer</SelectItem>
                    <SelectItem value="Check">Check</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Account</Label>
                <Select
                  value={tuitionPayAccount}
                  onValueChange={(v) => setTuitionPayAccount(v as 'Cash Box' | 'Bank Account')}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Cash Box">Cash Box</SelectItem>
                    <SelectItem value="Bank Account">Bank Account</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setPayingEnrollment(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isRecordingPayment}>
                {isRecordingPayment && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Confirm Payment
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function StudentsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      }
    >
      <StudentsPageContent />
    </Suspense>
  );
}
