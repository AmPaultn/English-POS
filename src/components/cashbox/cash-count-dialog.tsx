'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
import {
  Banknote,
  Coins,
  Calculator,
  CheckCircle2,
  Loader2,
  Clock,
  Sun,
  Moon,
  History,
  MapPin,
  Plus,
  Printer,
  Trash2,
  RotateCcw,
  Settings2,
} from 'lucide-react';
import { useFirestore, useUser, useCollection, useMemoFirebase } from '@/firebase';
import {
  collection,
  addDoc,
  deleteDoc,
  doc,
  serverTimestamp,
  query,
  orderBy,
  limit,
} from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { useLandingSettings } from '@/lib/use-landing-settings';
import {
  useCashboxCheckpoints,
  formatCheckpointTime12h,
  DEFAULT_CASHBOX_CHECKPOINTS,
} from '@/lib/use-cashbox-checkpoints';
import type {
  CashboxSession,
  CashboxCheckpointType,
  CashboxCheckpointConfig,
  DenominationCount,
  Sale,
  Transaction,
} from '@/lib/types';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';

interface CashCountDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  checkpointType: CashboxCheckpointType;
  checkpointId?: string;
  onSessionSaved?: (session: CashboxSession, shouldOpenSlip?: boolean) => void;
  todaySales: Sale[];
  todayTransactions: Transaction[];
  initialTab?: 'count' | 'history' | 'schedule';
}

const DEFAULT_SPACES = ['Main Cash Box', 'Reception Drawer', 'Safe / Reserve'];

const EMPTY_COUNTS: DenominationCount = {
  bills50: 0,
  bills20: 0,
  bills10: 0,
  bills5: 0,
  coins2: 0,
  coins1: 0,
  coins500: 0,
  coins200: 0,
  coins100: 0,
  coins50: 0,
};

