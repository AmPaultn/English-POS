'use client';

import { useState, useMemo, useEffect } from 'react';
import PageHeader from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "@/components/ui/tabs";
import {
  DollarSign,
  ArrowUpCircle,
  ArrowDownCircle,
  PlusCircle,
  Loader2,
  Users,
  User,
  HandCoins,
  Building,
  CreditCard,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, orderBy, addDoc, serverTimestamp, doc, deleteDoc, writeBatch, where, getDocs } from 'firebase/firestore';
import type { Transaction, TransactionCategory, Owner, Expense } from '@/lib/types';
import { isOwnerCreditEntry, isDebitExpense, buildExpenseFromTransaction } from '@/lib/expense-sync';
import { cn } from '@/lib/utils';
import { Badge as BadgeUI } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { v4 as uuidv4 } from 'uuid';
import { TransactionCategories } from '@/lib/types';
import { DataTableRowActions } from '@/components/data-table-row-actions';
import { EditTransactionForm } from '@/components/ledgers/edit-transaction-form';
import { parseISO, format } from 'date-fns';

const transactionSchema = z.object({
  ownerId: z.string().min(1, 'Please select an owner.'),
  amount: z.coerce.number().min(0.01, 'Amount must be greater than 0.'),
  description: z.string().min(3, 'A description is required.'),
  type: z.enum(['credit', 'debit']),
  category: z.custom<TransactionCategory>((val) => TransactionCategories.includes(val as TransactionCategory), {
    message: 'Invalid category',
  }),
});

