'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import PageHeader from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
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
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import type {
  Course,
  CourseBillingModel,
  CourseScheduleSlot,
  CourseStatus,
  CourseType,
  Enrollment,
  Member,
  Resource,
  Staff,
} from '@/lib/types';
import { useBusinessSettings } from '@/lib/use-business-settings';
import { formatMoney } from '@/lib/app-config';
import { useToast } from '@/hooks/use-toast';
import { format } from 'date-fns';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  BookOpen,
  Calendar,
  ClipboardCheck,
  Clock,
  Edit,
  GraduationCap,
  Loader2,
  MapPin,
  Plus,
  Search,
  Trash2,
  Users,
} from 'lucide-react';

const DAY_OPTIONS = [
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
  { value: 0, label: 'Sun' },
];

const getDayLabel = (dayOfWeek: number) =>
  DAY_OPTIONS.find((d) => d.value === dayOfWeek)?.label || 'Day';

function CoursesPageContent() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();
  const { config: businessConfig } = useBusinessSettings();
  const searchParams = useSearchParams();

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
  const resourcesQuery = useMemoFirebase(
    () => (firestore && user ? collection(firestore, 'resources') : null),
    [firestore, user]
  );
  const membersQuery = useMemoFirebase(
    () => (firestore && user ? collection(firestore, 'members') : null),
    [firestore, user]
  );

  const { data: courses, isLoading: loadingCourses } = useCollection<Course>(coursesQuery);
  const { data: enrollments } = useCollection<Enrollment>(enrollmentsQuery);
  const { data: staff } = useCollection<Staff>(staffQuery);
  const { data: resources } = useCollection<Resource>(resourcesQuery);
  const { data: members } = useCollection<Member>(membersQuery);

  const [typeFilter, setTypeFilter] = useState<'all' | 'group' | 'coaching'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | CourseStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Form dialog state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Roster dialog state
  const [rosterCourse, setRosterCourse] = useState<Course | null>(null);

  // Course form fields
  const [title, setTitle] = useState('');
  const [type, setType] = useState<CourseType>('group');
  const [level, setLevel] = useState(businessConfig.academic.levels[0] || 'A1 Beginner');
  const [description, setDescription] = useState('');
  const [teacherId, setTeacherId] = useState('unassigned');
  const [classroomId, setClassroomId] = useState('unassigned');
  const [startDate, setStartDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [endDate, setEndDate] = useState('');
  const [totalSessions, setTotalSessions] = useState(24);
  const [sessionDurationMinutes, setSessionDurationMinutes] = useState(
    businessConfig.academic.defaultSessionMinutes || 90
  );
  const [isFlexibleSchedule, setIsFlexibleSchedule] = useState(false);
  const [schedule, setSchedule] = useState<CourseScheduleSlot[]>([
    { dayOfWeek: 1, startTime: '18:00', endTime: '19:30' },
    { dayOfWeek: 3, startTime: '18:00', endTime: '19:30' },
  ]);
  const [maxStudents, setMaxStudents] = useState(
    businessConfig.academic.defaultGroupCapacity || 12
  );
  const [tuitionFee, setTuitionFee] = useState(0);
  const [billingModel, setBillingModel] = useState<CourseBillingModel>('full_course');
  const [status, setStatus] = useState<CourseStatus>('active');

  const teachersList = useMemo(
    () =>
      (staff || []).filter(
        (s) => s.isActive !== false && (s.role === 'teacher' || s.role === 'admin')
      ),
    [staff]
  );

  const memberMap = useMemo(
    () => new Map((members || []).map((m) => [m.id, m])),
    [members]
  );

  const levelOptions = useMemo(() => {
    const base = businessConfig.academic.levels || [];
    if (level && !base.includes(level)) return [level, ...base];
    return base;
  }, [businessConfig.academic.levels, level]);

  const openCreateDialog = (presetType: CourseType = 'group') => {
    setEditingCourse(null);
    setTitle('');
    setType(presetType);
    setLevel(businessConfig.academic.levels[0] || 'A1 Beginner');
    setDescription('');
    setTeacherId('unassigned');
    setClassroomId('unassigned');
    setStartDate(format(new Date(), 'yyyy-MM-dd'));
    setEndDate('');
    setTotalSessions(presetType === 'coaching' ? 10 : 24);
    setSessionDurationMinutes(businessConfig.academic.defaultSessionMinutes || 90);
    setIsFlexibleSchedule(presetType === 'coaching');
    setSchedule(
      presetType === 'coaching'
        ? []
        : [
            { dayOfWeek: 1, startTime: '18:00', endTime: '19:30' },
            { dayOfWeek: 3, startTime: '18:00', endTime: '19:30' },
          ]
    );
    setMaxStudents(
      presetType === 'coaching' ? 1 : businessConfig.academic.defaultGroupCapacity || 12
    );
    setTuitionFee(0);
    setBillingModel(presetType === 'coaching' ? 'per_session' : 'full_course');
    setStatus('active');
    setIsFormOpen(true);
  };

  useEffect(() => {
    if (searchParams.get('action') === 'new') {
      openCreateDialog('group');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const openEditDialog = (course: Course) => {
    setEditingCourse(course);
    setTitle(course.title);
    setType(course.type);
    setLevel(course.level || businessConfig.academic.levels[0] || 'A1 Beginner');
    setDescription(course.description || '');
    setTeacherId(course.teacherId || 'unassigned');
    setClassroomId(course.classroomId || 'unassigned');
    setStartDate(course.startDate || format(new Date(), 'yyyy-MM-dd'));
    setEndDate(course.endDate || '');
    setTotalSessions(course.totalSessions || 1);
    setSessionDurationMinutes(course.sessionDurationMinutes || 90);
    setIsFlexibleSchedule(!!course.isFlexibleSchedule);
    setSchedule(course.schedule || []);
    setMaxStudents(course.maxStudents || (course.type === 'coaching' ? 1 : 12));
    setTuitionFee(course.tuitionFee || 0);
    setBillingModel(course.billingModel || 'full_course');
    setStatus(course.status || 'active');
    setIsFormOpen(true);
  };

  const handleTypeChange = (nextType: CourseType) => {
    setType(nextType);
    if (!editingCourse) {
      if (nextType === 'coaching') {
        setMaxStudents(1);
        setTotalSessions(10);
        setIsFlexibleSchedule(true);
      } else {
        setMaxStudents(businessConfig.academic.defaultGroupCapacity || 12);
        setTotalSessions(24);
        setIsFlexibleSchedule(false);
        if (schedule.length === 0) {
          setSchedule([
            { dayOfWeek: 1, startTime: '18:00', endTime: '19:30' },
            { dayOfWeek: 3, startTime: '18:00', endTime: '19:30' },
          ]);
        }
      }
    }
  };

  const addScheduleSlot = () => {
    setSchedule((prev) => [...prev, { dayOfWeek: 1, startTime: '18:00', endTime: '19:30' }]);
  };

  const updateScheduleSlot = (
    idx: number,
    field: keyof CourseScheduleSlot,
    value: string | number
  ) => {
    setSchedule((prev) =>
      prev.map((slot, i) =>
        i === idx
          ? {
              ...slot,
              [field]: field === 'dayOfWeek' ? Number(value) : String(value),
            }
          : slot
      )
    );
  };

  const removeScheduleSlot = (idx: number) => {
    setSchedule((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firestore) return;
    if (!title.trim()) {
      toast({
        variant: 'destructive',
        title: 'Title Required',
        description: 'Please enter a course or coaching plan title.',
      });
      return;
    }

    setIsSaving(true);
    try {
      const selectedTeacher =
        teacherId !== 'unassigned' ? teachersList.find((t) => t.id === teacherId) : undefined;
      const selectedClassroom =
        classroomId !== 'unassigned'
          ? (resources || []).find((r) => r.id === classroomId)
          : undefined;

      const payload: Omit<Course, 'id'> = {
        title: title.trim(),
        type,
        level: level.trim() || 'A1 Beginner',
        description: description.trim(),
        teacherId: selectedTeacher?.id || '',
        teacherName: selectedTeacher?.name || '',
        classroomId: selectedClassroom?.id || '',
        classroomName: selectedClassroom?.name || '',
        startDate: startDate || format(new Date(), 'yyyy-MM-dd'),
        endDate: endDate || '',
        totalSessions: Math.max(1, Number(totalSessions) || 1),
        sessionDurationMinutes: Math.max(15, Number(sessionDurationMinutes) || 60),
        isFlexibleSchedule,
        schedule: isFlexibleSchedule ? [] : schedule,
        maxStudents: type === 'coaching' ? 1 : Math.max(1, Number(maxStudents) || 12),
        tuitionFee: Math.max(0, Number(tuitionFee) || 0),
        billingModel,
        status,
      };

      if (editingCourse) {
        await updateDoc(doc(firestore, 'courses', editingCourse.id), payload);
        toast({ title: 'Course Updated', description: `${payload.title} saved.` });
      } else {
        await addDoc(collection(firestore, 'courses'), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        toast({
          title: type === 'coaching' ? '1-on-1 Coaching Plan Created' : 'Group Class Created',
          description: `${payload.title} added.`,
        });
      }
      setIsFormOpen(false);
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error Saving Course',
        description: err.message,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteCourse = async (course: Course) => {
    if (!firestore) return;
    if (!confirm(`Delete "${course.title}"? Existing enrollments will remain in student history.`)) {
      return;
    }
    try {
      await deleteDoc(doc(firestore, 'courses', course.id));
      toast({ title: 'Course Removed', description: `${course.title} deleted.` });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Delete Failed', description: err.message });
    }
  };

  const enrollmentByCourse = useMemo(() => {
    const map = new Map<string, Enrollment[]>();
    (enrollments || []).forEach((e) => {
      if (e.status === 'dropped') return;
      const list = map.get(e.courseId) || [];
      list.push(e);
      map.set(e.courseId, list);
    });
    return map;
  }, [enrollments]);

  const filteredCourses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (courses || [])
      .filter((c) => {
        if (typeFilter !== 'all' && c.type !== typeFilter) return false;
        if (statusFilter !== 'all' && c.status !== statusFilter) return false;
        if (!q) return true;
        return (
          c.title.toLowerCase().includes(q) ||
          (c.level || '').toLowerCase().includes(q) ||
          (c.teacherName || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''));
  }, [courses, typeFilter, statusFilter, searchQuery]);

  const rosterEnrollments = useMemo(() => {
    if (!rosterCourse) return [];
    return (enrollments || []).filter((e) => e.courseId === rosterCourse.id);
  }, [enrollments, rosterCourse]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <PageHeader title="Classes & 1-on-1 Coaching" />
          <p className="text-sm text-muted-foreground mt-1">
            Manage group cohorts and custom-length 1-on-1 coaching plans with start/end dates and session targets.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => openCreateDialog('coaching')}>
            <GraduationCap className="mr-2 h-4 w-4" />
            New 1-on-1 Coaching
          </Button>
          <Button onClick={() => openCreateDialog('group')}>
            <Plus className="mr-2 h-4 w-4" />
            New Group Class
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <Tabs
          value={typeFilter}
          onValueChange={(v) => setTypeFilter(v as 'all' | 'group' | 'coaching')}
        >
          <TabsList>
            <TabsTrigger value="all">All ({(courses || []).length})</TabsTrigger>
            <TabsTrigger value="group">
              Group Classes ({(courses || []).filter((c) => c.type === 'group').length})
            </TabsTrigger>
            <TabsTrigger value="coaching">
              1-on-1 Coaching ({(courses || []).filter((c) => c.type === 'coaching').length})
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search title, level, teacher..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8 bg-white"
            />
          </div>
          <Select
            value={statusFilter}
            onValueChange={(v) => setStatusFilter(v as 'all' | CourseStatus)}
          >
            <SelectTrigger className="w-[150px] bg-white">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="draft">Draft / Planned</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
              <SelectItem value="cancelled">Cancelled</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {loadingCourses ? (
        <div className="flex justify-center py-14">
          <Loader2 className="h-7 w-7 animate-spin text-primary" />
        </div>
      ) : filteredCourses.length === 0 ? (
        <Card className="p-12 text-center space-y-3">
          <BookOpen className="h-9 w-9 text-muted-foreground mx-auto" />
          <p className="font-semibold text-slate-800">No courses or coaching plans found</p>
          <p className="text-sm text-muted-foreground">
            Create a scheduled English group class or a custom-length 1-on-1 coaching program.
          </p>
          <div className="flex justify-center gap-2 pt-2">
            <Button size="sm" onClick={() => openCreateDialog('group')}>
              <Plus className="mr-1.5 h-4 w-4" /> Create Group Class
            </Button>
            <Button size="sm" variant="outline" onClick={() => openCreateDialog('coaching')}>
              Create 1-on-1 Coaching
            </Button>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredCourses.map((course) => {
            const roster = enrollmentByCourse.get(course.id) || [];
            const totalAttended = roster.reduce((s, e) => s + (e.sessionsAttended || 0), 0);
            const totalPlanned = roster.reduce(
              (s, e) => s + (e.plannedSessions || course.totalSessions || 0),
              0
            );
            const pct =
              totalPlanned > 0 ? Math.min(100, Math.round((totalAttended / totalPlanned) * 100)) : 0;

            return (
              <Card key={course.id} className="flex flex-col justify-between">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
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
                              : course.status === 'draft'
                              ? 'border-blue-300 bg-blue-50 text-blue-700'
                              : 'text-slate-500'
                          }
                        >
                          {course.status}
                        </Badge>
                      </div>
                      <CardTitle className="text-lg pt-1 leading-snug">{course.title}</CardTitle>
                    </div>
                  </div>
                  {course.description && (
                    <CardDescription className="line-clamp-2">{course.description}</CardDescription>
                  )}
                </CardHeader>

                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 gap-2 text-xs text-slate-700 bg-slate-50 p-3 rounded-lg border">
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
                      <GraduationCap className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      <span className="truncate">{course.teacherName || 'Unassigned'}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      <span className="truncate">{course.classroomName || 'No room assigned'}</span>
                    </div>
                  </div>

                  {/* Schedule summary */}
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
                      <span className="italic">No fixed weekly times set</span>
                    )}
                  </div>

                  {/* Enrollment + Attendance */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium flex items-center gap-1.5">
                        <Users className="h-3.5 w-3.5 text-primary" />
                        {roster.length} / {course.type === 'coaching' ? 1 : course.maxStudents || '∞'}{' '}
                        enrolled
                      </span>
                      <span className="font-mono font-bold text-slate-900">
                        {formatMoney(course.tuitionFee, businessConfig)}
                      </span>
                    </div>
                    <Progress value={pct} className="h-1.5" />
                    <div className="flex justify-between text-[11px] text-muted-foreground">
                      <span>Cumulative attendance</span>
                      <span>
                        {totalAttended} / {totalPlanned} sessions ({pct}%)
                      </span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t">
                    <div className="flex gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setRosterCourse(course)}
                      >
                        <Users className="mr-1 h-3.5 w-3.5" />
                        Roster ({roster.length})
                      </Button>
                      <Button size="sm" variant="default" asChild>
                        <Link href={`/attendance?courseId=${course.id}`}>
                          <ClipboardCheck className="mr-1 h-3.5 w-3.5" />
                          Attendance
                        </Link>
                      </Button>
                    </div>
                    <div className="flex gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        onClick={() => openEditDialog(course)}
                        aria-label="Edit course"
                      >
                        <Edit className="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-rose-600 hover:text-rose-700"
                        onClick={() => handleDeleteCourse(course)}
                        aria-label="Delete course"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create / Edit Course Dialog */}
      <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingCourse
                ? `Edit ${type === 'coaching' ? '1-on-1 Coaching Plan' : 'Group Class'}`
                : `Create ${type === 'coaching' ? '1-on-1 Coaching Plan' : 'Group Class'}`}
            </DialogTitle>
            <DialogDescription>
              Configure dates, planned sessions, teacher assignment, and tuition pricing.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveCourse} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Program Type</Label>
                <Select value={type} onValueChange={(v) => handleTypeChange(v as CourseType)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="group">Group Class (Cohort)</SelectItem>
                    <SelectItem value="coaching">1-on-1 Individual Coaching</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Proficiency Level / Track</Label>
                <Select value={level} onValueChange={setLevel}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {levelOptions.map((lvl) => (
                      <SelectItem key={lvl} value={lvl}>
                        {lvl}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="course-title">
                  {type === 'coaching' ? 'Coaching Plan Label *' : 'Class Name / Cohort Title *'}
                </Label>
                <Input
                  id="course-title"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    type === 'coaching'
                      ? 'e.g., Executive English Coaching — Alex (12 Sessions)'
                      : 'e.g., B2 Upper-Intermediate Evening Cohort'
                  }
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="start-date">Start Date *</Label>
                <Input
                  id="start-date"
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="end-date">End Date (Optional for open plans)</Label>
                <Input
                  id="end-date"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="total-sessions">Planned Number of Sessions *</Label>
                <Input
                  id="total-sessions"
                  type="number"
                  min={1}
                  required
                  value={totalSessions}
                  onChange={(e) => setTotalSessions(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="session-duration">Session Length (minutes) *</Label>
                <Input
                  id="session-duration"
                  type="number"
                  min={15}
                  step={15}
                  required
                  value={sessionDurationMinutes}
                  onChange={(e) => setSessionDurationMinutes(Number(e.target.value))}
                />
              </div>

              <div className="space-y-1.5">
                <Label>Assigned Teacher</Label>
                <Select value={teacherId} onValueChange={setTeacherId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select teacher" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="unassigned">Unassigned</SelectItem>
                    {teachersList.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name} ({t.role})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Classroom / Room</Label>
                <Select value={classroomId} onValueChange={setClassroomId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select classroom" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="unassigned">Unassigned / Flexible</SelectItem>
                    {(resources || []).map((r) => (
                      <SelectItem key={r.id} value={r.id}>
                        {r.name} (Cap: {r.capacity})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="tuition-fee">
                  Tuition Fee ({businessConfig.currency.symbol})
                </Label>
                <Input
                  id="tuition-fee"
                  type="number"
                  min={0}
                  step="0.01"
                  value={tuitionFee}
                  onChange={(e) => setTuitionFee(Number(e.target.value))}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label>Billing Model</Label>
                  <Select
                    value={billingModel}
                    onValueChange={(v) => setBillingModel(v as CourseBillingModel)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="full_course">Full Course</SelectItem>
                      <SelectItem value="monthly">Monthly</SelectItem>
                      <SelectItem value="per_session">Per Session</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {type === 'group' ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="max-students">Max Capacity</Label>
                    <Input
                      id="max-students"
                      type="number"
                      min={1}
                      value={maxStudents}
                      onChange={(e) => setMaxStudents(Number(e.target.value))}
                    />
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Label>Status</Label>
                    <Select value={status} onValueChange={(v) => setStatus(v as CourseStatus)}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="active">Active</SelectItem>
                        <SelectItem value="draft">Draft / Planned</SelectItem>
                        <SelectItem value="completed">Completed</SelectItem>
                        <SelectItem value="cancelled">Cancelled</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>

              {type === 'group' && (
                <div className="space-y-1.5">
                  <Label>Course Status</Label>
                  <Select value={status} onValueChange={(v) => setStatus(v as CourseStatus)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="draft">Draft / Planned</SelectItem>
                      <SelectItem value="completed">Completed</SelectItem>
                      <SelectItem value="cancelled">Cancelled</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            {/* Weekly Schedule */}
            <div className="border rounded-lg p-3.5 bg-slate-50/70 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <Label className="text-sm font-semibold">Weekly Schedule</Label>
                  <p className="text-xs text-muted-foreground">
                    Enable flexible scheduling for 1-on-1 coaching or custom times.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Label htmlFor="flexible-toggle" className="text-xs">
                    Flexible / By Appt
                  </Label>
                  <Switch
                    id="flexible-toggle"
                    checked={isFlexibleSchedule}
                    onCheckedChange={setIsFlexibleSchedule}
                  />
                </div>
              </div>

              {!isFlexibleSchedule && (
                <div className="space-y-2">
                  {schedule.map((slot, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                      <div className="col-span-4">
                        <Select
                          value={String(slot.dayOfWeek)}
                          onValueChange={(v) => updateScheduleSlot(idx, 'dayOfWeek', Number(v))}
                        >
                          <SelectTrigger className="bg-white h-9 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {DAY_OPTIONS.map((d) => (
                              <SelectItem key={d.value} value={String(d.value)}>
                                {d.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="col-span-3">
                        <Input
                          type="time"
                          value={slot.startTime}
                          onChange={(e) => updateScheduleSlot(idx, 'startTime', e.target.value)}
                          className="bg-white h-9 text-xs"
                        />
                      </div>
                      <div className="col-span-3">
                        <Input
                          type="time"
                          value={slot.endTime}
                          onChange={(e) => updateScheduleSlot(idx, 'endTime', e.target.value)}
                          className="bg-white h-9 text-xs"
                        />
                      </div>
                      <div className="col-span-2 flex justify-end">
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-rose-600"
                          onClick={() => removeScheduleSlot(idx)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                  <Button type="button" size="sm" variant="outline" onClick={addScheduleSlot}>
                    <Plus className="mr-1 h-3.5 w-3.5" /> Add Weekly Day
                  </Button>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="course-desc">Curriculum / Coaching Notes</Label>
              <Textarea
                id="course-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Syllabus, textbook used, or individualized learning objectives..."
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsFormOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSaving}>
                {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {editingCourse ? 'Save Changes' : 'Create Course'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Course Roster & Attendance Dialog */}
      <Dialog open={!!rosterCourse} onOpenChange={(open) => !open && setRosterCourse(null)}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{rosterCourse?.title} — Enrolled Roster</DialogTitle>
            <DialogDescription>
              {rosterCourse?.startDate} &rarr; {rosterCourse?.endDate || 'Ongoing'} ·{' '}
              {rosterCourse?.totalSessions} planned sessions ({rosterCourse?.sessionDurationMinutes}{' '}
              min each)
            </DialogDescription>
          </DialogHeader>

          {rosterEnrollments.length === 0 ? (
            <div className="text-center py-8 text-sm text-muted-foreground space-y-3">
              <p>No students enrolled in this course yet.</p>
              <Button size="sm" asChild>
                <Link href="/students">Enroll a Student</Link>
              </Button>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Student</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Attended / Planned</TableHead>
                  <TableHead>Abs / Late / Exc</TableHead>
                  <TableHead className="text-right">Tuition Paid</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rosterEnrollments.map((enr) => {
                  const stu = memberMap.get(enr.studentId);
                  return (
                    <TableRow key={enr.id}>
                      <TableCell className="font-medium">
                        {enr.studentName || stu?.name || 'Student'}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="capitalize">
                          {enr.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {enr.sessionsAttended || 0} / {enr.plannedSessions || 0}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground font-mono">
                        {enr.sessionsAbsent || 0} / {enr.sessionsLate || 0} /{' '}
                        {enr.sessionsExcused || 0}
                      </TableCell>
                      <TableCell className="text-right text-xs font-mono">
                        {formatMoney(enr.amountPaid || 0, businessConfig)} /{' '}
                        {formatMoney(enr.tuitionFee || 0, businessConfig)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}

          <DialogFooter>
            {rosterCourse && (
              <Button asChild>
                <Link href={`/attendance?courseId=${rosterCourse.id}`}>
                  <ClipboardCheck className="mr-2 h-4 w-4" />
                  Take Attendance
                </Link>
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function CoursesPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      }
    >
      <CoursesPageContent />
    </Suspense>
  );
}