export function CashCountDialog({
  open,
  onOpenChange,
  checkpointType: initialCheckpoint,
  checkpointId: initialCheckpointId,
  onSessionSaved,
  todaySales,
  todayTransactions,
  initialTab = 'count',
}: CashCountDialogProps) {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();
  const { settings: landingSettings } = useLandingSettings();
  const { checkpoints, saveCheckpoints } = useCashboxCheckpoints();

  const [activeTab, setActiveTab] = useState<'count' | 'history' | 'schedule'>(initialTab);
  const [selectedCheckpointId, setSelectedCheckpointId] = useState<string>('adhoc');
  const [checkpointType, setCheckpointType] = useState<CashboxCheckpointType>(initialCheckpoint);
  const [selectedSpace, setSelectedSpace] = useState<string>('Main Cash Box');
  const [customSpaceInput, setCustomSpaceInput] = useState<string>('');
  const [isAddingCustomSpace, setIsAddingCustomSpace] = useState<boolean>(false);
  const [historySpaceFilter, setHistorySpaceFilter] = useState<string>('ALL');

  const [openingFloat, setOpeningFloat] = useState<number>(150);
  const [useDetailedCount, setUseDetailedCount] = useState<boolean>(true);
  const [quickManualTotal, setQuickManualTotal] = useState<string>('');
  const [retainedFloat, setRetainedFloat] = useState<number>(150);
  const [varianceNote, setVarianceNote] = useState<string>('');
  const [customTitle, setCustomTitle] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Schedule Editor State
  const [editableCheckpoints, setEditableCheckpoints] = useState<CashboxCheckpointConfig[]>(
    DEFAULT_CASHBOX_CHECKPOINTS
  );
  const [isSavingSchedule, setIsSavingSchedule] = useState(false);

  // Denominations State
  const [counts, setCounts] = useState<DenominationCount>(EMPTY_COUNTS);

  // Subscribe to recent cashboxSessions for per-space float lookup & history log
  const sessionsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'cashboxSessions'), orderBy('timestamp', 'desc'), limit(100));
  }, [firestore, user]);

  const { data: recentSessions, isLoading: isLoadingSessions } =
    useCollection<CashboxSession>(sessionsQuery);

  // Build dynamic list of spaces (Default cash boxes + Settings Space Types + previously used spaces)
  const availableSpaces = useMemo(() => {
    const set = new Set<string>(DEFAULT_SPACES);
    (landingSettings?.spaces || []).forEach((s) => {
      if (s.name?.trim()) set.add(s.name.trim());
    });
    (recentSessions || []).forEach((sess) => {
      if (sess.spaceName?.trim()) set.add(sess.spaceName.trim());
    });
    if (selectedSpace?.trim()) set.add(selectedSpace.trim());
    return Array.from(set);
  }, [landingSettings, recentSessions, selectedSpace]);

  useEffect(() => {
    setEditableCheckpoints(checkpoints);
  }, [checkpoints]);

  useEffect(() => {
    if (initialCheckpointId) {
      setSelectedCheckpointId(initialCheckpointId);
      const found = checkpoints.find((c) => c.id === initialCheckpointId);
      if (found) {
        setCheckpointType(found.type);
        return;
      }
    }
    if (initialCheckpoint === 'adhoc') {
      setSelectedCheckpointId('adhoc');
      setCheckpointType('adhoc');
    } else {
      const match = checkpoints.find((c) => c.type === initialCheckpoint) || checkpoints[0];
      if (match) {
        setSelectedCheckpointId(match.id);
        setCheckpointType(match.type);
      } else {
        setSelectedCheckpointId('adhoc');
        setCheckpointType(initialCheckpoint);
      }
    }
  }, [initialCheckpoint, initialCheckpointId, checkpoints]);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
    }
  }, [open, initialTab]);

  // Whenever space changes or dialog opens, load the last retained float (or actualCash) for that space
  useEffect(() => {
    if (!open || !recentSessions) return;
    const lastForSpace = recentSessions.find(
      (s) => (s.spaceName || 'Main Cash Box') === selectedSpace
    );
    if (lastForSpace) {
      const prevFloat =
        lastForSpace.retainedFloat !== undefined && lastForSpace.retainedFloat >= 0
          ? lastForSpace.retainedFloat
          : lastForSpace.actualCash ?? 150;
      setOpeningFloat(prevFloat);
      setRetainedFloat(prevFloat);
    }
  }, [open, selectedSpace, recentSessions]);

  // Calculate Cash Sales and Cash Expenses for today
  const salesMetrics = useMemo(() => {
    const activeTodaySales = todaySales.filter(
      (s) => s.status !== 'refunded' && s.status !== 'pending'
    );
    const cashSales = activeTodaySales
      .filter((s) => s.paymentMethod === 'Cash')
      .reduce((sum, s) => sum + (s.amount ?? 0), 0);

    const nonCashSales = activeTodaySales
      .filter((s) => s.paymentMethod !== 'Cash')
      .reduce((sum, s) => sum + (s.amount ?? 0), 0);

    const totalSales = activeTodaySales.reduce((sum, s) => sum + (s.amount ?? 0), 0);

    const cashExpenses = todayTransactions
      .filter((t) => t.paymentAccount === 'Cash Box' && t.type === 'debit')
      .reduce((sum, t) => sum + (t.amount ?? 0), 0);

    return {
      cashSales,
      nonCashSales,
      totalSales,
      cashExpenses,
    };
  }, [todaySales, todayTransactions]);

  // Calculate Actual Cash Counted from Denominations
  const computedCountTotal = useMemo(() => {
    const b50 = (counts.bills50 || 0) * 50;
    const b20 = (counts.bills20 || 0) * 20;
    const b10 = (counts.bills10 || 0) * 10;
    const b5 = (counts.bills5 || 0) * 5;
    const c2 = (counts.coins2 || 0) * 2;
    const c1 = (counts.coins1 || 0) * 1;
    const c500 = (counts.coins500 || 0) * 0.5;
    const c200 = (counts.coins200 || 0) * 0.2;
    const c100 = (counts.coins100 || 0) * 0.1;
    const c50 = (counts.coins50 || 0) * 0.05;

    return Math.round((b50 + b20 + b10 + b5 + c2 + c1 + c500 + c200 + c100 + c50) * 1000) / 1000;
  }, [counts]);

  const actualCash = useDetailedCount
    ? computedCountTotal
    : parseFloat(quickManualTotal || '0') || 0;

  // Expected Cash = Opening Float + Cash Sales - Cash Expenses
  const expectedCash =
    Math.round((openingFloat + salesMetrics.cashSales - salesMetrics.cashExpenses) * 1000) / 1000;
  const variance = Math.round((actualCash - expectedCash) * 1000) / 1000;
  const depositAmount = Math.max(0, Math.round((actualCash - retainedFloat) * 1000) / 1000);

  const handleCountChange = (key: keyof DenominationCount, val: string) => {
    const num = parseInt(val, 10);
    setCounts((prev) => ({
      ...prev,
      [key]: isNaN(num) || num < 0 ? 0 : num,
    }));
  };

  const handleResetCounts = () => {
    setCounts(EMPTY_COUNTS);
    setQuickManualTotal('');
  };

  const handleAddCustomSpace = () => {
    const trimmed = customSpaceInput.trim();
    if (!trimmed) return;
    setSelectedSpace(trimmed);
    setCustomSpaceInput('');
    setIsAddingCustomSpace(false);
  };

  const activeCheckpointConfig = useMemo(
    () => checkpoints.find((c) => c.id === selectedCheckpointId) || null,
    [checkpoints, selectedCheckpointId]
  );

  const getCheckpointTitle = () => {
    if (customTitle.trim()) return customTitle.trim();
    if (activeCheckpointConfig) {
      return `${activeCheckpointConfig.name} (${formatCheckpointTime12h(activeCheckpointConfig.time)})`;
    }
    return 'Ad-hoc Cash Count';
  };

  const handleSubmit = async (shouldOpenSlip: boolean) => {
    if (!firestore || !user) {
      toast({ variant: 'destructive', title: 'Error', description: 'Not authenticated.' });
      return;
    }

    setIsSubmitting(true);
    try {
      const now = new Date();
      const resolvedType: CashboxCheckpointType = activeCheckpointConfig
        ? activeCheckpointConfig.isCloseout
          ? 'evening'
          : activeCheckpointConfig.type
        : checkpointType;
      const titleStr = getCheckpointTitle();

      // IMPORTANT: Firestore rejects `undefined` values in addDoc payloads. Use null for optional empty fields.
      const sessionData: Omit<CashboxSession, 'id'> = {
        date: format(now, 'yyyy-MM-dd'),
        spaceName: selectedSpace || 'Main Cash Box',
        checkpointType: resolvedType,
        title: titleStr,
        timestamp: serverTimestamp(),
        cashierName: user.displayName || user.email?.split('@')[0] || 'Staff Member',
        cashierUid: user.uid,
        openingFloat: Number(openingFloat) || 0,
        expectedCash: Number(expectedCash) || 0,
        actualCash: Number(actualCash) || 0,
        variance: Number(variance) || 0,
        varianceNote: varianceNote.trim() ? varianceNote.trim() : null,
        cashSalesTotal: Number(salesMetrics.cashSales) || 0,
        cardSalesTotal: Number(salesMetrics.nonCashSales) || 0,
        bankSalesTotal: 0,
        totalSalesTTC: Number(salesMetrics.totalSales) || 0,
        cashExpensesTotal: Number(salesMetrics.cashExpenses) || 0,
        retainedFloat: Number(retainedFloat) || 0,
        depositAmount: Number(depositAmount) || 0,
        denominations: useDetailedCount ? counts : null,
        status: 'completed',
      };

      const docRef = await addDoc(collection(firestore, 'cashboxSessions'), sessionData);

      const createdSession: CashboxSession = {
        id: docRef.id,
        ...sessionData,
        timestamp: now,
      };

      toast({
        title: 'Cash Count Saved',
        description: `${selectedSpace}: ${actualCash.toFixed(2)} TND recorded (${titleStr}).`,
      });

      handleResetCounts();
      setVarianceNote('');
      setCustomTitle('');

      if (shouldOpenSlip) {
        onSessionSaved?.(createdSession, true);
        onOpenChange(false);
      } else {
        setActiveTab('history');
      }
    } catch (err: any) {
      console.error('Error saving cashbox session:', err);
      toast({
        variant: 'destructive',
        title: 'Failed to save cash count',
        description: err.message || 'An unexpected error occurred.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteSession = async (session: CashboxSession) => {
    if (!firestore || !session.id) return;
    try {
      await deleteDoc(doc(firestore, 'cashboxSessions', session.id));
      toast({
        title: 'Cash Count Deleted',
        description: 'The cash count entry has been removed from history.',
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error deleting entry',
        description: err.message || 'Could not delete cash count.',
      });
    }
  };

  // Schedule Customization Handlers
  const handleAddCheckpoint = () => {
    const newCp: CashboxCheckpointConfig = {
      id: `cp_${Date.now()}`,
      name: `Cash Check #${editableCheckpoints.length + 1}`,
      time: '12:00',
      type: 'midday',
      isCloseout: false,
    };
    setEditableCheckpoints((prev) => [...prev, newCp]);
  };

  const handleUpdateCheckpoint = (
    id: string,
    field: keyof CashboxCheckpointConfig,
    value: any
  ) => {
    setEditableCheckpoints((prev) =>
      prev.map((cp) => {
        if (cp.id !== id) return cp;
        const updated = { ...cp, [field]: value };
        if (field === 'type') {
          updated.isCloseout = value === 'evening';
        }
        return updated;
      })
    );
  };

  const handleRemoveCheckpoint = (id: string) => {
    if (editableCheckpoints.length <= 1) {
      toast({
        variant: 'destructive',
        title: 'At least 1 count required',
        description: 'Please keep at least one scheduled cash count.',
      });
      return;
    }
    setEditableCheckpoints((prev) => prev.filter((cp) => cp.id !== id));
  };

  const handleSaveSchedule = async () => {
    const cleaned = editableCheckpoints
      .map((cp) => ({
        ...cp,
        name: cp.name.trim() || 'Cash Check',
        time: cp.time || '12:00',
      }))
      .sort((a, b) => a.time.localeCompare(b.time));

    setIsSavingSchedule(true);
    try {
      await saveCheckpoints(cleaned);
      toast({
        title: 'Cash Count Schedule Updated',
        description: `Saved ${cleaned.length} daily cash count checkpoint${cleaned.length === 1 ? '' : 's'}.`,
      });
      setActiveTab('count');
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error saving schedule',
        description: err.message || 'Could not save cash count schedule.',
      });
    } finally {
      setIsSavingSchedule(false);
    }
  };

  const filteredHistory = useMemo(() => {
    const list = recentSessions || [];
    if (historySpaceFilter === 'ALL') return list;
    return list.filter((s) => (s.spaceName || 'Main Cash Box') === historySpaceFilter);
  }, [recentSessions, historySpaceFilter]);

  const formatSessionTime = (ts: any, fallbackDate?: string) => {
    if (!ts) return fallbackDate || 'N/A';
    try {
      const d = typeof ts.toDate === 'function' ? ts.toDate() : new Date(ts);
      if (isNaN(d.getTime())) return fallbackDate || 'N/A';
      return format(d, 'yyyy-MM-dd HH:mm');
    } catch {
      return fallbackDate || 'N/A';
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-emerald-50 text-emerald-700">
                <Banknote className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle className="text-xl">Cash Count & History</DialogTitle>
                <DialogDescription>
                  Count physical cash by space/drawer, customize your daily count times, and review history.
                </DialogDescription>
              </div>
            </div>
          </div>
        </DialogHeader>

        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'count' | 'history' | 'schedule')}>
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="count" className="gap-1.5 text-xs sm:text-sm">
              <Calculator className="h-4 w-4" />
              New Cash Count
            </TabsTrigger>
            <TabsTrigger value="history" className="gap-1.5 text-xs sm:text-sm">
              <History className="h-4 w-4" />
              Count History ({recentSessions?.length || 0})
            </TabsTrigger>
            <TabsTrigger value="schedule" className="gap-1.5 text-xs sm:text-sm">
              <Settings2 className="h-4 w-4" />
              Count Schedule ({checkpoints.length}/Day)
            </TabsTrigger>
          </TabsList>

          {/* ── TAB 1: NEW CASH COUNT ── */}
          <TabsContent value="count" className="space-y-4 pt-3">
            {/* Space / Location Selector */}
            <div className="bg-slate-50 p-3.5 rounded-xl border space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <Label className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-primary" />
                  Space / Cash Drawer Location
                </Label>
                {!isAddingCustomSpace && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 text-xs px-2 text-primary"
                    onClick={() => setIsAddingCustomSpace(true)}
                  >
                    <Plus className="h-3 w-3 mr-1" /> Add Custom Space / Drawer
                  </Button>
                )}
              </div>

              {isAddingCustomSpace ? (
                <div className="flex gap-2">
                  <Input
                    value={customSpaceInput}
                    onChange={(e) => setCustomSpaceInput(e.target.value)}
                    placeholder="e.g. Café Cash Box, Upstairs Drawer, Event Box..."
                    className="h-9 bg-white text-xs"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustomSpace();
                      }
                    }}
                  />
                  <Button type="button" size="sm" className="h-9" onClick={handleAddCustomSpace}>
                    Use Space
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-9"
                    onClick={() => setIsAddingCustomSpace(false)}
                  >
                    Cancel
                  </Button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <Select value={selectedSpace} onValueChange={setSelectedSpace}>
                    <SelectTrigger className="h-9 bg-white font-semibold text-xs">
                      <SelectValue placeholder="Select space or cash box..." />
                    </SelectTrigger>
                    <SelectContent>
                      {availableSpaces.map((space) => (
                        <SelectItem key={space} value={space}>
                          {space}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="Optional label override (e.g. Safe audit)..."
                    className="h-9 bg-white text-xs"
                  />
                </div>
              )}
            </div>

            {/* Dynamic Checkpoint Type Selector (Configured Checkpoints + Anytime Count) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Select Count Time / Checkpoint
                </Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 text-xs px-2 text-primary"
                  onClick={() => setActiveTab('schedule')}
                >
                  <Settings2 className="h-3 w-3 mr-1" /> Customize Times & Names
                </Button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {checkpoints.map((cp) => {
                  const isSelected = selectedCheckpointId === cp.id;
                  const Icon =
                    cp.type === 'opening' ? Sun : cp.type === 'evening' || cp.isCloseout ? Moon : Clock;
                  const activeColor =
                    cp.type === 'opening'
                      ? 'border-amber-500 bg-amber-50/60 text-amber-900 ring-2 ring-amber-400/30 font-semibold'
                      : cp.type === 'evening' || cp.isCloseout
                      ? 'border-purple-500 bg-purple-50/60 text-purple-900 ring-2 ring-purple-400/30 font-semibold'
                      : 'border-blue-500 bg-blue-50/60 text-blue-900 ring-2 ring-blue-400/30 font-semibold';
                  const iconColor =
                    cp.type === 'opening'
                      ? 'text-amber-500'
                      : cp.type === 'evening' || cp.isCloseout
                      ? 'text-purple-500'
                      : 'text-blue-500';
                  return (
                    <button
                      key={cp.id}
                      type="button"
                      onClick={() => {
                        setSelectedCheckpointId(cp.id);
                        setCheckpointType(cp.type);
                      }}
                      className={cn(
                        'flex flex-col items-center justify-center p-2.5 rounded-lg border text-center transition-all',
                        isSelected ? activeColor : 'border-slate-200 hover:bg-slate-50 text-slate-600'
                      )}
                    >
                      <Icon className={cn('h-4 w-4 mb-1', iconColor)} />
                      <span className="text-xs font-medium truncate max-w-full">{cp.name}</span>
                      <span className="text-[10px] opacity-75 font-mono">
                        {formatCheckpointTime12h(cp.time)}
                      </span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => {
                    setSelectedCheckpointId('adhoc');
                    setCheckpointType('adhoc');
                  }}
                  className={cn(
                    'flex flex-col items-center justify-center p-2.5 rounded-lg border text-center transition-all',
                    selectedCheckpointId === 'adhoc'
                      ? 'border-emerald-500 bg-emerald-50/60 text-emerald-900 ring-2 ring-emerald-400/30 font-semibold'
                      : 'border-slate-200 hover:bg-slate-50 text-slate-600'
                  )}
                >
                  <Calculator className="h-4 w-4 text-emerald-600 mb-1" />
                  <span className="text-xs font-medium">Anytime Count</span>
                  <span className="text-[10px] opacity-75 font-mono">Ad-hoc</span>
                </button>
              </div>
            </div>

            {/* Expected Cash Drawer Breakdown */}
            <div className="bg-slate-50 p-3.5 rounded-xl border space-y-2.5">
              <div className="flex justify-between items-center text-sm font-semibold border-b pb-2">
                <span className="text-slate-800">Expected Cash ({selectedSpace})</span>
                <span className="text-base text-slate-900 font-extrabold">
                  {expectedCash.toFixed(2)} TND
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div>
                  <span className="text-muted-foreground block">Starting / Previous Cash</span>
                  <Input
                    type="number"
                    step="0.5"
                    value={openingFloat}
                    onChange={(e) => setOpeningFloat(parseFloat(e.target.value) || 0)}
                    className="h-8 mt-1 text-xs font-semibold bg-white"
                  />
                </div>
                <div>
                  <span className="text-muted-foreground block">(+) Today&apos;s Cash Sales</span>
                  <div className="h-8 flex items-center font-semibold text-emerald-700 bg-emerald-50 px-2 rounded-md border border-emerald-200 mt-1">
                    +{salesMetrics.cashSales.toFixed(2)} TND
                  </div>
                </div>
                <div>
                  <span className="text-muted-foreground block">(-) Today&apos;s Cash Expenses</span>
                  <div className="h-8 flex items-center font-semibold text-rose-700 bg-rose-50 px-2 rounded-md border border-rose-200 mt-1">
                    -{salesMetrics.cashExpenses.toFixed(2)} TND
                  </div>
                </div>
              </div>
            </div>

            {/* Guided Denomination Counter vs Quick Input */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <Label className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                  <Calculator className="h-4 w-4 text-primary" /> Physical Cash Counted
                </Label>
                <div className="flex items-center gap-3 text-xs">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleResetCounts}
                    className="h-7 px-2 text-xs text-muted-foreground"
                  >
                    <RotateCcw className="h-3 w-3 mr-1" /> Clear
                  </Button>
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground">Quick Total</span>
                    <Switch checked={useDetailedCount} onCheckedChange={setUseDetailedCount} />
                    <span className="font-semibold text-slate-800">Bills & Coins</span>
                  </div>
                </div>
              </div>

              {useDetailedCount ? (
                <div className="border rounded-xl p-3.5 space-y-3.5 bg-card">
                  {/* Bills */}
                  <div>
                    <span className="text-xs font-bold text-muted-foreground uppercase flex items-center gap-1 mb-2">
                      <Banknote className="h-3.5 w-3.5" /> Paper Banknotes
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {[50, 20, 10, 5].map((denom) => {
                        const key = `bills${denom}` as keyof DenominationCount;
                        const count = counts[key] || 0;
                        return (
                          <div key={denom} className="bg-slate-50 p-2 rounded-lg border text-center">
                            <span className="font-bold text-xs text-slate-700">{denom} TND</span>
                            <Input
                              type="number"
                              min="0"
                              placeholder="0"
                              value={count === 0 ? '' : count}
                              onChange={(e) => handleCountChange(key, e.target.value)}
                              className="h-8 text-center text-xs font-bold mt-1 bg-white"
                            />
                            <span className="text-[10px] text-muted-foreground block mt-0.5 font-mono">
                              = {(count * denom).toFixed(2)} TND
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Coins */}
                  <div>
                    <span className="text-xs font-bold text-muted-foreground uppercase flex items-center gap-1 mb-2">
                      <Coins className="h-3.5 w-3.5" /> Coins & Millimes
                    </span>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                      {[
                        { key: 'coins2', label: '2 TND', val: 2 },
                        { key: 'coins1', label: '1 TND', val: 1 },
                        { key: 'coins500', label: '0.500', val: 0.5 },
                        { key: 'coins200', label: '0.200', val: 0.2 },
                        { key: 'coins100', label: '0.100', val: 0.1 },
                        { key: 'coins50', label: '0.050', val: 0.05 },
                      ].map((coin) => {
                        const count = counts[coin.key as keyof DenominationCount] || 0;
                        return (
                          <div
                            key={coin.key}
                            className="bg-slate-50 p-2 rounded-lg border text-center"
                          >
                            <span className="font-semibold text-[11px] text-slate-700">
                              {coin.label}
                            </span>
                            <Input
                              type="number"
                              min="0"
                              placeholder="0"
                              value={count === 0 ? '' : count}
                              onChange={(e) =>
                                handleCountChange(
                                  coin.key as keyof DenominationCount,
                                  e.target.value
                                )
                              }
                              className="h-8 text-center text-xs font-bold mt-1 bg-white"
                            />
                            <span className="text-[9px] text-muted-foreground block mt-0.5 font-mono">
                              = {(count * coin.val).toFixed(2)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-3.5 border rounded-xl bg-card">
                  <Label className="text-xs text-muted-foreground">
                    Enter Total Counted Cash Amount (TND)
                  </Label>
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="e.g. 250.00"
                    value={quickManualTotal}
                    onChange={(e) => setQuickManualTotal(e.target.value)}
                    className="h-10 text-lg font-bold mt-1"
                  />
                </div>
              )}
            </div>

            {/* Actual vs Expected Variance Card */}
            <div
              className={cn(
                'p-3.5 rounded-xl border transition-colors',
                Math.abs(variance) < 0.01
                  ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
                  : variance > 0
                  ? 'bg-amber-50/80 border-amber-200 text-amber-950'
                  : 'bg-rose-50/80 border-rose-200 text-rose-950'
              )}
            >
              <div className="flex justify-between items-center">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider block">
                    {Math.abs(variance) < 0.01
                      ? '✓ Drawer Perfectly Balanced'
                      : variance > 0
                      ? '⚠️ Cash Drawer OVER (Surplus)'
                      : '🚨 Cash Drawer SHORT (Deficit)'}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Counted: <strong className="text-foreground">{actualCash.toFixed(2)} TND</strong>{' '}
                    vs Expected:{' '}
                    <strong className="text-foreground">{expectedCash.toFixed(2)} TND</strong>
                  </span>
                </div>
                <div className="text-right">
                  <span
                    className={cn(
                      'font-black text-xl px-3 py-1 rounded-lg border shadow-2xs inline-block',
                      Math.abs(variance) < 0.01
                        ? 'bg-white text-emerald-700 border-emerald-300'
                        : variance > 0
                        ? 'bg-white text-amber-700 border-amber-300'
                        : 'bg-white text-rose-700 border-rose-300'
                    )}
                  >
                    {variance > 0 ? `+${variance.toFixed(2)}` : variance.toFixed(2)} TND
                  </span>
                </div>
              </div>

              <div className="mt-2.5">
                <Label className="text-xs font-semibold">Notes / Explanation (Optional)</Label>
                <Textarea
                  placeholder="Add any notes for this count (e.g., shift handover, change added, safe drop)..."
                  value={varianceNote}
                  onChange={(e) => setVarianceNote(e.target.value)}
                  className="mt-1 bg-white text-xs h-14"
                />
              </div>
            </div>

            {/* Cash Distribution (Float vs Deposit) */}
            <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 rounded-xl border text-xs">
              <div>
                <Label className="text-xs font-bold text-slate-800">
                  Cash Left in Drawer (Next Float)
                </Label>
                <Input
                  type="number"
                  step="1"
                  value={retainedFloat}
                  onChange={(e) => setRetainedFloat(parseFloat(e.target.value) || 0)}
                  className="h-8 mt-1 text-xs font-semibold bg-white"
                />
                <span className="text-[10px] text-muted-foreground">
                  Remains in {selectedSpace}
                </span>
              </div>
              <div>
                <Label className="text-xs font-bold text-slate-800">
                  Pulled for Safe / Bank Deposit
                </Label>
                <div className="h-8 flex items-center font-bold text-slate-900 bg-white px-2.5 rounded-md border mt-1">
                  {depositAmount.toFixed(2)} TND
                </div>
                <span className="text-[10px] text-muted-foreground">Removed from drawer</span>
              </div>
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
                Cancel
              </Button>
              <Button
                variant="secondary"
                onClick={() => handleSubmit(false)}
                disabled={isSubmitting}
                className="gap-1.5"
              >
                {isSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                )}
                Save Count
              </Button>
              <Button
                onClick={() => handleSubmit(true)}
                disabled={isSubmitting}
                className="bg-slate-900 text-white gap-1.5"
              >
                {isSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Printer className="h-4 w-4" />
                )}
                Save & Print{' '}
                {activeCheckpointConfig?.isCloseout || checkpointType === 'evening'
                  ? 'Z-Report'
                  : 'Slip'}
              </Button>
            </DialogFooter>
          </TabsContent>

          {/* ── TAB 2: COUNT HISTORY ── */}
          <TabsContent value="history" className="space-y-4 pt-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50 p-3 rounded-lg border">
              <div className="text-xs text-slate-600">
                Track all cash counts across your spaces and drawers at various times.
              </div>
              <div className="flex items-center gap-2">
                <Label className="text-xs font-semibold shrink-0">Filter by Space:</Label>
                <Select value={historySpaceFilter} onValueChange={setHistorySpaceFilter}>
                  <SelectTrigger className="h-8 w-48 bg-white text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All Spaces ({recentSessions?.length || 0})</SelectItem>
                    {availableSpaces.map((sp) => (
                      <SelectItem key={sp} value={sp}>
                        {sp}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="border rounded-lg overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50 text-xs">
                    <TableHead>Date & Time</TableHead>
                    <TableHead>Space / Drawer</TableHead>
                    <TableHead>Checkpoint / Note</TableHead>
                    <TableHead>Counted By</TableHead>
                    <TableHead className="text-right">Counted</TableHead>
                    <TableHead className="text-right">Expected</TableHead>
                    <TableHead className="text-right">Variance</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoadingSessions ? (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center py-8 text-xs text-muted-foreground">
                        Loading cash count history...
                      </TableCell>
                    </TableRow>
                  ) : filteredHistory.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center py-8 text-xs text-muted-foreground">
                        No cash counts recorded yet for this selection.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredHistory.map((sess) => {
                      const v = sess.variance ?? 0;
                      return (
                        <TableRow key={sess.id} className="text-xs">
                          <TableCell className="font-mono whitespace-nowrap">
                            {formatSessionTime(sess.timestamp, sess.date)}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="font-semibold">
                              {sess.spaceName || 'Main Cash Box'}
                            </Badge>
                          </TableCell>
                          <TableCell className="max-w-[180px]">
                            <div className="font-medium truncate">{sess.title}</div>
                            {sess.varianceNote && (
                              <div className="text-[10px] text-muted-foreground truncate">
                                {sess.varianceNote}
                              </div>
                            )}
                          </TableCell>
                          <TableCell>{sess.cashierName}</TableCell>
                          <TableCell className="text-right font-mono font-bold">
                            {(sess.actualCash ?? 0).toFixed(2)} TND
                          </TableCell>
                          <TableCell className="text-right font-mono text-muted-foreground">
                            {(sess.expectedCash ?? 0).toFixed(2)} TND
                          </TableCell>
                          <TableCell
                            className={cn(
                              'text-right font-mono font-semibold',
                              Math.abs(v) < 0.01
                                ? 'text-emerald-600'
                                : v > 0
                                ? 'text-amber-600'
                                : 'text-rose-600'
                            )}
                          >
                            {v > 0 ? `+${v.toFixed(2)}` : v.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              {onSessionSaved && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7"
                                  title="View / Print Slip"
                                  onClick={() => {
                                    onSessionSaved(sess, true);
                                    onOpenChange(false);
                                  }}
                                >
                                  <Printer className="h-3.5 w-3.5" />
                                </Button>
                              )}
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                                title="Delete Count"
                                onClick={() => handleDeleteSession(sess)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </TabsContent>

          {/* ── TAB 3: CUSTOMIZE COUNT SCHEDULE ── */}
          <TabsContent value="schedule" className="space-y-4 pt-3">
            <div className="bg-slate-50 p-3.5 rounded-xl border space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    Daily Cash Count Checkpoints ({editableCheckpoints.length} per day)
                  </h4>
                  <p className="text-xs text-muted-foreground">
                    Customize how many cash counts your space performs each day, along with each checkpoint&apos;s name, time, and report type.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleAddCheckpoint}
                  className="shrink-0 gap-1"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Cash Count Time
                </Button>
              </div>
            </div>

            <div className="space-y-2.5">
              {editableCheckpoints.map((cp, index) => (
                <div
                  key={cp.id}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center p-3 border rounded-xl bg-white shadow-2xs"
                >
                  <div className="sm:col-span-1 text-xs font-bold text-slate-400">
                    #{index + 1}
                  </div>
                  <div className="sm:col-span-4 space-y-1">
                    <Label className="text-[10px] uppercase text-muted-foreground">
                      Checkpoint Name
                    </Label>
                    <Input
                      value={cp.name}
                      onChange={(e) => handleUpdateCheckpoint(cp.id, 'name', e.target.value)}
                      placeholder="e.g. Morning Opening"
                      className="h-8 text-xs font-medium"
                    />
                  </div>
                  <div className="sm:col-span-3 space-y-1">
                    <Label className="text-[10px] uppercase text-muted-foreground">
                      Scheduled Time
                    </Label>
                    <Input
                      type="time"
                      value={cp.time}
                      onChange={(e) => handleUpdateCheckpoint(cp.id, 'time', e.target.value)}
                      className="h-8 text-xs font-mono"
                    />
                  </div>
                  <div className="sm:col-span-3 space-y-1">
                    <Label className="text-[10px] uppercase text-muted-foreground">
                      Checkpoint Type
                    </Label>
                    <Select
                      value={cp.type}
                      onValueChange={(val: CashboxCheckpointType) =>
                        handleUpdateCheckpoint(cp.id, 'type', val)
                      }
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="opening">Opening Check</SelectItem>
                        <SelectItem value="midday">Shift Handover (X-Report)</SelectItem>
                        <SelectItem value="evening">Closeout (Z-Report)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="sm:col-span-1 flex justify-end pt-4 sm:pt-0">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                      onClick={() => handleRemoveCheckpoint(cp.id)}
                      title="Remove checkpoint"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between pt-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-xs text-muted-foreground"
                onClick={() => setEditableCheckpoints(DEFAULT_CASHBOX_CHECKPOINTS)}
              >
                <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                Reset to 3 Default Checkpoints
              </Button>
              <Button onClick={handleSaveSchedule} disabled={isSavingSchedule}>
                {isSavingSchedule && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Save Schedule
              </Button>
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
