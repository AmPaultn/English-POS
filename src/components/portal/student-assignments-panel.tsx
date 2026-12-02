'use client';

import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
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
import { useFirestore } from '@/firebase';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import type {
  Assignment,
  AssignmentSubmission,
  Course,
  Enrollment,
  Member,
} from '@/lib/types';
import { useToast } from '@/hooks/use-toast';
import { format } from 'date-fns';
import {
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  ExternalLink,
  Loader2,
  MessageSquare,
  Search,
  Send,
} from 'lucide-react';

function isSafeHttpUrl(url?: string): boolean {
  if (!url) return false;
  return /^https?:\/\//i.test(url.trim());
}

export interface StudentAssignmentsPanelProps {
  student: Member;
  courses: Course[];
  enrollments: Enrollment[];
  assignments: Assignment[];
  submissions: AssignmentSubmission[];
  initialCourseFilter?: string;
  readOnlyPreview?: boolean;
}

export function StudentAssignmentsPanel({
  student,
  courses,
  enrollments,
  assignments,
  submissions,
  initialCourseFilter,
  readOnlyPreview = false,
}: StudentAssignmentsPanelProps) {
  const firestore = useFirestore();
  const { toast } = useToast();
  const todayStr = format(new Date(), 'yyyy-MM-dd');

  const enrolledCourseIds = useMemo(
    () => new Set(enrollments.map((e) => e.courseId)),
    [enrollments]
  );

  const enrolledCourses = useMemo(
    () => courses.filter((c) => enrolledCourseIds.has(c.id)),
    [courses, enrolledCourseIds]
  );

  const [courseFilter, setCourseFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'todo' | 'submitted' | 'reviewed'>(
    'all'
  );
  const [searchQuery, setSearchQuery] = useState('');

  // Submission dialog state
  const [activeAssignment, setActiveAssignment] = useState<Assignment | null>(null);
  const [responseText, setResponseText] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (initialCourseFilter && enrolledCourseIds.has(initialCourseFilter)) {
      setCourseFilter(initialCourseFilter);
    }
  }, [initialCourseFilter, enrolledCourseIds]);

  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);

  const submissionByAssignment = useMemo(() => {
    const map = new Map<string, AssignmentSubmission>();
    submissions
      .filter((s) => s.studentId === student.id)
      .forEach((s) => map.set(s.assignmentId, s));
    return map;
  }, [submissions, student.id]);

  const filteredAssignments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return assignments
      .filter((a) => a.status !== 'draft')
      .filter((a) => {
        if (courseFilter !== 'all' && a.courseId !== courseFilter) return false;
        const sub = submissionByAssignment.get(a.id);
        const derivedState =
          sub?.status === 'reviewed'
            ? 'reviewed'
            : sub?.status === 'submitted'
            ? 'submitted'
            : 'todo';
        if (statusFilter !== 'all' && derivedState !== statusFilter) return false;
        if (!q) return true;
        return (
          a.title.toLowerCase().includes(q) ||
          a.instructions.toLowerCase().includes(q) ||
          (a.courseTitle || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const dueA = a.dueDate || '9999-12-31';
        const dueB = b.dueDate || '9999-12-31';
        return dueA.localeCompare(dueB);
      });
  }, [assignments, courseFilter, statusFilter, searchQuery, submissionByAssignment]);

  const openSubmissionDialog = (assignment: Assignment) => {
    const existing = submissionByAssignment.get(assignment.id);
    setActiveAssignment(assignment);
    setResponseText(existing?.responseText || '');
    setAttachmentUrl(existing?.attachmentUrl || '');
  };

  const handleSubmitWork = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firestore || !activeAssignment || readOnlyPreview) return;

    const cleanResponse = responseText.trim();
    const cleanUrl = attachmentUrl.trim();

    if (!cleanResponse && !cleanUrl) {
      toast({
        variant: 'destructive',
        title: 'Response or Link Required',
        description: 'Enter your written response or paste a valid work link before submitting.',
      });
      return;
    }

    if (cleanUrl && !isSafeHttpUrl(cleanUrl)) {
      toast({
        variant: 'destructive',
        title: 'Invalid URL',
        description: 'Attachment link must start with https:// or http://',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const sanitizedAssignId = activeAssignment.id.replace(/\//g, '_');
      const sanitizedStudentId = student.id.replace(/\//g, '_');
      const docId = `${sanitizedAssignId}_${sanitizedStudentId}`;

      await setDoc(
        doc(firestore, 'assignmentSubmissions', docId),
        {
          assignmentId: activeAssignment.id,
          courseId: activeAssignment.courseId,
          studentId: student.id,
          studentName: student.name,
          responseText: cleanResponse,
          attachmentUrl: cleanUrl,
          status: 'submitted',
          submittedAt: serverTimestamp(),
        },
        { merge: true }
      );

      toast({
        title: 'Assignment Submitted',
        description: `Your work for "${activeAssignment.title}" was saved.`,
      });
      setActiveAssignment(null);
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Submission Failed',
        description: err.message || 'Could not submit your assignment.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const activeExistingSubmission = activeAssignment
    ? submissionByAssignment.get(activeAssignment.id)
    : undefined;
  const isDialogReadOnly =
    readOnlyPreview ||
    activeAssignment?.status !== 'published' ||
    activeExistingSubmission?.status === 'reviewed';

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search homework, reading..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-8 bg-white"
          />
        </div>

        <Select value={courseFilter} onValueChange={setCourseFilter}>
          <SelectTrigger className="w-[220px] bg-white">
            <SelectValue placeholder="All Enrolled Courses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Enrolled Courses ({enrolledCourses.length})</SelectItem>
            {enrolledCourses.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={statusFilter}
          onValueChange={(v) =>
            setStatusFilter(v as 'all' | 'todo' | 'submitted' | 'reviewed')
          }
        >
          <SelectTrigger className="w-[160px] bg-white">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Assignments</SelectItem>
            <SelectItem value="todo">To Do</SelectItem>
            <SelectItem value="submitted">Submitted</SelectItem>
            <SelectItem value="reviewed">Reviewed / Graded</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {filteredAssignments.length === 0 ? (
        <Card className="p-10 text-center space-y-2">
          <ClipboardList className="h-8 w-8 text-muted-foreground mx-auto" />
          <p className="font-semibold text-slate-800">No assignments found</p>
          <p className="text-sm text-muted-foreground">
            When your teacher posts homework or practice tasks for your classes, they will appear here.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredAssignments.map((assignment) => {
            const sub = submissionByAssignment.get(assignment.id);
            const course = courseMap.get(assignment.courseId);
            const isOverdue =
              assignment.status === 'published' &&
              !sub &&
              Boolean(assignment.dueDate) &&
              (assignment.dueDate || '') < todayStr;
            const canSubmit =
              assignment.status === 'published' && sub?.status !== 'reviewed';

            return (
              <Card key={assignment.id} className="flex flex-col justify-between">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {sub?.status === 'reviewed' ? (
                          <Badge className="bg-emerald-600 gap-1">
                            <CheckCircle2 className="h-3 w-3" />
                            Reviewed
                          </Badge>
                        ) : sub?.status === 'submitted' ? (
                          <Badge
                            variant="outline"
                            className="border-amber-300 bg-amber-50 text-amber-800 gap-1"
                          >
                            <Clock className="h-3 w-3" />
                            Submitted
                          </Badge>
                        ) : (
                          <Badge variant="secondary">To Do</Badge>
                        )}

                        {sub?.grade && (
                          <Badge variant="outline" className="font-mono font-bold text-emerald-700 border-emerald-300 bg-emerald-50">
                            Grade: {sub.grade}
                          </Badge>
                        )}

                        {assignment.status === 'closed' && (
                          <Badge variant="outline" className="text-slate-600">
                            Closed
                          </Badge>
                        )}

                        {isOverdue && (
                          <Badge
                            variant="outline"
                            className="border-rose-300 bg-rose-50 text-rose-700"
                          >
                            Overdue
                          </Badge>
                        )}
                      </div>
                      <CardTitle className="text-lg pt-1">{assignment.title}</CardTitle>
                      <CardDescription>
                        {assignment.courseTitle || course?.title || 'Course'}
                        {course?.type === 'coaching' ? ' · 1-on-1 Coaching' : ' · Group Class'}
                        {assignment.teacherName || course?.teacherName
                          ? ` · ${assignment.teacherName || course?.teacherName}`
                          : ''}
                      </CardDescription>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  <p className="text-sm text-slate-700 whitespace-pre-line">
                    {assignment.instructions}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground bg-slate-50 border rounded-lg p-2.5">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5" />
                      Due: <strong>{assignment.dueDate || 'No deadline'}</strong>
                    </span>
                    {isSafeHttpUrl(assignment.attachmentUrl) && (
                      <a
                        href={assignment.attachmentUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-primary font-medium hover:underline"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Study Material
                      </a>
                    )}
                  </div>

                  {sub && (sub.responseText || isSafeHttpUrl(sub.attachmentUrl)) && (
                    <div className="rounded-lg border bg-white p-3 text-xs space-y-1.5">
                      <div className="font-semibold text-slate-800">Your Submission:</div>
                      {sub.responseText && (
                        <p className="text-slate-600 line-clamp-3 whitespace-pre-line">
                          {sub.responseText}
                        </p>
                      )}
                      {isSafeHttpUrl(sub.attachmentUrl) && (
                        <a
                          href={sub.attachmentUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-primary font-medium hover:underline"
                        >
                          <ExternalLink className="h-3 w-3" />
                          Submitted Attachment
                        </a>
                      )}
                    </div>
                  )}

                  {sub?.status === 'reviewed' && (sub.grade || sub.feedback) && (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 text-xs space-y-1">
                      <div className="font-semibold text-emerald-950 flex items-center gap-1.5">
                        <MessageSquare className="h-3.5 w-3.5 text-emerald-700" />
                        Teacher Grade &amp; Feedback
                        {sub.grade ? (
                          <span className="ml-auto font-mono font-bold text-emerald-800">
                            {sub.grade}
                          </span>
                        ) : null}
                      </div>
                      {sub.feedback && (
                        <p className="text-emerald-900 whitespace-pre-line">{sub.feedback}</p>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 border-t pt-3">
                    {canSubmit ? (
                      <Button
                        size="sm"
                        disabled={readOnlyPreview}
                        title={
                          readOnlyPreview
                            ? 'Switch out of Admin Preview to submit student work'
                            : undefined
                        }
                        onClick={() => openSubmissionDialog(assignment)}
                      >
                        <Send className="mr-1.5 h-3.5 w-3.5" />
                        {sub ? 'Edit Submission' : 'Submit Work'}
                      </Button>
                    ) : sub ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openSubmissionDialog(assignment)}
                      >
                        View Submission
                      </Button>
                    ) : (
                      <span className="text-xs text-muted-foreground italic">
                        Submissions closed
                      </span>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Submit / View Dialog */}
      <Dialog
        open={!!activeAssignment}
        onOpenChange={(open) => !open && setActiveAssignment(null)}
      >
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{activeAssignment?.title}</DialogTitle>
            <DialogDescription>
              {activeAssignment?.courseTitle} ·{' '}
              {activeAssignment?.dueDate
                ? `Due ${activeAssignment.dueDate}`
                : 'No deadline'}
            </DialogDescription>
          </DialogHeader>

          {activeAssignment && (
            <div className="space-y-4">
              <div className="p-3 rounded-lg bg-slate-50 border text-sm text-slate-700 whitespace-pre-line space-y-2">
                <p>{activeAssignment.instructions}</p>
                {isSafeHttpUrl(activeAssignment.attachmentUrl) && (
                  <a
                    href={activeAssignment.attachmentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open Study Material
                  </a>
                )}
              </div>

              {isDialogReadOnly ? (
                <div className="space-y-3">
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Submitted Response</Label>
                    <div className="p-3 rounded-lg border bg-white text-sm whitespace-pre-line">
                      {activeExistingSubmission?.responseText || 'No written response provided.'}
                    </div>
                  </div>
                  {isSafeHttpUrl(activeExistingSubmission?.attachmentUrl) && (
                    <div>
                      <a
                        href={activeExistingSubmission?.attachmentUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                      >
                        <ExternalLink className="h-4 w-4" />
                        Open Submitted Attachment
                      </a>
                    </div>
                  )}
                  {activeExistingSubmission?.status === 'reviewed' && (
                    <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50/70 text-sm space-y-1">
                      <div className="font-semibold text-emerald-950">
                        Grade: {activeExistingSubmission.grade || 'Reviewed'}
                      </div>
                      {activeExistingSubmission.feedback && (
                        <p className="text-emerald-900 whitespace-pre-line text-xs">
                          {activeExistingSubmission.feedback}
                        </p>
                      )}
                    </div>
                  )}
                  <DialogFooter>
                    <Button type="button" onClick={() => setActiveAssignment(null)}>
                      Close
                    </Button>
                  </DialogFooter>
                </div>
              ) : (
                <form onSubmit={handleSubmitWork} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="student-response">Written Response / Answer</Label>
                    <Textarea
                      id="student-response"
                      rows={5}
                      value={responseText}
                      onChange={(e) => setResponseText(e.target.value)}
                      placeholder="Write your essay, answers, or notes for your teacher..."
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="student-link">
                      Attachment Link (Google Doc, PDF, Audio, etc.)
                    </Label>
                    <Input
                      id="student-link"
                      type="url"
                      value={attachmentUrl}
                      onChange={(e) => setAttachmentUrl(e.target.value)}
                      placeholder="https://drive.google.com/..."
                    />
                  </div>

                  <DialogFooter>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setActiveAssignment(null)}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" disabled={isSubmitting}>
                      {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      <Send className="mr-1.5 h-4 w-4" />
                      {activeExistingSubmission ? 'Update Submission' : 'Submit Assignment'}
                    </Button>
                  </DialogFooter>
                </form>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
