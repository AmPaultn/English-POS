'use client';

import PageHeader from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { PlusCircle, ChevronLeft, ChevronRight, Printer, FilePlus, CheckCircle, Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { useCollection, useFirestore, useUser } from '@/firebase';
import { collection, query, orderBy, doc, updateDoc, addDoc, serverTimestamp, deleteDoc, limit, startAfter, endBefore, limitToLast, QueryDocumentSnapshot, where, setDoc, getDoc, getDocs } from 'firebase/firestore';
import type { Invoice, Sale } from '@/lib/types';
import { cn } from '@/lib/utils';
import { DataTableRowActions } from '@/components/data-table-row-actions';
import { useToast } from '@/hooks/use-toast';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { useState, useMemo } from 'react';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { PrintReceiptDialog } from '@/components/cashbox/print-receipt-dialog';
import { getNextInvoiceNumber } from '@/lib/invoice-helpers';
import { addDays, addWeeks, addMonths } from 'date-fns';

const PAGE_SIZE = 30;

export default function SalesPage() {
    const firestore = useFirestore();
    const { user } = useUser();
    const { toast } = useToast();
    
    // Pagination & State
    const [isRefunding, setIsRefunding] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);
    const [lastVisible, setLastVisible] = useState<QueryDocumentSnapshot | null>(null);
    const [firstVisible, setFirstVisible] = useState<QueryDocumentSnapshot | null>(null);
    const [page, setPage] = useState(1);
    const [queryDirection, setQueryDirection] = useState<'forward' | 'backward'>('forward');
    const [pageHistory, setPageHistory] = useState<(QueryDocumentSnapshot|null)[]>([null]);
    
    // Dialog States
    const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
    const [isReceiptOpen, setIsReceiptOpen] = useState(false);
    
    // Pending Sale Checkout States
    const [pendingSaleToComplete, setPendingSaleToComplete] = useState<Sale | null>(null);
    const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'Card'>('Cash');
    const [isCompleting, setIsCompleting] = useState(false);

    const salesQuery = useMemo(() => {
        if (!firestore || !user) return null;
        const baseQuery = collection(firestore, 'sales');
        
        if (queryDirection === 'forward') {
            const q = query(baseQuery, orderBy('timestamp', 'desc'), limit(PAGE_SIZE));
            if (lastVisible) return query(baseQuery, orderBy('timestamp', 'desc'), startAfter(lastVisible), limit(PAGE_SIZE));
            return q;
        } else {
            if (firstVisible) return query(baseQuery, orderBy('timestamp', 'desc'), endBefore(firstVisible), limitToLast(PAGE_SIZE));
            return query(baseQuery, orderBy('timestamp', 'desc'), limit(PAGE_SIZE));
        }
    }, [firestore, user, lastVisible, firstVisible, queryDirection]);

    const { data: sales, isLoading } = useCollection<Sale>(salesQuery);

    const handleNextPage = () => {
        if (sales && sales.length > 0) {
            const newLastVisible = (sales[sales.length - 1] as any).__snapshot;
            setLastVisible(newLastVisible);
            setFirstVisible(null);
            setQueryDirection('forward');
            setPage(p => p + 1);
        }
    };
    
    const handlePrevPage = () => {
        if (page > 1) {
            const prevLastVisible = pageHistory[page - 2] || null;
            setPageHistory(prev => prev.slice(0, -1));
            setLastVisible(prevLastVisible);
            setPage(p => p - 1);
        }
    };

    // --- COMPLETE PENDING SALE LOGIC ---
    const handleCompletePendingSale = async () => {
        if (!firestore || !user || !pendingSaleToComplete?.id) return;
        setIsCompleting(true);

        try {
            // 0. Fetch Member Details for Receipt
            let memberEmail = '';
            if (pendingSaleToComplete.memberId) {
                const memberRef = doc(firestore, 'members', pendingSaleToComplete.memberId);
                const memberSnap = await getDoc(memberRef);
                if (memberSnap.exists()) {
                    memberEmail = memberSnap.data().email || '';
                }
            }

            // 1. Update the Sale Document
            const saleRef = doc(firestore, 'sales', pendingSaleToComplete.id);
            await updateDoc(saleRef, {
                status: 'active',
                paymentMethod: paymentMethod,
                memberEmail: memberEmail,
                timestamp: serverTimestamp() // Update timestamp to when they actually paid
            });

            // 2. Record Revenue in unified Ledger (`transactions`)
            const targetAccount = paymentMethod === 'Cash' ? 'Cash Box' : 'Bank Account';
            const existingTxSnap = await getDocs(
                query(collection(firestore, 'transactions'), where('referenceId', '==', pendingSaleToComplete.id))
            );
            if (existingTxSnap.empty) {
                await addDoc(collection(firestore, 'transactions'), {
                    amount: pendingSaleToComplete.amount,
                    description: `Sale: ${pendingSaleToComplete.description}`,
                    category: 'Sales',
                    type: 'credit',
                    paymentAccount: targetAccount,
                    paymentMethod: paymentMethod,
                    date: serverTimestamp(),
                    reconciled: false,
                    referenceId: pendingSaleToComplete.id,
                });
            }

            // 3. Activate the Member's Pass
            if (pendingSaleToComplete.memberId && pendingSaleToComplete.cart?.[0]?.productId) {
                const prodRef = doc(firestore, 'saleableItems', pendingSaleToComplete.cart[0].productId);
                const prodSnap = await getDoc(prodRef);
                
                if (prodSnap.exists()) {
                    const productData = prodSnap.data();
                    const startDate = new Date();
                    let expiryDate = new Date();

                    // Calculate Expiry
                    if (productData.type === 'Day Pass') expiryDate = addDays(startDate, 1);
                    else if (productData.type === 'Week Pass') expiryDate = addWeeks(startDate, 1);
                    else if (productData.type === 'Two Week Pass') expiryDate = addWeeks(startDate, 2);
                    else if (productData.type === 'Month Pass') expiryDate = addMonths(startDate, 1);

                    // Update Member Document
                    await updateDoc(doc(firestore, 'members', pendingSaleToComplete.memberId), {
                        passType: productData.name,
                        membershipType: productData.type,
                        passStartDate: startDate.toISOString(),
                        passExpiryDate: expiryDate.toISOString(),
                    });

                }
            }

            toast({ title: 'Payment Complete', description: 'The sale is active and pass assigned.' });
            setPendingSaleToComplete(null);
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsCompleting(false);
        }
    };

    const handleRefund = async (sale: Sale) => {
      if (!firestore || !user || !sale.id) return;
      setIsRefunding(true);
      try {
        await updateDoc(doc(firestore, 'sales', sale.id), {
          status: 'refunded',
          refundTimestamp: new Date().toISOString(),
        });

        // Create contra-revenue reversal entry in unified `transactions` ledger
        if (sale.status !== 'pending') {
          const refundAccount = sale.paymentMethod === 'Cash' ? 'Cash Box' : 'Bank Account';
          await addDoc(collection(firestore, 'transactions'), {
            amount: sale.amount,
            description: `Refund for sale: ${sale.description}`,
            category: 'Sales',
            type: 'debit',
            paymentAccount: refundAccount,
            paymentMethod: sale.paymentMethod,
            date: serverTimestamp(),
            reconciled: false,
            referenceId: `refund_${sale.id}`,
          });
        }
        toast({title: 'Success', description: 'Sale has been refunded and reversed on the ledger.'});
      } catch (error: any) {
        toast({variant: 'destructive', title: 'Error', description: error.message});
      } finally {
        setIsRefunding(false);
      }
    };

    const handleDelete = async (saleId: string) => {
      if (!firestore) return;
      setIsDeleting(true);
      try {
        const linkedTxSnap = await getDocs(
          query(collection(firestore, 'transactions'), where('referenceId', 'in', [saleId, `refund_${saleId}`]))
        );
        for (const txDoc of linkedTxSnap.docs) {
          await deleteDoc(txDoc.ref);
        }
        await deleteDoc(doc(firestore, 'sales', saleId));
        toast({title: 'Success', description: 'Sale and linked ledger entries deleted.'});
      } catch (error: any) {
        toast({variant: 'destructive', title: 'Error', description: error.message});
      } finally {
        setIsDeleting(false);
      }
    };
    
    const handlePrintReceipt = (sale: Sale) => {
        setSelectedSale(sale);
        setIsReceiptOpen(true);
    };

    const handleCreateInvoiceFromSale = async (sale: Sale) => {
        if (!firestore) return;
        if (!sale.memberId) {
            toast({ variant: 'destructive', title: 'Cannot Create Invoice', description: 'An invoice can only be created for sales associated with a member.' });
            return;
        }

        try {
            const q = query(collection(firestore, 'invoices'), where('saleId', '==', sale.id), limit(1));
            const querySnapshot = await getDocs(q);

            if (!querySnapshot.empty) {
                toast({ title: 'Invoice Already Exists', description: `Invoice #${querySnapshot.docs[0].id} already exists.` });
                return;
            }

            const newInvoiceId = await getNextInvoiceNumber();
            const taxRate = 0.19;

            const subtotalTTC = sale.cart?.reduce((sum, item) => sum + (item.price * item.quantity), 0) || 0;
            const discountTTC = sale.discountAmount || 0;
            const subtotalHT = subtotalTTC / (1 + taxRate);
            const totalTTC = subtotalTTC - discountTTC;
            const totalTax = totalTTC > 0 ? totalTTC - (totalTTC / (1 + taxRate)) : 0;

            const newInvoice: Omit<Invoice, 'id'> & { id: string } = {
                id: newInvoiceId,
                customerId: sale.memberId,
                items: sale.cart?.map(item => ({ description: item.name, quantity: item.quantity, unitPrice: item.price })) || [],
                subtotal: subtotalHT,
                tax: totalTax,
                total: totalTTC,
                discount: discountTTC,
                status: 'paid',
                dueDate: new Date().toISOString(),
                createdAt: serverTimestamp(),
                saleIds: sale.id ? [sale.id] : [],
                paymentMethod: sale.paymentMethod === 'Cash' ? 'Cash' : sale.paymentMethod === 'Bank Transfer' ? 'Transfer' : 'Card',
                paymentAccount: sale.paymentMethod === 'Cash' ? 'Cash Box' : 'Bank Account',
                taxExempt: false,
                taxRate: .19
            };
            
            await setDoc(doc(firestore, 'invoices', newInvoiceId), newInvoice);
            toast({ title: 'Invoice Created', description: `Invoice #${newInvoiceId} created.` });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        }
    };

    const getDisplayDate = (timestamp: any) => {
      if (!timestamp) return 'N/A';
      if (typeof timestamp.toDate === 'function') return timestamp.toDate().toLocaleString();
      try { return new Date(timestamp).toLocaleString(); } catch (e) { return 'Invalid Date'; }
    };

  return (
    <>
    <div className="flex flex-col gap-4">
      <PageHeader title="Sales">
        <Button>
          <PlusCircle className="mr-2" />
          Add Sale
        </Button>
      </PageHeader>

      {/* Checkout Dialog for Pending Sales */}
      <Dialog open={!!pendingSaleToComplete} onOpenChange={(open) => !open && setPendingSaleToComplete(null)}>
        <DialogContent>
            <DialogHeader>
                <DialogTitle>Complete Pending Sale</DialogTitle>
                <DialogDescription>
                    {pendingSaleToComplete?.memberName} is paying for <strong>{pendingSaleToComplete?.description}</strong>.
                </DialogDescription>
            </DialogHeader>
            <div className="py-4 space-y-4">
                <div className="bg-slate-50 p-4 rounded-lg flex justify-between items-center border">
                    <span className="font-semibold text-slate-700">Total Due:</span>
                    <span className="text-2xl font-black text-primary">{pendingSaleToComplete?.amount.toFixed(2)} TND</span>
                </div>
                <div className="space-y-2">
                    <Label>Payment Method</Label>
                    <Select value={paymentMethod} onValueChange={(v: any) => setPaymentMethod(v)}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                            <SelectItem value="Cash">Cash (Add to Cashbox)</SelectItem>
                            <SelectItem value="Card">Credit Card</SelectItem>
                        </SelectContent>
                    </Select>
                </div>
            </div>
            <DialogFooter>
                <Button variant="outline" onClick={() => setPendingSaleToComplete(null)}>Cancel</Button>
                <Button onClick={handleCompletePendingSale} disabled={isCompleting} className="font-bold">
                    {isCompleting ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <CheckCircle className="mr-2 h-4 w-4"/>} 
                    Mark Paid & Activate Pass
                </Button>
            </DialogFooter>
        </DialogContent>
      </Dialog>

      <Card>
        <CardHeader>
          <CardTitle>All Sales</CardTitle>
          <CardDescription>
            A complete list of all sales transactions.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Customer</TableHead>
                <TableHead>Description</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Date</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
             {isLoading && Array.from({length: 10}).map((_, i) => (
                <TableRow key={i}><TableCell colSpan={6} className="text-center">Loading...</TableCell></TableRow>
              ))}
              {sales?.map((sale) => (
                  <TableRow key={sale.id} className={sale.status === 'pending' ? 'bg-amber-50/50' : ''}>
                    <TableCell className="font-medium">{sale.memberName ?? 'Walk-in'}</TableCell>
                    <TableCell>{sale.description}</TableCell>
                    <TableCell>
                      <Badge variant={sale.status === 'active' ? 'default' : sale.status === 'pending' ? 'outline' : 'destructive'}
                       className={cn({
                          'bg-green-500 hover:bg-green-600 text-white': sale.status === 'active',
                          'bg-amber-100 text-amber-800 border-amber-300': sale.status === 'pending',
                          'bg-red-500 hover:bg-red-600 text-white': sale.status === 'refunded'
                       })}
                      >
                        {sale.status.toUpperCase()}
                      </Badge>
                    </TableCell>
                    <TableCell>{getDisplayDate(sale.timestamp)}</TableCell>
                    <TableCell className="text-right font-bold">{sale.amount.toFixed(2)} TND</TableCell>
                    <TableCell className="text-right">
                      <DataTableRowActions
                        onEdit={null}
                        onDelete={() => handleDelete(sale.id!)}
                        deleteLabel="Delete Sale"
                        deleteDescription="This will permanently delete this sale record. This action cannot be undone."
                        extraActions={
                        <>
                          {sale.status === 'pending' && (
                              <DropdownMenuItem onSelect={() => setPendingSaleToComplete(sale)} className="text-green-600 font-semibold focus:bg-green-50 focus:text-green-700">
                                  <CheckCircle className="mr-2 h-4 w-4" />
                                  Approve Payment
                              </DropdownMenuItem>
                          )}
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <DropdownMenuItem onSelect={(e) => e.preventDefault()} disabled={sale.status === 'refunded' || isRefunding}>
                                Refund
                              </DropdownMenuItem>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Are you sure you want to refund this sale?</AlertDialogTitle>
                                <AlertDialogDescription>This action cannot be undone. This will mark the sale as refunded and adjust the cash ledger if applicable.</AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction onClick={() => handleRefund(sale)}>Refund Sale</AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                          <DropdownMenuItem onSelect={() => handlePrintReceipt(sale)} disabled={sale.status === 'pending'}>
                             <Printer className="mr-2 h-4 w-4" /> Print Receipt
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => handleCreateInvoiceFromSale(sale)} disabled={!sale.memberId || sale.status === 'pending'}>
                             <FilePlus className="mr-2 h-4 w-4" /> Create Invoice
                          </DropdownMenuItem>
                        </>
                        }
                       />
                    </TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        </CardContent>
         <div className="flex items-center justify-end space-x-2 py-4 px-6 border-t">
          <Button variant="outline" size="sm" onClick={handlePrevPage} disabled={page === 1}><ChevronLeft className="mr-2 h-4 w-4" />Previous</Button>
          <span className='text-sm text-muted-foreground'>Page {page}</span>
          <Button variant="outline" size="sm" onClick={handleNextPage} disabled={!sales || sales.length < PAGE_SIZE}>Next<ChevronRight className="ml-2 h-4 w-4" /></Button>
        </div>
      </Card>
    </div>
    
    {selectedSale && (
        <PrintReceiptDialog open={isReceiptOpen} onOpenChange={setIsReceiptOpen} sale={selectedSale} cart={selectedSale.cart || []} />
    )}
    </>
  );
}