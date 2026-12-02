'use client';

import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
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
import { useFirestore } from '@/firebase';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import type {
  AttendanceEntry,
  AttendanceSession,
  AttendanceStatus,
  Course,
  Enrollment,
  Member,
} from '@/lib/types';
import { useToast } from '@/hooks/use-toast';
import { format } from 'date-fns';
import Link from 'next/link';
import {
  Calendar,
  CheckCheck,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  History,
  Loader2,
  Save,
  Users,
} from 'lucide-react';

const STATUS_OPTIONS: {
  value: AttendanceStatus;
  label: string;
  activeClass: string;
}[] = [
  {
    value: 'present',
    label: 'Present',
    activeClass: 'bg-emerald-600 text-white hover:bg-emerald-700 border-emerald-600',
  },
  {
    value: 'absent',
    label: 'Absent',
    activeClass: 'bg-rose-600 text-white hover:bg-rose-700 border-rose-600',
  },
  {
    value: 'late',
    label: 'Late',
    activeClass: 'bg-amber-500 text-white hover:bg-amber-600 border-amber-500',
  },
  {
    value: 'excused',
    label: 'Excused',
    activeClass: 'bg-blue-600 text-white hover:bg-blue-700 border-blue-600',
  },
];

export interface AttendanceRegisterProps {
  courses: Course[];
  enrollments: Enrollment[];
  members: Member[];
  attendanceSessions: AttendanceSession[];
  initialCourseId?: string;
  recordedBy?: { id: string; name: string };
  isLoading?: boolean;
  mode?: 'admin' | 'teacher';
}

