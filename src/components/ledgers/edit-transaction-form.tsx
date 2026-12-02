'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { useFirestore } from '@/firebase';
import { doc, updateDoc, collection, query, where, getDocs, serverTimestamp, writeBatch } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { CalendarIcon, Loader2 } from 'lucide-react';
import { Transaction, TransactionCategories, TransactionCategory } from '@/lib/types';
import { Textarea } from '../ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { Calendar } from '../ui/calendar';
import { Checkbox } from '../ui/checkbox';
import { isDebitExpense, mapPaymentAccountToMethod, parseVendorAndDescription } from '@/lib/expense-sync';

const formSchema = z.object({
  date: z.date(),
  amount: z.coerce.number().min(0.01, 'Amount must be greater than 0.'),
  description: z.string().min(3, 'A description is required.'),
  type: z.enum(['credit', 'debit']),
  category: z.custom<TransactionCategory>((val) => TransactionCategories.includes(val as TransactionCategory), {
    message: 'Invalid category',
  }),
  paymentAccount: z.enum(['Cash Box', 'Bank Account', 'Owner']),
  paymentMethod: z.string(),
  reconciled: z.boolean(),
  referenceId: z.string().optional(),
});

interface EditTransactionFormProps {
  transaction: Transaction;
  onTransactionUpdated: () => void;
}

export function EditTransactionForm({ transaction, onTransactionUpdated }: EditTransactionFormProps) {
  const [isLoading, setIsLoading] = useState(false);
  const firestore = useFirestore();
  const { toast } = useToast();

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      date: transaction.date?.toDate ? transaction.date.toDate() : new Date(),
      amount: transaction.amount || 0,
      description: transaction.description || '',
      type: transaction.type || 'debit',
      category: transaction.category || 'Other Expense',
      paymentAccount: transaction.paymentAccount || 'Bank Account',
      paymentMethod: transaction.paymentMethod || 'Transfer',
      reconciled: transaction.reconciled || false,
      referenceId: transaction.referenceId || '',
    },
  });

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (!firestore || !transaction.id) {
      toast({ variant: 'destructive', title: 'Error', description: 'Cannot update transaction.' });
      return;
    }

    setIsLoading(true);
    try {
      const batch = writeBatch(firestore);
      const transactionRef = doc(firestore, 'transactions', transaction.id);
      batch.update(transactionRef, values);

      // Check if there is an existing linked expense document
      const expQuery = query(collection(firestore, 'expenses'), where('transactionId', '==', transaction.id));
      const expSnap = await getDocs(expQuery);

      if (isDebitExpense(values.type, values.category, transaction.reimbursementExpenseId)) {
        const parsed = parseVendorAndDescription(values.description, 'Vendor');
        const dateStr = format(values.date, 'yyyy-MM-dd');
        const paymentMethod = mapPaymentAccountToMethod(values.paymentAccount, values.paymentMethod);

        if (!expSnap.empty) {
          for (const expDoc of expSnap.docs) {
            batch.update(doc(firestore, 'expenses', expDoc.id), {
              amount: values.amount,
              description: values.description,
              vendor: parsed.vendor,
              category: values.category,
              date: dateStr,
              paymentAccount: values.paymentAccount,
              paymentMethod: paymentMethod,
              updatedAt: serverTimestamp(),
            });
          }
        } else {
          const newExpRef = doc(collection(firestore, 'expenses'));
          batch.set(newExpRef, {
            date: dateStr,
            amount: values.amount,
            tvaAmount: 0,
            vendor: parsed.vendor,
            category: values.category,
            description: values.description,
            paymentMethod: paymentMethod,
            paymentAccount: values.paymentAccount,
            paidByType: values.paymentAccount === 'Owner' ? 'owner' : 'company',
            payerId: '',
            payerName: '',
            reimbursementStatus: 'not_applicable',
            receiptUrl: null,
            receiptStoragePath: null,
            linkedAssetIds: null,
            linkedAssetNames: null,
            isRecurring: false,
            transactionId: transaction.id,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } else if (!expSnap.empty) {
        expSnap.forEach((expDoc) => batch.delete(doc(firestore, 'expenses', expDoc.id)));
      }

      await batch.commit();

      // If linked to an invoice, sync payment details
      const refId = values.referenceId || transaction.referenceId;
      if (refId && (values.category === 'Sales' || values.category === 'Invoiced Revenue')) {
        const invoiceRef = doc(firestore, 'invoices', refId);
        await updateDoc(invoiceRef, {
          paymentAccount: values.paymentAccount,
          paymentMethod: values.paymentMethod
        }).catch(err => console.error("Error syncing invoice payment account:", err));
      }

      toast({
        title: 'Transaction Updated',
        description: 'The transaction and expense record have been successfully updated.',
      });
      onTransactionUpdated();

    } catch (error) {
      console.error('Error updating transaction:', error);
      toast({
        variant: 'destructive',
        title: 'Failed to update transaction',
        description: error instanceof Error ? error.message : 'An unknown error occurred.',
      });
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
            <FormItem className="flex flex-col">
              <FormLabel>Date</FormLabel>
              <Popover>
                <PopoverTrigger asChild>
                  <FormControl>
                    <Button
                      variant={"outline"}
                      className={cn(
                        "w-full pl-3 text-left font-normal",
                        !field.value && "text-muted-foreground"
                      )}
                    >
                      {field.value ? (
                        format(field.value, "PPP")
                      ) : (
                        <span>Pick a date</span>
                      )}
                      <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                    </Button>
                  </FormControl>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={field.value}
                    onSelect={field.onChange}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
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
              <FormControl><Textarea {...field} /></FormControl>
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
                    <SelectItem value="credit">Credit</SelectItem>
                    <SelectItem value="debit">Debit</SelectItem>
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
                  <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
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
        <div className="grid grid-cols-2 gap-4">
          <FormField
            control={form.control}
            name="paymentAccount"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Payment Account</FormLabel>
                <Select onValueChange={field.onChange} defaultValue={field.value}>
                  <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                  <SelectContent>
                    <SelectItem value="Bank Account">Bank Account</SelectItem>
                    <SelectItem value="Cash Box">Cash Box</SelectItem>
                    <SelectItem value="Owner">Owner</SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="paymentMethod"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Payment Method</FormLabel>
                <Select onValueChange={field.onChange} defaultValue={field.value}>
                  <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                  <SelectContent>
                    <SelectItem value="Card">Card</SelectItem>
                    <SelectItem value="Transfer">Transfer</SelectItem>
                    <SelectItem value="Cash">Cash</SelectItem>
                    <SelectItem value="Check">Check</SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <FormField
          control={form.control}
          name="referenceId"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Reference ID (Invoice or Sale ID)</FormLabel>
              <FormControl>
                <Input {...field} placeholder="e.g. 2026-00000002" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="reconciled"
          render={({ field }) => (
            <FormItem className="flex flex-row items-start space-x-3 space-y-0 rounded-md border p-4 shadow-sm">
              <FormControl>
                <Checkbox
                  checked={field.value}
                  onCheckedChange={field.onChange}
                />
              </FormControl>
              <div className="space-y-1 leading-none">
                <FormLabel>Reconciled</FormLabel>
                <p className="text-xs text-muted-foreground">
                  Mark this transaction as reconciled with the bank statement.
                </p>
              </div>
            </FormItem>
          )}
        />
        <Button type="submit" className="w-full" disabled={isLoading}>
          {isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Save Changes'}
        </Button>
      </form>
    </Form>
  );
}
