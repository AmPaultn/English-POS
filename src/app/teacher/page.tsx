'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import PageHeader from '@/components/layout/page-header';
import { AttendanceRegister } from '@/components/attendance/attendance-register';
import { AssignmentsPanel } from '@/components/teacher/assignments-panel';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { useUserRole } from '@/hooks/use-user-role';
import { collection } from 'firebase/firestore';
import type {
  Assignment,
  AssignmentSubmission,
  AttendanceSession,
  Course,
  Enrollment,
  Member,
  Staff,
} from '@/lib/types';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
  AlertCircle,
  BookOpen,
  Calendar,
  ClipboardCheck,
  ClipboardList,
  Clock,
  GraduationCap,
  LayoutDashboard,
  Loader2,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Users,
} from 'lucide-react';

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

function getDayLabel(dayOfWeek: number): string {
  return DAY_LABELS[dayOfWeek] || 'Day';
}

function TeacherDashboardContent() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { isAdmin, teacherProfile, isRoleLoading } = useUserRole();

  const staffQuery = useMemoFirebase(
    () => (firestore && user ? collection(firestore, 'staff') : null),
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
  const membersQuery = useMemoFirebase(
    () => (firestore && user ? collection(firestore, 'members') : null),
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

  const { data: staff, isLoading: loadingStaff } = useCollection<Staff>(staffQuery);
  const { data: courses, isLoading: loadingCourses } = useCollection<Course>(coursesQuery);
  const { data: enrollments, isLoading: loadingEnrollments } =
    useCollection<Enrollment>(enrollmentsQuery);
  const { data: members } = useCollection<Member>(membersQuery);
  const { data: attendanceSessions } = useCollection<AttendanceSession>(sessionsQuery);
  const { data: assignments } = useCollection<Assignment>(assignmentsQuery);
  const { data: submissions } = useCollection<AssignmentSubmission>(submissionsQuery);

  const activeTeachers = useMemo(
    () =>
      (staff || [])
        .filter((s) => s.role === 'teacher' && s.isActive !== false)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [staff]
  );

  const [previewTeacherId, setPreviewTeacherId] = useState<string>('all');
  const [hasChosenPreview, setHasChosenPreview] = useState(false);

  useEffect(() => {
    if (isAdmin && !hasChosenPreview && teacherProfile?.id) {
      setPreviewTeacherId(teacherProfile.id);
    }
  }, [isAdmin, hasChosenPreview, teacherProfile?.id]);

  const effectiveTeacher = useMemo(() => {
    if (!isAdmin) return teacherProfile;
    if (previewTeacherId === 'all') return teacherProfile || null;
    return activeTeachers.find((t) => t.id === previewTeacherId) || null;
  }, [isAdmin, teacherProfile, previewTeacherId, activeTeachers]);

  const scopedCourses = useMemo(() => {
    const visible = (courses || []).filter((c) => c.status !== 'cancelled');
    if (isAdmin) {
      if (previewTeacherId === 'all') return visible;
      return visible.filter((c) => c.teacherId === previewTeacherId);
    }
    if (!teacherProfile) return [];
    return visible.filter((c) => c.teacherId === teacherProfile.id);
  }, [courses, isAdmin, previewTeacherId, teacherProfile]);

  const scopedCourseIds = useMemo(
    () => new Set(scopedCourses.map((c) => c.id)),
    [scopedCourses]
  );

  const scopedEnrollments = useMemo(
    () =>
      (enrollments || []).filter(
        (e) => scopedCourseIds.has(e.courseId) && e.status !== 'dropped'
      ),
    [enrollments, scopedCourseIds]
  );

  const scopedSessions = useMemo(
    () => (attendanceSessions || []).filter((s) => scopedCourseIds.has(s.courseId)),
    [attendanceSessions, scopedCourseIds]
  );

  const scopedAssignments = useMemo(
    () => (assignments || []).filter((a) => scopedCourseIds.has(a.courseId)),
    [assignments, scopedCourseIds]
  );

  const scopedSubmissions = useMemo(
    () => (submissions || []).filter((s) => scopedCourseIds.has(s.courseId)),
    [submissions, scopedCourseIds]
  );

  const memberMap = useMemo(
    () => new Map((members || []).map((m) => [m.id, m])),
    [members]
  );

  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const todayDayOfWeek = new Date().getDay();
  const todayLabel = DAY_LABELS[todayDayOfWeek];

  const todaysClasses = useMemo(
    () =>
      scopedCourses.filter((c) => {
        if (c.status !== 'active') return false;
        const withinDates =
          (!c.startDate || c.startDate <= todayStr) && (!c.endDate || c.endDate >= todayStr);
        if (!withinDates) return false;
        const hasSlotToday = (c.schedule || []).some((s) => s.dayOfWeek === todayDayOfWeek);
        if (hasSlotToday) return true;
        return c.type === 'coaching' && Boolean(c.isFlexibleSchedule);
      }),
    [scopedCourses, todayStr, todayDayOfWeek]
  );

  const kpis = useMemo(() => {
    const active = scopedCourses.filter((c) => c.status === 'active');
    const groupCount = active.filter((c) => c.type === 'group').length;
    const coachingCount = active.filter((c) => c.type === 'coaching').length;

    const uniqueStudents = new Set(
      scopedEnrollments.filter((e) => e.status === 'active').map((e) => e.studentId)
    );

    const publishedAssignments = scopedAssignments.filter((a) => a.status === 'published').length;
    const pendingReview = scopedSubmissions.filter((s) => s.status === 'submitted').length;

    return {
      activeCount: active.length,
      groupCount,
      coachingCount,
      studentCount: uniqueStudents.size,
      todaysCount: todaysClasses.length,
      publishedAssignments,
      pendingReview,
    };
  }, [scopedCourses, scopedEnrollments, todaysClasses, scopedAssignments, scopedSubmissions]);

  // Tab & Action State
  const [activeTab, setActiveTab] = useState<'classes' | 'attendance' | 'assignments'>('classes');
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [createAssignmentTrigger, setCreateAssignmentTrigger] = useState<number>(0);
  const [rosterCourse, setRosterCourse] = useState<Course | null>(null);

  const handleOpenAttendanceForCourse = (courseId: string) => {
    setSelectedCourseId(courseId);
    setActiveTab('attendance');
  };

  const handleOpenPostAssignmentForCourse = (courseId: string) => {
    setSelectedCourseId(courseId);
    setActiveTab('assignments');
    setCreateAssignmentTrigger((n) => n + 1);
  };

  const rosterData = useMemo(() => {
    if (!rosterCourse) return [];
    const coursePublishedAssignments = scopedAssignments.filter(
      (a) => a.courseId === rosterCourse.id && a.status === 'published'
    );
    const publishedIds = new Set(coursePublishedAssignments.map((a) => a.id));

    return scopedEnrollments
      .filter((e) => e.courseId === rosterCourse.id)
      .map((enr) => {
        const stu = memberMap.get(enr.studentId);
        const submittedCount = new Set(
          scopedSubmissions
            .filter((s) => s.studentId === enr.studentId && publishedIds.has(s.assignmentId))
            .map((s) => s.assignmentId)
        ).size;

        return {
          enrollment: enr,
          student: stu || null,
          submittedCount,
          publishedCount: publishedIds.size,
        };
      })
      .sort((a, b) =>
        (a.enrollment.studentName || a.student?.name || '').localeCompare(
          b.enrollment.studentName || b.student?.name || ''
        )
      );
  }, [rosterCourse, scopedEnrollments, memberMap, scopedAssignments, scopedSubmissions]);

  const isLoading = isRoleLoading || loadingStaff || loadingCourses || loadingEnrollments;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <PageHeader
            title={
              effectiveTeacher?.name
                ? `Welcome, ${effectiveTeacher.name}`
                : 'Teacher Dashboard'
            }
          />
          <p className="text-sm text-muted-foreground mt-1">
            View your assigned Group Classes and 1-on-1 Coaching rosters, mark attendance, and post or grade assignments.
          </p>
        </div>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2 bg-indigo-50 border border-indigo-200 rounded-xl px-3 py-2">
            <Badge
              variant="outline"
              className="bg-white text-indigo-700 border-indigo-300 gap-1 shrink-0"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Admin Preview Mode
            </Badge>
            <Select
              value={previewTeacherId}
              onValueChange={(val) => {
                setHasChosenPreview(true);
                setPreviewTeacherId(val);
              }}
            >
              <SelectTrigger className="w-[220px] bg-white h-8 text-xs">
                <SelectValue placeholder="View as Teacher" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Teachers ({activeTeachers.length})</SelectItem>
                {activeTeachers.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button size="sm" variant="outline" className="h-8 text-xs bg-white" asChild>
              <Link href="/teachers">Manage Teachers</Link>
            </Button>
            <Button size="sm" variant="ghost" className="h-8 text-xs" asChild>
              <Link href="/dashboard">
                <LayoutDashboard className="mr-1 h-3.5 w-3.5" />
                Admin Home
              </Link>
            </Button>
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : !isAdmin && !teacherProfile ? (
        <Card className="p-10 text-center space-y-3 border-amber-200 bg-amber-50/40">
          <AlertCircle className="h-9 w-9 text-amber-600 mx-auto" />
          <h2 className="font-bold text-lg text-slate-900">Teacher Profile Not Linked</h2>
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            Your login email (<strong>{user?.email}</strong>) is not yet linked to an active instructor profile. Ask your center administrator to add this email to your profile under <strong>Teachers</strong>.
          </p>
        </Card>
      ) : (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card>
              <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Active Assigned Classes
                </CardTitle>
                <BookOpen className="h-4 w-4 text-primary" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{kpis.activeCount}</div>
                <p className="text-xs text-muted-foreground mt-1">
                  {kpis.groupCount} Group · {kpis.coachingCount} 1-on-1 Coaching
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  My Active Students
                </CardTitle>
                <Users className="h-4 w-4 text-blue-600" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{kpis.studentCount}</div>
                <p className="text-xs text-muted-foreground mt-1">
                  Unique active learners across courses
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Today&apos;s Classes ({todayLabel})
                </CardTitle>
                <Calendar className="h-4 w-4 text-emerald-600" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{kpis.todaysCount}</div>
                <p className="text-xs text-muted-foreground mt-1">
                  Scheduled slots &amp; active coaching plans
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Assignments &amp; Grading
                </CardTitle>
                <ClipboardList className="h-4 w-4 text-indigo-600" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{kpis.publishedAssignments}</div>
                <p className="text-xs text-muted-foreground mt-1">
                  {kpis.pendingReview} submission(s) awaiting review
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Teacher Workspace Tabs */}
          <Tabs
            value={activeTab}
            onValueChange={(v) => setActiveTab(v as 'classes' | 'attendance' | 'assignments')}
            className="w-full"
          >
            <TabsList className="grid w-full max-w-md grid-cols-3">
              <TabsTrigger value="classes">
                My Classes ({scopedCourses.length})
              </TabsTrigger>
              <TabsTrigger value="attendance">Attendance</TabsTrigger>
              <TabsTrigger value="assignments">
                Assignments ({scopedAssignments.length})
              </TabsTrigger>
            </TabsList>

            {/* Tab 1: My Classes & Rosters */}
            <TabsContent value="classes" className="mt-4 space-y-6">
              {todaysClasses.length > 0 && (
                <Card className="border-emerald-200 bg-emerald-50/40">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base flex items-center gap-2 text-emerald-950">
                      <Calendar className="h-4 w-4 text-emerald-600" />
                      Scheduled Today ({todayLabel}, {todayStr})
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {todaysClasses.map((course) => {
                      const slot = (course.schedule || []).find(
                        (s) => s.dayOfWeek === todayDayOfWeek
                      );
                      return (
                        <div
                          key={course.id}
                          className="flex items-center justify-between gap-3 p-3 rounded-lg bg-white border"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-sm text-slate-900 truncate">
                              {course.title}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {slot ? `${slot.startTime}–${slot.endTime}` : 'Flexible Coaching'} ·{' '}
                              {course.classroomName || 'No room assigned'}
                            </p>
                          </div>
                          <Button
                            size="sm"
                            onClick={() => handleOpenAttendanceForCourse(course.id)}
                          >
                            <ClipboardCheck className="mr-1.5 h-3.5 w-3.5" />
                            Take Attendance
                          </Button>
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>
              )}

              {scopedCourses.length === 0 ? (
                <Card className="p-12 text-center space-y-2">
                  <GraduationCap className="h-9 w-9 text-muted-foreground mx-auto" />
                  <p className="font-semibold text-slate-800">No classes or coaching plans found</p>
                  <p className="text-sm text-muted-foreground">
                    Assigned group courses and 1-on-1 coaching plans will appear here once assigned by your admin.
                  </p>
                </Card>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {scopedCourses.map((course) => {
                    const courseRoster = scopedEnrollments.filter(
                      (e) => e.courseId === course.id
                    );

                    return (
                      <Card key={course.id} className="flex flex-col justify-between">
                        <CardHeader className="pb-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <Badge variant={course.type === 'coaching' ? 'secondary' : 'default'}>
                                  {course.type === 'coaching' ? '1-on-1 Coaching' : 'Group Class'}
                                </Badge>
                                <Badge variant="outline">{course.level}</Badge>
                                <Badge
                                  variant="outline"
                                  className={
                                    course.status === 'active'
                                      ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                                      : 'text-slate-600'
                                  }
                                >
                                  {course.status}
                                </Badge>
                              </div>
                              <CardTitle className="text-lg pt-1">{course.title}</CardTitle>
                              <CardDescription>
                                Instructor: {course.teacherName || 'Unassigned'}
                              </CardDescription>
                            </div>
                          </div>
                        </CardHeader>

                        <CardContent className="space-y-4">
                          <div className="grid grid-cols-2 gap-2 text-xs text-slate-700 bg-slate-50 border rounded-lg p-3">
                            <div className="flex items-center gap-1.5">
                              <Calendar className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                              <span className="truncate">
                                {course.startDate} &rarr; {course.endDate || 'Ongoing'}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <Clock className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                              <span>
                                {course.totalSessions} sessions · {course.sessionDurationMinutes}m
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <MapPin className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                              <span className="truncate">
                                {course.classroomName || 'Flexible / Online'}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <Users className="h-3.5 w-3.5 text-primary shrink-0" />
                              <span className="font-semibold">
                                {courseRoster.length} student(s) enrolled
                              </span>
                            </div>
                          </div>

                          <div className="text-xs text-muted-foreground">
                            {course.isFlexibleSchedule ? (
                              <span className="italic">Flexible / By appointment schedule</span>
                            ) : course.schedule && course.schedule.length > 0 ? (
                              <div className="flex flex-wrap gap-1.5">
                                {course.schedule.map((slot, i) => (
                                  <Badge key={i} variant="outline" className="text-[11px] font-normal">
                                    {getDayLabel(slot.dayOfWeek)} {slot.startTime}–{slot.endTime}
                                  </Badge>
                                ))}
                              </div>
                            ) : (
                              <span className="italic">No fixed weekly times</span>
                            )}
                          </div>

                          <div className="flex flex-wrap gap-2 border-t pt-3">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setRosterCourse(course)}
                            >
                              <Users className="mr-1.5 h-3.5 w-3.5" />
                              Student Roster ({courseRoster.length})
                            </Button>
                            <Button
                              size="sm"
                              variant="default"
                              onClick={() => handleOpenAttendanceForCourse(course.id)}
                            >
                              <ClipboardCheck className="mr-1.5 h-3.5 w-3.5" />
                              Take Attendance
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => handleOpenPostAssignmentForCourse(course.id)}
                            >
                              <ClipboardList className="mr-1.5 h-3.5 w-3.5" />
                              Post Assignment
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </TabsContent>

            {/* Tab 2: Attendance Register */}
            <TabsContent value="attendance" className="mt-4">
              <AttendanceRegister
                mode="teacher"
                courses={scopedCourses}
                enrollments={scopedEnrollments}
                members={members || []}
                attendanceSessions={scopedSessions}
                initialCourseId={selectedCourseId || undefined}
                recordedBy={{
                  id: effectiveTeacher?.id || user?.uid || '',
                  name:
                    effectiveTeacher?.name || user?.displayName || user?.email || 'Teacher',
                }}
                isLoading={isLoading}
              />
            </TabsContent>

            {/* Tab 3: Assignments & Grading */}
            <TabsContent value="assignments" className="mt-4">
              <AssignmentsPanel
                courses={scopedCourses}
                enrollments={scopedEnrollments}
                members={members || []}
                assignments={scopedAssignments}
                submissions={scopedSubmissions}
                activeTeacher={effectiveTeacher}
                initialCourseFilter={selectedCourseId || undefined}
                openCreateTrigger={createAssignmentTrigger}
              />
            </TabsContent>
          </Tabs>
        </>
      )}

      {/* Student Roster Dialog (Privacy Scoped — No Financial Data) */}
      <Dialog open={!!rosterCourse} onOpenChange={(open) => !open && setRosterCourse(null)}>
        <DialogContent className="max-w-4xl max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{rosterCourse?.title} — Student Roster</DialogTitle>
            <DialogDescription>
              {rosterCourse?.level} · {rosterCourse?.startDate} &rarr;{' '}
              {rosterCourse?.endDate || 'Ongoing'} ({rosterCourse?.totalSessions} sessions)
            </DialogDescription>
          </DialogHeader>

          {rosterData.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">
              No students are currently enrolled in this class.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Student</TableHead>
                    <TableHead>Contact &amp; Guardian</TableHead>
                    <TableHead>Learning Goals &amp; Notes</TableHead>
                    <TableHead>Attendance Progress</TableHead>
                    <TableHead>Assignments</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rosterData.map(({ enrollment, student, submittedCount, publishedCount }) => {
                    const planned = enrollment.plannedSessions || rosterCourse?.totalSessions || 0;
                    const attended = enrollment.sessionsAttended || 0;
                    const pct =
                      planned > 0 ? Math.min(100, Math.round((attended / planned) * 100)) : 0;

                    return (
                      <TableRow key={enrollment.id}>
                        <TableCell>
                          <div className="font-semibold text-slate-900">
                            {enrollment.studentName || student?.name || 'Student'}
                          </div>
                          <div className="flex items-center gap-1.5 mt-1">
                            {student?.currentLevel && (
                              <Badge variant="secondary" className="text-[11px]">
                                {student.currentLevel}
                              </Badge>
                            )}
                            <Badge variant="outline" className="text-[11px] capitalize">
                              {enrollment.status}
                            </Badge>
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground space-y-1">
                          {(enrollment.studentEmail || student?.email) && (
                            <div className="flex items-center gap-1">
                              <Mail className="h-3 w-3 shrink-0" />
                              <span>{enrollment.studentEmail || student?.email}</span>
                            </div>
                          )}
                          {(enrollment.studentPhone || student?.phone) && (
                            <div className="flex items-center gap-1">
                              <Phone className="h-3 w-3 shrink-0" />
                              <span>{enrollment.studentPhone || student?.phone}</span>
                            </div>
                          )}
                          {student?.guardianName && (
                            <div className="text-[11px] text-slate-600">
                              Guardian: {student.guardianName}
                              {student.guardianPhone ? ` (${student.guardianPhone})` : ''}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="max-w-[220px] text-xs space-y-1">
                          {student?.goals ? (
                            <p className="text-slate-800">{student.goals}</p>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                          {student?.notes && (
                            <p className="text-[11px] text-muted-foreground">{student.notes}</p>
                          )}
                        </TableCell>
                        <TableCell className="min-w-[160px]">
                          <div className="space-y-1">
                            <div className="flex justify-between text-xs font-mono">
                              <span>
                                {attended} / {planned} days
                              </span>
                              <span>{pct}%</span>
                            </div>
                            <Progress value={pct} className="h-1.5" />
                            <div className="text-[10px] text-muted-foreground">
                              Abs: {enrollment.sessionsAbsent || 0} · Late:{' '}
                              {enrollment.sessionsLate || 0} · Exc:{' '}
                              {enrollment.sessionsExcused || 0}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {publishedCount > 0 ? `${submittedCount} / ${publishedCount}` : '—'}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function TeacherPortalPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      }
    >
      <TeacherDashboardContent />
    </Suspense>
  );
}
