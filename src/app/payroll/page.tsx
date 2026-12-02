'use client';

import React, { useState, useMemo } from 'react';
import PageHeader from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  ChevronLeft,
  ChevronRight,
  PlusCircle,
  Calculator,
  Printer,
  Pencil,
  Trash2,
  CheckCircle,
  CreditCard,
  Building2,
  Receipt,
  RotateCcw,
  Search,
  DollarSign,
  Calendar,
  Layers,
  FileText
} from 'lucide-react';
import { format, addMonths, subMonths, parseISO } from 'date-fns';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, where, orderBy, doc, writeBatch, serverTimestamp, deleteDoc } from 'firebase/firestore';
import type { PayrollRecord, Staff, TaxObligation, TaxPayment, Expense, Transaction } from '@/lib/types';
import { usePayrollConfig } from '@/lib/use-payroll-config';
import { calculatePayroll, calculateObligations, PayrollInput } from '@/lib/payroll-helpers';
import { formatCurrency } from '@/lib/app-config';
import { useToast } from '@/hooks/use-toast';
import { PaySlipModal } from '@/components/payroll/pay-slip';
import { PayrollFormModal } from '@/components/payroll/payroll-form';

export default function PayrollPage() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();
  const { config: payrollConfig } = usePayrollConfig();

  // Selected Month for the Editor
  const [currentDate, setCurrentDate] = useState<Date>(new Date());
  const period = format(currentDate, 'yyyy-MM'); // e.g. "2025-09"

  // Active Tab
  const [activeTab, setActiveTab] = useState<'editor' | 'history' | 'obligations'>('editor');

  // Modals state
  const [isFormOpen, setIsFormOpen] = useState<boolean>(false);
  const [editingRecord, setEditingRecord] = useState<PayrollRecord | null>(null);

  const [isSlipOpen, setIsSlipOpen] = useState<boolean>(false);
  const [viewingSlipRecord, setViewingSlipRecord] = useState<PayrollRecord | null>(null);

  const [isPayModalOpen, setIsPayModalOpen] = useState<boolean>(false);
  const [payingRecord, setPayingRecord] = useState<PayrollRecord | null>(null);
  const [payDate, setPayDate] = useState<string>(format(new Date(), 'yyyy-MM-dd'));
  const [payAccount, setPayAccount] = useState<'Bank Account' | 'Cash Box' | 'Owner'>('Bank Account');
  const [payMethod, setPayMethod] = useState<'Bank Transfer' | 'Cash' | 'Check'>('Bank Transfer');
  const [isPaying, setIsPaying] = useState<boolean>(false);

  // Tax Payment Modal
  const [isTaxPayModalOpen, setIsTaxPayModalOpen] = useState<boolean>(false);
  const [payingObligation, setPayingObligation] = useState<TaxObligation | null>(null);
  const [taxPayAmount, setTaxPayAmount] = useState<number>(0);
  const [taxPayDate, setTaxPayDate] = useState<string>(format(new Date(), 'yyyy-MM-dd'));
  const [taxPayAccount, setTaxPayAccount] = useState<'Bank Account' | 'Cash Box' | 'Owner'>('Bank Account');
  const [taxPayMethod, setTaxPayMethod] = useState<'Bank Transfer' | 'Check' | 'Cash'>('Bank Transfer');
  const [taxPayRef, setTaxPayRef] = useState<string>('');
  const [isSubmittingTaxPay, setIsSubmittingTaxPay] = useState<boolean>(false);

  // History Tab Filters
  const [historySearch, setHistorySearch] = useState<string>('');
  const [historyStatus, setHistoryStatus] = useState<string>('all');

  // -------------------------------------------------------------
  // DATA FETCHING
  // -------------------------------------------------------------
  const staffQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'staff'));
  }, [firestore, user]);
  const { data: allStaff } = useCollection<Staff>(staffQuery);

  // Current month's payroll records
  const monthlyPayrollQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'payroll'), where('period', '==', period));
  }, [firestore, user, period]);
  const { data: monthlyRecords, isLoading: loadingMonthly } = useCollection<PayrollRecord>(monthlyPayrollQuery);

  // All payroll records for History tab
  const allPayrollQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'payroll'), orderBy('period', 'desc'));
  }, [firestore, user]);
  const { data: allRecords, isLoading: loadingAll } = useCollection<PayrollRecord>(allPayrollQuery);

  // Tax obligations collection
  const obligationsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'tax_obligations'), orderBy('period', 'desc'));
  }, [firestore, user]);
  const { data: allObligations, isLoading: loadingObligations } = useCollection<TaxObligation>(obligationsQuery);

  // -------------------------------------------------------------
  // MONTH NAVIGATION
  // -------------------------------------------------------------
  const handlePrevMonth = () => setCurrentDate((d) => subMonths(d, 1));
  const handleNextMonth = () => setCurrentDate((d) => addMonths(d, 1));
  const handleCurrentMonth = () => setCurrentDate(new Date());

  // -------------------------------------------------------------
  // MONTHLY KPI TOTALS
  // -------------------------------------------------------------
  const monthlyTotals = useMemo(() => {
    if (!monthlyRecords || monthlyRecords.length === 0) {
      return { gross: 0, deductions: 0, net: 0, employerCost: 0, count: 0 };
    }
    return monthlyRecords.reduce(
      (acc, r) => ({
        gross: acc.gross + (r.grossSalary || 0),
        deductions: acc.deductions + (r.totalDeductions || 0),
        net: acc.net + (r.netPay || 0),
        employerCost: acc.employerCost + (r.totalEmployerCost || 0),
        count: acc.count + 1,
      }),
      { gross: 0, deductions: 0, net: 0, employerCost: 0, count: 0 }
    );
  }, [monthlyRecords]);

  // -------------------------------------------------------------
  // GENERATE PAYROLL FOR MONTH (BULK DRAFT CREATION)
  // -------------------------------------------------------------
  const handleGeneratePayroll = async () => {
    if (!firestore || !allStaff || allStaff.length === 0) {
      toast({ variant: 'destructive', title: 'No staff members found to generate payroll.' });
      return;
    }

    const activeStaff = allStaff.filter((s) => s.isActive !== false);
    const existingStaffIds = new Set(monthlyRecords?.map((r) => r.staffId) || []);

    const missingStaff = activeStaff.filter((s) => !existingStaffIds.has(s.id));
    if (missingStaff.length === 0) {
      toast({ title: 'Payroll already generated', description: `All active staff already have records for ${period}.` });
      return;
    }

    const batch = writeBatch(firestore);
    const newRecordsForCalc: any[] = [];

    for (const staff of missingStaff) {
      const baseSalary = staff.monthlySalary || (staff.hourlyRate ? staff.hourlyRate * 173.33 : 0);
      const transportAllowance = staff.transportAllowance || 0;

      const input: PayrollInput = {
        baseSalary,
        transportAllowance,
        isHeadOfHousehold: !!staff.isHeadOfHousehold,
        dependentChildren: staff.dependentChildren || 0,
        studentChildren: staff.studentChildren || 0,
        disabledChildren: staff.disabledChildren || 0,
      };

      const calc = calculatePayroll(input, payrollConfig);
      const recordId = doc(collection(firestore, 'payroll')).id;
      const recordRef = doc(firestore, 'payroll', recordId);

      const recordData: PayrollRecord = {
        id: recordId,
        staffId: staff.id,
        staffName: staff.name,
        period,
        baseSalary,
        overtimePay: 0,
        transportAllowance,
        otherAllowances: 0,
        grossSalary: calc.grossSalary,
        deductions: calc.employeeDeductions,
        incomeTax: {
          label: calc.incomeTax.label,
          amount: calc.incomeTax.monthlyTax,
        },
        solidarityTax: {
          label: calc.solidarityTax.label,
          amount: calc.solidarityTax.monthlyAmount,
        },
        totalDeductions: calc.totalDeductions,
        netPay: calc.netPay,
        employerContributions: calc.employerContributions,
        totalEmployerCost: calc.totalEmployerCost,
        isHeadOfHousehold: !!staff.isHeadOfHousehold,
        dependentChildren: staff.dependentChildren || 0,
        studentChildren: staff.studentChildren || 0,
        disabledChildren: staff.disabledChildren || 0,
        status: 'draft',
        createdAt: serverTimestamp(),
      };

      batch.set(recordRef, recordData);
      newRecordsForCalc.push(recordData);
    }

    try {
      await batch.commit();

      // Automatically sync or update tax obligations for this period
      const combinedRecords = [...(monthlyRecords || []), ...newRecordsForCalc];
      await syncTaxObligations(period, combinedRecords);

      toast({
        title: 'Payroll Generated',
        description: `Generated ${missingStaff.length} salary drafts for ${period}.`,
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error generating payroll', description: err.message });
    }
  };

  // -------------------------------------------------------------
  // SYNC / RECALCULATE TAX OBLIGATIONS
  // -------------------------------------------------------------
  const syncTaxObligations = async (targetPeriod: string, records: PayrollRecord[]) => {
    if (!firestore || records.length === 0) return;

    const calculated = calculateObligations(records as any, payrollConfig);
    const batch = writeBatch(firestore);

    for (const ob of calculated) {
      const obligationId = `${targetPeriod}_${ob.type}`;
      const obRef = doc(firestore, 'tax_obligations', obligationId);

      // Find existing obligation to preserve payments
      const existing = allObligations?.find((o) => o.id === obligationId);
      const amountPaid = existing?.amountPaid || 0;
      const balance = Math.max(0, ob.amount - amountPaid);
      const status: TaxObligation['status'] =
        balance <= 0 ? 'paid' : amountPaid > 0 ? 'partial' : 'unpaid';

      const data: Partial<TaxObligation> = {
        id: obligationId,
        period: targetPeriod,
        type: ob.type,
        label: ob.label,
        amountOwed: ob.amount,
        amountPaid,
        balance,
        status,
        payments: existing?.payments || [],
        createdAt: existing?.createdAt || serverTimestamp(),
      };

      batch.set(obRef, data, { merge: true });
    }

    await batch.commit();
  };

  // -------------------------------------------------------------
  // SAVE / EDIT PAYROLL RECORD
  // -------------------------------------------------------------
  const handleSaveRecord = async (recordData: Partial<PayrollRecord>) => {
    if (!firestore) return;
    try {
      const batch = writeBatch(firestore);
      const recordId = editingRecord?.id || doc(collection(firestore, 'payroll')).id;
      const recordRef = doc(firestore, 'payroll', recordId);

      const finalRecord = {
        ...recordData,
        id: recordId,
        period,
        updatedAt: serverTimestamp(),
        createdAt: editingRecord?.createdAt || serverTimestamp(),
      };

      batch.set(recordRef, finalRecord, { merge: true });
      await batch.commit();

      // Recalculate obligations with the updated record
      const otherRecords = (monthlyRecords || []).filter((r) => r.id !== recordId);
      await syncTaxObligations(period, [...otherRecords, finalRecord as PayrollRecord]);

      toast({
        title: editingRecord ? 'Salary Updated' : 'Salary Record Created',
        description: `Successfully saved record for ${finalRecord.staffName}.`,
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error saving salary', description: err.message });
    }
  };

  // -------------------------------------------------------------
  // DELETE RECORD
  // -------------------------------------------------------------
  const handleDeleteRecord = async (id: string, staffName: string) => {
    if (!firestore || !confirm(`Are you sure you want to delete the payroll record for ${staffName}?`)) return;
    try {
      await deleteDoc(doc(firestore, 'payroll', id));
      toast({ title: 'Record Deleted', description: `Removed payroll record for ${staffName}.` });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error deleting record', description: err.message });
    }
  };

  // -------------------------------------------------------------
  // PAY SALARY -> CREATES EXPENSE & TRANSACTION
  // -------------------------------------------------------------
  const handleOpenPayModal = (record: PayrollRecord) => {
    setPayingRecord(record);
    setPayDate(format(new Date(), 'yyyy-MM-dd'));
    setPayAccount('Bank Account');
    setPayMethod('Bank Transfer');
    setIsPayModalOpen(true);
  };

  const handleConfirmPay = async () => {
    if (!firestore || !payingRecord || !user) return;
    setIsPaying(true);

    try {
      const batch = writeBatch(firestore);

      // 1. IDs for new Expense & Transaction
      const expenseId = doc(collection(firestore, 'expenses')).id;
      const transactionId = doc(collection(firestore, 'transactions')).id;

      // 2. Create Expense in `expenses` collection
      const expenseRef = doc(firestore, 'expenses', expenseId);
      const expenseData: Partial<Expense> = {
        id: expenseId,
        date: payDate,
        amount: payingRecord.netPay,
        tvaAmount: 0,
        category: 'Salaries',
        vendor: payingRecord.staffName,
        description: `Salary Payment - ${payingRecord.staffName} (${payingRecord.period})`,
        paymentMethod: payMethod as any,
        paymentAccount: payAccount,
        isRecurring: false,
        transactionId,
        notes: `Linked to Payroll Record #${payingRecord.id}`,
        createdAt: serverTimestamp(),
      };
      batch.set(expenseRef, expenseData);

      // 3. Create Debit Transaction in `transactions` collection
      const transactionRef = doc(firestore, 'transactions', transactionId);
      const transactionData: Partial<Transaction> = {
        id: transactionId,
        amount: payingRecord.netPay,
        description: `Salary: ${payingRecord.staffName} (${payingRecord.period})`,
        category: 'Salaries',
        type: 'debit',
        paymentAccount: payAccount,
        paymentMethod: payMethod,
        referenceId: `payroll_${payingRecord.id}`,
        reconciled: false,
        date: parseISO(payDate),
      };
      batch.set(transactionRef, transactionData);

      // 4. Update PayrollRecord status to 'paid'
      const payrollRef = doc(firestore, 'payroll', payingRecord.id);
      batch.set(
        payrollRef,
        {
          status: 'paid',
          paymentDate: payDate,
          paymentAccount: payAccount,
          paymentMethod: payMethod,
          expenseId,
          transactionId,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      await batch.commit();

      toast({
        title: 'Salary Paid Successfully',
        description: `Recorded expense of ${formatCurrency(payingRecord.netPay)} from ${payAccount}.`,
      });
      setIsPayModalOpen(false);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error recording payment', description: err.message });
    } finally {
      setIsPaying(false);
    }
  };

  // -------------------------------------------------------------
  // RECORD TAX OBLIGATION PAYMENT -> CREATES EXPENSE & TRANSACTION
  // -------------------------------------------------------------
  const handleOpenTaxPayModal = (obligation: TaxObligation) => {
    setPayingObligation(obligation);
    setTaxPayAmount(obligation.balance);
    setTaxPayDate(format(new Date(), 'yyyy-MM-dd'));
    setTaxPayAccount('Bank Account');
    setTaxPayMethod('Bank Transfer');
    setTaxPayRef('');
    setIsTaxPayModalOpen(true);
  };

  const handleConfirmTaxPay = async () => {
    if (!firestore || !payingObligation || !user || taxPayAmount <= 0) return;
    setIsSubmittingTaxPay(true);

    try {
      const batch = writeBatch(firestore);

      const expenseId = doc(collection(firestore, 'expenses')).id;
      const transactionId = doc(collection(firestore, 'transactions')).id;

      // Expense Category & Vendor based on obligation type
      const isCnss = payingObligation.type === 'CNSS';
      const expenseCategory = isCnss ? 'Social Charges (CNSS)' : 'Government Taxes';
      const vendorName = isCnss ? 'CNSS' : 'Recette des Finances';

      // 1. Create Expense
      const expenseRef = doc(firestore, 'expenses', expenseId);
      const expenseData: Partial<Expense> = {
        id: expenseId,
        date: taxPayDate,
        amount: taxPayAmount,
        tvaAmount: 0,
        category: expenseCategory as any,
        vendor: vendorName,
        description: `Payment: ${payingObligation.label} (${payingObligation.period})${taxPayRef ? ` - Ref: ${taxPayRef}` : ''}`,
        paymentMethod: taxPayMethod as any,
        paymentAccount: taxPayAccount,
        isRecurring: false,
        transactionId,
        notes: `Linked to Tax Obligation #${payingObligation.id}`,
        createdAt: serverTimestamp(),
      };
      batch.set(expenseRef, expenseData);

      // 2. Create Transaction
      const transactionRef = doc(firestore, 'transactions', transactionId);
      const transactionData: Partial<Transaction> = {
        id: transactionId,
        amount: taxPayAmount,
        description: `Tax/CNSS: ${payingObligation.label} (${payingObligation.period})`,
        category: expenseCategory as any,
        type: 'debit',
        paymentAccount: taxPayAccount,
        paymentMethod: taxPayMethod,
        referenceId: taxPayRef || `tax_${payingObligation.id}`,
        reconciled: false,
        date: parseISO(taxPayDate),
      };
      batch.set(transactionRef, transactionData);

      // 3. Update TaxObligation
      const newAmountPaid = (payingObligation.amountPaid || 0) + taxPayAmount;
      const newBalance = Math.max(0, payingObligation.amountOwed - newAmountPaid);
      const newStatus: TaxObligation['status'] =
        newBalance <= 0 ? 'paid' : newAmountPaid > 0 ? 'partial' : 'unpaid';

      const newPayment: TaxPayment = {
        date: taxPayDate,
        amount: taxPayAmount,
        paymentMethod: taxPayMethod,
        paymentAccount: taxPayAccount,
        referenceNumber: taxPayRef,
        expenseId,
        transactionId,
      };

      const obligationRef = doc(firestore, 'tax_obligations', payingObligation.id);
      batch.set(
        obligationRef,
        {
          amountPaid: newAmountPaid,
          balance: newBalance,
          status: newStatus,
          payments: [...(payingObligation.payments || []), newPayment],
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      await batch.commit();

      toast({
        title: 'Tax Payment Recorded',
        description: `Recorded payment of ${formatCurrency(taxPayAmount)} for ${payingObligation.label}.`,
      });
      setIsTaxPayModalOpen(false);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error recording tax payment', description: err.message });
    } finally {
      setIsSubmittingTaxPay(false);
    }
  };

  // -------------------------------------------------------------
  // FILTERED HISTORY
  // -------------------------------------------------------------
  const filteredHistory = useMemo(() => {
    if (!allRecords) return [];
    return allRecords.filter((r) => {
      const matchSearch =
        !historySearch || r.staffName.toLowerCase().includes(historySearch.toLowerCase());
      const matchStatus = historyStatus === 'all' || r.status === historyStatus;
      return matchSearch && matchStatus;
    });
  }, [allRecords, historySearch, historyStatus]);

  // Obligations totals
  const obligationsTotals = useMemo(() => {
    if (!allObligations || allObligations.length === 0) {
      return { totalOwed: 0, totalPaid: 0, balance: 0 };
    }
    return allObligations.reduce(
      (acc, o) => ({
        totalOwed: acc.totalOwed + (o.amountOwed || 0),
        totalPaid: acc.totalPaid + (o.amountPaid || 0),
        balance: acc.balance + (o.balance || 0),
      }),
      { totalOwed: 0, totalPaid: 0, balance: 0 }
    );
  }, [allObligations]);

  return (
    <div className="flex flex-col gap-6">
      {/* PAGE HEADER */}
      <PageHeader title="Employee Payroll & Tax Management">
        {activeTab === 'editor' && (
          <div className="flex items-center gap-2">
            <div className="flex items-center border rounded-lg bg-white shadow-sm p-1">
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={handlePrevMonth}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="text-sm font-bold px-3 text-slate-800 min-w-[130px] text-center">
                {format(currentDate, 'MMMM yyyy')}
              </span>
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={handleNextMonth}>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
            <Button variant="outline" size="sm" onClick={handleCurrentMonth}>
              Today
            </Button>
            <Button
              className="bg-primary text-white shadow-md"
              onClick={handleGeneratePayroll}
              disabled={loadingMonthly}
            >
              <RotateCcw className="w-4 h-4 mr-1.5" /> Generate Payroll
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setEditingRecord(null);
                setIsFormOpen(true);
              }}
            >
              <PlusCircle className="w-4 h-4 mr-1.5" /> Add Employee
            </Button>
          </div>
        )}
      </PageHeader>

      {/* TABS NAVIGATION */}
      <Tabs value={activeTab} onValueChange={(val: any) => setActiveTab(val)} className="w-full">
        <TabsList className="grid grid-cols-3 max-w-md">
          <TabsTrigger value="editor" className="flex items-center gap-1.5 font-bold">
            <Calendar className="w-4 h-4" /> Monthly Editor
          </TabsTrigger>
          <TabsTrigger value="history" className="flex items-center gap-1.5 font-bold">
            <FileText className="w-4 h-4" /> Salary History
          </TabsTrigger>
          <TabsTrigger value="obligations" className="flex items-center gap-1.5 font-bold">
            <Layers className="w-4 h-4" /> Tax Obligations
          </TabsTrigger>
        </TabsList>

        {/* ========================================================= */}
        {/* TAB 1: MONTHLY SALARY EDITOR                              */}
        {/* ========================================================= */}
        <TabsContent value="editor" className="space-y-6 mt-4">
          {/* KPI CARDS */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="border-slate-200 shadow-sm">
              <CardHeader className="p-4 pb-2">
                <CardTitle className="text-xs uppercase font-bold text-slate-500 tracking-wider">
                  Total Gross Payroll
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 pt-0">
                <p className="text-2xl font-black text-slate-900">{formatCurrency(monthlyTotals.gross)}</p>
                <p className="text-xs text-muted-foreground mt-1">{monthlyTotals.count} active employees</p>
              </CardContent>
            </Card>

            <Card className="border-slate-200 shadow-sm">
              <CardHeader className="p-4 pb-2">
                <CardTitle className="text-xs uppercase font-bold text-slate-500 tracking-wider">
                  Total Employee Deductions
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 pt-0">
                <p className="text-2xl font-black text-red-600">-{formatCurrency(monthlyTotals.deductions)}</p>
                <p className="text-xs text-muted-foreground mt-1">CNSS, IRPP & Solidarity Tax</p>
              </CardContent>
            </Card>

            <Card className="border-emerald-200 bg-emerald-50/40 shadow-sm">
              <CardHeader className="p-4 pb-2">
                <CardTitle className="text-xs uppercase font-bold text-emerald-800 tracking-wider">
                  Total Net Salaries to Pay
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 pt-0">
                <p className="text-2xl font-black text-emerald-700">{formatCurrency(monthlyTotals.net)}</p>
                <p className="text-xs text-emerald-600 mt-1">Net disbursement required</p>
              </CardContent>
            </Card>

            <Card className="border-slate-200 shadow-sm">
              <CardHeader className="p-4 pb-2">
                <CardTitle className="text-xs uppercase font-bold text-slate-500 tracking-wider">
                  Total Employer Cost
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 pt-0">
                <p className="text-2xl font-black text-indigo-900">{formatCurrency(monthlyTotals.employerCost)}</p>
                <p className="text-xs text-muted-foreground mt-1">Gross + Employer Contributions</p>
              </CardContent>
            </Card>
          </div>

          {/* MONTHLY TABLE */}
          <Card className="shadow-sm border-slate-200 overflow-hidden">
            <CardHeader className="p-4 border-b bg-slate-50/50 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base font-bold text-slate-900">
                  Salaries for {format(currentDate, 'MMMM yyyy')}
                </CardTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Click Pay on any approved salary to record payment and register the expense.
                </p>
              </div>
              <Badge variant="outline" className="text-xs bg-white">
                {payrollConfig.systemLabel}
              </Badge>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50 text-xs">
                    <TableHead>Employee</TableHead>
                    <TableHead className="text-right">Base</TableHead>
                    <TableHead className="text-right">Overtime</TableHead>
                    <TableHead className="text-right">Allowances</TableHead>
                    <TableHead className="text-right font-bold">Gross</TableHead>
                    <TableHead className="text-right text-red-600">Deductions</TableHead>
                    <TableHead className="text-right font-bold text-emerald-700">Net Pay</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Paid Date</TableHead>
                    <TableHead>Source</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loadingMonthly && (
                    <TableRow>
                      <TableCell colSpan={11} className="text-center py-8 text-slate-500 italic text-sm">
                        Loading salaries for {period}...
                      </TableCell>
                    </TableRow>
                  )}

                  {!loadingMonthly && (!monthlyRecords || monthlyRecords.length === 0) && (
                    <TableRow>
                      <TableCell colSpan={11} className="text-center py-12 text-slate-500">
                        <Calculator className="w-10 h-10 mx-auto text-slate-300 mb-3" />
                        <p className="font-semibold text-slate-700">No salary records generated for {period}</p>
                        <p className="text-xs text-muted-foreground mt-1">
                          Click "Generate Payroll" above to automatically create salary drafts for active employees.
                        </p>
                      </TableCell>
                    </TableRow>
                  )}

                  {!loadingMonthly &&
                    monthlyRecords?.map((record) => {
                      const isPaid = record.status === 'paid';
                      const allowancesTotal =
                        (record.transportAllowance || 0) + (record.otherAllowances || 0);

                      return (
                        <TableRow key={record.id} className="text-xs hover:bg-slate-50/80">
                          <TableCell className="font-bold text-slate-900">{record.staffName}</TableCell>
                          <TableCell className="text-right text-slate-600 font-medium">
                            {formatCurrency(record.baseSalary)}
                          </TableCell>
                          <TableCell className="text-right text-slate-600">
                            {record.overtimePay > 0 ? formatCurrency(record.overtimePay) : '—'}
                          </TableCell>
                          <TableCell className="text-right text-slate-600">
                            {allowancesTotal > 0 ? formatCurrency(allowancesTotal) : '—'}
                          </TableCell>
                          <TableCell className="text-right font-bold text-slate-900">
                            {formatCurrency(record.grossSalary)}
                          </TableCell>
                          <TableCell className="text-right font-medium text-red-600">
                            -{formatCurrency(record.totalDeductions)}
                          </TableCell>
                          <TableCell className="text-right font-black text-emerald-700 text-sm">
                            {formatCurrency(record.netPay)}
                          </TableCell>
                          <TableCell>
                            <Badge
                              className={
                                isPaid
                                  ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                  : record.status === 'approved'
                                  ? 'bg-blue-100 text-blue-800 border-blue-300'
                                  : 'bg-amber-100 text-amber-800 border-amber-300'
                              }
                              variant="outline"
                            >
                              {record.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-slate-600 font-medium">
                            {record.paymentDate || '—'}
                          </TableCell>
                          <TableCell>
                            {record.paymentAccount ? (
                              <span className="text-[11px] font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                                {record.paymentAccount}
                              </span>
                            ) : (
                              '—'
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              {!isPaid && (
                                <Button
                                  size="sm"
                                  className="h-7 px-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                                  onClick={() => handleOpenPayModal(record)}
                                >
                                  <CheckCircle className="w-3.5 h-3.5 mr-1" /> Pay
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 text-slate-700"
                                onClick={() => {
                                  setViewingSlipRecord(record);
                                  setIsSlipOpen(true);
                                }}
                                title="Print Pay Slip"
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 px-2 text-slate-700"
                                onClick={() => {
                                  setEditingRecord(record);
                                  setIsFormOpen(true);
                                }}
                                title="Edit Record"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 px-2 text-red-500 hover:text-red-700 hover:bg-red-50"
                                onClick={() => handleDeleteRecord(record.id, record.staffName)}
                                title="Delete Record"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ========================================================= */}
        {/* TAB 2: SALARY HISTORY                                     */}
        {/* ========================================================= */}
        <TabsContent value="history" className="space-y-4 mt-4">
          <Card className="shadow-sm border-slate-200">
            <CardHeader className="p-4 pb-2 border-b bg-slate-50/50 flex flex-row items-center justify-between flex-wrap gap-4">
              <div>
                <CardTitle className="text-base font-bold text-slate-900">Historical Salary Records</CardTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Complete archive of all monthly salaries, disbursement dates, and payment accounts.
                </p>
              </div>

              {/* Filters */}
              <div className="flex items-center gap-3">
                <div className="relative w-48">
                  <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
                  <Input
                    placeholder="Search employee..."
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    className="pl-8 h-9 text-xs"
                  />
                </div>
                <Select value={historyStatus} onValueChange={setHistoryStatus}>
                  <SelectTrigger className="h-9 w-32 text-xs">
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="paid">Paid</SelectItem>
                    <SelectItem value="approved">Approved</SelectItem>
                    <SelectItem value="draft">Draft</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50 text-xs">
                    <TableHead>Period</TableHead>
                    <TableHead>Employee</TableHead>
                    <TableHead className="text-right">Gross</TableHead>
                    <TableHead className="text-right text-red-600">Deductions</TableHead>
                    <TableHead className="text-right font-bold text-emerald-700">Net Pay</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Payment Date</TableHead>
                    <TableHead>Payment Source</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loadingAll && (
                    <TableRow>
                      <TableCell colSpan={9} className="text-center py-8 text-slate-500 italic text-sm">
                        Loading salary history...
                      </TableCell>
                    </TableRow>
                  )}

                  {!loadingAll && filteredHistory.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={9} className="text-center py-8 text-slate-500 text-sm">
                        No historical payroll records found matching your filters.
                      </TableCell>
                    </TableRow>
                  )}

                  {!loadingAll &&
                    filteredHistory.map((record) => (
                      <TableRow key={record.id} className="text-xs hover:bg-slate-50/80">
                        <TableCell className="font-semibold text-slate-900">{record.period}</TableCell>
                        <TableCell className="font-bold">{record.staffName}</TableCell>
                        <TableCell className="text-right font-medium">
                          {formatCurrency(record.grossSalary)}
                        </TableCell>
                        <TableCell className="text-right font-medium text-red-600">
                          -{formatCurrency(record.totalDeductions)}
                        </TableCell>
                        <TableCell className="text-right font-bold text-emerald-700">
                          {formatCurrency(record.netPay)}
                        </TableCell>
                        <TableCell>
                          <Badge
                            className={
                              record.status === 'paid'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-100 text-slate-700'
                            }
                            variant="outline"
                          >
                            {record.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-medium text-slate-700">{record.paymentDate || '—'}</TableCell>
                        <TableCell>
                          {record.paymentAccount ? (
                            <span className="bg-slate-100 text-slate-700 text-[11px] px-2 py-0.5 rounded font-medium">
                              {record.paymentAccount}
                            </span>
                          ) : (
                            '—'
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs"
                            onClick={() => {
                              setViewingSlipRecord(record);
                              setIsSlipOpen(true);
                            }}
                          >
                            <Printer className="w-3.5 h-3.5 mr-1" /> Pay Slip
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ========================================================= */}
        {/* TAB 3: TAX & CNSS OBLIGATIONS TRACKER                     */}
        {/* ========================================================= */}
        <TabsContent value="obligations" className="space-y-6 mt-4">
          {/* OBLIGATION SUMMARY CARDS */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card className="border-red-200 bg-red-50/30 shadow-sm">
              <CardHeader className="p-4 pb-2">
                <CardTitle className="text-xs uppercase font-bold text-red-800 tracking-wider">
                  Outstanding Tax & CNSS Owed
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 pt-0">
                <p className="text-2xl font-black text-red-700">{formatCurrency(obligationsTotals.balance)}</p>
                <p className="text-xs text-red-600 mt-1">Pending remittance to authorities</p>
              </CardContent>
            </Card>

            <Card className="border-emerald-200 bg-emerald-50/30 shadow-sm">
              <CardHeader className="p-4 pb-2">
                <CardTitle className="text-xs uppercase font-bold text-emerald-800 tracking-wider">
                  Total Remitted / Paid
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 pt-0">
                <p className="text-2xl font-black text-emerald-700">
                  {formatCurrency(obligationsTotals.totalPaid)}
                </p>
                <p className="text-xs text-emerald-600 mt-1">Paid to CNSS & Recette des Finances</p>
              </CardContent>
            </Card>

            <Card className="border-slate-200 shadow-sm">
              <CardHeader className="p-4 pb-2">
                <CardTitle className="text-xs uppercase font-bold text-slate-500 tracking-wider">
                  Total Cumulative Obligations
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 pt-0">
                <p className="text-2xl font-black text-slate-900">
                  {formatCurrency(obligationsTotals.totalOwed)}
                </p>
                <p className="text-xs text-muted-foreground mt-1">Sum of all generated payroll taxes</p>
              </CardContent>
            </Card>
          </div>

          {/* OBLIGATIONS TABLE */}
          <Card className="shadow-sm border-slate-200">
            <CardHeader className="p-4 border-b bg-slate-50/50 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base font-bold text-slate-900">
                  Social Charges & Tax Obligations
                </CardTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Keep a running tab of CNSS and government taxes owed, and record payments directly into expenses.
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  if (monthlyRecords && monthlyRecords.length > 0) {
                    syncTaxObligations(period, monthlyRecords);
                    toast({ title: 'Obligations Synced', description: `Recalculated obligations for ${period}.` });
                  } else {
                    toast({ title: 'No records', description: `Generate payroll for ${period} first.` });
                  }
                }}
              >
                <RotateCcw className="w-3.5 h-3.5 mr-1.5" /> Sync {period} Obligations
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50 text-xs">
                    <TableHead>Period</TableHead>
                    <TableHead>Tax / Obligation Type</TableHead>
                    <TableHead className="text-right">Amount Owed</TableHead>
                    <TableHead className="text-right font-medium text-emerald-700">Amount Paid</TableHead>
                    <TableHead className="text-right font-bold text-red-600">Balance Owed</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Recent Payment Date</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loadingObligations && (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center py-8 text-slate-500 italic text-sm">
                        Loading tax obligations...
                      </TableCell>
                    </TableRow>
                  )}

                  {!loadingObligations && (!allObligations || allObligations.length === 0) && (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center py-8 text-slate-500 text-sm">
                        No tax obligations recorded yet. Generate payroll for a month to begin tracking.
                      </TableCell>
                    </TableRow>
                  )}

                  {!loadingObligations &&
                    allObligations?.map((ob) => {
                      const isFullyPaid = ob.balance <= 0;
                      const lastPayment =
                        ob.payments && ob.payments.length > 0
                          ? ob.payments[ob.payments.length - 1]
                          : null;

                      return (
                        <TableRow key={ob.id} className="text-xs hover:bg-slate-50/80">
                          <TableCell className="font-bold text-slate-900">{ob.period}</TableCell>
                          <TableCell className="font-medium text-slate-800">{ob.label}</TableCell>
                          <TableCell className="text-right font-medium">
                            {formatCurrency(ob.amountOwed)}
                          </TableCell>
                          <TableCell className="text-right font-medium text-emerald-700">
                            {formatCurrency(ob.amountPaid)}
                          </TableCell>
                          <TableCell className="text-right font-black text-red-600 text-sm">
                            {formatCurrency(ob.balance)}
                          </TableCell>
                          <TableCell>
                            <Badge
                              className={
                                isFullyPaid
                                  ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                  : ob.amountPaid > 0
                                  ? 'bg-amber-100 text-amber-800 border-amber-300'
                                  : 'bg-red-100 text-red-800 border-red-300'
                              }
                              variant="outline"
                            >
                              {ob.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-slate-600 font-medium">
                            {lastPayment ? `${lastPayment.date} (${lastPayment.paymentAccount})` : '—'}
                          </TableCell>
                          <TableCell className="text-right">
                            {!isFullyPaid ? (
                              <Button
                                size="sm"
                                className="h-7 px-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                                onClick={() => handleOpenTaxPayModal(ob)}
                              >
                                <CheckCircle className="w-3.5 h-3.5 mr-1" /> Record Payment
                              </Button>
                            ) : (
                              <Badge variant="outline" className="text-[11px] text-emerald-700 border-emerald-300">
                                Fully Paid
                              </Badge>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* ----------------------------------------------------------- */}
      {/* MODAL 1: PAY SALARY DIALOG                                  */}
      {/* ----------------------------------------------------------- */}
      <Dialog open={isPayModalOpen} onOpenChange={setIsPayModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-emerald-600" />
              Pay Salary — {payingRecord?.staffName}
            </DialogTitle>
            <DialogDescription>
              Mark this salary as paid and automatically register the expenditure in your accounting expenses.
            </DialogDescription>
          </DialogHeader>

          {payingRecord && (
            <div className="space-y-4 text-xs">
              <div className="bg-emerald-50 border border-emerald-300 p-3 rounded-lg text-center">
                <p className="text-slate-600 text-[11px] uppercase font-bold">Net Amount to Pay</p>
                <p className="text-2xl font-black text-emerald-700 mt-0.5">
                  {formatCurrency(payingRecord.netPay)}
                </p>
              </div>

              <div className="space-y-2">
                <Label>Payment Date</Label>
                <Input
                  type="date"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label>Payment Source (Where was money drawn from?)</Label>
                <Select
                  value={payAccount}
                  onValueChange={(val: any) => setPayAccount(val)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Bank Account">Bank Account</SelectItem>
                    <SelectItem value="Cash Box">Cash Box</SelectItem>
                    <SelectItem value="Owner">Owner</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Payment Method</Label>
                <Select
                  value={payMethod}
                  onValueChange={(val: any) => setPayMethod(val)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                    <SelectItem value="Cash">Cash</SelectItem>
                    <SelectItem value="Check">Check</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          <DialogFooter className="pt-3 border-t">
            <Button variant="outline" onClick={() => setIsPayModalOpen(false)}>
              Cancel
            </Button>
            <Button
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              onClick={handleConfirmPay}
              disabled={isPaying}
            >
              {isPaying ? 'Recording...' : 'Confirm & Record Expense'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ----------------------------------------------------------- */}
      {/* MODAL 2: RECORD TAX / CNSS PAYMENT DIALOG                    */}
      {/* ----------------------------------------------------------- */}
      <Dialog open={isTaxPayModalOpen} onOpenChange={setIsTaxPayModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Receipt className="w-5 h-5 text-emerald-600" />
              Record Tax Payment — {payingObligation?.label}
            </DialogTitle>
            <DialogDescription>
              Record a payment to CNSS or tax authorities. This creates an expense and ledger debit.
            </DialogDescription>
          </DialogHeader>

          {payingObligation && (
            <div className="space-y-4 text-xs">
              <div className="bg-slate-50 border p-3 rounded-lg flex justify-between items-center">
                <div>
                  <p className="text-slate-500 font-bold uppercase text-[10px]">Period</p>
                  <p className="font-bold text-slate-800">{payingObligation.period}</p>
                </div>
                <div className="text-right">
                  <p className="text-slate-500 font-bold uppercase text-[10px]">Remaining Balance</p>
                  <p className="font-bold text-red-600 text-sm">{formatCurrency(payingObligation.balance)}</p>
                </div>
              </div>

              <div className="space-y-2">
                <Label>Amount to Pay</Label>
                <Input
                  type="number"
                  step="0.001"
                  value={taxPayAmount || ''}
                  onChange={(e) => setTaxPayAmount(parseFloat(e.target.value) || 0)}
                />
                <span className="text-[11px] text-muted-foreground">
                  You can pay the full amount or a partial balance.
                </span>
              </div>

              <div className="space-y-2">
                <Label>Payment Date</Label>
                <Input
                  type="date"
                  value={taxPayDate}
                  onChange={(e) => setTaxPayDate(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Payment Source</Label>
                  <Select
                    value={taxPayAccount}
                    onValueChange={(val: any) => setTaxPayAccount(val)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Bank Account">Bank Account</SelectItem>
                      <SelectItem value="Cash Box">Cash Box</SelectItem>
                      <SelectItem value="Owner">Owner</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label>Payment Method</Label>
                  <Select
                    value={taxPayMethod}
                    onValueChange={(val: any) => setTaxPayMethod(val)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                      <SelectItem value="Check">Check</SelectItem>
                      <SelectItem value="Cash">Cash</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2">
                <Label>Government Receipt # / Reference (Optional)</Label>
                <Input
                  placeholder="e.g. Quittance #12345 or Virement ref"
                  value={taxPayRef}
                  onChange={(e) => setTaxPayRef(e.target.value)}
                />
              </div>
            </div>
          )}

          <DialogFooter className="pt-3 border-t">
            <Button variant="outline" onClick={() => setIsTaxPayModalOpen(false)}>
              Cancel
            </Button>
            <Button
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              onClick={handleConfirmTaxPay}
              disabled={isSubmittingTaxPay || taxPayAmount <= 0}
            >
              {isSubmittingTaxPay ? 'Recording...' : 'Confirm & Record Expense'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ----------------------------------------------------------- */}
      {/* MODAL 3: EDIT / ADD PAYROLL RECORD                          */}
      {/* ----------------------------------------------------------- */}
      <PayrollFormModal
        record={editingRecord}
        staffList={allStaff || []}
        period={period}
        config={payrollConfig}
        isOpen={isFormOpen}
        onOpenChange={setIsFormOpen}
        onSave={handleSaveRecord}
      />

      {/* ----------------------------------------------------------- */}
      {/* MODAL 4: PRINT PAY SLIP                                     */}
      {/* ----------------------------------------------------------- */}
      <PaySlipModal
        record={viewingSlipRecord}
        config={payrollConfig}
        isOpen={isSlipOpen}
        onOpenChange={setIsSlipOpen}
      />
    </div>
  );
}