function NewOwnerTransactionForm({
  owners,
  defaultOwnerId,
  onTransactionAdded,
}: {
  owners: Owner[] | undefined;
  defaultOwnerId?: string;
  onTransactionAdded: () => void;
}) {
  const [isLoading, setIsLoading] = useState(false);
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  const form = useForm<z.infer<typeof transactionSchema>>({
    resolver: zodResolver(transactionSchema),
    defaultValues: {
      ownerId: defaultOwnerId || (owners && owners.length > 0 ? owners[0].id : 'owner_default'),
      amount: 0,
      description: '',
      type: 'credit',
      category: 'Owner Contribution',
    },
  });

  const type = form.watch('type');

  useEffect(() => {
    if (type === 'credit') {
      form.setValue('category', 'Owner Contribution');
    } else {
      const currentCategory = form.getValues('category');
      if (currentCategory === 'Owner Contribution') {
        form.setValue('category', 'Owner Draw');
      }
    }
  }, [type, form]);

  const debitCategories = TransactionCategories.filter(
    (c) => !['Sales', 'Owner Contribution', 'Transfer'].includes(c)
  );

  async function onSubmit(values: z.infer<typeof transactionSchema>) {
    if (!firestore || !user) {
      toast({ variant: 'destructive', title: 'Error', description: 'Could not process transaction.' });
      return;
    }
    setIsLoading(true);
    try {
      const selectedOwner = owners?.find((o) => o.id === values.ownerId);
      const ownerName = selectedOwner ? selectedOwner.name : 'Owner';

      const batch = writeBatch(firestore);
      const txRef = doc(collection(firestore, 'transactions'));
      batch.set(txRef, {
        ...values,
        ownerId: values.ownerId,
        ownerName: ownerName,
        date: serverTimestamp(),
        reconciled: false,
        paymentAccount: 'Owner',
        referenceId: `manual_owner_${uuidv4().substring(0, 8)}`,
      });

      if (isDebitExpense(values.type, values.category)) {
        const expRef = doc(collection(firestore, 'expenses'));
        batch.set(expRef, {
          ...buildExpenseFromTransaction({
            id: txRef.id,
            amount: values.amount,
            description: values.description,
            category: values.category,
            paymentAccount: 'Owner',
            ownerId: values.ownerId,
            ownerName,
            date: new Date(),
          }),
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit();
      toast({ title: 'Success', description: 'Transaction recorded.' });
      onTransactionAdded();
      form.reset();
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Error', description: error.message });
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <FormField
          control={form.control}
          name="ownerId"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Owner / Partner</FormLabel>
              <Select onValueChange={field.onChange} defaultValue={field.value}>
                <FormControl>
                  <SelectTrigger><SelectValue placeholder="Select owner..." /></SelectTrigger>
                </FormControl>
                <SelectContent>
                  {owners && owners.length > 0 ? (
                    owners.map((o) => (
                      <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>
                    ))
                  ) : (
                    <SelectItem value="owner_default">General Owner</SelectItem>
                  )}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="amount"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Amount (TND)</FormLabel>
              <FormControl><Input type="number" step="0.01" {...field} /></FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="description"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Description</FormLabel>
              <FormControl><Textarea placeholder="e.g., Working capital injection, personal withdrawal" {...field} /></FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <div className="grid grid-cols-2 gap-4">
          <FormField
            control={form.control}
            name="type"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Type</FormLabel>
                <Select onValueChange={field.onChange} defaultValue={field.value}>
                  <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                  <SelectContent>
                    <SelectItem value="credit">Credit (Contribution / Owed to Owner)</SelectItem>
                    <SelectItem value="debit">Debit (Draw / Cash Repaid)</SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="category"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Category</FormLabel>
                <Select onValueChange={field.onChange} value={field.value}>
                  <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                  <SelectContent>
                    {type === 'credit' ? (
                      <SelectItem value="Owner Contribution">Owner Contribution</SelectItem>
                    ) : (
                      debitCategories.map((cat) => (
                        <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        <Button type="submit" disabled={isLoading} className="w-full">
          {isLoading ? <Loader2 className="animate-spin" /> : 'Record Transaction'}
        </Button>
      </form>
    </Form>
  );
}

export default function OwnerLedgerPage() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState<string>('all');
  const [isTxnModalOpen, setIsTxnModalOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);

  // Settlement / Reimbursement Modal
  const [isSettleModalOpen, setIsSettleModalOpen] = useState(false);
  const [settleOwnerId, setSettleOwnerId] = useState('');
  const [settleAmount, setSettleAmount] = useState('');
  const [settleAccount, setSettleAccount] = useState<'Cash Box' | 'Bank Account'>('Cash Box');
  const [settleDate, setSettleDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [settleNotes, setSettleNotes] = useState('');
  const [isSubmittingSettle, setIsSubmittingSettle] = useState(false);

  // 1. Fetch Owners
  const ownersQuery = useMemoFirebase(() => {
    if (!firestore) return null;
    return query(collection(firestore, 'owners'), orderBy('name', 'asc'));
  }, [firestore]);
  const { data: owners, isLoading: isLoadingOwners } = useCollection<Owner>(ownersQuery);

  // 2. Fetch Transactions
  const transactionsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'transactions'), orderBy('date', 'desc'));
  }, [firestore, user]);
  const { data: allTransactions, isLoading: isLoadingTransactions } = useCollection<Transaction>(transactionsQuery);

  // 3. Fetch Expenses (to show staff & owner pending reimbursements)
  const expensesQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'expenses'), orderBy('date', 'desc'));
  }, [firestore, user]);
  const { data: allExpenses } = useCollection<Expense>(expensesQuery);

  const ownerTransactions = useMemo(() => {
    return allTransactions?.filter((tx) => tx.paymentAccount === 'Owner') || [];
  }, [allTransactions]);

  // Tab Filtering
  const filteredTransactions = useMemo(() => {
    if (activeTab === 'all') return ownerTransactions;
    if (activeTab === 'staff') {
      return ownerTransactions.filter((tx) => tx.ownerName?.startsWith('Staff:'));
    }
    // Specific Owner tab
    const targetOwner = owners?.find((o) => o.id === activeTab);
    return ownerTransactions.filter((tx) => {
      if (tx.ownerId === activeTab) return true;
      if (!tx.ownerId && targetOwner && tx.ownerName === targetOwner.name) return true;
      // Default fallback for legacy transactions without ownerId
      if (!tx.ownerId && owners && owners.length > 0 && owners[0].id === activeTab) return true;
      return false;
    });
  }, [ownerTransactions, activeTab, owners]);

  // Selected tab balance metrics
  const stats = useMemo(() => {
    let creditTotal = 0;
    let debitTotal = 0;

    filteredTransactions.forEach((tx) => {
      if (isOwnerCreditEntry(tx)) creditTotal += tx.amount;
      else debitTotal += tx.amount;
    });

    const netBalance = creditTotal - debitTotal;
    return { creditTotal, debitTotal, netBalance };
  }, [filteredTransactions]);

  // Staff reimbursements list
  const staffPendingExpenses = useMemo(() => {
    return allExpenses?.filter((e) => e.paidByType === 'staff' && e.reimbursementStatus === 'pending') || [];
  }, [allExpenses]);

  const staffSettledExpenses = useMemo(() => {
    return allExpenses?.filter((e) => e.paidByType === 'staff' && e.reimbursementStatus === 'reimbursed') || [];
  }, [allExpenses]);

  const handleDeleteTransaction = async (id: string) => {
    if (!firestore) return;
    try {
      const batch = writeBatch(firestore);
      const targetTx = allTransactions?.find((t) => t.id === id);
      batch.delete(doc(firestore, 'transactions', id));

      // Delete any mirrored expense record
      const expSnap = await getDocs(
        query(collection(firestore, 'expenses'), where('transactionId', '==', id))
      );
      expSnap.docs.forEach((d) => batch.delete(d.ref));

      // If this was a paired settlement/repayment/transfer leg, also delete its counterpart leg
      if (
        targetTx?.referenceId &&
        (targetTx.referenceId.startsWith('repay_') ||
          targetTx.referenceId.startsWith('reimb_') ||
          targetTx.referenceId.startsWith('xfer_') ||
          targetTx.referenceId.startsWith('owner_draw_'))
      ) {
        const pairSnap = await getDocs(
          query(collection(firestore, 'transactions'), where('referenceId', '==', targetTx.referenceId))
        );
        pairSnap.docs.forEach((d) => batch.delete(d.ref));
      }

      await batch.commit();
      toast({ title: 'Success', description: 'Transaction deleted.' });
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Error', description: error.message });
    }
  };

  // Open Settle dialog
  const openSettleModal = (ownerIdToSettle?: string) => {
    const targetId = ownerIdToSettle || (activeTab !== 'all' && activeTab !== 'staff' ? activeTab : owners?.[0]?.id || '');
    setSettleOwnerId(targetId);
    setSettleAccount('Cash Box');
    setSettleDate(format(new Date(), 'yyyy-MM-dd'));
    setSettleNotes('');
    
    // Default amount to current balance if positive
    if (stats.netBalance > 0) {
      setSettleAmount(stats.netBalance.toFixed(2));
    } else {
      setSettleAmount('');
    }
    setIsSettleModalOpen(true);
  };

  // Execute Settlement / Payout
  const handleConfirmSettle = async () => {
    if (!firestore || !settleOwnerId) return;
    const amountNum = parseFloat(settleAmount);
    if (isNaN(amountNum) || amountNum <= 0) {
      toast({ variant: 'destructive', title: 'Invalid amount', description: 'Please enter a valid payout amount.' });
      return;
    }

    const selectedOwner = owners?.find((o) => o.id === settleOwnerId);
    const ownerName = selectedOwner ? selectedOwner.name : 'Owner';

    setIsSubmittingSettle(true);
    try {
      const batch = writeBatch(firestore);

      // 1. Transaction in Payout Account (Cash Box or Bank Account)
      const payoutTxRef = doc(collection(firestore, 'transactions'));
      batch.set(payoutTxRef, {
        amount: amountNum,
        description: `Owner Repayment / Draw to ${ownerName}${settleNotes ? ` - ${settleNotes}` : ''}`,
        category: 'Owner Draw',
        type: 'debit',
        paymentAccount: settleAccount,
        date: parseISO(settleDate),
        reconciled: false,
        referenceId: `repay_${Math.random().toString(36).substring(2, 10)}`,
        ownerId: settleOwnerId,
        ownerName: ownerName,
      });

      // 2. Offsetting Transaction in Owner Account (reduces what business owes owner)
      const ownerTxRef = doc(collection(firestore, 'transactions'));
      batch.set(ownerTxRef, {
        amount: amountNum,
        description: `Repayment received from ${settleAccount}${settleNotes ? ` - ${settleNotes}` : ''}`,
        category: 'Owner Draw',
        type: 'debit',
        paymentAccount: 'Owner',
        date: parseISO(settleDate),
        reconciled: false,
        referenceId: `owner_draw_${Math.random().toString(36).substring(2, 10)}`,
        ownerId: settleOwnerId,
        ownerName: ownerName,
      });

      await batch.commit();
      toast({ title: 'Settlement Complete', description: `Recorded ${amountNum.toFixed(2)} TND payout to ${ownerName} via ${settleAccount}.` });
      setIsSettleModalOpen(false);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err.message });
    } finally {
      setIsSubmittingSettle(false);
    }
  };

  const isLoading = isLoadingTransactions || isLoadingOwners;

  return (
    <>
      <div className="flex flex-col gap-6">
        <PageHeader title="Owners & Reimbursement Ledger">
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="outline"
              onClick={() => openSettleModal()}
              className="gap-2 border-emerald-300 text-emerald-800 hover:bg-emerald-50"
            >
              <HandCoins className="h-4 w-4 text-emerald-600" />
              Settle Owner / Repay
            </Button>

            <Dialog open={isTxnModalOpen} onOpenChange={setIsTxnModalOpen}>
              <DialogTrigger asChild>
                <Button className="gap-2">
                  <PlusCircle className="h-4 w-4" />
                  Add Transaction
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-md">
                <DialogHeader>
                  <DialogTitle>Record Owner Transaction</DialogTitle>
                  <DialogDescription>
                    Record personal capital contributions, loans, or draws for a partner.
                  </DialogDescription>
                </DialogHeader>
                <NewOwnerTransactionForm
                  owners={owners || undefined}
                  defaultOwnerId={activeTab !== 'all' && activeTab !== 'staff' ? activeTab : undefined}
                  onTransactionAdded={() => setIsTxnModalOpen(false)}
                />
              </DialogContent>
            </Dialog>
          </div>
        </PageHeader>

        {/* Partner & Staff Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="bg-slate-100 p-1 rounded-xl flex flex-wrap h-auto gap-1">
            <TabsTrigger value="all" className="rounded-lg text-xs font-semibold px-4 py-2">
              <Users className="w-3.5 h-3.5 mr-1.5" /> All Partners (Consolidated)
            </TabsTrigger>
            {owners?.map((owner) => (
              <TabsTrigger key={owner.id} value={owner.id} className="rounded-lg text-xs font-semibold px-4 py-2">
                <User className="w-3.5 h-3.5 mr-1.5" /> {owner.name}
              </TabsTrigger>
            ))}
            <TabsTrigger value="staff" className="rounded-lg text-xs font-semibold px-4 py-2 text-blue-800">
              <Clock className="w-3.5 h-3.5 mr-1.5" /> Staff Reimbursements
              {staffPendingExpenses.length > 0 && (
                <span className="ml-1.5 px-1.5 py-0.2 rounded-full bg-amber-500 text-white text-[10px]">
                  {staffPendingExpenses.length}
                </span>
              )}
            </TabsTrigger>
          </TabsList>

          {/* Balance Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-6">
            <Card className="border-none shadow-md bg-white">
              <CardHeader className="pb-2">
                <CardTitle className="text-xs uppercase text-slate-400 font-bold flex items-center justify-between">
                  <span>Current Balance (Owed by Business)</span>
                  <DollarSign className="h-4 w-4 text-emerald-600" />
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className={cn("text-3xl font-black font-mono", stats.netBalance >= 0 ? "text-emerald-700" : "text-red-600")}>
                  {isLoading ? '...' : `${stats.netBalance.toFixed(2)} TND`}
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  {stats.netBalance >= 0 ? 'Business owes partner capital' : 'Partner has net drawings'}
                </p>
              </CardContent>
            </Card>

            <Card className="border-none shadow-md bg-white">
              <CardHeader className="pb-2">
                <CardTitle className="text-xs uppercase text-slate-400 font-bold flex items-center justify-between">
                  <span>Total Contributed / Spent</span>
                  <ArrowUpCircle className="h-4 w-4 text-green-500" />
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-black font-mono text-slate-800">
                  {isLoading ? '...' : `${stats.creditTotal.toFixed(2)} TND`}
                </div>
                <p className="text-xs text-slate-400 mt-1">Injections & out-of-pocket expenses</p>
              </CardContent>
            </Card>

            <Card className="border-none shadow-md bg-white">
              <CardHeader className="pb-2">
                <CardTitle className="text-xs uppercase text-slate-400 font-bold flex items-center justify-between">
                  <span>Total Drawn / Repaid</span>
                  <ArrowDownCircle className="h-4 w-4 text-red-500" />
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-black font-mono text-slate-800">
                  {isLoading ? '...' : `${stats.debitTotal.toFixed(2)} TND`}
                </div>
                <p className="text-xs text-slate-400 mt-1">Cash reimbursements & drawings</p>
              </CardContent>
            </Card>
          </div>

          {/* Transactions Table */}
          <Card className="border-none shadow-md mt-6 overflow-hidden">
            <CardHeader className="bg-white border-b">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base font-bold text-slate-800">
                    {activeTab === 'all'
                      ? 'Consolidated Partner Account Movements'
                      : activeTab === 'staff'
                      ? 'Staff Out-of-Pocket Reimbursement History'
                      : `${owners?.find((o) => o.id === activeTab)?.name || 'Partner'} Ledger`}
                  </CardTitle>
                  <CardDescription>
                    Auditable record of personal contributions, draws, and reimbursements.
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader className="bg-slate-50">
                  <TableRow>
                    <TableHead className="font-bold text-xs">Date</TableHead>
                    <TableHead className="font-bold text-xs">Owner / Payer</TableHead>
                    <TableHead className="font-bold text-xs">Description</TableHead>
                    <TableHead className="font-bold text-xs">Type</TableHead>
                    <TableHead className="font-bold text-xs">Category</TableHead>
                    <TableHead className="font-bold text-xs text-right">Amount</TableHead>
                    <TableHead className="font-bold text-xs text-right pr-6">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading && (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-10 text-slate-400 text-sm italic">
                        <Loader2 className="inline mr-2 h-4 w-4 animate-spin" /> Loading ledger...
                      </TableCell>
                    </TableRow>
                  )}
                  {!isLoading && filteredTransactions.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-10 text-slate-400 text-sm italic">
                        No transactions recorded for this account.
                      </TableCell>
                    </TableRow>
                  )}
                  {filteredTransactions.map((trans) => {
                    const isCredit = isOwnerCreditEntry(trans);
                    return (
                      <TableRow key={trans.id} className="hover:bg-slate-50/50">
                        <TableCell className="text-sm font-medium text-slate-600">
                          {trans.date ? new Date(trans.date.toDate ? trans.date.toDate() : trans.date).toLocaleDateString() : 'N/A'}
                        </TableCell>
                        <TableCell>
                          <BadgeUI variant="outline" className="text-[11px] font-semibold bg-indigo-50 border-indigo-200 text-indigo-700">
                            {trans.ownerName || 'General Owner'}
                          </BadgeUI>
                        </TableCell>
                        <TableCell className="max-w-[250px] truncate text-sm text-slate-800">
                          {trans.description || trans.referenceId}
                        </TableCell>
                        <TableCell>
                          <span className={cn('flex items-center text-xs font-semibold', isCredit ? 'text-green-600' : 'text-red-600')}>
                            {isCredit ? <ArrowUpCircle className="mr-1.5 h-3.5 w-3.5" /> : <ArrowDownCircle className="mr-1.5 h-3.5 w-3.5" />}
                            {isCredit ? 'Credit (+)' : 'Debit (-)'}
                          </span>
                        </TableCell>
                        <TableCell>
                          <BadgeUI variant="outline" className="text-[10px] font-medium">{trans.category}</BadgeUI>
                        </TableCell>
                        <TableCell className={cn("text-right font-bold font-mono text-sm", isCredit ? "text-emerald-700" : "text-red-600")}>
                          {isCredit ? '+' : '-'}{trans.amount.toFixed(2)} TND
                        </TableCell>
                        <TableCell className="text-right pr-6">
                          <DataTableRowActions
                            onEdit={() => setEditingTransaction(trans)}
                            onDelete={() => handleDeleteTransaction(trans.id)}
                            deleteLabel="Delete Transaction"
                          />
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </Tabs>
      </div>

      {/* Settle Owner / Repay Dialog */}
      {isSettleModalOpen && (
        <Dialog open={isSettleModalOpen} onOpenChange={setIsSettleModalOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <HandCoins className="h-5 w-5 text-emerald-600" />
                Settle / Repay Partner Balance
              </DialogTitle>
              <DialogDescription>
                Pay out money to a partner from company funds to settle out-of-pocket expenses or capital draws.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label>Select Owner / Partner</Label>
                <Select value={settleOwnerId} onValueChange={setSettleOwnerId}>
                  <SelectTrigger className="bg-white"><SelectValue placeholder="Choose partner..." /></SelectTrigger>
                  <SelectContent>
                    {owners?.map((o) => (
                      <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Amount (TND)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    value={settleAmount}
                    onChange={(e) => setSettleAmount(e.target.value)}
                    placeholder="0.00"
                    className="bg-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Paid From</Label>
                  <Select value={settleAccount} onValueChange={(v: any) => setSettleAccount(v)}>
                    <SelectTrigger className="bg-white"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Cash Box">💵 Cash Box</SelectItem>
                      <SelectItem value="Bank Account">🏦 Bank Account</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Date</Label>
                <Input
                  type="date"
                  value={settleDate}
                  onChange={(e) => setSettleDate(e.target.value)}
                  className="bg-white"
                />
              </div>

              <div className="space-y-1.5">
                <Label>Memo / Notes (Optional)</Label>
                <Input
                  placeholder="e.g. Month-end reimbursement transfer"
                  value={settleNotes}
                  onChange={(e) => setSettleNotes(e.target.value)}
                  className="bg-white"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setIsSettleModalOpen(false)}>Cancel</Button>
              <Button onClick={handleConfirmSettle} disabled={isSubmittingSettle} className="bg-emerald-600 hover:bg-emerald-700 text-white gap-2">
                {isSubmittingSettle ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                Confirm Payout
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Edit Transaction Modal */}
      {editingTransaction && (
        <Dialog open={!!editingTransaction} onOpenChange={(isOpen) => !isOpen && setEditingTransaction(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Edit Transaction</DialogTitle>
              <DialogDescription>Update details for this transaction.</DialogDescription>
            </DialogHeader>
            <EditTransactionForm
              transaction={editingTransaction}
              onTransactionUpdated={() => setEditingTransaction(null)}
            />
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
