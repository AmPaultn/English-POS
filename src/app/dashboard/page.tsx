'use client';

import { useMemo } from 'react';
import PageHeader from '@/components/layout/page-header';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { collection } from 'firebase/firestore';
import type {
  AttendanceSession,
  Course,
  Enrollment,
  Expense,
  Member,
  Sale,
  Transaction,
} from '@/lib/types';
import { useBusinessSettings } from '@/lib/use-business-settings';
import { formatMoney } from '@/lib/app-config';
import { computePeriodFinanceSummary } from '@/lib/finance-utils';
import { FinanceChart } from '@/components/dashboard/finance-chart';
import { endOfMonth, format, startOfMonth } from 'date-fns';
import Link from 'next/link';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  CreditCard,
  DollarSign,
  GraduationCap,
  Loader2,
  Plus,
  TrendingDown,
  TrendingUp,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';

const WEEKDAY_KEYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export default function DashboardPage() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { config: businessConfig } = useBusinessSettings();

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
  const attendanceQuery = useMemoFirebase(
    () => (firestore && user ? collection(firestore, 'attendanceSessions') : null),
    [firestore, user]
  );
  const txQuery = useMemoFirebase(
    () => (firestore && user ? collection(firestore, 'transactions') : null),
    [firestore, user]
  );
  const expQuery = useMemoFirebase(
    () => (firestore && user ? collection(firestore, 'expenses') : null),
    [firestore, user]
  );
  const salesQuery = useMemoFirebase(
    () => (firestore && user ? collection(firestore, 'sales') : null),
    [firestore, user]
  );

  const { data: members, isLoading: loadingMembers } = useCollection<Member>(membersQuery);
  const { data: courses, isLoading: loadingCourses } = useCollection<Course>(coursesQuery);
  const { data: enrollments, isLoading: loadingEnrollments } =
    useCollection<Enrollment>(enrollmentsQuery);
  const { data: attendanceSessions } = useCollection<AttendanceSession>(attendanceQuery);
  const { data: transactions } = useCollection<Transaction>(txQuery);
  const { data: expenses } = useCollection<Expense>(expQuery);
  const { data: sales } = useCollection<Sale>(salesQuery);

  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const todayDayOfWeek = new Date().getDay();
  const todayWeekday = WEEKDAY_KEYS[todayDayOfWeek];

  const monthFinance = useMemo(() => {
    const now = new Date();
    return computePeriodFinanceSummary(
      transactions || [],
      expenses || [],
      sales || [],
      startOfMonth(now),
      endOfMonth(now)
    );
  }, [transactions, expenses, sales]);

  const metrics = useMemo(() => {
    const allMembers = members || [];
    const allCourses = courses || [];
    const allEnrollments = enrollments || [];

    const activeStudents = allMembers.filter(
      (m) => m.studentStatus !== 'graduated' && m.studentStatus !== 'inactive'
    ).length;

    const activeCourses = allCourses.filter((c) => c.status === 'active');
    const activeGroupClasses = activeCourses.filter((c) => c.type === 'group').length;
    const activeCoachingPlans = activeCourses.filter((c) => c.type === 'coaching').length;

    const nonDroppedEnrollments = allEnrollments.filter((e) => e.status !== 'dropped');
    const outstandingTuition = nonDroppedEnrollments.reduce(
      (sum, e) => sum + Math.max(0, (e.tuitionFee || 0) - (e.amountPaid || 0)),
      0
    );

    let totalAttended = 0;
    let totalRecorded = 0;
    let totalPlanned = 0;

    nonDroppedEnrollments.forEach((e) => {
      const attended = e.sessionsAttended || 0;
      const absent = e.sessionsAbsent || 0;
      const excused = e.sessionsExcused || 0;
      totalAttended += attended;
      totalRecorded += attended + absent + excused;
      totalPlanned += e.plannedSessions || 0;
    });

    const overallAttendanceRate =
      totalRecorded > 0 ? Math.round((totalAttended / totalRecorded) * 100) : null;

    return {
      activeStudents,
      totalStudents: allMembers.length,
      activeGroupClasses,
      activeCoachingPlans,
      outstandingTuition,
      overallAttendanceRate,
      totalAttended,
      totalPlanned,
    };
  }, [members, courses, enrollments]);

  const attendanceTakenTodaySet = useMemo(() => {
    const set = new Set<string>();
    (attendanceSessions || []).forEach((s) => {
      if (s.date === todayStr) set.add(s.courseId);
    });
    return set;
  }, [attendanceSessions, todayStr]);

  const todaysCourses = useMemo(() => {
    const active = (courses || []).filter((c) => c.status === 'active');
    return active.filter((c) => {
      const withinDates =
        (!c.startDate || c.startDate <= todayStr) && (!c.endDate || c.endDate >= todayStr);
      if (!withinDates) return false;
      const hasSlotToday = (c.schedule || []).some((slot) => slot.dayOfWeek === todayDayOfWeek);
      if (hasSlotToday) return true;
      return c.type === 'coaching' && !!c.isFlexibleSchedule;
    });
  }, [courses, todayStr, todayDayOfWeek]);

  const courseStats = useMemo(() => {
    const byCourse = new Map<
      string,
      {
        enrolledCount: number;
        totalAttended: number;
        totalPlanned: number;
        unpaidBalance: number;
      }
    >();

    (enrollments || []).forEach((e) => {
      if (e.status === 'dropped') return;
      const cur = byCourse.get(e.courseId) || {
        enrolledCount: 0,
        totalAttended: 0,
        totalPlanned: 0,
        unpaidBalance: 0,
      };
      cur.enrolledCount += 1;
      cur.totalAttended += e.sessionsAttended || 0;
      cur.totalPlanned += e.plannedSessions || 0;
      cur.unpaidBalance += Math.max(0, (e.tuitionFee || 0) - (e.amountPaid || 0));
      byCourse.set(e.courseId, cur);
    });

    return byCourse;
  }, [enrollments]);

  const attention = useMemo(() => {
    const memberMap = new Map((members || []).map((m) => [m.id, m.name]));
    const courseMap = new Map((courses || []).map((c) => [c.id, c]));

    const unpaid = (enrollments || [])
      .filter((e) => e.status !== 'dropped' && (e.tuitionFee || 0) - (e.amountPaid || 0) > 0.001)
      .map((e) => ({
        id: e.id,
        studentName: e.studentName || memberMap.get(e.studentId) || 'Student',
        courseTitle: e.courseTitle || courseMap.get(e.courseId)?.title || 'Course',
        balance: Math.max(0, (e.tuitionFee || 0) - (e.amountPaid || 0)),
        due: e.endDate || 'Open',
      }))
      .sort((a, b) => b.balance - a.balance);

    const nowMs = Date.now();
    const in14DaysMs = nowMs + 14 * 24 * 60 * 60 * 1000;

    const endingSoon = (courses || [])
      .filter((c) => {
        if (c.status !== 'active' || !c.endDate) return false;
        const endMs = new Date(c.endDate).getTime();
        return !Number.isNaN(endMs) && endMs >= nowMs - 86400000 && endMs <= in14DaysMs;
      })
      .sort((a, b) => (a.endDate || '').localeCompare(b.endDate || ''));

    const lowCoaching = (enrollments || [])
      .filter((e) => {
        if (e.status !== 'active') return false;
        const course = courseMap.get(e.courseId);
        if (course?.type !== 'coaching') return false;
        const remaining = (e.plannedSessions || 0) - (e.sessionsAttended || 0);
        return remaining <= 2;
      })
      .map((e) => {
        const remaining = Math.max(0, (e.plannedSessions || 0) - (e.sessionsAttended || 0));
        return {
          id: e.id,
          courseId: e.courseId,
          studentName: e.studentName || memberMap.get(e.studentId) || 'Student',
          courseTitle: e.courseTitle || courseMap.get(e.courseId)?.title || 'Coaching',
          remaining,
          planned: e.plannedSessions || 0,
        };
      });

    return { unpaid, endingSoon, lowCoaching };
  }, [members, courses, enrollments]);

  const activeCoursesList = useMemo(
    () =>
      (courses || [])
        .filter((c) => c.status === 'active' || c.status === 'draft')
        .sort((a, b) => (a.startDate || '').localeCompare(b.startDate || '')),
    [courses]
  );

  const isLoading = loadingMembers || loadingCourses || loadingEnrollments;

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <PageHeader title={`${businessConfig.business.name} — Admin Dashboard`} />
          <p className="text-sm text-muted-foreground mt-1">
            {businessConfig.business.country} · Currency: {businessConfig.currency.code} ·{' '}
            {format(new Date(), 'EEEE, MMM d, yyyy')}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button size="sm" asChild>
            <Link href="/students?action=new">
              <UserPlus className="mr-1.5 h-4 w-4" />
              Enroll Student
            </Link>
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link href="/courses?action=new">
              <Plus className="mr-1.5 h-4 w-4" />
              New Course / Coaching
            </Link>
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link href="/attendance">
              <ClipboardCheck className="mr-1.5 h-4 w-4" />
              Take Attendance
            </Link>
          </Button>
          <Button size="sm" variant="secondary" asChild>
            <Link href="/cashbox">
              <CreditCard className="mr-1.5 h-4 w-4" />
              POS Desk
            </Link>
          </Button>
        </div>
      </div>

      {/* Financial KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Monthly Income
            </CardTitle>
            <TrendingUp className="h-4 w-4 text-emerald-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900">
              {formatMoney(monthFinance.income, businessConfig)}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Tuition, coaching &amp; materials ({format(new Date(), 'MMMM')})
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Monthly Expenses
            </CardTitle>
            <TrendingDown className="h-4 w-4 text-rose-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900">
              {formatMoney(monthFinance.expenses, businessConfig)}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Salaries, rent, materials &amp; overhead
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Net Profit (MTD)
            </CardTitle>
            <DollarSign
              className={
                monthFinance.netProfit >= 0 ? 'h-4 w-4 text-emerald-600' : 'h-4 w-4 text-rose-600'
              }
            />
          </CardHeader>
          <CardContent>
            <div
              className={`text-2xl font-bold ${
                monthFinance.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {formatMoney(monthFinance.netProfit, businessConfig)}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              <Link href="/reports" className="underline hover:text-foreground">
                View full P&amp;L report
              </Link>
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Outstanding Tuition
            </CardTitle>
            <AlertCircle className="h-4 w-4 text-amber-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-amber-700">
              {formatMoney(metrics.outstandingTuition, businessConfig)}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {attention.unpaid.length} enrollment(s) with balance due
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Academic KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Active Students
            </CardTitle>
            <Users className="h-4 w-4 text-blue-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{metrics.activeStudents}</div>
            <p className="text-xs text-muted-foreground mt-1">
              {metrics.totalStudents} total profiles on file
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Active Group Classes
            </CardTitle>
            <BookOpen className="h-4 w-4 text-indigo-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{metrics.activeGroupClasses}</div>
            <p className="text-xs text-muted-foreground mt-1">Cohort courses running now</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              1-on-1 Coaching Plans
            </CardTitle>
            <GraduationCap className="h-4 w-4 text-purple-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{metrics.activeCoachingPlans}</div>
            <p className="text-xs text-muted-foreground mt-1">Individual custom-length plans</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Overall Attendance Rate
            </CardTitle>
            <UserCheck className="h-4 w-4 text-emerald-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {metrics.overallAttendanceRate !== null ? `${metrics.overallAttendanceRate}%` : '—'}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {metrics.totalAttended} / {metrics.totalPlanned} planned sessions attended
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Operations Row: Today's Schedule + Attention Needed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-7">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Calendar className="h-5 w-5 text-primary" />
                Today&apos;s Classes &amp; Coaching ({todayWeekday})
              </CardTitle>
              <CardDescription>
                One-click attendance tracking for sessions scheduled today or flexible coaching plans.
              </CardDescription>
            </div>
            <Button size="sm" variant="outline" asChild>
              <Link href="/courses">All Courses</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="py-10 flex justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : todaysCourses.length === 0 ? (
              <div className="text-center py-8 border rounded-lg bg-slate-50/50 space-y-2">
                <p className="text-sm font-medium text-slate-700">
                  No classes scheduled for {todayWeekday}
                </p>
                <p className="text-xs text-muted-foreground">
                  Create a group class or flexible 1-on-1 coaching plan to start taking daily attendance.
                </p>
                <Button size="sm" variant="outline" asChild className="mt-2">
                  <Link href="/courses?action=new">Create Class or Coaching Plan</Link>
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {todaysCourses.map((course) => {
                  const slot = (course.schedule || []).find((s) => s.dayOfWeek === todayDayOfWeek);
                  const stats = courseStats.get(course.id);
                  const taken = attendanceTakenTodaySet.has(course.id);

                  return (
                    <div
                      key={course.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border bg-white hover:border-primary/40 transition-colors"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-slate-900 truncate">
                            {course.title}
                          </span>
                          <Badge variant={course.type === 'coaching' ? 'secondary' : 'outline'}>
                            {course.type === 'coaching' ? '1-on-1 Coaching' : 'Group'}
                          </Badge>
                          <Badge variant="outline">{course.level}</Badge>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" />
                            {slot ? `${slot.startTime}–${slot.endTime}` : 'Flexible Schedule'}
                          </span>
                          <span>{course.teacherName || 'Unassigned teacher'}</span>
                          <span>{course.classroomName || 'No room'}</span>
                          <span>{stats?.enrolledCount || 0} student(s)</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {taken && (
                          <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 gap-1">
                            <CheckCircle2 className="h-3 w-3" /> Taken
                          </Badge>
                        )}
                        <Button size="sm" variant={taken ? 'outline' : 'default'} asChild>
                          <Link href={`/attendance?courseId=${course.id}`}>
                            <ClipboardCheck className="mr-1.5 h-3.5 w-3.5" />
                            {taken ? 'Update Attendance' : 'Take Attendance'}
                          </Link>
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CalendarClock className="h-5 w-5 text-amber-600" />
              Attention Needed
            </CardTitle>
            <CardDescription>
              Tuition balances due, expiring courses, and low coaching session alerts.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Tabs defaultValue="unpaid" className="w-full">
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger value="unpaid">Unpaid ({attention.unpaid.length})</TabsTrigger>
                <TabsTrigger value="ending">Ending ({attention.endingSoon.length})</TabsTrigger>
                <TabsTrigger value="coaching">
                  Coaching ({attention.lowCoaching.length})
                </TabsTrigger>
              </TabsList>

              <TabsContent value="unpaid" className="mt-3 space-y-2 max-h-[280px] overflow-y-auto">
                {attention.unpaid.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-6">
                    No unpaid tuition balances right now.
                  </p>
                ) : (
                  attention.unpaid.slice(0, 8).map((item) => (
                    <Link
                      key={item.id}
                      href="/students"
                      className="flex items-center justify-between p-2.5 rounded-lg border hover:bg-slate-50 transition-colors"
                    >
                      <div className="min-w-0 pr-2">
                        <p className="text-xs font-semibold truncate">{item.studentName}</p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          {item.courseTitle}
                        </p>
                      </div>
                      <Badge
                        variant="outline"
                        className="font-mono text-xs text-rose-700 bg-rose-50 border-rose-200 shrink-0"
                      >
                        {formatMoney(item.balance, businessConfig)}
                      </Badge>
                    </Link>
                  ))
                )}
              </TabsContent>

              <TabsContent value="ending" className="mt-3 space-y-2 max-h-[280px] overflow-y-auto">
                {attention.endingSoon.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-6">
                    No active courses ending in the next 14 days.
                  </p>
                ) : (
                  attention.endingSoon.map((course) => (
                    <Link
                      key={course.id}
                      href="/courses"
                      className="flex items-center justify-between p-2.5 rounded-lg border hover:bg-slate-50 transition-colors"
                    >
                      <div className="min-w-0 pr-2">
                        <p className="text-xs font-semibold truncate">{course.title}</p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          {course.teacherName || 'Unassigned'} · {course.level}
                        </p>
                      </div>
                      <Badge variant="outline" className="text-xs shrink-0">
                        Ends {course.endDate}
                      </Badge>
                    </Link>
                  ))
                )}
              </TabsContent>

              <TabsContent value="coaching" className="mt-3 space-y-2 max-h-[280px] overflow-y-auto">
                {attention.lowCoaching.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-6">
                    All active 1-on-1 coaching plans have 3+ sessions remaining.
                  </p>
                ) : (
                  attention.lowCoaching.map((item) => (
                    <Link
                      key={item.id}
                      href={`/attendance?courseId=${item.courseId}`}
                      className="flex items-center justify-between p-2.5 rounded-lg border hover:bg-slate-50 transition-colors"
                    >
                      <div className="min-w-0 pr-2">
                        <p className="text-xs font-semibold truncate">{item.studentName}</p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          {item.courseTitle}
                        </p>
                      </div>
                      <Badge
                        variant="outline"
                        className="text-xs text-amber-700 bg-amber-50 border-amber-200 shrink-0"
                      >
                        {item.remaining} left
                      </Badge>
                    </Link>
                  ))
                )}
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </div>

      {/* Finance Chart */}
      <Card>
        <CardHeader>
          <CardTitle>Income vs. Expenses (Last 7 Months)</CardTitle>
          <CardDescription>
            Monthly cash flow across tuition revenue, 1-on-1 coaching, materials, and operating expenses.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FinanceChart />
        </CardContent>
      </Card>

      {/* Active Courses & Attendance Progress */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Active Courses &amp; Attendance Tracker</CardTitle>
            <CardDescription>
              Course start/end dates, enrollment counts, session attendance progress, and remaining balances.
            </CardDescription>
          </div>
          <Button size="sm" variant="outline" asChild>
            <Link href="/courses">Manage Courses</Link>
          </Button>
        </CardHeader>
        <CardContent>
          {activeCoursesList.length === 0 ? (
            <div className="text-center py-10 text-sm text-muted-foreground">
              No active or planned courses yet. Add your first Group Class or 1-on-1 Coaching Plan in{' '}
              <Link href="/courses" className="underline font-medium text-primary">
                Classes &amp; Coaching
              </Link>
              .
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Course / Plan</TableHead>
                    <TableHead>Type &amp; Level</TableHead>
                    <TableHead>Dates</TableHead>
                    <TableHead>Enrolled</TableHead>
                    <TableHead>Attendance Progress</TableHead>
                    <TableHead className="text-right">Unpaid Balance</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {activeCoursesList.map((course) => {
                    const stats = courseStats.get(course.id);
                    const enrolled = stats?.enrolledCount || 0;
                    const capLabel =
                      course.type === 'coaching'
                        ? `${enrolled}/1`
                        : `${enrolled}/${course.maxStudents || '∞'}`;
                    const pct =
                      stats && stats.totalPlanned > 0
                        ? Math.min(100, Math.round((stats.totalAttended / stats.totalPlanned) * 100))
                        : 0;

                    return (
                      <TableRow key={course.id}>
                        <TableCell className="font-medium">
                          <div>{course.title}</div>
                          <div className="text-xs text-muted-foreground">
                            {course.teacherName || 'Unassigned'} · {course.sessionDurationMinutes}m
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <Badge variant={course.type === 'coaching' ? 'secondary' : 'outline'}>
                              {course.type === 'coaching' ? 'Coaching' : 'Group'}
                            </Badge>
                            <Badge variant="outline">{course.level}</Badge>
                          </div>
                        </TableCell>
                        <TableCell className="text-xs whitespace-nowrap">
                          {course.startDate} &rarr; {course.endDate || 'Ongoing'}
                        </TableCell>
                        <TableCell className="font-mono text-xs">{capLabel}</TableCell>
                        <TableCell className="min-w-[160px]">
                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px] text-muted-foreground">
                              <span>
                                {stats?.totalAttended || 0} / {stats?.totalPlanned || 0} attended
                              </span>
                              <span>{pct}%</span>
                            </div>
                            <Progress value={pct} className="h-1.5" />
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs">
                          {formatMoney(stats?.unpaidBalance || 0, businessConfig)}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button size="sm" variant="ghost" asChild>
                            <Link href={`/attendance?courseId=${course.id}`}>Attendance</Link>
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
