"use client";

import { usePathname, useRouter } from 'next/navigation';
import {
  Sidebar,
  SidebarHeader,
  SidebarContent,
  SidebarFooter,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarTrigger,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarGroupContent,
} from '@/components/ui/sidebar';
import {
  LayoutDashboard, Receipt, Users, Package, Settings, User, Banknote, LogOut as LogOutIcon, BookUser,
  ScanLine, BarChart3, FileText, Landmark, Briefcase, UserCircle, FileUp, Target, ClipboardList,
  Calendar, Boxes, Bell, Check, X, Clock as ClockIcon, Printer, Building2, CreditCard, Lock, Smartphone, FileSpreadsheet,
  Store
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '../ui/dropdown-menu';
import { Button } from '../ui/button';
import { useAuth, useUser, useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { signOut } from 'firebase/auth';
import { collection, query, where, updateDoc, doc, getDocs } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { Logo } from '../logo';
import { APP_CONFIG } from '@/lib/app-config';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Badge } from '@/components/ui/badge';
import { format } from 'date-fns';
import { Reservation, Resource, Member, PrintJob } from '@/lib/types';
import Link from 'next/link';
import { cn } from '@/lib/utils';

const navGroups = [
  {
    label: 'Workspace',
    items: [
      { href: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
      { href: '/cashbox', icon: Banknote, label: 'Cashbox' },
      { href: '/check-in', icon: ScanLine, label: 'Check-in' },
      { href: '/print-jobs', icon: Printer, label: 'Print Hub' }, // NEW LINK
    ]
  },
  {
    label: 'Members & Spaces',
    items: [
      { href: '/memberships', icon: Users, label: 'Memberships' },
      { href: '/reservations', icon: Calendar, label: 'Bookings' },
      { href: '/resources', icon: Boxes, label: 'Spaces' },
    ]
  },
  {
    label: 'Sales & Invoicing',
    items: [
      { href: '/sales', icon: Receipt, label: 'Sales' },
      { href: '/invoicing', icon: FileText, label: 'Invoicing' },
      { href: '/quotes', icon: FileSpreadsheet, label: 'Devis (Quotes)' },
      { href: '/receipts', icon: FileUp, label: 'Receipts' },
    ]
  },
  {
    label: 'Accounting & Ledgers',
    items: [
      { href: '/cash-ledger', icon: BookUser, label: 'Cash Ledger' },
      { href: '/bank-ledger', icon: Briefcase, label: 'Bank Ledger' },
      { href: '/owner-ledger', icon: UserCircle, label: 'Owner Ledger' },
      { href: '/reconciliation', icon: Landmark, label: 'Reconciliation' },
      { href: '/reconciliation/import', icon: FileUp, label: 'Import 2025 Data' },
      { href: '/expenses', icon: CreditCard, label: 'Expenses' },
      { href: '/vendors', icon: Store, label: 'Vendors' },
      { href: '/assets', icon: Building2, label: 'Asset Inventory' },
      { href: '/assets/audit', icon: ClipboardList, label: 'Asset Audit' },
    ]
  },
  {
    label: 'Finance & Analytics',
    items: [
      { href: '/reports', icon: BarChart3, label: 'Reports' },
      { href: '/budget', icon: Target, label: 'Budget Tracking' },
      { href: '/budget-forecasting', icon: ClipboardList, label: 'Budget Forecast' },
    ]
  },
  {
    label: 'Management',
    items: [
      { href: '/products', icon: Package, label: 'Pass Types & Products' },
      { href: '/gallery', icon: Package, label: 'Media Gallery' },
      { href: '/admin/staff-tracking', icon: Users, label: 'Staff Tracking' },
      { href: '/admin/staff-scheduler', icon: Calendar, label: 'Staff Scheduler' },
      { href: '/payroll', icon: Banknote, label: 'Payroll' },
      { href: '/admin/door-control', icon: Lock, label: 'Door Control' },
      { href: '/staff', icon: ClockIcon, label: 'Staff Clock-in' },
      { href: '/settings', icon: Settings, label: 'Settings' },
      { href: '/mobile', icon: Smartphone, label: 'Mobile App (.apk)' },
    ]
  }
];

// --- GLOBAL NOTIFICATION WIDGET ---
function NotificationsWidget() {
  const firestore = useFirestore();
  const { toast } = useToast();
  const { user } = useUser();

  // 1. Pending Bookings Query
  const pendingQuery = useMemoFirebase(() => (firestore && user) ? query(collection(firestore, 'reservations'), where('status', '==', 'pending')) : null, [firestore, user]);
  const { data: pendingRequests } = useCollection<Reservation>(pendingQuery);
  
  // 2. Pending Print Jobs Query
  const printQuery = useMemoFirebase(() => (firestore && user) ? query(collection(firestore, 'printJobs'), where('status', '==', 'pending')) : null, [firestore, user]);
  const { data: pendingPrints } = useCollection<PrintJob>(printQuery);

  // 3. Expiring Members Query (Passes expiring in the next 3 days)
  const expiringQuery = useMemoFirebase(() => {
      if (!firestore || !user) return null;
      const now = new Date();
      const threeDaysFromNow = new Date();
      threeDaysFromNow.setDate(now.getDate() + 3);
      
      return query(
          collection(firestore, 'members'), 
          where('passExpiryDate', '>=', now.toISOString()), 
          where('passExpiryDate', '<=', threeDaysFromNow.toISOString())
      );
  }, [firestore, user]);
  const { data: expiringMembers } = useCollection<Member>(expiringQuery);

  const rscQuery = useMemoFirebase(() => (firestore && user) ? query(collection(firestore, 'resources')) : null, [firestore, user]);
  const { data: resources } = useCollection<Resource>(rscQuery);

  const memQuery = useMemoFirebase(() => (firestore && user) ? query(collection(firestore, 'members')) : null, [firestore, user]);
  const { data: members } = useCollection<Member>(memQuery);

  const totalNotifications = (pendingRequests?.length || 0) + (pendingPrints?.length || 0) + (expiringMembers?.length || 0);

  const handleApproveBooking = async (res: Reservation) => {
      if(!firestore) return;
      const q = query(collection(firestore, 'reservations'), where('resourceId', '==', res.resourceId), where('status', 'in', ['active', 'confirmed']));
      const snapshot = await getDocs(q);
      const newStart = new Date(res.startTime).getTime();
      const newEnd = new Date(res.endTime).getTime();

      const conflicts = snapshot.docs.filter(d => {
          if (d.id === res.id) return false;
          const data = d.data();
          return (newStart < new Date(data.endTime).getTime()) && (newEnd > new Date(data.startTime).getTime());
      });

      if (conflicts.length > 0) {
          toast({ variant: "destructive", title: "Conflict Detected", description: "This time slot is already occupied." });
          return;
      }

      let finalMemberId = res.memberId;
      if (res.memberId === 'guest' && res.guestPhone) {
          const cleanPhone = res.guestPhone.replace(/\s/g, '');
          const match = members?.find(m => (m.phone || '').replace(/\s/g, '') === cleanPhone);
          if (match) finalMemberId = match.id;
      }

      await updateDoc(doc(firestore, 'reservations', res.id), { status: 'active', memberId: finalMemberId });
      toast({ title: "Approved", description: "Reservation is now active." });
  };

  const handleDenyBooking = async (id: string) => {
      if(!firestore) return;
      await updateDoc(doc(firestore, 'reservations', id), { status: 'cancelled' });
      toast({ title: "Denied", description: "Reservation request cancelled." });
  };

  if (totalNotifications === 0) return null;

  return (
      <div className="fixed bottom-6 right-6 z-[100]">
          <Popover>
              <PopoverTrigger asChild>
                  <Button size="icon" className="h-14 w-14 rounded-full shadow-xl bg-primary hover:bg-primary/90 relative group">
                      <Bell className="h-6 w-6 text-primary-foreground group-hover:animate-[wiggle_1s_ease-in-out_infinite]" />
                      <Badge className="absolute -top-1 -right-1 px-2 py-0.5 bg-red-600 animate-pulse border-white">{totalNotifications}</Badge>
                  </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-96 p-0 shadow-2xl mr-4 mb-2 border-slate-200 flex flex-col max-h-[85vh]">
                  
                  {/* EXPIRING PASSES SECTION */}
                  {expiringMembers && expiringMembers.length > 0 && (
                      <div className="flex-1 overflow-hidden flex flex-col">
                          <div className="p-3 border-b bg-amber-50 font-semibold flex justify-between items-center text-amber-900 rounded-t-md">
                              <div className="flex items-center"><ClockIcon className="w-4 h-4 mr-2"/> Passes Expiring Soon</div>
                              <Badge className="bg-amber-600">{expiringMembers.length}</Badge>
                          </div>
                          <div className="overflow-y-auto p-2 max-h-[300px]">
                              {expiringMembers.map(member => (
                                  <div key={member.id} className="p-3 mb-2 border border-amber-100 rounded-lg bg-white shadow-sm flex flex-col gap-2">
                                      <div className="flex justify-between items-start">
                                          <div>
                                              <p className="font-semibold text-sm leading-tight text-slate-800">{member.name}</p>
                                              <p className="text-xs text-slate-500">{member.phone}</p>
                                          </div>
                                          <Badge variant="outline" className="text-xs text-amber-600 border-amber-200 bg-amber-50">
                                              Expires: {format(new Date(member.passExpiryDate as string), 'MMM d')}
                                          </Badge>
                                      </div>
                                      <Link href="/memberships" className="w-full mt-1">
                                          <Button size="sm" className="w-full h-8 text-xs font-bold" variant="outline">Manage Member</Button>
                                      </Link>
                                  </div>
                              ))}
                          </div>
                      </div>
                  )}

                  {/* PRINT JOBS SECTION */}
                  {pendingPrints && pendingPrints.length > 0 && (
                      <div className={cn("flex-1 overflow-hidden flex flex-col", (expiringMembers && expiringMembers.length > 0) && "border-t-4 border-slate-200")}>
                          <div className="p-3 border-b bg-blue-50 font-semibold flex justify-between items-center text-blue-900">
                              <div className="flex items-center"><Printer className="w-4 h-4 mr-2"/> Pending Print Jobs</div>
                              <Badge className="bg-blue-600">{pendingPrints.length}</Badge>
                          </div>
                          <div className="overflow-y-auto p-2 max-h-[300px]">
                              {pendingPrints.map(job => (
                                  <div key={job.id} className="p-3 mb-2 border border-blue-100 rounded-lg bg-white shadow-sm flex flex-col gap-2">
                                      <div className="flex justify-between items-start">
                                          <p className="font-semibold text-sm leading-tight text-slate-800">{job.memberName}</p>
                                          <span className="text-xs text-slate-400">{format(new Date(job.createdAt?.toDate ? job.createdAt.toDate() : job.createdAt), 'HH:mm')}</span>
                                      </div>
                                      <p className="text-xs font-medium text-slate-600 truncate bg-slate-50 p-1.5 rounded border">{job.fileName}</p>
                                      <Link href="/print-jobs" className="w-full">
                                          <Button size="sm" className="w-full h-8 text-xs font-bold" variant="outline">View & Print</Button>
                                      </Link>
                                  </div>
                              ))}
                          </div>
                      </div>
                  )}

                  {/* BOOKINGS SECTION */}
                  {pendingRequests && pendingRequests.length > 0 && (
                      <div className={cn("flex-1 overflow-hidden flex flex-col", ((expiringMembers && expiringMembers.length > 0) || (pendingPrints && pendingPrints.length > 0)) && "border-t-4 border-slate-200")}>
                          <div className={cn("p-3 border-b bg-slate-50 font-semibold flex justify-between items-center text-slate-800", (!expiringMembers?.length && !pendingPrints?.length) && "rounded-t-md")}>
                              <div className="flex items-center"><Calendar className="w-4 h-4 mr-2"/> Booking Requests</div>
                              <Badge variant="secondary">{pendingRequests.length}</Badge>
                          </div>
                          <div className="overflow-y-auto p-2 max-h-[300px]">
                              {pendingRequests.map(req => {
                                  const resource = resources?.find(r => r.id === req.resourceId);
                                  const member = members?.find(m => m.id === req.memberId);
                                  const name = member ? member.name : req.guestName || 'Unknown';
                                  const start = new Date(req.startTime);
                                  const end = new Date(req.endTime);
                                  
                                  return (
                                      <div key={req.id} className="p-3 mb-2 border rounded-lg bg-white shadow-sm hover:border-primary/30 transition-colors">
                                          <div className="flex justify-between items-start mb-2">
                                              <div>
                                                  <p className="font-semibold text-sm leading-tight">{name}</p>
                                                  <p className="text-xs text-muted-foreground mt-0.5">{req.guestPhone || member?.phone || 'No phone'}</p>
                                              </div>
                                              <Badge variant="outline" className="text-xs bg-slate-50">{resource?.name}</Badge>
                                          </div>
                                          <div className="text-xs text-slate-600 flex items-center gap-1.5 mb-3 bg-slate-50 p-2 rounded">
                                              <ClockIcon className="w-3.5 h-3.5 text-primary" />
                                              <span className="font-medium">{format(start, 'MMM d')}</span> 
                                              <span className="text-slate-400">•</span> 
                                              {format(start, 'HH:mm')} - {format(end, 'HH:mm')}
                                          </div>
                                          <div className="flex gap-2">
                                              <Button size="sm" className="w-full bg-green-600 hover:bg-green-700 text-white shadow-none" onClick={() => handleApproveBooking(req)}>
                                                  <Check className="w-4 h-4 mr-1" /> Approve
                                              </Button>
                                              <Button size="sm" variant="outline" className="w-full text-red-600 hover:bg-red-50 hover:text-red-700 shadow-none border-red-200" onClick={() => handleDenyBooking(req.id)}>
                                                  <X className="w-4 h-4 mr-1" /> Deny
                                              </Button>
                                          </div>
                                      </div>
                                  )
                              })}
                          </div>
                      </div>
                  )}

              </PopoverContent>
          </Popover>
      </div>
  )
}

export function MainSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const auth = useAuth();
  const { user } = useUser();
  const { toast } = useToast();

  const handleLogout = async () => {
    try {
      if (!auth) return;
      await signOut(auth);
      toast({ title: 'Logged Out', description: 'You have been successfully logged out.' });
      router.push('/login');
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Logout Failed', description: 'An error occurred while logging out.' });
    }
  };

  return (
    <>
      <Sidebar>
        <SidebarHeader>
          <div className="flex items-center gap-2">
              <Logo />
              <h1 className="text-xl font-semibold truncate">{APP_CONFIG.business.name}</h1>
              <div className="ml-auto"><SidebarTrigger /></div>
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
                        <a href={item.href}>
                          <item.icon className="h-4 w-4" />
                          <span>{item.label}</span>
                        </a>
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
                          <AvatarImage src={user?.photoURL || `https://picsum.photos/seed/${user?.uid || '10'}/100/100`} />
                          <AvatarFallback>{user?.email?.charAt(0).toUpperCase() || 'A'}</AvatarFallback>
                      </Avatar>
                      <div className="text-left truncate">
                          <div className="font-medium truncate">{user?.displayName || 'Admin'}</div>
                          <div className="text-xs text-muted-foreground truncate">{user?.email || 'admin@workspace.com'}</div>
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
                  <DropdownMenuItem><User className="mr-2 h-4 w-4" />Profile</DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/settings"><Settings className="mr-2 h-4 w-4" />Settings</Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/mobile" className="flex items-center text-emerald-400 font-medium">
                      <Smartphone className="mr-2 h-4 w-4 text-emerald-400" />Download Mobile App (.apk)
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={handleLogout}><LogOutIcon className="mr-2 h-4 w-4" />Log out</DropdownMenuItem>
              </DropdownMenuContent>
          </DropdownMenu>
        </SidebarFooter>
      </Sidebar>

      <NotificationsWidget />
    </>
  );
}