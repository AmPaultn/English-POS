
'use client';
import { useState, useMemo } from 'react';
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
} from "@/components/ui/dialog"
import { PlusCircle, DollarSign, ArrowUpCircle, ArrowDownCircle, Loader2, Calculator } from 'lucide-react';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, orderBy, serverTimestamp, doc, deleteDoc, writeBatch, getDocs, where } from 'firebase/firestore';
import type { Transaction, TransactionCategory, Sale, CashboxSession } from '@/lib/types';
import { startOfDay, endOfDay } from 'date-fns';
import { CashCountDialog } from '@/components/cashbox/cash-count-dialog';
import { ZReportDialog } from '@/components/cashbox/z-report-dialog';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { useToast } from '@/hooks/use-toast';
import { Textarea } from '@/components/ui/textarea';
import { v4 as uuidv4 } from 'uuid';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { TransactionCategories } from '@/lib/types';
import { DataTableRowActions } from '@/components/data-table-row-actions';
import { EditTransactionForm } from '@/components/ledgers/edit-transaction-form';
import { Badge } from '@/components/ui/badge';
import { recordExpenseWithTransaction } from '@/lib/expense-sync';


const expenseSchema = z.object({
  date: z.string().optional(),
  amount: z.coerce.number().min(0.01, 'Amount must be greater than 0.'),
  description: z.string().min(3, 'A reason is required.'),
  category: z.custom<TransactionCategory>((val) => TransactionCategories.includes(val as TransactionCategory), {
    message: 'Invalid category',
  }),
});


function ExpenseForm({ onExpenseRecorded }: { onExpenseRecorded: () => void }) {
  const [isLoading, setIsLoading] = useState(false);
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  const form = useForm<z.infer<typeof expenseSchema>>({
    resolver: zodResolver(expenseSchema),
    defaultValues: {
      date: new Date().toISOString().substring(0, 10),
      amount: 0,
      description: '',
      category: 'Other Expense'
    },
  });

  async function onSubmit(values: z.infer<typeof expenseSchema>) {
    if (!firestore || !user) {
      toast({ variant: 'destructive', title: 'Error', description: 'Could not process expense.' });
      return;
    }
    setIsLoading(true);
    try {
      const batch = writeBatch(firestore);
      const expenseDate = values.date ? new Date(values.date) : new Date();

      recordExpenseWithTransaction(batch, firestore, {
        amount: values.amount,
        description: values.description,
        category: values.category,
        paymentAccount: 'Cash Box',
        paymentMethod: 'Cash',
        date: expenseDate,
        userId: user.uid,
      });

      await batch.commit();
      toast({ title: 'Success', description: 'Expense recorded in Cash Ledger and Expenses.' });
      onExpenseRecorded();
      form.reset({
        date: new Date().toISOString().substring(0, 10),
        amount: 0,
        description: '',
        category: 'Other Expense'
      });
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
          name="date"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Date</FormLabel>
              <FormControl><Input type="date" {...field} /></FormControl>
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
              <FormLabel>Reason / Description (e.g. Nour - Lunch, Coffee supplies)</FormLabel>
              <FormControl><Textarea placeholder="e.g., Nour - Lunch, Office supplies" {...field} /></FormControl>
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
                <Select onValueChange={field.onChange} defaultValue={field.value}>
                <FormControl><SelectTrigger><SelectValue/></SelectTrigger></FormControl>
                <SelectContent>
                    {TransactionCategories.filter(c => c.endsWith('Expense') || c === 'Other Expense' || ['Office Supplies', 'Food & Snacks', 'Rent', 'Utilities', 'Salaries', 'Marketing', 'Repairs & Maintenance', 'Asset'].includes(c)).map(cat => (
                        <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                    ))}
                </SelectContent>
                </Select>
                <FormMessage />
            </FormItem>
            )}
        />
        <Button type="submit" disabled={isLoading}>
          {isLoading ? <Loader2 className="animate-spin" /> : 'Record Expense'}
        </Button>
      </form>
    </Form>
  )
}

