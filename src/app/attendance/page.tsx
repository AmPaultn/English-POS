'use client';

import { Suspense, useMemo } from 'react';
import PageHeader from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { AttendanceRegister } from '@/components/attendance/attendance-register';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { collection } from 'firebase/firestore';
import type { AttendanceSession, Course, Enrollment, Member } from '@/lib/types';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';

function AttendancePageContent() {
  const firestore = useFirestore();
  const { user } = useUser();
  const searchParams = useSearchParams();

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

  const { data: courses, isLoading: loadingCourses } = useCollection<Course>(coursesQuery);
  const { data: enrollments, isLoading: loadingEnrollments } =
    useCollection<Enrollment>(enrollmentsQuery);
  const { data: members } = useCollection<Member>(membersQuery);
  const { data: attendanceSessions } = useCollection<AttendanceSession>(sessionsQuery);

  const selectableCourses = useMemo(
    () => (courses || []).filter((c) => c.status !== 'cancelled'),
    [courses]
  );

  const isLoading = loadingCourses || loadingEnrollments;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <PageHeader title="Student Attendance Register" />
          <p className="text-sm text-muted-foreground mt-1">
            Mark daily attendance for Group Classes and 1-on-1 Coaching Plans; session totals update automatically per course.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" asChild>
            <Link href="/courses">Manage Courses</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/students">Manage Students</Link>
          </Button>
        </div>
      </div>

      <AttendanceRegister
        mode="admin"
        courses={selectableCourses}
        enrollments={enrollments || []}
        members={members || []}
        attendanceSessions={attendanceSessions || []}
        initialCourseId={searchParams.get('courseId') || undefined}
        recordedBy={
          user ? { id: user.uid, name: user.displayName || user.email || 'Admin' } : undefined
        }
        isLoading={isLoading}
      />
    </div>
  );
}

export default function AttendancePage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      }
    >
      <AttendancePageContent />
    </Suspense>
  );
}
