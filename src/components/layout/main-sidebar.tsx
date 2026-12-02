'use client';

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarTrigger,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarGroupContent,
} from '@/components/ui/sidebar';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  LayoutDashboard,
  BookOpen,
  Users,
  ClipboardCheck,
  GraduationCap,
  DoorOpen,
  CreditCard,
  FileCheck,
  FileText,
  ShoppingBag,
  Calculator,
  Receipt,
  Landmark,
  ArrowLeftRight,
  PiggyBank,
  Archive,
  BarChart3,
  UserCheck,
  Settings,
  Bell,
  AlertCircle,
  CalendarClock,
  Smartphone,
  User,
  LogOut as LogOutIcon,
  ExternalLink,
  CheckCircle2,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Button } from '../ui/button';
import { useAuth, useUser, useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { signOut } from 'firebase/auth';
import { useToast } from '@/hooks/use-toast';
import { useMemo } from 'react';
import { collection } from 'firebase/firestore';
import { Logo } from '../logo';
import { APP_CONFIG, formatMoney } from '@/lib/app-config';
import { useBusinessSettings } from '@/lib/use-business-settings';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Badge } from '@/components/ui/badge';
import type { Course, Enrollment, Member } from '@/lib/types';

const navGroups = [
  {
    label: 'Center',
    items: [
      { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { href: '/courses', label: 'Classes & Coaching', icon: BookOpen },
      { href: '/students', label: 'Students', icon: Users },
      { href: '/attendance', label: 'Attendance', icon: ClipboardCheck },
      { href: '/teachers', label: 'Teachers', icon: GraduationCap },
      { href: '/resources', label: 'Classrooms', icon: DoorOpen },
    ],
  },
  {
    label: 'Billing & POS',
    items: [
      { href: '/cashbox', label: 'POS / Tuition Desk', icon: CreditCard },
      { href: '/sales', label: 'Sales & Receipts', icon: ArrowLeftRight },
      { href: '/quotes', label: 'Quotes', icon: FileCheck },
      { href: '/invoicing', label: 'Invoicing', icon: FileText },
      { href: '/products', label: 'Catalog & Fees', icon: ShoppingBag },
    ],
  },
  {
    label: 'Accounting & Finance',
    items: [
      { href: '/cash-ledger', label: 'Cashbox Ledger', icon: Calculator },
      { href: '/bank-ledger', label: 'Bank Ledger', icon: Landmark },
      { href: '/owner-ledger', label: 'Owner Ledger', icon: UserCheck },
      { href: '/expenses', label: 'Expenses', icon: Receipt },
      { href: '/vendors', label: 'Vendors', icon: Users },
      { href: '/reconciliation', label: 'Reconciliation', icon: FileCheck },
      { href: '/budget', label: 'Budgets', icon: PiggyBank },
      { href: '/assets', label: 'Fixed Assets', icon: Archive },
      { href: '/reports', label: 'Reports & P&L', icon: BarChart3 },
    ],
  },
  {
    label: 'Team & Portals',
    items: [
      { href: '/payroll', label: 'Payroll', icon: Calculator },
      { href: '/admin/staff-tracking', label: 'Staff Schedules & Hours', icon: UserCheck },
      { href: '/settings', label: 'Settings', icon: Settings },
      { href: '/teacher', label: 'Teacher Dashboard', icon: GraduationCap },
      { href: '/portal', label: 'Student Portal', icon: ExternalLink },
    ],
  },
];

function NotificationsWidget() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { config: businessConfig } = useBusinessSettings();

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

  const { data: courses } = useCollection<Course>(coursesQuery);
  const { data: enrollments } = useCollection<Enrollment>(enrollmentsQuery);
  const { data: members } = useCollection<Member>(membersQuery);

  const alerts = useMemo(() => {
    const memberMap = new Map(members?.map((m) => [m.id, m.name]) || []);
    const courseMap = new Map(courses?.map((c) => [c.id, c]) || []);

    const unpaidEnrollments = (enrollments || [])
      .filter((e) => e.status !== 'dropped' && (e.tuitionFee || 0) - (e.amountPaid || 0) > 0.001)
      .slice(0, 6)
      .map((e) => ({
        id: e.id,
        studentName: e.studentName || memberMap.get(e.studentId) || 'Student',
        courseTitle: e.courseTitle || courseMap.get(e.courseId)?.title || 'Course',
        balance: Math.max(0, (e.tuitionFee || 0) - (e.amountPaid || 0)),
      }));

    const nowMs = Date.now();
    const in14DaysMs = nowMs + 14 * 24 * 60 * 60 * 1000;

    const endingCourses = (courses || [])
      .filter((c) => {
        if (c.status !== 'active' || !c.endDate) return false;
        const endMs = new Date(c.endDate).getTime();
        return !Number.isNaN(endMs) && endMs >= nowMs - 86400000 && endMs <= in14DaysMs;
      })
      .slice(0, 5);

    return {
      unpaidEnrollments,
      endingCourses,
      totalCount: unpaidEnrollments.length + endingCourses.length,
    };
  }, [courses, enrollments, members]);

  return (
    <div className="fixed bottom-4 right-4 z-50">
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="default"
            size="icon"
            className="h-12 w-12 rounded-full shadow-lg relative bg-slate-900 hover:bg-slate-800 text-white"
            aria-label="Center alerts"
          >
            <Bell className="h-5 w-5" />
            {alerts.totalCount > 0 && (
              <span className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-rose-600 text-[10px] font-bold text-white border-2 border-background animate-pulse">
                {alerts.totalCount}
              </span>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[340px] sm:w-[380px] p-0 mr-4 mb-2" align="end" side="top">
          <div className="p-3 bg-slate-50 border-b flex justify-between items-center rounded-t-md">
            <span className="font-semibold text-sm flex items-center gap-1.5">
              <Bell className="h-4 w-4 text-primary" /> Center Alerts
            </span>
            <Badge variant="outline" className="text-xs">
              {alerts.totalCount} active
            </Badge>
          </div>

          <div className="max-h-[340px] overflow-y-auto divide-y">
            {alerts.totalCount === 0 ? (
              <div className="p-6 text-center text-sm text-muted-foreground flex flex-col items-center gap-2">
                <CheckCircle2 className="h-6 w-6 text-emerald-500" />
                <span>All tuition balances and active schedules are up to date.</span>
              </div>
            ) : (
              <>
                {alerts.unpaidEnrollments.map((item) => (
                  <Link
                    key={item.id}
                    href="/students"
                    className="flex items-start justify-between gap-2 p-3 hover:bg-slate-50 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5 truncate">
                        <AlertCircle className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                        {item.studentName}
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                        Tuition due · {item.courseTitle}
                      </p>
                    </div>
                    <Badge variant="outline" className="text-[11px] font-mono shrink-0 text-rose-700 border-rose-200 bg-rose-50">
                      {formatMoney(item.balance, businessConfig)}
                    </Badge>
                  </Link>
                ))}

                {alerts.endingCourses.map((course) => (
                  <Link
                    key={course.id}
                    href={`/courses`}
                    className="flex items-start justify-between gap-2 p-3 hover:bg-slate-50 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5 truncate">
                        <CalendarClock className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                        {course.title}
                      </p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        Ends on {course.endDate}
                      </p>
                    </div>
                    <Badge variant="secondary" className="text-[10px] shrink-0">
                      Ending Soon
                    </Badge>
                  </Link>
                ))}
              </>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}

export function MainSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const auth = useAuth();
  const { user } = useUser();
  const { toast } = useToast();
  const { config: businessConfig } = useBusinessSettings();

  const handleLogout = async () => {
    try {
      if (!auth) return;
      await signOut(auth);
      toast({ title: 'Logged Out', description: 'You have been successfully logged out.' });
      router.push('/login');
    } catch {
      toast({
        variant: 'destructive',
        title: 'Logout Failed',
        description: 'An error occurred while logging out.',
      });
    }
  };

  return (
    <>
      <Sidebar>
        <SidebarHeader>
          <div className="flex items-center gap-2">
            <Logo />
            <h1 className="text-xl font-semibold truncate">
              {businessConfig.business.name || APP_CONFIG.business.name}
            </h1>
            <div className="ml-auto">
              <SidebarTrigger />
            </div>
          </div>
        </SidebarHeader>

        <SidebarContent>
          {navGroups.map((group) => (
            <SidebarGroup key={group.label}>
              <SidebarGroupLabel className="text-xs uppercase tracking-wider text-muted-foreground/70 mb-1">
                {group.label}
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {group.items.map((item) => (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton asChild isActive={pathname === item.href} tooltip={item.label}>
                        <Link href={item.href}>
                          <item.icon className="h-4 w-4" />
                          <span>{item.label}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ))}
        </SidebarContent>

        <SidebarFooter>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="w-full justify-start gap-2 p-2 h-auto">
                <Avatar className="h-8 w-8">
                  <AvatarImage
                    src={user?.photoURL || `https://picsum.photos/seed/${user?.uid || '10'}/100/100`}
                  />
                  <AvatarFallback>{user?.email?.charAt(0).toUpperCase() || 'A'}</AvatarFallback>
                </Avatar>
                <div className="text-left truncate">
                  <div className="font-medium truncate">{user?.displayName || 'Admin'}</div>
                  <div className="text-xs text-muted-foreground truncate">
                    {user?.email || APP_CONFIG.business.email}
                  </div>
                </div>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-56 mb-2 ml-2" align="end" forceMount>
              <DropdownMenuLabel className="font-normal">
                <div className="flex flex-col space-y-1">
                  <p className="text-sm font-medium leading-none">{user?.displayName || 'Admin'}</p>
                  <p className="text-xs leading-none text-muted-foreground">{user?.email}</p>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/settings">
                  <User className="mr-2 h-4 w-4" />Profile &amp; Brand
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/settings">
                  <Settings className="mr-2 h-4 w-4" />Settings
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/mobile" className="flex items-center text-emerald-500 font-medium">
                  <Smartphone className="mr-2 h-4 w-4 text-emerald-500" />Download Companion App
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={handleLogout}>
                <LogOutIcon className="mr-2 h-4 w-4" />Log out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </SidebarFooter>
      </Sidebar>

      <NotificationsWidget />
    </>
  );
}
