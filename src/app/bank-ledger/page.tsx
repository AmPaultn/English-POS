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
    DialogFooter,
  } from "@/components/ui/dialog"
import { DollarSign, ArrowUpCircle, ArrowDownCircle, PlusCircle, Loader2, RefreshCw, CheckCircle, TriangleAlert } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, getDocs, orderBy, addDoc, serverTimestamp, writeBatch, doc, deleteDoc, where } from 'firebase/firestore';
import type { Transaction, TransactionCategory } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Badge as BadgeUI } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { v4 as uuidv4 } from 'uuid';
import { TransactionCategories } from '@/lib/types';
import { DataTableRowActions } from '@/components/data-table-row-actions';
import { EditTransactionForm } from '@/components/ledgers/edit-transaction-form';
import { isDebitExpense, mapPaymentAccountToMethod, parseVendorAndDescription } from '@/lib/expense-sync';


const transactionSchema = z.object({
  date: z.string().optional(),
  amount: z.coerce.number().min(0.01, 'Amount must be greater than 0.'),
  description: z.string().min(3, 'A description is required.'),
  type: z.enum(['credit', 'debit']),
  category: z.custom<TransactionCategory>((val) => TransactionCategories.includes(val as TransactionCategory), {
    message: 'Invalid category',
  }),
});


const transferSchema = z.object({
    amount: z.coerce.number().min(0.01, 'Amount must be greater than 0.'),
    fromAccount: z.enum(['Cash Box', 'Bank Account', 'Owner']),
    toAccount: z.enum(['Cash Box', 'Bank Account', 'Owner']),
}).refine(data => data.fromAccount !== data.toAccount, {
    message: "From and To accounts cannot be the same.",
    path: ["toAccount"],
});