export function AttendanceRegister({
  courses,
  enrollments,
  members,
  attendanceSessions,
  initialCourseId,
  recordedBy,
  isLoading = false,
  mode = 'admin',
}: AttendanceRegisterProps) {
  const firestore = useFirestore();
  const { toast } = useToast();

  const selectableCourses = useMemo(
    () =>
      courses
        .filter((c) => c.status !== 'cancelled')
        .sort((a, b) => a.title.localeCompare(b.title)),
    [courses]
  );

  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [selectedDate, setSelectedDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [topic, setTopic] = useState('');
  const [sessionNotes, setSessionNotes] = useState('');
  const [draftEntries, setDraftEntries] = useState<
    Record<string, { status: AttendanceStatus; note: string }>
  >({});
  const [isSaving, setIsSaving] = useState(false);

  // Sync explicit initialCourseId changes or default to first active course
  useEffect(() => {
    if (initialCourseId && selectableCourses.some((c) => c.id === initialCourseId)) {
      setSelectedCourseId(initialCourseId);
    }
  }, [initialCourseId, selectableCourses]);

  useEffect(() => {
    if (selectableCourses.length === 0) {
      if (selectedCourseId) setSelectedCourseId('');
      return;
    }
    if (!selectedCourseId || !selectableCourses.some((c) => c.id === selectedCourseId)) {
      const firstActive =
        selectableCourses.find((c) => c.status === 'active') || selectableCourses[0];
      setSelectedCourseId(firstActive.id);
    }
  }, [selectableCourses, selectedCourseId]);

  const selectedCourse = useMemo(
    () => selectableCourses.find((c) => c.id === selectedCourseId) || null,
    [selectableCourses, selectedCourseId]
  );

  const memberMap = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  const courseEnrollments = useMemo(
    () =>
      enrollments.filter((e) => e.courseId === selectedCourseId && e.status !== 'dropped'),
    [enrollments, selectedCourseId]
  );

  const courseSessions = useMemo(
    () =>
      attendanceSessions
        .filter((s) => s.courseId === selectedCourseId)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [attendanceSessions, selectedCourseId]
  );

  const existingSessionForDate = useMemo(
    () => courseSessions.find((s) => s.date === selectedDate) || null,
    [courseSessions, selectedDate]
  );

  useEffect(() => {
    if (!selectedCourseId) {
      setDraftEntries({});
      setTopic('');
      setSessionNotes('');
      return;
    }

    const nextDraft: Record<string, { status: AttendanceStatus; note: string }> = {};
    const savedByEnrollment = new Map<string, AttendanceEntry>();
    const savedByStudent = new Map<string, AttendanceEntry>();

    if (existingSessionForDate) {
      setTopic(existingSessionForDate.topic || '');
      setSessionNotes(existingSessionForDate.notes || '');
      (existingSessionForDate.entries || []).forEach((entry) => {
        if (entry.enrollmentId) savedByEnrollment.set(entry.enrollmentId, entry);
        if (entry.studentId) savedByStudent.set(entry.studentId, entry);
      });
    } else {
      setTopic('');
      setSessionNotes('');
    }

    courseEnrollments.forEach((enr) => {
      const saved = savedByEnrollment.get(enr.id) || savedByStudent.get(enr.studentId);
      nextDraft[enr.id] = {
        status: saved?.status || 'present',
        note: saved?.note || '',
      };
    });

    setDraftEntries(nextDraft);
  }, [selectedCourseId, selectedDate, existingSessionForDate, courseEnrollments]);

  const setStudentStatus = (enrollmentId: string, status: AttendanceStatus) => {
    setDraftEntries((prev) => ({
      ...prev,
      [enrollmentId]: { status, note: prev[enrollmentId]?.note || '' },
    }));
  };

  const setStudentNote = (enrollmentId: string, note: string) => {
    setDraftEntries((prev) => ({
      ...prev,
      [enrollmentId]: { status: prev[enrollmentId]?.status || 'present', note },
    }));
  };

  const handleMarkAllPresent = () => {
    setDraftEntries((prev) => {
      const next: Record<string, { status: AttendanceStatus; note: string }> = {};
      courseEnrollments.forEach((enr) => {
        next[enr.id] = {
          status: 'present',
          note: prev[enr.id]?.note || '',
        };
      });
      return next;
    });
  };

  const handleSaveAttendance = async () => {
    if (!firestore || !selectedCourse) return;
    if (courseEnrollments.length === 0) {
      toast({
        variant: 'destructive',
        title: 'No Enrolled Students',
        description:
          mode === 'teacher'
            ? 'There are no enrolled students in this class yet.'
            : 'Enroll at least one student in this course before saving attendance.',
      });
      return;
    }

    setIsSaving(true);
    try {
      const sanitizedCourseId = selectedCourse.id.replace(/\//g, '_');
      const targetDocId =
        existingSessionForDate?.id || `${sanitizedCourseId}_${selectedDate}`;

      const entries: AttendanceEntry[] = courseEnrollments.map((enr) => {
        const studentName = enr.studentName || memberMap.get(enr.studentId)?.name || 'Student';
        const state = draftEntries[enr.id] || {
          status: 'present' as AttendanceStatus,
          note: '',
        };
        return {
          studentId: enr.studentId,
          studentName,
          enrollmentId: enr.id,
          status: state.status,
          note: state.note.trim(),
        };
      });

      const savedSessionPayload: Omit<AttendanceSession, 'id'> = {
        courseId: selectedCourse.id,
        courseTitle: selectedCourse.title,
        courseType: selectedCourse.type,
        date: selectedDate,
        recordedById: recordedBy?.id || selectedCourse.teacherId || '',
        recordedByName: recordedBy?.name || selectedCourse.teacherName || '',
        topic: topic.trim(),
        notes: sessionNotes.trim(),
        entries,
      };

      const otherSessions = courseSessions.filter(
        (s) => s.id !== targetDocId && s.date !== selectedDate
      );
      const mergedSessions: AttendanceSession[] = [
        ...otherSessions,
        { id: targetDocId, ...savedSessionPayload },
      ];

      const totalsByEnrollment = new Map<
        string,
        { attended: number; absent: number; late: number; excused: number }
      >();
      courseEnrollments.forEach((enr) => {
        totalsByEnrollment.set(enr.id, { attended: 0, absent: 0, late: 0, excused: 0 });
      });

      const enrollmentByStudent = new Map(courseEnrollments.map((e) => [e.studentId, e.id]));

      for (const session of mergedSessions) {
        for (const entry of session.entries || []) {
          const targetEnrId =
            (entry.enrollmentId && totalsByEnrollment.has(entry.enrollmentId)
              ? entry.enrollmentId
              : enrollmentByStudent.get(entry.studentId)) || '';
          const counters = totalsByEnrollment.get(targetEnrId);
          if (!counters) continue;

          if (entry.status === 'present') {
            counters.attended += 1;
          } else if (entry.status === 'late') {
            counters.attended += 1;
            counters.late += 1;
          } else if (entry.status === 'absent') {
            counters.absent += 1;
          } else if (entry.status === 'excused') {
            counters.excused += 1;
          }
        }
      }

      const batch = writeBatch(firestore);
      const sessionRef = doc(firestore, 'attendanceSessions', targetDocId);
      batch.set(
        sessionRef,
        {
          ...savedSessionPayload,
          updatedAt: serverTimestamp(),
          ...(existingSessionForDate ? {} : { createdAt: serverTimestamp() }),
        },
        { merge: true }
      );

      totalsByEnrollment.forEach((counts, enrollmentId) => {
        batch.update(doc(firestore, 'enrollments', enrollmentId), {
          sessionsAttended: counts.attended,
          sessionsAbsent: counts.absent,
          sessionsLate: counts.late,
          sessionsExcused: counts.excused,
        });
      });

      await batch.commit();
      toast({
        title: 'Attendance Saved',
        description: `Recorded attendance for ${entries.length} student(s) on ${selectedDate}.`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Save Failed',
        description: err.message,
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="p-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-5 space-y-1.5">
            <Label>Select Course / Coaching Plan</Label>
            <Select value={selectedCourseId} onValueChange={setSelectedCourseId}>
              <SelectTrigger className="bg-white">
                <SelectValue placeholder="Choose a course..." />
              </SelectTrigger>
              <SelectContent>
                {selectableCourses.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.title} ({c.type === 'coaching' ? '1-on-1' : 'Group'} · {c.level})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="md:col-span-3 space-y-1.5">
            <Label htmlFor="att-date">Session Date</Label>
            <Input
              id="att-date"
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="bg-white"
            />
          </div>

          <div className="md:col-span-4 space-y-1.5">
            <Label htmlFor="att-topic">Lesson Topic / Unit Covered</Label>
            <Input
              id="att-topic"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g., Unit 4: Past Perfect & Listening"
              className="bg-white"
            />
          </div>
        </CardContent>
      </Card>

      {isLoading ? (
        <div className="flex justify-center py-14">
          <Loader2 className="h-7 w-7 animate-spin text-primary" />
        </div>
      ) : !selectedCourse ? (
        <Card className="p-12 text-center space-y-3">
          <ClipboardCheck className="h-9 w-9 text-muted-foreground mx-auto" />
          <p className="font-semibold text-slate-800">No active courses available</p>
          <p className="text-sm text-muted-foreground">
            {mode === 'teacher'
              ? 'No classes or coaching plans are assigned to this teacher yet.'
              : 'Create a Group Class or 1-on-1 Coaching Plan first, then enroll students to record attendance.'}
          </p>
          {mode === 'admin' && (
            <Button size="sm" asChild>
              <Link href="/courses?action=new">Create Course</Link>
            </Button>
          )}
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-white border">
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span className="font-bold text-slate-900">{selectedCourse.title}</span>
              <Badge variant={selectedCourse.type === 'coaching' ? 'secondary' : 'outline'}>
                {selectedCourse.type === 'coaching' ? '1-on-1 Coaching' : 'Group Class'}
              </Badge>
              <Badge variant="outline">{selectedCourse.level}</Badge>
              <span className="text-xs text-muted-foreground inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5" />
                {selectedCourse.startDate} &rarr; {selectedCourse.endDate || 'Ongoing'}
              </span>
              <span className="text-xs text-muted-foreground inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" />
                {selectedCourse.totalSessions} sessions · {selectedCourse.sessionDurationMinutes}m
              </span>
            </div>

            {existingSessionForDate ? (
              <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 gap-1">
                <CheckCircle2 className="h-3.5 w-3.5" /> Saved for {selectedDate} (Editing)
              </Badge>
            ) : (
              <Badge variant="outline" className="text-slate-600">
                New Session Entry for {selectedDate}
              </Badge>
            )}
          </div>

          <Tabs defaultValue="register" className="w-full">
            <TabsList>
              <TabsTrigger value="register">Daily Roll Call ({courseEnrollments.length})</TabsTrigger>
              <TabsTrigger value="progress">Student Progress</TabsTrigger>
              <TabsTrigger value="history">Past Sessions ({courseSessions.length})</TabsTrigger>
            </TabsList>

            <TabsContent value="register" className="mt-4">
              <Card>
                <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-lg">Roll Call — {selectedDate}</CardTitle>
                    <CardDescription>
                      Present and Late both count toward days attended on each student&apos;s enrollment.
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleMarkAllPresent}
                      disabled={courseEnrollments.length === 0}
                    >
                      <CheckCheck className="mr-1.5 h-4 w-4" />
                      Mark All Present
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleSaveAttendance}
                      disabled={isSaving || courseEnrollments.length === 0}
                    >
                      {isSaving ? (
                        <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="mr-1.5 h-4 w-4" />
                      )}
                      Save Attendance
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {courseEnrollments.length === 0 ? (
                    <div className="text-center py-8 text-sm text-muted-foreground space-y-2">
                      <Users className="h-7 w-7 mx-auto text-muted-foreground" />
                      <p>No students currently enrolled in this course.</p>
                      {mode === 'admin' && (
                        <Button size="sm" asChild>
                          <Link href="/students">Enroll Students</Link>
                        </Button>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Student</TableHead>
                              <TableHead>Course Progress</TableHead>
                              <TableHead>Attendance Status</TableHead>
                              <TableHead>Note (Optional)</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {courseEnrollments.map((enr) => {
                              const studentName =
                                enr.studentName || memberMap.get(enr.studentId)?.name || 'Student';
                              const entry = draftEntries[enr.id] || {
                                status: 'present' as AttendanceStatus,
                                note: '',
                              };

                              return (
                                <TableRow key={enr.id}>
                                  <TableCell className="font-medium">{studentName}</TableCell>
                                  <TableCell className="text-xs font-mono text-slate-600">
                                    {enr.sessionsAttended || 0} / {enr.plannedSessions || 0} days
                                  </TableCell>
                                  <TableCell>
                                    <div className="flex flex-wrap gap-1.5">
                                      {STATUS_OPTIONS.map((opt) => {
                                        const isSelected = entry.status === opt.value;
                                        return (
                                          <Button
                                            key={opt.value}
                                            type="button"
                                            size="sm"
                                            variant={isSelected ? 'default' : 'outline'}
                                            className={`h-8 px-2.5 text-xs ${
                                              isSelected ? opt.activeClass : ''
                                            }`}
                                            onClick={() => setStudentStatus(enr.id, opt.value)}
                                          >
                                            {opt.label}
                                          </Button>
                                        );
                                      })}
                                    </div>
                                  </TableCell>
                                  <TableCell className="min-w-[180px]">
                                    <Input
                                      value={entry.note}
                                      onChange={(e) => setStudentNote(enr.id, e.target.value)}
                                      placeholder="Arrived 10m late, homework..."
                                      className="h-8 text-xs bg-white"
                                    />
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </div>

                      <div className="space-y-1.5 border-t pt-4">
                        <Label htmlFor="session-notes">General Class Notes</Label>
                        <Input
                          id="session-notes"
                          value={sessionNotes}
                          onChange={(e) => setSessionNotes(e.target.value)}
                          placeholder="Homework assigned, quiz dates, or class remarks..."
                          className="bg-white"
                        />
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="progress" className="mt-4">
              <Card>
                <CardHeader>
                  <CardTitle>Course Attendance Progress by Student</CardTitle>
                  <CardDescription>
                    Total days attended vs planned sessions for {selectedCourse.title}.
                  </CardDescription>
                </CardHeader>
                <CardContent className="overflow-x-auto">
                  {courseEnrollments.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-6">
                      No enrolled students yet.
                    </p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Student</TableHead>
                          <TableHead>Start &rarr; End</TableHead>
                          <TableHead>Days Attended</TableHead>
                          <TableHead>Absent</TableHead>
                          <TableHead>Late</TableHead>
                          <TableHead>Excused</TableHead>
                          <TableHead>Completion</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {courseEnrollments.map((enr) => {
                          const planned = enr.plannedSessions || 0;
                          const attended = enr.sessionsAttended || 0;
                          const pct =
                            planned > 0
                              ? Math.min(100, Math.round((attended / planned) * 100))
                              : 0;
                          return (
                            <TableRow key={enr.id}>
                              <TableCell className="font-medium">
                                {enr.studentName || memberMap.get(enr.studentId)?.name || 'Student'}
                              </TableCell>
                              <TableCell className="text-xs whitespace-nowrap">
                                {enr.startDate} &rarr; {enr.endDate || 'Ongoing'}
                              </TableCell>
                              <TableCell className="font-mono font-semibold text-emerald-700">
                                {attended} / {planned}
                              </TableCell>
                              <TableCell className="font-mono text-xs text-rose-600">
                                {enr.sessionsAbsent || 0}
                              </TableCell>
                              <TableCell className="font-mono text-xs text-amber-600">
                                {enr.sessionsLate || 0}
                              </TableCell>
                              <TableCell className="font-mono text-xs text-blue-600">
                                {enr.sessionsExcused || 0}
                              </TableCell>
                              <TableCell className="min-w-[140px]">
                                <div className="flex items-center gap-2">
                                  <Progress value={pct} className="h-2 flex-1" />
                                  <span className="text-xs font-mono w-9 text-right">{pct}%</span>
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
            </TabsContent>

            <TabsContent value="history" className="mt-4">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <History className="h-5 w-5 text-slate-600" />
                    Recorded Sessions ({courseSessions.length})
                  </CardTitle>
                  <CardDescription>
                    Click any recorded session date to review or edit its attendance roll call.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {courseSessions.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-8">
                      No sessions recorded for this course yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {courseSessions.map((sess) => {
                        const presentCount = (sess.entries || []).filter(
                          (e) => e.status === 'present' || e.status === 'late'
                        ).length;
                        const totalCount = (sess.entries || []).length;

                        return (
                          <div
                            key={sess.id}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg border bg-white hover:bg-slate-50 transition-colors"
                          >
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-semibold text-sm">{sess.date}</span>
                                {sess.topic && (
                                  <span className="text-xs text-slate-700 font-medium">
                                    · {sess.topic}
                                  </span>
                                )}
                              </div>
                              {sess.notes && (
                                <p className="text-xs text-muted-foreground mt-0.5">{sess.notes}</p>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              <Badge variant="outline" className="font-mono text-xs">
                                {presentCount} / {totalCount} attended
                              </Badge>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setSelectedDate(sess.date)}
                              >
                                Load Date
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}
