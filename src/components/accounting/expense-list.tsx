"use client";

import React, { useMemo, useState } from 'react';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { doc, writeBatch, collection, query, orderBy, where, getDocs } from 'firebase/firestore';
import { format, parseISO } from 'date-fns';
import { Expense, Owner } from '@/lib/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { Receipt, Trash2, Link2, Loader2, Pencil, HandCoins, Building2, User, Users, Copy } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';

interface ExpenseListProps {
  expenses: Expense[] | undefined;
  isLoading: boolean;
  onEdit: (expense: Expense) => void;
  onClone?: (expense: Expense) => void;
}

export function ExpenseList({ expenses, isLoading, onEdit, onClone }: ExpenseListProps) {
  const firestore = useFirestore();
  const { toast } = useToast();
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Reimbursement state
  const [reimbursingExpense, setReimbursingExpense] = useState<Expense | null>(null);
  const [reimburseSource, setReimburseSource] = useState<'Cash Box' | 'Bank Account' | 'Owner'>('Cash Box');
  const [reimbursingOwnerId, setReimbursingOwnerId] = useState('');
  const [reimburseDate, setReimburseDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [isSubmittingReimburse, setIsSubmittingReimburse] = useState(false);

  // Load owners for owner payout option
  const ownersQuery = useMemoFirebase(() => {
    if (!firestore) return null;
    return query(collection(firestore, 'owners'), orderBy('name', 'asc'));
  }, [firestore]);
  const { data: owners } = useCollection<Owner>(ownersQuery);

  const monthStats = useMemo(() => {
    if (!expenses) return { total: 0, count: 0, pendingReimbursement: 0 };
    return expenses.reduce((acc, exp) => ({
      total: acc.total + exp.amount,
      count: acc.count + 1,
      pendingReimbursement: acc.pendingReimbursement + (exp.reimbursementStatus === 'pending' ? exp.amount : 0)
    }), { total: 0, count: 0, pendingReimbursement: 0 });
  }, [expenses]);

  const sortedExpenses = useMemo(() => {
    if (!expenses) return [];
    return [...expenses].sort((a, b) => b.date.localeCompare(a.date));
  }, [expenses]);

  async function handleDelete(expense: Expense) {
    if (!firestore) return;
    setDeletingId(expense.id);
    
    const batch = writeBatch(firestore);
    try {
      if (expense.transactionId) {
        batch.delete(doc(firestore, 'transactions', expense.transactionId));
      }
      if (expense.reimbursementTxId) {
        batch.delete(doc(firestore, 'transactions', expense.reimbursementTxId));
      }
      const reimbSnap = await getDocs(
        query(collection(firestore, 'transactions'), where('reimbursementExpenseId', '==', expense.id))
      );
      reimbSnap.docs.forEach((d) => batch.delete(d.ref));

      batch.delete(doc(firestore, 'expenses', expense.id));
      await batch.commit();

      toast({ title: 'Deleted', description: 'Expense and ledger record removed.' });
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e.message });
    } finally {
      setDeletingId(null);
    }
  }

  async function handleConfirmReimburse() {
    if (!firestore || !reimbursingExpense) return;
    setIsSubmittingReimburse(true);
    try {
      const batch = writeBatch(firestore);
      const refId = `reimb_${Math.random().toString(36).substring(2, 10)}`;
      const settlementDateObj = parseISO(reimburseDate);

      const payer = reimbursingExpense.payerName || 'Staff/Owner';
      const originalOwnerName =
        reimbursingExpense.paidByType === 'staff'
          ? (payer.startsWith('Staff:') ? payer : `Staff: ${payer}`)
          : payer;

      // 1. Source leg (Cash Box / Bank Account / Reimbursing Owner)
      const txRef = doc(collection(firestore, 'transactions'));
      const txId = txRef.id;

      let ownerName = '';
      if (reimburseSource === 'Owner') {
        const o = owners?.find(item => item.id === reimbursingOwnerId);
        ownerName = o ? o.name : 'Owner';
        // Reimbursing Owner assumes the liability -> Credit to Reimbursing Owner
        batch.set(txRef, {
          amount: reimbursingExpense.amount,
          description: `Reimbursement to ${payer} (Paid personally by ${ownerName}) for ${reimbursingExpense.vendor}: ${reimbursingExpense.description}`,
          category: 'Owner Contribution',
          type: 'credit',
          paymentAccount: 'Owner',
          ownerId: reimbursingOwnerId,
          ownerName,
          date: settlementDateObj,
          reconciled: false,
          referenceId: refId,
          reimbursementExpenseId: reimbursingExpense.id,
        });
      } else {
        // Company Cash Box or Bank Account pays out -> Transfer out of Cash/Bank (not a new P&L expense)
        batch.set(txRef, {
          amount: reimbursingExpense.amount,
          description: `Reimbursement to ${payer} for ${reimbursingExpense.vendor}: ${reimbursingExpense.description}`,
          category: 'Transfer',
          type: 'debit',
          paymentAccount: reimburseSource,
          date: settlementDateObj,
          reconciled: false,
          referenceId: refId,
          reimbursementExpenseId: reimbursingExpense.id,
        });
      }

      // 2. Clearing leg on Owner/Staff Ledger -> Reduces liability owed to original payer
      const clearTxRef = doc(collection(firestore, 'transactions'));
      batch.set(clearTxRef, {
        amount: reimbursingExpense.amount,
        description: `Reimbursement settled (${reimburseSource === 'Owner' ? `by ${ownerName}` : `from ${reimburseSource}`}) for ${reimbursingExpense.vendor}: ${reimbursingExpense.description}`,
        category: 'Owner Draw',
        type: 'debit',
        paymentAccount: 'Owner',
        ...(reimbursingExpense.paidByType === 'owner' && reimbursingExpense.payerId
          ? { ownerId: reimbursingExpense.payerId }
          : {}),
        ownerName: originalOwnerName,
        date: settlementDateObj,
        reconciled: false,
        referenceId: refId,
        reimbursementExpenseId: reimbursingExpense.id,
      });

      // 3. Update expense document
      const expRef = doc(firestore, 'expenses', reimbursingExpense.id);
      batch.update(expRef, {
        reimbursementStatus: 'reimbursed',
        reimbursementDate: reimburseDate,
        reimbursementSource: reimburseSource,
        reimbursementTxId: txId,
        ...(reimburseSource === 'Owner' ? { reimbursedByOwnerId: reimbursingOwnerId, reimbursedByOwnerName: ownerName } : {})
      });

      await batch.commit();
      toast({ title: 'Reimbursed', description: `Reimbursement of ${reimbursingExpense.amount.toFixed(2)} TND recorded via ${reimburseSource}.` });
      setReimbursingExpense(null);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err.message });
    } finally {
      setIsSubmittingReimburse(false);
    }
  }

  const openReimburseModal = (expense: Expense) => {
    setReimbursingExpense(expense);
    setReimburseSource('Cash Box');
    setReimburseDate(format(new Date(), 'yyyy-MM-dd'));
    if (owners && owners.length > 0) {
      setReimbursingOwnerId(owners[0].id);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="border-none shadow-md bg-white">
          <CardHeader className="pb-2"><CardTitle className="text-xs uppercase text-slate-400 font-bold">Monthly Spend</CardTitle></CardHeader>
          <CardContent><div className="text-3xl font-black text-slate-800">{monthStats.total.toLocaleString()} <small className="text-sm font-normal">TND</small></div></CardContent>
        </Card>
        <Card className="border-none shadow-md bg-white">
          <CardHeader className="pb-2"><CardTitle className="text-xs uppercase text-slate-400 font-bold">Receipts Count</CardTitle></CardHeader>
          <CardContent><div className="text-3xl font-black text-slate-800">{monthStats.count} <small className="text-sm font-normal">items</small></div></CardContent>
        </Card>
        <Card className="border-none shadow-md bg-amber-50/70 border border-amber-200">
          <CardHeader className="pb-2"><CardTitle className="text-xs uppercase text-amber-700 font-bold">Pending Reimbursement</CardTitle></CardHeader>
          <CardContent><div className="text-3xl font-black text-amber-900">{monthStats.pendingReimbursement.toLocaleString()} <small className="text-sm font-normal">TND</small></div></CardContent>
        </Card>
      </div>

      <Card className="border-none shadow-md overflow-hidden">
        <CardContent className="p-0">
          <Table>
            <TableHeader className="bg-slate-50">
              <TableRow>
                <TableHead className="font-bold">Date</TableHead>
                <TableHead className="font-bold">Vendor & Description</TableHead>
                <TableHead className="font-bold">Category</TableHead>
                <TableHead className="font-bold">Payment / Payer</TableHead>
                <TableHead className="font-bold text-right">TVA</TableHead>
                <TableHead className="font-bold text-right">Total (TTC)</TableHead>
                <TableHead className="font-bold text-right pr-6">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && <TableRow><TableCell colSpan={7} className="text-center py-10 text-slate-400 italic">Updating ledger...</TableCell></TableRow>}
              {!isLoading && sortedExpenses.length === 0 && <TableRow><TableCell colSpan={7} className="text-center py-10 text-slate-400 italic">No expenses recorded for this month.</TableCell></TableRow>}
              {sortedExpenses.map(expense => {
                const isPending = expense.reimbursementStatus === 'pending';
                const isReimbursed = expense.reimbursementStatus === 'reimbursed';
                const isEquity = expense.reimbursementStatus === 'equity';

                return (
                  <TableRow key={expense.id} className="hover:bg-slate-50/50">
                    <TableCell className="text-sm font-medium">{format(parseISO(expense.date), 'MMM d, yyyy')}</TableCell>
                    <TableCell>
                      <div className="font-bold text-slate-700">{expense.vendor}</div>
                      <div className="text-xs text-slate-400">{expense.description}</div>
                      {expense.linkedAssetNames && expense.linkedAssetNames.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {expense.linkedAssetNames.map((name, idx) => (
                            <Badge key={idx} variant="outline" className="text-[9px] h-4 bg-indigo-50 border-indigo-100 text-indigo-600">
                              <Link2 className="w-2.5 h-2.5 mr-1" /> {name}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-[10px] font-bold">{expense.category}</Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col gap-1">
                        {expense.paymentAccount !== 'Owner' && !expense.paidByType && (
                          <Badge variant="outline" className="text-[10px] text-slate-600 bg-slate-50 w-fit">
                            🏢 {expense.paymentAccount}
                          </Badge>
                        )}
                        {expense.paidByType === 'company' && (
                          <Badge variant="outline" className="text-[10px] text-slate-600 bg-slate-50 w-fit">
                            🏢 {expense.paymentAccount}
                          </Badge>
                        )}
                        {isPending && (
                          <Badge className="text-[10px] bg-amber-100 text-amber-900 border border-amber-300 hover:bg-amber-100 w-fit">
                            👤 {expense.payerName || 'Owner'} (Owed)
                          </Badge>
                        )}
                        {isReimbursed && (
                          <Badge className="text-[10px] bg-emerald-100 text-emerald-800 border border-emerald-300 w-fit">
                            ✓ {expense.payerName || 'Owner'} (Reimbursed via {expense.reimbursementSource || 'Payout'})
                          </Badge>
                        )}
                        {isEquity && (
                          <Badge className="text-[10px] bg-purple-100 text-purple-800 border border-purple-300 w-fit">
                            💼 {expense.payerName || 'Owner'} (Equity)
                          </Badge>
                        )}
                        {(!expense.paidByType && expense.paymentAccount === 'Owner' && !expense.reimbursementStatus) && (
                          <Badge className="text-[10px] bg-amber-100 text-amber-800 border border-amber-200 w-fit">
                            👤 Owner (Personal)
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right text-xs text-slate-400 font-mono">
                      {expense.tvaAmount?.toFixed(2) || '0.00'}
                    </TableCell>
                    <TableCell className="text-right font-black text-emerald-600 font-mono">
                      {expense.amount.toFixed(2)}
                    </TableCell>
                    <TableCell className="text-right pr-6">
                      <div className="flex justify-end items-center gap-1">
                        {isPending && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 text-xs bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100 gap-1"
                            onClick={() => openReimburseModal(expense)}
                          >
                            <HandCoins className="h-3.5 w-3.5 text-amber-700" />
                            Reimburse
                          </Button>
                        )}
                        {expense.receiptUrl && (
                          <a href={expense.receiptUrl} target="_blank" rel="noreferrer">
                            <Button variant="ghost" size="icon" className="h-8 w-8 text-blue-400 hover:text-blue-600">
                              <Receipt className="h-4 w-4"/>
                            </Button>
                          </a>
                        )}
                        {onClone && (
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            className="h-8 w-8 text-amber-500 hover:text-amber-600 hover:bg-amber-50" 
                            title="Clone Expense"
                            onClick={() => onClone(expense)}
                          >
                            <Copy className="h-4 w-4"/>
                          </Button>
                        )}
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          className="h-8 w-8 text-indigo-400 hover:text-indigo-600" 
                          title="Edit Expense"
                          onClick={() => onEdit(expense)}
                        >
                          <Pencil className="h-4 w-4"/>
                        </Button>
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          className="h-8 w-8 text-slate-400 hover:text-red-600" 
                          disabled={deletingId === expense.id}
                          onClick={() => handleDelete(expense)}
                        >
                          {deletingId === expense.id ? <Loader2 className="h-4 w-4 animate-spin"/> : <Trash2 className="h-4 w-4"/>}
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

      {/* Reimbursement Settlement Modal */}
      {reimbursingExpense && (
        <Dialog open={!!reimbursingExpense} onOpenChange={(open) => !open && setReimbursingExpense(null)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <HandCoins className="h-5 w-5 text-amber-600" />
                Settle Reimbursement
              </DialogTitle>
              <DialogDescription>
                Pay out out-of-pocket expenses to staff or owners from company funds or another owner account.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="p-3 bg-slate-50 border rounded-lg space-y-1 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-500">Payee:</span>
                  <span className="font-semibold text-slate-900">{reimbursingExpense.payerName || 'Staff/Owner'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Expense:</span>
                  <span className="font-medium">{reimbursingExpense.vendor} - {reimbursingExpense.description}</span>
                </div>
                <div className="flex justify-between border-t pt-1 font-bold">
                  <span>Amount to Reimburse:</span>
                  <span className="text-emerald-700 font-mono text-base">{reimbursingExpense.amount.toFixed(2)} TND</span>
                </div>
              </div>

              <div className="space-y-2">
                <Label>Payout Source Account</Label>
                <Select value={reimburseSource} onValueChange={(v: any) => setReimburseSource(v)}>
                  <SelectTrigger className="bg-white"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Cash Box">💵 Cash Box (Cash on hand)</SelectItem>
                    <SelectItem value="Bank Account">🏦 Bank Account (Company transfer)</SelectItem>
                    <SelectItem value="Owner">👤 Owner Ledger (Reimbursed personally by Owner)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {reimburseSource === 'Owner' && (
                <div className="space-y-2 p-3 bg-amber-50/60 border border-amber-200 rounded-lg">
                  <Label className="text-xs font-semibold text-amber-900">Which Owner Paid the Reimbursement?</Label>
                  <Select value={reimbursingOwnerId} onValueChange={setReimbursingOwnerId}>
                    <SelectTrigger className="bg-white"><SelectValue placeholder="Select owner..." /></SelectTrigger>
                    <SelectContent>
                      {owners && owners.length > 0 ? (
                        owners.map(o => (
                          <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>
                        ))
                      ) : (
                        <SelectItem value="owner_default">Owner</SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-2">
                <Label>Settlement Date</Label>
                <Input
                  type="date"
                  value={reimburseDate}
                  onChange={(e) => setReimburseDate(e.target.value)}
                  className="bg-white"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setReimbursingExpense(null)}>Cancel</Button>
              <Button onClick={handleConfirmReimburse} disabled={isSubmittingReimburse} className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white">
                {isSubmittingReimburse ? <Loader2 className="h-4 w-4 animate-spin" /> : <HandCoins className="h-4 w-4" />}
                Confirm Reimbursement
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