function NewTransactionForm({ onTransactionAdded }: { onTransactionAdded: () => void }) {
  const [isLoading, setIsLoading] = useState(false);
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  const form = useForm<z.infer<typeof transactionSchema>>({
    resolver: zodResolver(transactionSchema),
    defaultValues: {
      date: new Date().toISOString().substring(0, 10),
      amount: 0,
      description: '',
      type: 'debit',
      category: 'Other Expense'
    },
  });

  async function onSubmit(values: z.infer<typeof transactionSchema>) {
    if (!firestore || !user) {
      toast({ variant: 'destructive', title: 'Error', description: 'Could not process transaction.' });
      return;
    }
    setIsLoading(true);
    try {
      const batch = writeBatch(firestore);
      const txRef = doc(collection(firestore, 'transactions'));
      const txDate = values.date ? new Date(values.date) : new Date();

      batch.set(txRef, {
        amount: values.amount,
        description: values.description,
        type: values.type,
        category: values.category,
        date: txDate,
        reconciled: false,
        paymentAccount: 'Bank Account',
        referenceId: `manual_${uuidv4().substring(0,8)}`,
      });

      // Mirror to expenses collection if it's a debit and not a non-expense category (e.g. transfer)
      if (isDebitExpense(values.type, values.category)) {
        const expenseRef = doc(collection(firestore, 'expenses'));
        const parsed = parseVendorAndDescription(values.description, 'Bank Vendor');
        const paymentMethod = mapPaymentAccountToMethod('Bank Account');

        batch.set(expenseRef, {
          date: values.date || new Date().toISOString().substring(0, 10),
          amount: values.amount,
          tvaAmount: 0,
          vendor: parsed.vendor,
          category: values.category,
          description: values.description,
          paymentMethod: paymentMethod,
          paymentAccount: 'Bank Account',
          paidByType: 'company',
          payerId: '',
          payerName: '',
          reimbursementStatus: 'not_applicable',
          receiptUrl: null,
          receiptStoragePath: null,
          linkedAssetIds: null,
          linkedAssetNames: null,
          isRecurring: false,
          transactionId: txRef.id,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      toast({ title: 'Success', description: values.type === 'debit' ? 'Expense recorded in Bank Ledger and Expenses.' : 'Transaction recorded.' });
      onTransactionAdded();
      form.reset({
        date: new Date().toISOString().substring(0, 10),
        amount: 0,
        description: '',
        type: 'debit',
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
              <FormLabel>Description</FormLabel>
              <FormControl><Textarea placeholder="e.g., Bank fees, new equipment" {...field} /></FormControl>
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
                    <FormControl><SelectTrigger><SelectValue/></SelectTrigger></FormControl>
                    <SelectContent>
                        <SelectItem value="debit">Debit (Expense)</SelectItem>
                        <SelectItem value="credit">Credit (Income)</SelectItem>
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
                   <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl><SelectTrigger><SelectValue/></SelectTrigger></FormControl>
                    <SelectContent>
                       {TransactionCategories.map(cat => (
                         <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                       ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
        </div>
        <Button type="submit" disabled={isLoading}>
          {isLoading ? <Loader2 className="animate-spin" /> : 'Record Transaction'}
        </Button>
      </form>
    </Form>
  )
}

function AccountTransferForm({ onTransferComplete }: { onTransferComplete: () => void }) {
    const [isLoading, setIsLoading] = useState(false);
    const firestore = useFirestore();
    const { toast } = useToast();
  
    const form = useForm<z.infer<typeof transferSchema>>({
      resolver: zodResolver(transferSchema),
      defaultValues: { fromAccount: 'Cash Box', toAccount: 'Bank Account', amount: 0 },
    });
  
    async function onSubmit(values: z.infer<typeof transferSchema>) {
      if (!firestore) return;
      setIsLoading(true);
      try {
        const batch = writeBatch(firestore);
        const transferId = `transfer_${uuidv4().substring(0,8)}`;
  
        // Debit from source account
        const debitRef = doc(collection(firestore, 'transactions'));
        batch.set(debitRef, {
          amount: values.amount,
          category: 'Transfer',
          date: serverTimestamp(),
          description: `Transfer to ${values.toAccount}`,
          paymentAccount: values.fromAccount,
          reconciled: false,
          referenceId: transferId,
          type: 'debit',
        });
  
        // Credit to destination account
        const creditRef = doc(collection(firestore, 'transactions'));
        batch.set(creditRef, {
          amount: values.amount,
          category: 'Transfer',
          date: serverTimestamp(),
          description: `Transfer from ${values.fromAccount}`,
          paymentAccount: values.toAccount,
          reconciled: false,
          referenceId: transferId,
          type: 'credit',
        });
  
        await batch.commit();
        toast({ title: 'Success', description: 'Transfer recorded successfully.' });
        onTransferComplete();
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
            name="amount"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Amount (TND)</FormLabel>
                <FormControl><Input type="number" step="0.01" {...field} /></FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <div className="grid grid-cols-2 gap-4">
            <FormField
              control={form.control}
              name="fromAccount"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>From</FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl><SelectTrigger><SelectValue/></SelectTrigger></FormControl>
                    <SelectContent>
                      <SelectItem value="Cash Box">Cash Box</SelectItem>
                      <SelectItem value="Bank Account">Bank Account</SelectItem>
                      <SelectItem value="Owner">Owner</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="toAccount"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>To</FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl><SelectTrigger><SelectValue/></SelectTrigger></FormControl>
                    <SelectContent>
                      <SelectItem value="Cash Box">Cash Box</SelectItem>
                      <SelectItem value="Bank Account">Bank Account</SelectItem>
                      <SelectItem value="Owner">Owner</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
          <Button type="submit" disabled={isLoading} className="w-full">
            {isLoading ? <Loader2 className="animate-spin" /> : 'Complete Transfer'}
          </Button>
        </form>
      </Form>
    );
  }


export default function BankLedgerPage() {
    const firestore = useFirestore();
    const { user } = useUser();
    const { toast } = useToast();
    const [isTxnModalOpen, setIsTxnModalOpen] = useState(false);
    const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
    const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);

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
    
    const { data: allTransactions, isLoading: isLoadingTransactions } = useCollection<Transaction>(transactionsQuery);

    const bankTransactions = useMemo(() => {
        return allTransactions?.filter(tx => tx.paymentAccount === 'Bank Account') || [];
    }, [allTransactions]);

    const balances = useMemo(() => {
        if (!bankTransactions) return { ledger: 0, reconciled: 0, unreconciled: 0 };
        let ledger = 0;
        let reconciled = 0;
        let unreconciled = 0;
        
        bankTransactions.forEach(trans => {
            const amt = trans.amount;
            const sign = trans.type === 'credit' ? 1 : -1;
            const net = sign * amt;
            
            ledger += net;
            if (trans.reconciled) {
                reconciled += net;
            } else {
                unreconciled += net;
            }
        });
        
        return { ledger, reconciled, unreconciled };
    }, [bankTransactions]);

    const filteredTransactions = useMemo(() => ({
        all: bankTransactions,
        reconciled: bankTransactions.filter(tx => tx.reconciled),
        unreconciled: bankTransactions.filter(tx => !tx.reconciled),
    }), [bankTransactions]);


  const renderTable = (txList: Transaction[]) => (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Date</TableHead>
          <TableHead>Description</TableHead>
          <TableHead>Type</TableHead>
          <TableHead>Category</TableHead>
          <TableHead>Reference</TableHead>
          <TableHead>Reconciled</TableHead>
          <TableHead className="text-right">Amount</TableHead>
          <TableHead className="text-right">Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {isLoadingTransactions && Array.from({length: 10}).map((_, i) => (
          <TableRow key={i}>
              <TableCell colSpan={8} className="text-center">Loading...</TableCell>
          </TableRow>
        ))}
        {!isLoadingTransactions && txList.length === 0 && (
          <TableRow>
              <TableCell colSpan={8} className="text-center text-muted-foreground py-8">No transactions found.</TableCell>
          </TableRow>
        )}
        {txList.map((trans) => {
          const isCredit = trans.type === 'credit';
          return (
            <TableRow key={trans.id}>
              <TableCell>
                {trans.date ? new Date(trans.date.toDate ? trans.date.toDate() : trans.date).toLocaleString() : 'N/A'}
              </TableCell>
              <TableCell className='max-w-[200px] truncate'>{trans.description || trans.referenceId}</TableCell>
              <TableCell>
                <span className={cn('flex items-center', isCredit ? 'text-green-600' : 'text-red-600')}>
                  {isCredit ? <ArrowUpCircle className="mr-2" /> : <ArrowDownCircle className="mr-2" />}
                  {isCredit ? 'Credit' : 'Debit'}
                </span>
              </TableCell>
              <TableCell><BadgeUI variant="outline">{trans.category}</BadgeUI></TableCell>
              <TableCell className="font-mono text-xs">
                {trans.referenceId ? `${trans.referenceId.substring(0, 15)}...` : 'N/A'}
              </TableCell>
              <TableCell>
                {trans.reconciled ? (
                  <BadgeUI className="bg-green-100 text-green-800 border-green-200">Reconciled</BadgeUI>
                ) : (
                  <BadgeUI className="bg-gray-100 text-gray-800 border-gray-200" variant="outline">Unreconciled</BadgeUI>
                )}
              </TableCell>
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
  );

  return (
    <>
    <div className="flex flex-col gap-4">
      <PageHeader title="Bank Ledger">
        <div className="flex items-center gap-2">
          <Dialog open={isTransferModalOpen} onOpenChange={setIsTransferModalOpen}>
              <DialogTrigger asChild>
                  <Button variant="outline"><RefreshCw className="mr-2"/>Account Transfer</Button>
              </DialogTrigger>
              <DialogContent>
                  <DialogHeader>
                      <DialogTitle>Transfer Between Accounts</DialogTitle>
                      <DialogDescription>Move funds from one account to another. This will create a debit and credit entry.</DialogDescription>
                  </DialogHeader>
                  <AccountTransferForm onTransferComplete={() => setIsTransferModalOpen(false)} />
              </DialogContent>
          </Dialog>
           <Dialog open={isTxnModalOpen} onOpenChange={setIsTxnModalOpen}>
            <DialogTrigger asChild>
                <Button>
                    <PlusCircle className="mr-2" />
                    Add Transaction
                </Button>
            </DialogTrigger>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Record a Bank Transaction</DialogTitle>
                    <DialogDescription>
                        Use this form to record any transaction related to the bank account.
                    </DialogDescription>
                </DialogHeader>
                <NewTransactionForm onTransactionAdded={() => setIsTxnModalOpen(false)}/>
            </DialogContent>
          </Dialog>
        </div>
      </PageHeader>

      {/* Balance Summary Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-4 flex items-center gap-3">
          <div className="rounded-full p-2 bg-primary/10 text-primary">
            <DollarSign className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">Total Ledger Balance</p>
            <p className="text-2xl font-bold mt-1">{isLoadingTransactions ? '...' : `${balances.ledger.toFixed(2)} TND`}</p>
          </div>
        </Card>

        <Card className="p-4 flex items-center gap-3 border-emerald-500/20 bg-emerald-500/5">
          <div className="rounded-full p-2 bg-emerald-500/10 text-emerald-600">
            <CheckCircle className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider text-emerald-700">Reconciled Bank Balance</p>
            <p className="text-2xl font-bold text-emerald-800 mt-1">{isLoadingTransactions ? '...' : `${balances.reconciled.toFixed(2)} TND`}</p>
          </div>
        </Card>

        <Card className="p-4 flex items-center gap-3 border-amber-500/20 bg-amber-500/5">
          <div className="rounded-full p-2 bg-amber-500/10 text-amber-600">
            <TriangleAlert className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider text-amber-700">Unreconciled Outstanding</p>
            <p className="text-2xl font-bold text-amber-800 mt-1">{isLoadingTransactions ? '...' : `${balances.unreconciled.toFixed(2)} TND`}</p>
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Bank Account History</CardTitle>
          <CardDescription>
            A log of all movements in your bank account. Switch tabs to see reconciled versus unreconciled entries.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="all">
            <TabsList className="mb-4">
              <TabsTrigger value="all">All Transactions ({bankTransactions.length})</TabsTrigger>
              <TabsTrigger value="reconciled">Reconciled ({filteredTransactions.reconciled.length})</TabsTrigger>
              <TabsTrigger value="unreconciled">Unreconciled ({filteredTransactions.unreconciled.length})</TabsTrigger>
            </TabsList>
            <TabsContent value="all">{renderTable(filteredTransactions.all)}</TabsContent>
            <TabsContent value="reconciled">{renderTable(filteredTransactions.reconciled)}</TabsContent>
            <TabsContent value="unreconciled">{renderTable(filteredTransactions.unreconciled)}</TabsContent>
          </Tabs>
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
    </>
  );
}
