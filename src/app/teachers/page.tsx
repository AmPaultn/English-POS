'use client';

import { useMemo, useState } from 'react';
import PageHeader from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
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
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { addDoc, collection, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import type { Course, Enrollment, Staff } from '@/lib/types';
import { useBusinessSettings } from '@/lib/use-business-settings';
import { formatMoney } from '@/lib/app-config';
import { useToast } from '@/hooks/use-toast';
import Link from 'next/link';
import {
  CheckCircle2,
  Copy,
  Edit,
  ExternalLink,
  GraduationCap,
  Loader2,
  Mail,
  Phone,
  Plus,
  Search,
  Users,
} from 'lucide-react';

export default function TeachersPage() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();
  const { config: businessConfig } = useBusinessSettings();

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

  const { data: staff, isLoading } = useCollection<Staff>(staffQuery);
  const { data: courses } = useCollection<Course>(coursesQuery);
  const { data: enrollments } = useCollection<Enrollment>(enrollmentsQuery);

  const [searchQuery, setSearchQuery] = useState('');
  const [showInactive, setShowInactive] = useState(false);

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingTeacher, setEditingTeacher] = useState<Staff | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Form fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [rateType, setRateType] = useState<'hourly' | 'per_session' | 'monthly'>('per_session');
  const [hourlyRate, setHourlyRate] = useState(25);
  const [pinCode, setPinCode] = useState('1234');
  const [selectedLevels, setSelectedLevels] = useState<string[]>([]);
  const [specialtiesText, setSpecialtiesText] = useState('');
  const [bio, setBio] = useState('');
  const [isActive, setIsActive] = useState(true);

  const teachers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (staff || []).filter((s) => {
      if (s.role !== 'teacher') return false;
      if (!showInactive && s.isActive === false) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.email || '').toLowerCase().includes(q) ||
        (s.specialties || []).some((sp) => sp.toLowerCase().includes(q))
      );
    });
  }, [staff, showInactive, searchQuery]);

  const nonTeacherStaff = useMemo(
    () => (staff || []).filter((s) => s.role !== 'teacher' && s.isActive !== false),
    [staff]
  );

  const teacherWorkload = useMemo(() => {
    const map = new Map<
      string,
      { groupCount: number; coachingCount: number; studentCount: number }
    >();
    const activeCourses = (courses || []).filter(
      (c) => c.status === 'active' || c.status === 'draft'
    );

    const studentsByCourse = new Map<string, Set<string>>();
    (enrollments || []).forEach((e) => {
      if (e.status !== 'active') return;
      const set = studentsByCourse.get(e.courseId) || new Set<string>();
      set.add(e.studentId);
      studentsByCourse.set(e.courseId, set);
    });

    activeCourses.forEach((c) => {
      if (!c.teacherId) return;
      const cur = map.get(c.teacherId) || { groupCount: 0, coachingCount: 0, studentCount: 0 };
      if (c.type === 'coaching') cur.coachingCount += 1;
      else cur.groupCount += 1;
      cur.studentCount += studentsByCourse.get(c.id)?.size || 0;
      map.set(c.teacherId, cur);
    });

    return map;
  }, [courses, enrollments]);

  const openAddTeacher = () => {
    setEditingTeacher(null);
    setName('');
    setEmail('');
    setPhone('');
    setRateType('per_session');
    setHourlyRate(25);
    setPinCode('1234');
    setSelectedLevels([]);
    setSpecialtiesText('');
    setBio('');
    setIsActive(true);
    setIsDialogOpen(true);
  };

  const openEditTeacher = (teacher: Staff) => {
    setEditingTeacher(teacher);
    setName(teacher.name);
    setEmail(teacher.email || '');
    setPhone(teacher.phone || '');
    setRateType(teacher.rateType || 'per_session');
    setHourlyRate(teacher.hourlyRate || 0);
    setPinCode(teacher.pinCode || '1234');
    setSelectedLevels(teacher.levels || []);
    setSpecialtiesText((teacher.specialties || []).join(', '));
    setBio(teacher.bio || '');
    setIsActive(teacher.isActive !== false);
    setIsDialogOpen(true);
  };

  const toggleLevel = (lvl: string) => {
    setSelectedLevels((prev) =>
      prev.includes(lvl) ? prev.filter((item) => item !== lvl) : [...prev, lvl]
    );
  };

  const handleSaveTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firestore) return;
    if (!name.trim()) {
      toast({ variant: 'destructive', title: 'Teacher name is required' });
      return;
    }

    setIsSaving(true);
    try {
      const specialties = specialtiesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const payload = {
        name: name.trim(),
        role: 'teacher' as const,
        email: email.trim().toLowerCase(),
        phone: phone.trim(),
        rateType,
        hourlyRate: Math.max(0, Number(hourlyRate) || 0),
        pinCode: pinCode.trim() || '1234',
        levels: selectedLevels,
        specialties,
        bio: bio.trim(),
        isActive,
      };

      if (editingTeacher) {
        await updateDoc(doc(firestore, 'staff', editingTeacher.id), payload);
        toast({ title: 'Teacher Updated', description: `${payload.name} saved.` });
      } else {
        await addDoc(collection(firestore, 'staff'), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        toast({ title: 'Teacher Added', description: `${payload.name} joined the faculty.` });
      }
      setIsDialogOpen(false);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error Saving Teacher', description: err.message });
    } finally {
      setIsSaving(false);
    }
  };

  const handlePromoteStaff = async (member: Staff) => {
    if (!firestore) return;
    try {
      await updateDoc(doc(firestore, 'staff', member.id), { role: 'teacher' });
      toast({
        title: 'Updated to Teacher Role',
        description: `${member.name} can now be assigned to classes and coaching plans.`,
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Update Failed', description: err.message });
    }
  };

  const handleCopyInviteLink = async (teacher: Staff) => {
    try {
      const inviteUrl = `${window.location.origin}/signup?role=teacher`;
      await navigator.clipboard.writeText(inviteUrl);
      toast({
        title: 'Teacher Invite Link Copied',
        description: `Share this link with ${teacher.name} to sign up using ${teacher.email}.`,
      });
    } catch {
      toast({
        variant: 'destructive',
        title: 'Copy Failed',
        description: 'Could not copy invite link to clipboard.',
      });
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <PageHeader title="Teachers & Instructors" />
          <p className="text-sm text-muted-foreground mt-1">
            Manage English teachers, proficiency specialties, pay rates, and Teacher Dashboard login access.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link href="/teacher">
              <ExternalLink className="mr-2 h-4 w-4" />
              Teacher Dashboard
            </Link>
          </Button>
          <Button onClick={openAddTeacher}>
            <Plus className="mr-2 h-4 w-4" />
            Add Teacher
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by name, email, specialty..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-8 bg-white"
          />
        </div>
        <div className="flex items-center gap-2">
          <Label htmlFor="show-inactive-teachers" className="text-sm">
            Show Inactive
          </Label>
          <Switch
            id="show-inactive-teachers"
            checked={showInactive}
            onCheckedChange={setShowInactive}
          />
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-14">
          <Loader2 className="h-7 w-7 animate-spin text-primary" />
        </div>
      ) : teachers.length === 0 ? (
        <Card className="p-12 text-center space-y-3">
          <GraduationCap className="h-9 w-9 text-muted-foreground mx-auto" />
          <p className="font-semibold text-slate-800">No teachers configured yet</p>
          <p className="text-sm text-muted-foreground">
            Add teachers to assign them to group classes and 1-on-1 coaching plans.
          </p>
          <Button size="sm" onClick={openAddTeacher}>
            <Plus className="mr-1.5 h-4 w-4" /> Add First Teacher
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {teachers.map((teacher) => {
            const load = teacherWorkload.get(teacher.id) || {
              groupCount: 0,
              coachingCount: 0,
              studentCount: 0,
            };

            return (
              <Card key={teacher.id} className="flex flex-col justify-between">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-lg">{teacher.name}</CardTitle>
                      <CardDescription className="mt-1 space-y-0.5">
                        {teacher.email && (
                          <span className="flex items-center gap-1.5 text-xs">
                            <Mail className="h-3 w-3" /> {teacher.email}
                          </span>
                        )}
                        {teacher.phone && (
                          <span className="flex items-center gap-1.5 text-xs">
                            <Phone className="h-3 w-3" /> {teacher.phone}
                          </span>
                        )}
                      </CardDescription>
                    </div>
                    <Badge
                      variant={teacher.isActive === false ? 'outline' : 'default'}
                      className={
                        teacher.isActive === false
                          ? 'text-slate-500'
                          : 'bg-emerald-600'
                      }
                    >
                      {teacher.isActive === false ? 'Inactive' : 'Active'}
                    </Badge>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 border rounded-lg p-2.5">
                    <div>
                      <p className="text-xs text-muted-foreground">Group</p>
                      <p className="font-bold text-base">{load.groupCount}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Coaching</p>
                      <p className="font-bold text-base">{load.coachingCount}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Students</p>
                      <p className="font-bold text-base">{load.studentCount}</p>
                    </div>
                  </div>

                  {((teacher.levels && teacher.levels.length > 0) ||
                    (teacher.specialties && teacher.specialties.length > 0)) && (
                    <div className="flex flex-wrap gap-1.5">
                      {(teacher.levels || []).map((lvl) => (
                        <Badge key={lvl} variant="secondary" className="text-[11px]">
                          {lvl}
                        </Badge>
                      ))}
                      {(teacher.specialties || []).map((sp) => (
                        <Badge key={sp} variant="outline" className="text-[11px]">
                          {sp}
                        </Badge>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center justify-between text-xs border-t pt-3">
                    <span className="text-muted-foreground">Portal Login:</span>
                    {teacher.authUid ? (
                      <Badge
                        variant="outline"
                        className="bg-emerald-50 text-emerald-700 border-emerald-200 gap-1"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        Login Linked
                      </Badge>
                    ) : teacher.email ? (
                      <div className="flex items-center gap-1.5">
                        <Badge
                          variant="outline"
                          className="bg-amber-50 text-amber-800 border-amber-200"
                        >
                          Pending Sign-up
                        </Badge>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-xs text-primary"
                          onClick={() => handleCopyInviteLink(teacher)}
                        >
                          <Copy className="mr-1 h-3 w-3" />
                          Copy Invite Link
                        </Button>
                      </div>
                    ) : (
                      <span className="text-muted-foreground italic">
                        Add email to enable teacher login
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-xs border-t pt-3">
                    <span className="text-muted-foreground">
                      Compensation:{' '}
                      <strong className="text-slate-900 font-mono">
                        {formatMoney(teacher.hourlyRate || 0, businessConfig)}
                      </strong>{' '}
                      / {teacher.rateType === 'monthly' ? 'month' : teacher.rateType === 'hourly' ? 'hr' : 'session'}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openEditTeacher(teacher)}
                    >
                      <Edit className="mr-1 h-3.5 w-3.5" /> Edit
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {nonTeacherStaff.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Users className="h-4 w-4 text-slate-600" />
              Promote Existing Staff Member to Teacher
            </CardTitle>
            <CardDescription>
              Staff records from Payroll &amp; Team can be converted into assignable English teachers here.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {nonTeacherStaff.map((member) => (
              <div
                key={member.id}
                className="flex items-center gap-2 border rounded-lg px-3 py-2 bg-slate-50"
              >
                <span className="text-sm font-medium">{member.name}</span>
                <Badge variant="outline" className="text-[10px]">
                  {member.role}
                </Badge>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs text-primary"
                  onClick={() => handlePromoteStaff(member)}
                >
                  Make Teacher
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingTeacher ? 'Edit Teacher Profile' : 'Add Teacher'}</DialogTitle>
            <DialogDescription>
              Teachers can be assigned to Group Classes and 1-on-1 Coaching Plans and sign in to the Teacher Dashboard using their email.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveTeacher} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="teacher-name">Full Name *</Label>
                <Input
                  id="teacher-name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Sarah Jenkins"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="teacher-email">Teacher Login Email</Label>
                <Input
                  id="teacher-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="teacher@center.com"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="teacher-phone">Phone Number</Label>
                <Input
                  id="teacher-phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+1 (555) 234-5678"
                />
              </div>

              <div className="space-y-1.5">
                <Label>Pay Model</Label>
                <Select
                  value={rateType}
                  onValueChange={(v) => setRateType(v as 'hourly' | 'per_session' | 'monthly')}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="per_session">Per Session</SelectItem>
                    <SelectItem value="hourly">Hourly Rate</SelectItem>
                    <SelectItem value="monthly">Monthly Salary</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="teacher-rate">
                  Rate ({businessConfig.currency.symbol})
                </Label>
                <Input
                  id="teacher-rate"
                  type="number"
                  min={0}
                  step="0.01"
                  value={hourlyRate}
                  onChange={(e) => setHourlyRate(Number(e.target.value))}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="teacher-pin">Desk Check-in PIN</Label>
                <Input
                  id="teacher-pin"
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value)}
                  maxLength={6}
                />
              </div>

              <div className="flex items-center justify-between pt-5">
                <Label htmlFor="teacher-active">Active Teacher</Label>
                <Switch
                  id="teacher-active"
                  checked={isActive}
                  onCheckedChange={setIsActive}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Levels Taught</Label>
              <div className="flex flex-wrap gap-1.5 p-2.5 border rounded-lg bg-slate-50/70">
                {businessConfig.academic.levels.map((lvl) => {
                  const selected = selectedLevels.includes(lvl);
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => toggleLevel(lvl)}
                      className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                        selected
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {lvl}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="teacher-specialties">Specialties (comma-separated)</Label>
              <Input
                id="teacher-specialties"
                value={specialtiesText}
                onChange={(e) => setSpecialtiesText(e.target.value)}
                placeholder="IELTS Speaking, Business English, Kids Phonics"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="teacher-bio">Instructor Bio / Notes</Label>
              <Textarea
                id="teacher-bio"
                rows={2}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="CELTA / TEFL certifications, availability notes..."
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSaving}>
                {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {editingTeacher ? 'Save Changes' : 'Create Teacher'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