export default function CashLedgerPage() {
    const firestore = useFirestore();
    const { user } = useUser();
    const { toast } = useToast();
    const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
    const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
    const [isCashCountOpen, setIsCashCountOpen] = useState(false);
    const [activeSession, setActiveSession] = useState<CashboxSession | null>(null);
    const [isZReportOpen, setIsZReportOpen] = useState(false);

    const salesQuery = useMemoFirebase(() => {
        if (!firestore || !user) return null;
        return query(collection(firestore, 'sales'));
    }, [firestore, user]);
    const { data: allSales } = useCollection<Sale>(salesQuery);

    const handleDeleteTransaction = async (id: string) => {
        if (!firestore) return;
        try {
            const batch = writeBatch(firestore);
            const targetTx = allTransactions?.find((t) => t.id === id);
            batch.delete(doc(firestore, 'transactions', id));

            // Also delete any linked expense
            const expSnap = await getDocs(query(collection(firestore, 'expenses'), where('transactionId', '==', id)));
            expSnap.forEach((expDoc) => {
                batch.delete(doc(firestore, 'expenses', expDoc.id));
            });

            // Also delete paired transfer/reimbursement/repayment leg so ledgers stay balanced
            if (
                targetTx?.referenceId &&
                (targetTx.referenceId.startsWith('transfer_') ||
                    targetTx.referenceId.startsWith('xfer_') ||
                    targetTx.referenceId.startsWith('repay_') ||
                    targetTx.referenceId.startsWith('reimb_') ||
                    targetTx.referenceId.startsWith('owner_draw_'))
            ) {
                const pairSnap = await getDocs(
                    query(collection(firestore, 'transactions'), where('referenceId', '==', targetTx.referenceId))
                );
                pairSnap.forEach((d) => batch.delete(d.ref));
            }

            await batch.commit();
            toast({ title: 'Success', description: 'Transaction deleted.' });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        }
    };

    const transactionsQuery = useMemoFirebase(() => {
        if (!firestore || !user) return null;
        return query(
            collection(firestore, 'transactions'),
            orderBy('date', 'desc')
        );
    }, [firestore, user]);

    const { data: allTransactions, isLoading } = useCollection<Transaction>(transactionsQuery);

    const cashTransactions = useMemo(() => {
        return allTransactions?.filter(tx => tx.paymentAccount === 'Cash Box') || [];
    }, [allTransactions]);

    const balance = useMemo(() => {
        if (!cashTransactions) return 0;
        return cashTransactions.reduce((acc, trans) => {
            if (trans.type === 'credit') {
                return acc + trans.amount;
            } else if (trans.type === 'debit') {
                return acc - trans.amount;
            }
            return acc;
        }, 0);
    }, [cashTransactions]);

    const todaySales = useMemo(() => {
        const from = startOfDay(new Date()).getTime();
        const to = endOfDay(new Date()).getTime();
        return (allSales ?? []).filter((s) => {
            const ts = s.timestamp;
            const time = ts?.toMillis?.() ?? (ts?.seconds ? ts.seconds * 1000 : new Date(ts).getTime());
            return time >= from && time <= to;
        });
    }, [allSales]);

    const todayTransactions = useMemo(() => {
        const from = startOfDay(new Date()).getTime();
        const to = endOfDay(new Date()).getTime();
        return (allTransactions ?? []).filter((t) => {
            const ts = t.date;
            const time = ts?.toMillis?.() ?? (ts?.seconds ? ts.seconds * 1000 : new Date(ts).getTime());
            return time >= from && time <= to;
        });
    }, [allTransactions]);


  return (
    <>
    <div className="flex flex-col gap-4">
      <PageHeader title="Cash Ledger">
        <div className="flex flex-wrap items-center gap-3">
          <Card className="p-4 flex items-center gap-2">
            <DollarSign className="h-6 w-6 text-primary" />
            <div>
              <p className="text-sm text-muted-foreground">Current Balance</p>
              <p className="text-2xl font-bold">{isLoading ? '...' : `${balance.toFixed(2)} TND`}</p>
            </div>
          </Card>
          <Button variant="outline" onClick={() => setIsCashCountOpen(true)}>
            <Calculator className="mr-2 h-4 w-4 text-emerald-600" />
            Cash Count & History
          </Button>
          <Dialog open={isExpenseModalOpen} onOpenChange={setIsExpenseModalOpen}>
            <DialogTrigger asChild>
                <Button>
                    <PlusCircle className="mr-2" />
                    Record Expense
                </Button>
            </DialogTrigger>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Record a Cash Expense</DialogTitle>
                    <DialogDescription>
                        Use this form to record any cash expense or withdrawal from the cash box.
                    </DialogDescription>
                </DialogHeader>
                <ExpenseForm onExpenseRecorded={() => setIsExpenseModalOpen(false)}/>
            </DialogContent>
          </Dialog>
        </div>
      </PageHeader>
      <Card>
        <CardHeader>
          <CardTitle>Transaction History</CardTitle>
          <CardDescription>
            A complete log of all cash movements.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Description</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Category</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
             {isLoading && Array.from({length: 10}).map((_, i) => (
                <TableRow key={i}>
                    <TableCell colSpan={6} className="text-center">Loading...</TableCell>
                </TableRow>
              ))}
              {cashTransactions?.map((trans) => {
                const isCredit = trans.type === 'credit';
                return (
                  <TableRow key={trans.id}>
                    <TableCell>
                      {trans.date ? new Date(trans.date.toDate ? trans.date.toDate() : trans.date).toLocaleString() : 'N/A'}
                    </TableCell>
                    <TableCell className="font-medium">{trans.description}</TableCell>
                    <TableCell>
                      <span className={cn('flex items-center', isCredit ? 'text-green-600' : 'text-red-600')}>
                        {isCredit ? <ArrowUpCircle className="mr-2" /> : <ArrowDownCircle className="mr-2" />}
                        {isCredit ? 'Credit' : 'Debit'}
                      </span>
                    </TableCell>
                    <TableCell><Badge variant="outline">{trans.category}</Badge></TableCell>
                    <TableCell className="text-right font-semibold">
                      {isCredit ? '+' : '-'}{trans.amount.toFixed(2)} TND
                    </TableCell>
                    <TableCell className="text-right">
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
    </div>
    {editingTransaction && (
        <Dialog open={!!editingTransaction} onOpenChange={(isOpen) => !isOpen && setEditingTransaction(null)}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Edit Transaction</DialogTitle>
                    <DialogDescription>
                        Update the details for this transaction.
                    </DialogDescription>
                </DialogHeader>
                <EditTransactionForm 
                    transaction={editingTransaction}
                    onTransactionUpdated={() => setEditingTransaction(null)}
                />
            </DialogContent>
        </Dialog>
    )}
    <CashCountDialog
        open={isCashCountOpen}
        onOpenChange={setIsCashCountOpen}
        checkpointType="adhoc"
        todaySales={todaySales}
        todayTransactions={todayTransactions}
        onSessionSaved={(session, shouldOpenSlip) => {
            setActiveSession(session);
            if (shouldOpenSlip !== false) {
                setIsZReportOpen(true);
            }
        }}
    />
    <ZReportDialog
        open={isZReportOpen}
        onOpenChange={setIsZReportOpen}
        session={activeSession}
    />
    </>
  );
}

