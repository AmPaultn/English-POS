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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useFirestore, useUser } from '@/firebase';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import type {
  Assignment,
  AssignmentSubmission,
  Course,
  Enrollment,
  Member,
  Staff,
} from '@/lib/types';
import { useToast } from '@/hooks/use-toast';
import { format } from 'date-fns';
import {
  Calendar,
  CheckCircle2,
  ClipboardList,
  Edit,
  ExternalLink,
  FileText,
  Loader2,
  Plus,
  Search,
  Send,
  Trash2,
} from 'lucide-react';

function isSafeHttpUrl(url?: string): boolean {
  if (!url) return false;
  return /^https?:\/\//i.test(url.trim());
}

export interface AssignmentsPanelProps {
  courses: Course[];
  enrollments: Enrollment[];
  members: Member[];
  assignments: Assignment[];
  submissions: AssignmentSubmission[];
  activeTeacher?: Staff | null;
  initialCourseFilter?: string;
  openCreateTrigger?: number;
}

export function AssignmentsPanel({
  courses,
  enrollments,
  members,
  assignments,
  submissions,
  activeTeacher,
  initialCourseFilter,
  openCreateTrigger,
}: AssignmentsPanelProps) {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  const todayStr = format(new Date(), 'yyyy-MM-dd');

  const [courseFilter, setCourseFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | Assignment['status']>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Create / Edit Assignment Dialog State
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingAssignment, setEditingAssignment] = useState<Assignment | null>(null);
  const [formCourseId, setFormCourseId] = useState('');
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [status, setStatus] = useState<Assignment['status']>('published');
  const [isSaving, setIsSaving] = useState(false);

  // Submissions & Grading Dialog State
  const [reviewingAssignment, setReviewingAssignment] = useState<Assignment | null>(null);
  const [gradingRow, setGradingRow] = useState<{
    studentId: string;
    studentName: string;
    submission: AssignmentSubmission | null;
  } | null>(null);
  const [gradeValue, setGradeValue] = useState('');
  const [feedbackValue, setFeedbackValue] = useState('');
  const [isSavingGrade, setIsSavingGrade] = useState(false);

  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);
  const memberMap = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  useEffect(() => {
    if (initialCourseFilter && courses.some((c) => c.id === initialCourseFilter)) {
      setCourseFilter(initialCourseFilter);
    }
  }, [initialCourseFilter, courses]);

  useEffect(() => {
    if (openCreateTrigger && openCreateTrigger > 0) {
      const targetCourseId =
        initialCourseFilter && courses.some((c) => c.id === initialCourseFilter)
          ? initialCourseFilter
          : courses[0]?.id || '';
      openCreateDialog(targetCourseId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openCreateTrigger]);

  const openCreateDialog = (presetCourseId?: string) => {
    const defaultCourseId =
      presetCourseId && courses.some((c) => c.id === presetCourseId)
        ? presetCourseId
        : courseFilter !== 'all' && courses.some((c) => c.id === courseFilter)
        ? courseFilter
        : courses[0]?.id || '';

    setEditingAssignment(null);
    setFormCourseId(defaultCourseId);
    setTitle('');
    setInstructions('');
    setDueDate('');
    setAttachmentUrl('');
    setStatus('published');
    setIsFormOpen(true);
  };

  const openEditDialog = (assignment: Assignment) => {
    setEditingAssignment(assignment);
    setFormCourseId(assignment.courseId);
    setTitle(assignment.title);
    setInstructions(assignment.instructions);
    setDueDate(assignment.dueDate || '');
    setAttachmentUrl(assignment.attachmentUrl || '');
    setStatus(assignment.status);
    setIsFormOpen(true);
  };

  const handleSaveAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firestore) return;
    if (!formCourseId) {
      toast({
        variant: 'destructive',
        title: 'Course Required',
        description: 'Select the class or coaching plan for this assignment.',
      });
      return;
    }
    if (!title.trim() || !instructions.trim()) {
      toast({
        variant: 'destructive',
        title: 'Missing Details',
        description: 'Enter both an assignment title and instructions.',
      });
      return;
    }

    const trimmedUrl = attachmentUrl.trim();
    if (trimmedUrl && !isSafeHttpUrl(trimmedUrl)) {
      toast({
        variant: 'destructive',
        title: 'Invalid Link',
        description: 'Attachment URL must start with https:// or http://',
      });
      return;
    }

    setIsSaving(true);
    try {
      const selectedCourse = courseMap.get(formCourseId);
      const teacherId =
        activeTeacher?.id || selectedCourse?.teacherId || user?.uid || '';
      const teacherName =
        activeTeacher?.name ||
        selectedCourse?.teacherName ||
        user?.displayName ||
        user?.email ||
        'Instructor';

      const payload: Omit<Assignment, 'id'> = {
        courseId: formCourseId,
        courseTitle: selectedCourse?.title || editingAssignment?.courseTitle || 'Course',
        teacherId,
        teacherName,
        title: title.trim(),
        instructions: instructions.trim(),
        dueDate: dueDate || '',
        attachmentUrl: trimmedUrl,
        status,
      };

      if (editingAssignment) {
        await updateDoc(doc(firestore, 'assignments', editingAssignment.id), {
          ...payload,
          updatedAt: serverTimestamp(),
        });
        toast({ title: 'Assignment Updated', description: `${payload.title} saved.` });
      } else {
        await addDoc(collection(firestore, 'assignments'), {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        toast({
          title: status === 'published' ? 'Assignment Posted' : 'Assignment Saved',
          description: `${payload.title} added to ${payload.courseTitle}.`,
        });
      }

      setIsFormOpen(false);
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

  const handleToggleStatus = async (
    assignment: Assignment,
    nextStatus: Assignment['status']
  ) => {
    if (!firestore) return;
    try {
      await updateDoc(doc(firestore, 'assignments', assignment.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      toast({
        title: 'Assignment Status Updated',
        description: `"${assignment.title}" is now ${nextStatus}.`,
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Update Failed', description: err.message });
    }
  };

  const handleDeleteAssignment = async (assignment: Assignment) => {
    if (!firestore) return;
    if (!confirm(`Delete assignment "${assignment.title}"?`)) return;
    try {
      await deleteDoc(doc(firestore, 'assignments', assignment.id));
      toast({ title: 'Assignment Deleted', description: `${assignment.title} removed.` });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Delete Failed', description: err.message });
    }
  };

  const enrolledCountByCourse = useMemo(() => {
    const map = new Map<string, number>();
    enrollments.forEach((e) => {
      if (e.status === 'dropped') return;
      map.set(e.courseId, (map.get(e.courseId) || 0) + 1);
    });
    return map;
  }, [enrollments]);

  const submissionsByAssignment = useMemo(() => {
    const map = new Map<string, AssignmentSubmission[]>();
    submissions.forEach((sub) => {
      const list = map.get(sub.assignmentId) || [];
      list.push(sub);
      map.set(sub.assignmentId, list);
    });
    return map;
  }, [submissions]);

  const filteredAssignments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return assignments
      .filter((a) => {
        if (courseFilter !== 'all' && a.courseId !== courseFilter) return false;
        if (statusFilter !== 'all' && a.status !== statusFilter) return false;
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
        return dueB.localeCompare(dueA);
      });
  }, [assignments, courseFilter, statusFilter, searchQuery]);

  const reviewRows = useMemo(() => {
    if (!reviewingAssignment) return [];

    const subs = submissionsByAssignment.get(reviewingAssignment.id) || [];
    const subByStudent = new Map(subs.map((s) => [s.studentId, s]));
    const rows: {
      studentId: string;
      studentName: string;
      email: string;
      submission: AssignmentSubmission | null;
    }[] = [];

    const seenStudents = new Set<string>();

    enrollments
      .filter((e) => e.courseId === reviewingAssignment.courseId && e.status !== 'dropped')
      .forEach((enr) => {
        seenStudents.add(enr.studentId);
        const member = memberMap.get(enr.studentId);
        rows.push({
          studentId: enr.studentId,
          studentName: enr.studentName || member?.name || 'Student',
          email: enr.studentEmail || member?.email || '',
          submission: subByStudent.get(enr.studentId) || null,
        });
      });

    // Include any historical submissions whose student may no longer be active
    subs.forEach((sub) => {
      if (seenStudents.has(sub.studentId)) return;
      const member = memberMap.get(sub.studentId);
      rows.push({
        studentId: sub.studentId,
        studentName: sub.studentName || member?.name || 'Student',
        email: member?.email || '',
        submission: sub,
      });
    });

    return rows.sort((a, b) => a.studentName.localeCompare(b.studentName));
  }, [reviewingAssignment, submissionsByAssignment, enrollments, memberMap]);

  const openGradeEditor = (row: {
    studentId: string;
    studentName: string;
    submission: AssignmentSubmission | null;
  }) => {
    setGradingRow(row);
    setGradeValue(row.submission?.grade || '');
    setFeedbackValue(row.submission?.feedback || '');
  };

  const handleSaveGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firestore || !reviewingAssignment || !gradingRow) return;

    setIsSavingGrade(true);
    try {
      const sanitizedAssignId = reviewingAssignment.id.replace(/\//g, '_');
      const sanitizedStudentId = gradingRow.studentId.replace(/\//g, '_');
      const docId = gradingRow.submission?.id || `${sanitizedAssignId}_${sanitizedStudentId}`;
      const existing = gradingRow.submission;

      await setDoc(
        doc(firestore, 'assignmentSubmissions', docId),
        {
          assignmentId: reviewingAssignment.id,
          courseId: reviewingAssignment.courseId,
          studentId: gradingRow.studentId,
          studentName: gradingRow.studentName,
          status: 'reviewed',
          grade: gradeValue.trim(),
          feedback: feedbackValue.trim(),
          reviewedAt: serverTimestamp(),
          ...(existing
            ? {}
            : {
                responseText: '',
                attachmentUrl: '',
                submittedAt: serverTimestamp(),
              }),
        },
        { merge: true }
      );

      toast({
        title: 'Grade & Feedback Saved',
        description: `Recorded feedback for ${gradingRow.studentName}.`,
      });
      setGradingRow(null);
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Save Failed',
        description: err.message,
      });
    } finally {
      setIsSavingGrade(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search assignments..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8 bg-white"
            />
          </div>

          <Select value={courseFilter} onValueChange={setCourseFilter}>
            <SelectTrigger className="w-[220px] bg-white">
              <SelectValue placeholder="Filter by Course" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Assigned Courses ({courses.length})</SelectItem>
              {courses.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={statusFilter}
            onValueChange={(v) => setStatusFilter(v as 'all' | Assignment['status'])}
          >
            <SelectTrigger className="w-[150px] bg-white">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="published">Published</SelectItem>
              <SelectItem value="draft">Draft</SelectItem>
              <SelectItem value="closed">Closed</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <Button
          onClick={() => openCreateDialog()}
          disabled={courses.length === 0}
          className="shrink-0"
        >
          <Plus className="mr-1.5 h-4 w-4" />
          Post Assignment
        </Button>
      </div>

      {courses.length === 0 ? (
        <Card className="p-10 text-center space-y-2">
          <ClipboardList className="h-8 w-8 text-muted-foreground mx-auto" />
          <p className="font-semibold text-slate-800">No assigned courses yet</p>
          <p className="text-sm text-muted-foreground">
            Once you are assigned to a group class or 1-on-1 coaching plan, you can post assignments here.
          </p>
        </Card>
      ) : filteredAssignments.length === 0 ? (
        <Card className="p-10 text-center space-y-3">
          <FileText className="h-8 w-8 text-muted-foreground mx-auto" />
          <p className="font-semibold text-slate-800">No assignments posted yet</p>
          <p className="text-sm text-muted-foreground">
            Create homework, reading tasks, or speaking prompts for your students.
          </p>
          <Button size="sm" onClick={() => openCreateDialog()}>
            <Plus className="mr-1.5 h-4 w-4" />
            Post First Assignment
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredAssignments.map((assignment) => {
            const subs = submissionsByAssignment.get(assignment.id) || [];
            const reviewedCount = subs.filter((s) => s.status === 'reviewed').length;
            const submittedCount = subs.length;
            const totalEnrolled = enrolledCountByCourse.get(assignment.courseId) || 0;
            const course = courseMap.get(assignment.courseId);
            const isOverdue =
              assignment.status === 'published' &&
              Boolean(assignment.dueDate) &&
              (assignment.dueDate || '') < todayStr;

            return (
              <Card key={assignment.id} className="flex flex-col justify-between">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Badge
                          variant={assignment.status === 'published' ? 'default' : 'outline'}
                          className={
                            assignment.status === 'published'
                              ? 'bg-emerald-600'
                              : assignment.status === 'draft'
                              ? 'text-amber-700 border-amber-300 bg-amber-50'
                              : 'text-slate-600'
                          }
                        >
                          {assignment.status}
                        </Badge>
                        <Badge variant="outline">
                          {course?.type === 'coaching' ? '1-on-1' : 'Group'}
                        </Badge>
                        {isOverdue && (
                          <Badge
                            variant="outline"
                            className="text-rose-700 border-rose-300 bg-rose-50"
                          >
                            Past Due
                          </Badge>
                        )}
                      </div>
                      <CardTitle className="text-lg pt-1">{assignment.title}</CardTitle>
                      <CardDescription>
                        {assignment.courseTitle || course?.title || 'Course'}
                      </CardDescription>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  <p className="text-sm text-slate-700 line-clamp-3 whitespace-pre-line">
                    {assignment.instructions}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground bg-slate-50 border rounded-lg p-2.5">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5" />
                      Due: <strong>{assignment.dueDate || 'No deadline'}</strong>
                    </span>
                    <span className="font-mono">
                      {submittedCount} submitted · {reviewedCount} reviewed / {totalEnrolled}{' '}
                      students
                    </span>
                  </div>

                  {isSafeHttpUrl(assignment.attachmentUrl) && (
                    <a
                      href={assignment.attachmentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Attached Study Material
                    </a>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        size="sm"
                        variant="default"
                        onClick={() => {
                          setReviewingAssignment(assignment);
                          setGradingRow(null);
                        }}
                      >
                        <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                        Submissions &amp; Grading
                      </Button>
                      {assignment.status === 'draft' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleToggleStatus(assignment, 'published')}
                        >
                          <Send className="mr-1.5 h-3.5 w-3.5" />
                          Publish
                        </Button>
                      )}
                      {assignment.status === 'published' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleToggleStatus(assignment, 'closed')}
                        >
                          Close
                        </Button>
                      )}
                      {assignment.status === 'closed' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleToggleStatus(assignment, 'published')}
                        >
                          Reopen
                        </Button>
                      )}
                    </div>

                    <div className="flex gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        onClick={() => openEditDialog(assignment)}
                        aria-label="Edit assignment"
                      >
                        <Edit className="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-rose-600 hover:text-rose-700"
                        onClick={() => handleDeleteAssignment(assignment)}
                        aria-label="Delete assignment"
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

      {/* Create / Edit Assignment Dialog */}
      <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingAssignment ? 'Edit Assignment' : 'Post New Assignment'}
            </DialogTitle>
            <DialogDescription>
              Assign homework, worksheets, or speaking tasks to a Group Class or 1-on-1 Coaching Plan.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveAssignment} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Target Course / Coaching Plan *</Label>
              <Select value={formCourseId} onValueChange={setFormCourseId}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose a course..." />
                </SelectTrigger>
                <SelectContent>
                  {courses.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.title} ({c.type === 'coaching' ? '1-on-1' : 'Group'} · {c.level})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="assign-title">Assignment Title *</Label>
              <Input
                id="assign-title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Unit 4 Writing Task — Opinion Essay"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="assign-instructions">Instructions *</Label>
              <Textarea
                id="assign-instructions"
                required
                rows={4}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="Write a 200-word response, record your audio summary, or review textbook pages 42–45..."
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="assign-due">Due Date (Optional)</Label>
                <Input
                  id="assign-due"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label>Status</Label>
                <Select
                  value={status}
                  onValueChange={(v) => setStatus(v as Assignment['status'])}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="published">Published (Visible to Students)</SelectItem>
                    <SelectItem value="draft">Draft (Save for Later)</SelectItem>
                    <SelectItem value="closed">Closed</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="assign-link">Attachment / Material Link (Optional)</Label>
              <Input
                id="assign-link"
                type="url"
                value={attachmentUrl}
                onChange={(e) => setAttachmentUrl(e.target.value)}
                placeholder="https://drive.google.com/..."
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsFormOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSaving}>
                {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {editingAssignment ? 'Save Changes' : 'Save Assignment'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Submissions & Grading Dialog */}
      <Dialog
        open={!!reviewingAssignment}
        onOpenChange={(open) => {
          if (!open) {
            setReviewingAssignment(null);
            setGradingRow(null);
          }
        }}
      >
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{reviewingAssignment?.title} — Submissions &amp; Grading</DialogTitle>
            <DialogDescription>
              {reviewingAssignment?.courseTitle} ·{' '}
              {reviewingAssignment?.dueDate
                ? `Due ${reviewingAssignment.dueDate}`
                : 'No deadline set'}
            </DialogDescription>
          </DialogHeader>

          {gradingRow && (
            <form
              onSubmit={handleSaveGrade}
              className="p-4 rounded-xl border bg-indigo-50/50 border-indigo-200 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h4 className="font-semibold text-sm text-indigo-950">
                  Grading: {gradingRow.studentName}
                </h4>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setGradingRow(null)}
                >
                  Close Editor
                </Button>
              </div>

              {gradingRow.submission?.responseText && (
                <div className="p-2.5 rounded-lg bg-white border text-xs text-slate-700 whitespace-pre-line">
                  <strong className="block mb-1 text-slate-900">Student Response:</strong>
                  {gradingRow.submission.responseText}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="grade-input">Grade / Score</Label>
                  <Input
                    id="grade-input"
                    value={gradeValue}
                    onChange={(e) => setGradeValue(e.target.value)}
                    placeholder="e.g., 92%, A, Pass"
                    className="bg-white"
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="feedback-input">Teacher Feedback</Label>
                  <Textarea
                    id="feedback-input"
                    rows={2}
                    value={feedbackValue}
                    onChange={(e) => setFeedbackValue(e.target.value)}
                    placeholder="Clear thesis statement; review irregular past participles..."
                    className="bg-white"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setGradingRow(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={isSavingGrade}>
                  {isSavingGrade && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Save Grade &amp; Mark Reviewed
                </Button>
              </div>
            </form>
          )}

          {reviewRows.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">
              No enrolled students found for this course yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Student</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Response / Attachment</TableHead>
                    <TableHead>Grade &amp; Feedback</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {reviewRows.map((row) => {
                    const sub = row.submission;
                    return (
                      <TableRow key={row.studentId}>
                        <TableCell>
                          <div className="font-medium">{row.studentName}</div>
                          {row.email && (
                            <div className="text-xs text-muted-foreground">{row.email}</div>
                          )}
                        </TableCell>
                        <TableCell>
                          {sub?.status === 'reviewed' ? (
                            <Badge className="bg-emerald-600">Reviewed</Badge>
                          ) : sub?.status === 'submitted' ? (
                            <Badge
                              variant="outline"
                              className="border-amber-300 bg-amber-50 text-amber-800"
                            >
                              Submitted
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-slate-500">
                              Not Submitted
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="max-w-[240px]">
                          {sub?.responseText ? (
                            <p className="text-xs text-slate-700 line-clamp-2">{sub.responseText}</p>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                          {isSafeHttpUrl(sub?.attachmentUrl) && (
                            <a
                              href={sub?.attachmentUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-primary hover:underline mt-1"
                            >
                              <ExternalLink className="h-3 w-3" /> Attachment
                            </a>
                          )}
                        </TableCell>
                        <TableCell className="max-w-[220px]">
                          {sub?.grade ? (
                            <Badge variant="secondary" className="font-mono mb-1">
                              {sub.grade}
                            </Badge>
                          ) : null}
                          {sub?.feedback ? (
                            <p className="text-xs text-muted-foreground line-clamp-2">
                              {sub.feedback}
                            </p>
                          ) : !sub?.grade ? (
                            <span className="text-xs text-muted-foreground">—</span>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openGradeEditor(row)}
                          >
                            {sub?.status === 'reviewed' ? 'Edit Grade' : 'Grade / Feedback'}
                          </Button>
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
