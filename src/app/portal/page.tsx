'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { useUserRole } from '@/hooks/use-user-role';
import { collection, doc, updateDoc } from 'firebase/firestore';
import type {
  Assignment,
  AssignmentSubmission,
  AttendanceSession,
  AttendanceStatus,
  Course,
  Enrollment,
  Invoice,
  Member,
  Sale,
} from '@/lib/types';
import { useBusinessSettings } from '@/lib/use-business-settings';
import { formatMoney } from '@/lib/app-config';
import { InstallAppButton } from '@/components/portal/install-app-card';
import { UnlinkedMemberCard } from '@/components/portal/portal-unlinked-state';
import { StudentAssignmentsPanel } from '@/components/portal/student-assignments-panel';
import { StudentBillingPanel } from '@/components/portal/student-billing-panel';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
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
import { format } from 'date-fns';
import Link from 'next/link';
import {
  BookOpen,
  Calendar,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Edit,
  GraduationCap,
  LayoutDashboard,
  Loader2,
  MapPin,
  ShieldCheck,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

function getDayLabel(dayOfWeek: number): string {
  return DAY_LABELS[dayOfWeek] || 'Day';
}

const ATTENDANCE_BADGE_MAP: Record<
  AttendanceStatus,
  { label: string; className: string }
> = {
  present: {
    label: 'Present',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  late: {
    label: 'Late',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  absent: {
    label: 'Absent',
    className: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  excused: {
    label: 'Excused',
    className: 'bg-blue-50 text-blue-700 border-blue-200',
  },
};

function StudentPortalContent() {
  const { user } = useUser();
  const firestore = useFirestore();
  const { isAdmin, isRoleLoading } = useUserRole();
  const { config: businessConfig } = useBusinessSettings();
  const { toast } = useToast();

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
  const sessionsQuery = useMemoFirebase(
    () => (firestore && user ? collection(firestore, 'attendanceSessions') : null),
    [firestore, user]
  );
  const assignmentsQuery = useMemoFirebase(
    () => (firestore && user ? collection(firestore, 'assignments') : null),
    [firestore, user]
  );
  const submissionsQuery = useMemoFirebase(
    () => (firestore && user ? collection(firestore, 'assignmentSubmissions') : null),
    [firestore, user]
  );
  const salesQuery = useMemoFirebase(
    () => (firestore && user ? collection(firestore, 'sales') : null),
    [firestore, user]
  );
  const invoicesQuery = useMemoFirebase(
    () => (firestore && user ? collection(firestore, 'invoices') : null),
    [firestore, user]
  );

  const { data: members, isLoading: loadingMembers } = useCollection<Member>(membersQuery);
  const { data: courses, isLoading: loadingCourses } = useCollection<Course>(coursesQuery);
  const { data: enrollments, isLoading: loadingEnrollments } =
    useCollection<Enrollment>(enrollmentsQuery);
  const { data: attendanceSessions } = useCollection<AttendanceSession>(sessionsQuery);
  const { data: assignments } = useCollection<Assignment>(assignmentsQuery);
  const { data: submissions } = useCollection<AssignmentSubmission>(submissionsQuery);
  const { data: sales } = useCollection<Sale>(salesQuery);
  const { data: invoices } = useCollection<Invoice>(invoicesQuery);

  const sortedMembers = useMemo(
    () => [...(members || [])].sort((a, b) => a.name.localeCompare(b.name)),
    [members]
  );

  const matchedStudent = useMemo(() => {
    if (!members || !user) return null;
    const lowerEmail = user.email?.toLowerCase();
    return (
      members.find(
        (m) =>
          m.authUid === user.uid ||
          m.id === user.uid ||
          (lowerEmail && m.email?.toLowerCase() === lowerEmail)
      ) || null
    );
  }, [members, user]);

  // Auto-link student's authUid when matched by email on login
  useEffect(() => {
    if (
      !firestore ||
      !user ||
      isAdmin ||
      !matchedStudent ||
      matchedStudent.authUid === user.uid
    ) {
      return;
    }
    updateDoc(doc(firestore, 'members', matchedStudent.id), {
      authUid: user.uid,
    }).catch((err) => console.warn('Could not auto-link student authUid:', err));
  }, [firestore, user, isAdmin, matchedStudent]);

  // Admin preview switcher
  const [previewStudentId, setPreviewStudentId] = useState<string>('');
  const [hasChosenPreview, setHasChosenPreview] = useState(false);

  useEffect(() => {
    if (!isAdmin || hasChosenPreview) return;
    if (matchedStudent) {
      setPreviewStudentId(matchedStudent.id);
    } else if (sortedMembers.length > 0 && !previewStudentId) {
      setPreviewStudentId(sortedMembers[0].id);
    }
  }, [isAdmin, hasChosenPreview, matchedStudent, sortedMembers, previewStudentId]);

  const effectiveStudent = useMemo(() => {
    if (!isAdmin) return matchedStudent;
    return (
      sortedMembers.find((m) => m.id === previewStudentId) ||
      matchedStudent ||
      sortedMembers[0] ||
      null
    );
  }, [isAdmin, matchedStudent, sortedMembers, previewStudentId]);

  const isReadOnlyPreview = Boolean(
    isAdmin && effectiveStudent && effectiveStudent.authUid !== user?.uid
  );

  const studentEnrollments = useMemo(() => {
    if (!enrollments || !effectiveStudent) return [];
    return enrollments.filter(
      (e) => e.studentId === effectiveStudent.id && e.status !== 'dropped'
    );
  }, [enrollments, effectiveStudent]);

  const enrolledCourseIds = useMemo(
    () => new Set(studentEnrollments.map((e) => e.courseId)),
    [studentEnrollments]
  );

  const enrolledIds = useMemo(
    () => new Set(studentEnrollments.map((e) => e.id)),
    [studentEnrollments]
  );

  const studentCourses = useMemo(
    () => (courses || []).filter((c) => enrolledCourseIds.has(c.id)),
    [courses, enrolledCourseIds]
  );

  const courseMap = useMemo(
    () => new Map((courses || []).map((c) => [c.id, c])),
    [courses]
  );

  const studentAssignments = useMemo(
    () =>
      (assignments || []).filter(
        (a) => enrolledCourseIds.has(a.courseId) && a.status !== 'draft'
      ),
    [assignments, enrolledCourseIds]
  );

  const studentSubmissions = useMemo(() => {
    if (!submissions || !effectiveStudent) return [];
    return submissions.filter((s) => s.studentId === effectiveStudent.id);
  }, [submissions, effectiveStudent]);

  const studentAttendanceRows = useMemo(() => {
    if (!effectiveStudent || !attendanceSessions) return [];
    const rows: {
      id: string;
      courseId: string;
      courseTitle: string;
      date: string;
      topic: string;
      sessionNotes: string;
      status: AttendanceStatus;
      entryNote: string;
    }[] = [];

    attendanceSessions.forEach((sess) => {
      if (!enrolledCourseIds.has(sess.courseId)) return;
      const matchedEntry = (sess.entries || []).find(
        (entry) =>
          entry.studentId === effectiveStudent.id || enrolledIds.has(entry.enrollmentId)
      );
      if (!matchedEntry) return;
      rows.push({
        id: `${sess.id}_${matchedEntry.studentId}`,
        courseId: sess.courseId,
        courseTitle: sess.courseTitle || courseMap.get(sess.courseId)?.title || 'Course',
        date: sess.date,
        topic: sess.topic || '',
        sessionNotes: sess.notes || '',
        status: matchedEntry.status,
        entryNote: matchedEntry.note || '',
      });
    });

    return rows.sort((a, b) => b.date.localeCompare(a.date));
  }, [effectiveStudent, attendanceSessions, enrolledCourseIds, enrolledIds, courseMap]);

  const studentSales = useMemo(() => {
    if (!sales || !effectiveStudent) return [];
    return sales.filter((s) => s.memberId === effectiveStudent.id && s.status !== 'refunded');
  }, [sales, effectiveStudent]);

  const studentInvoices = useMemo(() => {
    if (!invoices || !effectiveStudent) return [];
    return invoices.filter((i) => i.customerId === effectiveStudent.id);
  }, [invoices, effectiveStudent]);

  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const todayDayOfWeek = new Date().getDay();
  const todayLabel = DAY_LABELS[todayDayOfWeek];

  const todaysCourses = useMemo(() => {
    return studentEnrollments
      .filter((enr) => enr.status === 'active')
      .map((enr) => ({ enrollment: enr, course: courseMap.get(enr.courseId) }))
      .filter(({ course }) => {
        if (!course || course.status !== 'active') return false;
        const withinDates =
          (!course.startDate || course.startDate <= todayStr) &&
          (!course.endDate || course.endDate >= todayStr);
        if (!withinDates) return false;
        const hasSlotToday = (course.schedule || []).some(
          (slot) => slot.dayOfWeek === todayDayOfWeek
        );
        if (hasSlotToday) return true;
        return course.type === 'coaching' && Boolean(course.isFlexibleSchedule);
      });
  }, [studentEnrollments, courseMap, todayStr, todayDayOfWeek]);

  const summary = useMemo(() => {
    let totalBalance = 0;
    let totalAttended = 0;
    let totalPlanned = 0;
    let groupCount = 0;
    let coachingCount = 0;

    studentEnrollments.forEach((e) => {
      if (e.status === 'active') {
        const course = courseMap.get(e.courseId);
        if (course?.type === 'coaching' || e.courseType === 'coaching') coachingCount += 1;
        else groupCount += 1;
      }
      totalBalance += Math.max(0, (e.tuitionFee || 0) - (e.amountPaid || 0));
      totalAttended += e.sessionsAttended || 0;
      totalPlanned += e.plannedSessions || 0;
    });

    const attendancePct =
      totalPlanned > 0 ? Math.min(100, Math.round((totalAttended / totalPlanned) * 100)) : 0;

    const subMap = new Map(studentSubmissions.map((s) => [s.assignmentId, s]));
    let todoCount = 0;
    let reviewedCount = 0;
    studentAssignments.forEach((a) => {
      const sub = subMap.get(a.id);
      if (sub?.status === 'reviewed') reviewedCount += 1;
      else if (!sub && a.status === 'published') todoCount += 1;
    });

    return {
      activeCount: groupCount + coachingCount,
      groupCount,
      coachingCount,
      totalBalance,
      totalAttended,
      totalPlanned,
      attendancePct,
      todoCount,
      reviewedCount,
    };
  }, [studentEnrollments, courseMap, studentAssignments, studentSubmissions]);

  // Navigation & Filter State
  const [activeTab, setActiveTab] = useState<
    'courses' | 'assignments' | 'attendance' | 'billing'
  >('courses');
  const [selectedCourseFilter, setSelectedCourseFilter] = useState<string>('');
  const [attendanceCourseFilter, setAttendanceCourseFilter] = useState<string>('all');

  const filteredAttendanceRows = useMemo(() => {
    if (attendanceCourseFilter === 'all') return studentAttendanceRows;
    return studentAttendanceRows.filter((r) => r.courseId === attendanceCourseFilter);
  }, [studentAttendanceRows, attendanceCourseFilter]);

  // Edit Profile Dialog
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
  const [editPhone, setEditPhone] = useState('');
  const [editGuardianName, setEditGuardianName] = useState('');
  const [editGuardianPhone, setEditGuardianPhone] = useState('');
  const [editGoals, setEditGoals] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  const openEditProfile = () => {
    if (!effectiveStudent) return;
    setEditPhone(effectiveStudent.phone || '');
    setEditGuardianName(effectiveStudent.guardianName || '');
    setEditGuardianPhone(effectiveStudent.guardianPhone || '');
    setEditGoals(effectiveStudent.goals || '');
    setIsEditProfileOpen(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firestore || !effectiveStudent || isReadOnlyPreview) return;

    setIsSavingProfile(true);
    try {
      await updateDoc(doc(firestore, 'members', effectiveStudent.id), {
        phone: editPhone.trim(),
        guardianName: editGuardianName.trim(),
        guardianPhone: editGuardianPhone.trim(),
        goals: editGoals.trim(),
      });
      toast({
        title: 'Profile Updated',
        description: 'Your contact details and learning goals have been saved.',
      });
      setIsEditProfileOpen(false);
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Save Failed',
        description: err.message || 'Could not update profile.',
      });
    } finally {
      setIsSavingProfile(false);
    }
  };

  const openAssignmentsForCourse = (courseId: string) => {
    setSelectedCourseFilter(courseId);
    setActiveTab('assignments');
  };

  const openAttendanceForCourse = (courseId: string) => {
    setAttendanceCourseFilter(courseId);
    setActiveTab('attendance');
  };

  const isLoading = isRoleLoading || loadingMembers || loadingCourses || loadingEnrollments;

  if (isLoading) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!isAdmin && !matchedStudent && user) {
    return <UnlinkedMemberCard user={user} />;
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Admin Preview Bar */}
      {isAdmin && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-indigo-50 border border-indigo-200 rounded-xl px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant="outline"
              className="bg-white text-indigo-700 border-indigo-300 gap-1 shrink-0"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Admin Preview Mode
            </Badge>
            <Select
              value={effectiveStudent?.id || ''}
              onValueChange={(val) => {
                setHasChosenPreview(true);
                setPreviewStudentId(val);
              }}
            >
              <SelectTrigger className="w-[240px] bg-white h-8 text-xs">
                <SelectValue placeholder="Preview as Student..." />
              </SelectTrigger>
              <SelectContent>
                {sortedMembers.map((stu) => (
                  <SelectItem key={stu.id} value={stu.id}>
                    {stu.name} ({stu.currentLevel || 'Unplaced'})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {isReadOnlyPreview && (
              <span className="text-xs text-indigo-800">
                Read-only preview (sign in as student to submit assignments)
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" className="h-8 text-xs bg-white" asChild>
              <Link href="/students">
                <Users className="mr-1.5 h-3.5 w-3.5" />
                Manage Students
              </Link>
            </Button>
            <Button size="sm" variant="ghost" className="h-8 text-xs" asChild>
              <Link href="/dashboard">
                <LayoutDashboard className="mr-1.5 h-3.5 w-3.5" />
                Admin Dashboard
              </Link>
            </Button>
          </div>
        </div>
      )}

      {!effectiveStudent ? (
        <Card className="p-12 text-center space-y-3">
          <GraduationCap className="h-9 w-9 text-muted-foreground mx-auto" />
          <p className="font-semibold text-slate-800">No students registered yet</p>
          <p className="text-sm text-muted-foreground">
            Add students and enrollments under Students to preview their Student Portal experience.
          </p>
          {isAdmin && (
            <Button size="sm" asChild>
              <Link href="/students?action=new">Add First Student</Link>
            </Button>
          )}
        </Card>
      ) : (
        <>
          {/* Student Header Card */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border rounded-2xl p-6 shadow-2xs">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge variant="secondary">{effectiveStudent.currentLevel || 'Placement Pending'}</Badge>
                <Badge variant="outline" className="capitalize">
                  {effectiveStudent.studentStatus || 'active'}
                </Badge>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                Welcome, {effectiveStudent.name}!
              </h1>
              <p className="text-sm text-muted-foreground">
                Track your English classes, coaching sessions, homework assignments, attendance history, and tuition at{' '}
                <span className="font-medium text-slate-700">{businessConfig.business.name}</span>.
              </p>
              {effectiveStudent.goals && (
                <p className="text-xs text-slate-600 pt-0.5">
                  <strong>Goal:</strong> {effectiveStudent.goals}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                variant="outline"
                size="sm"
                onClick={openEditProfile}
                disabled={isReadOnlyPreview}
                title={
                  isReadOnlyPreview
                    ? 'Edit student profiles in Admin > Students'
                    : undefined
                }
              >
                <Edit className="mr-1.5 h-3.5 w-3.5" />
                Edit Profile
              </Button>
              <InstallAppButton variant="outline" size="sm" />
            </div>
          </div>

          {/* 4 KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card>
              <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Active Enrollments
                </CardTitle>
                <BookOpen className="h-4 w-4 text-primary" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{summary.activeCount}</div>
                <p className="text-xs text-muted-foreground mt-1">
                  {summary.groupCount} Group · {summary.coachingCount} 1-on-1 Coaching
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Overall Attendance
                </CardTitle>
                <UserCheck className="h-4 w-4 text-emerald-600" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {summary.totalAttended} / {summary.totalPlanned}
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {summary.attendancePct}% planned sessions completed
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Assignments
                </CardTitle>
                <ClipboardList className="h-4 w-4 text-indigo-600" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{summary.todoCount} To Do</div>
                <p className="text-xs text-muted-foreground mt-1">
                  {summary.reviewedCount} reviewed · {studentAssignments.length} total
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Tuition Balance Due
                </CardTitle>
                <Wallet className="h-4 w-4 text-amber-600" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {formatMoney(summary.totalBalance, businessConfig)}
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {summary.totalBalance === 0
                    ? 'All tuition settled'
                    : 'View invoices & receipts in Billing'}
                </p>
              </CardContent>
            </Card>
          </div>

          {/* 4 Portal Workspace Tabs */}
          <Tabs
            value={activeTab}
            onValueChange={(v) =>
              setActiveTab(v as 'courses' | 'assignments' | 'attendance' | 'billing')
            }
            className="w-full"
          >
            <TabsList className="grid w-full max-w-2xl grid-cols-4">
              <TabsTrigger value="courses">
                My Courses ({studentEnrollments.length})
              </TabsTrigger>
              <TabsTrigger value="assignments">
                Assignments ({studentAssignments.length})
              </TabsTrigger>
              <TabsTrigger value="attendance">
                Attendance ({studentAttendanceRows.length})
              </TabsTrigger>
              <TabsTrigger value="billing">Billing</TabsTrigger>
            </TabsList>

            {/* Tab 1: My Courses & Schedules */}
            <TabsContent value="courses" className="mt-4 space-y-6">
              {todaysCourses.length > 0 && (
                <Card className="border-blue-200 bg-blue-50/40">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base flex items-center gap-2 text-blue-950">
                      <Calendar className="h-4 w-4 text-blue-600" />
                      Scheduled Today ({todayLabel}, {todayStr})
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {todaysCourses.map(({ enrollment, course }) => {
                      if (!course) return null;
                      const slot = (course.schedule || []).find(
                        (s) => s.dayOfWeek === todayDayOfWeek
                      );
                      return (
                        <div
                          key={enrollment.id}
                          className="flex items-center justify-between gap-3 p-3 rounded-lg bg-white border"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-sm text-slate-900 truncate">
                              {course.title}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {slot ? `${slot.startTime}–${slot.endTime}` : 'Flexible Coaching'} ·{' '}
                              {course.classroomName || 'Online / TBD'}
                            </p>
                          </div>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openAssignmentsForCourse(course.id)}
                          >
                            Homework
                          </Button>
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>
              )}

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <GraduationCap className="h-5 w-5 text-primary" />
                    Enrolled Group Classes &amp; 1-on-1 Coaching Plans
                  </CardTitle>
                  <CardDescription>
                    Course dates, weekly timetable, attendance progress, and quick access to assignments.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {studentEnrollments.length === 0 ? (
                    <div className="text-center py-10 border rounded-xl bg-slate-50/50 space-y-2">
                      <p className="font-semibold text-slate-700">No active enrollments yet</p>
                      <p className="text-xs text-muted-foreground max-w-md mx-auto">
                        Once your center admin enrolls you in a group class or 1-on-1 coaching plan, your classes, attendance log, and assignments will appear here automatically.
                      </p>
                    </div>
                  ) : (
                    studentEnrollments.map((enrollment) => {
                      const course = courseMap.get(enrollment.courseId);
                      const planned = enrollment.plannedSessions || 0;
                      const attended = enrollment.sessionsAttended || 0;
                      const pct =
                        planned > 0
                          ? Math.min(100, Math.round((attended / planned) * 100))
                          : 0;
                      const balance = Math.max(
                        0,
                        (enrollment.tuitionFee || 0) - (enrollment.amountPaid || 0)
                      );

                      return (
                        <div
                          key={enrollment.id}
                          className="p-4 rounded-xl border bg-white space-y-3 hover:border-primary/30 transition-colors"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                            <div className="space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="font-bold text-base text-slate-900">
                                  {enrollment.courseTitle || course?.title || 'English Course'}
                                </h3>
                                <Badge variant="outline">
                                  {course?.type === 'coaching' ||
                                  enrollment.courseType === 'coaching'
                                    ? '1-on-1 Coaching'
                                    : 'Group Class'}
                                </Badge>
                                {(course?.level || enrollment.courseLevel) && (
                                  <Badge variant="secondary">
                                    {course?.level || enrollment.courseLevel}
                                  </Badge>
                                )}
                                <Badge variant="outline" className="capitalize">
                                  {enrollment.status}
                                </Badge>
                              </div>

                              <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                                <span className="inline-flex items-center gap-1">
                                  <Calendar className="h-3.5 w-3.5" />
                                  {enrollment.startDate} &rarr; {enrollment.endDate || 'Ongoing'}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="h-3.5 w-3.5" />
                                  {enrollment.sessionDurationMinutes ||
                                    course?.sessionDurationMinutes ||
                                    60}{' '}
                                  min / session
                                </span>
                                {(course?.teacherName || enrollment.teacherName) && (
                                  <span>
                                    Teacher: {course?.teacherName || enrollment.teacherName}
                                  </span>
                                )}
                                {course?.classroomName && (
                                  <span className="inline-flex items-center gap-1">
                                    <MapPin className="h-3.5 w-3.5" />
                                    {course.classroomName}
                                  </span>
                                )}
                              </div>

                              {course && (
                                <div className="text-xs text-muted-foreground pt-1">
                                  {course.isFlexibleSchedule ? (
                                    <span className="italic">
                                      Flexible / By appointment schedule
                                    </span>
                                  ) : course.schedule && course.schedule.length > 0 ? (
                                    <div className="flex flex-wrap gap-1.5">
                                      {course.schedule.map((slot, i) => (
                                        <Badge
                                          key={i}
                                          variant="outline"
                                          className="text-[11px] font-normal"
                                        >
                                          {getDayLabel(slot.dayOfWeek)} {slot.startTime}–
                                          {slot.endTime}
                                        </Badge>
                                      ))}
                                    </div>
                                  ) : null}
                                </div>
                              )}
                            </div>

                            <Badge
                              variant={enrollment.paymentStatus === 'paid' ? 'default' : 'outline'}
                              className={
                                enrollment.paymentStatus === 'paid'
                                  ? 'bg-emerald-600 shrink-0'
                                  : 'text-amber-700 border-amber-300 bg-amber-50 shrink-0'
                              }
                            >
                              {enrollment.paymentStatus === 'paid'
                                ? 'Tuition Paid'
                                : `Due: ${formatMoney(balance, businessConfig)}`}
                            </Badge>
                          </div>

                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium text-slate-700">
                                Attendance Progress: {attended} / {planned} sessions ({pct}%)
                              </span>
                              <span className="text-muted-foreground">
                                Absent: {enrollment.sessionsAbsent || 0} · Late:{' '}
                                {enrollment.sessionsLate || 0} · Excused:{' '}
                                {enrollment.sessionsExcused || 0}
                              </span>
                            </div>
                            <Progress value={pct} className="h-2" />
                          </div>

                          <div className="flex flex-wrap gap-2 border-t pt-3">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openAssignmentsForCourse(enrollment.courseId)}
                            >
                              <ClipboardList className="mr-1.5 h-3.5 w-3.5" />
                              Assignments
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => openAttendanceForCourse(enrollment.courseId)}
                            >
                              <ClipboardCheck className="mr-1.5 h-3.5 w-3.5" />
                              Attendance Log
                            </Button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            {/* Tab 2: Assignments & Submissions */}
            <TabsContent value="assignments" className="mt-4">
              <StudentAssignmentsPanel
                student={effectiveStudent}
                courses={studentCourses}
                enrollments={studentEnrollments}
                assignments={studentAssignments}
                submissions={studentSubmissions}
                initialCourseFilter={selectedCourseFilter || undefined}
                readOnlyPreview={isReadOnlyPreview}
              />
            </TabsContent>

            {/* Tab 3: Session-by-Session Attendance History */}
            <TabsContent value="attendance" className="mt-4 space-y-4">
              <Card>
                <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-lg">Session Attendance History</CardTitle>
                    <CardDescription>
                      Every recorded class or coaching session date and lesson topic.
                    </CardDescription>
                  </div>
                  <Select
                    value={attendanceCourseFilter}
                    onValueChange={setAttendanceCourseFilter}
                  >
                    <SelectTrigger className="w-[220px] bg-white">
                      <SelectValue placeholder="Filter by Course" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">
                        All Enrolled Courses ({studentCourses.length})
                      </SelectItem>
                      {studentCourses.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </CardHeader>
                <CardContent className="overflow-x-auto">
                  {filteredAttendanceRows.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-8">
                      No recorded attendance sessions found yet.
                    </p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Date</TableHead>
                          <TableHead>Course</TableHead>
                          <TableHead>Lesson Topic</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>Notes</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredAttendanceRows.map((row) => {
                          const badge = ATTENDANCE_BADGE_MAP[row.status];
                          return (
                            <TableRow key={row.id}>
                              <TableCell className="font-mono text-xs whitespace-nowrap">
                                {row.date}
                              </TableCell>
                              <TableCell className="font-medium text-sm">
                                {row.courseTitle}
                              </TableCell>
                              <TableCell className="text-xs text-slate-700">
                                {row.topic || '—'}
                              </TableCell>
                              <TableCell>
                                <Badge variant="outline" className={badge.className}>
                                  {badge.label}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-xs text-muted-foreground max-w-[240px]">
                                {[row.entryNote, row.sessionNotes].filter(Boolean).join(' · ') || '—'}
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            {/* Tab 4: Billing, Invoices & Receipts */}
            <TabsContent value="billing" className="mt-4">
              <StudentBillingPanel
                student={effectiveStudent}
                enrollments={studentEnrollments}
                courses={studentCourses}
                sales={studentSales}
                invoices={studentInvoices}
              />
            </TabsContent>
          </Tabs>

          {/* Edit Student Profile Dialog */}
          <Dialog open={isEditProfileOpen} onOpenChange={setIsEditProfileOpen}>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle>Update Contact &amp; Learning Goals</DialogTitle>
                <DialogDescription>
                  Update your phone number, guardian contact, or personal English learning objectives.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="portal-phone">Phone Number</Label>
                  <Input
                    id="portal-phone"
                    type="tel"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="portal-guardian-name">Guardian Name (Optional)</Label>
                    <Input
                      id="portal-guardian-name"
                      value={editGuardianName}
                      onChange={(e) => setEditGuardianName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="portal-guardian-phone">Guardian Phone</Label>
                    <Input
                      id="portal-guardian-phone"
                      type="tel"
                      value={editGuardianPhone}
                      onChange={(e) => setEditGuardianPhone(e.target.value)}
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="portal-goals">Learning Goals</Label>
                  <Textarea
                    id="portal-goals"
                    rows={3}
                    value={editGoals}
                    onChange={(e) => setEditGoals(e.target.value)}
                    placeholder="e.g., Prepare for IELTS 7.5, improve business presentation fluency..."
                  />
                </div>
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setIsEditProfileOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" disabled={isSavingProfile}>
                    {isSavingProfile && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Save Changes
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </>
      )}
    </div>
  );
}

export default function StudentPortalPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      }
    >
      <StudentPortalContent />
    </Suspense>
  );
}
