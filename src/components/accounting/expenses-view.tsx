"use client";

import React, { useState } from 'react';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, where } from 'firebase/firestore';
import { format, startOfMonth, endOfMonth, subMonths } from 'date-fns';
import { getStorage, ref, getBytes } from 'firebase/storage';
import { Expense, Asset } from '@/lib/types';
import PageHeader from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { ChevronLeft, ChevronRight, FileText, Printer, Archive, PlusCircle, Loader2, Building2 } from 'lucide-react';
import { ExpenseList } from './expense-list';
import { ExpenseModal } from './expense-forms';
import { AccountantReport } from './accountant-report';
import { VendorsManagerDialog } from './vendors-manager-dialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import JSZip from 'jszip';
import { backfillDebitTransactionsToExpenses } from '@/lib/expense-sync';

export default function ExpensesView() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [modalMode, setModalMode] = useState<'create' | 'edit' | 'clone'>('create');
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [isVendorsOpen, setIsVendorsOpen] = useState(false);
  const [isZipping, setIsZipping] = useState(false);

  // Auto-sync historical / unlinked ledger debit transactions once on load
  React.useEffect(() => {
    if (!firestore || !user) return;
    backfillDebitTransactionsToExpenses(firestore)
      .then((count) => {
        if (count > 0) {
          toast({
            title: 'Ledgers Synced',
            description: `Imported ${count} debit expense(s) from your Ledgers into the Expenses page.`,
          });
        }
      })
      .catch((err) => console.error('Failed auto-syncing ledgers:', err));
  }, [firestore, user, toast]);

  // 1. Data Fetching
  const expensesQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    const start = format(startOfMonth(currentMonth), 'yyyy-MM-dd');
    const end = format(endOfMonth(currentMonth), 'yyyy-MM-dd');
    return query(
      collection(firestore, 'expenses'),
      where('date', '>=', start),
      where('date', '<=', end)
    );
  }, [firestore, user, currentMonth]);

  const assetsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'assets'), where('condition', '!=', 'Disposed'));
  }, [firestore, user]);

  const { data: expenses, isLoading: loadingExpenses } = useCollection<Expense>(expensesQuery);
  const { data: assets } = useCollection<Asset>(assetsQuery);

  // --- Handlers ---

  const handlePrintReport = () => {
    window.print();
  };

  const handleEdit = (expense: Expense) => {
    setEditingExpense(expense);
    setModalMode('edit');
    setIsModalOpen(true);
  };

  const handleClone = (expense: Expense) => {
    setEditingExpense(expense);
    setModalMode('clone');
    setIsModalOpen(true);
  };

  const handleNewExpense = () => {
    setEditingExpense(null);
    setModalMode('create');
    setIsModalOpen(true);
  };

  const handleDownloadZip = async () => {
    if (!expenses || expenses.length === 0) return;
    const receipts = expenses.filter(e => e.receiptUrl && e.receiptStoragePath);
    if (receipts.length === 0) {
      toast({ variant: 'destructive', title: 'No Receipts', description: 'No receipts with storage paths found for this period.' });
      return;
    }

    setIsZipping(true);
    const zip = new JSZip();
    const folderName = `receipts_${format(currentMonth, 'yyyy-MM')}`;
    const folder = zip.folder(folderName);
    let successCount = 0;

    try {
      const storage = getStorage();

      // Download each receipt using the Firebase SDK (bypasses CORS entirely)
      await Promise.all(receipts.map(async (exp) => {
        try {
          const fileRef = ref(storage, exp.receiptStoragePath!);
          const data = await getBytes(fileRef);

          // Derive extension from the storage path (more reliable than URL parsing)
          const ext = exp.receiptStoragePath!.split('.').pop() || 'jpg';
          const safeName = exp.vendor.replace(/[/\\?%*:|"<>\s]+/g, '_');
          const fileName = `${exp.date}_${safeName}_${exp.amount.toFixed(2)}.${ext}`;
          folder?.file(fileName, data);
          successCount++;
        } catch (err) {
          console.warn(`Skipped receipt for ${exp.vendor}:`, err);
        }
      }));

      if (successCount === 0) {
        toast({ variant: 'destructive', title: 'Download Failed', description: 'Could not download any receipts. Check storage permissions.' });
        return;
      }

      const content = await zip.generateAsync({ type: 'blob' });
      const url = window.URL.createObjectURL(content);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Receipts_${format(currentMonth, 'yyyy-MM')}.zip`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);

      toast({
        title: 'Download Complete',
        description: `${successCount} receipt(s) archived successfully.`,
      });
    } catch (error) {
      console.error("ZIP Generation failed:", error);
      toast({ variant: 'destructive', title: 'ZIP Error', description: 'Failed to generate the receipt archive.' });
    } finally {
      setIsZipping(false);
    }
  };

  // --- Render ---
  // IMPORTANT: The print container MUST be a sibling of the main content,
  // not nested inside it. Otherwise print:hidden on the parent kills it too.

  return (
    <>
      {/* Main UI — hidden when printing */}
      <div className="flex flex-col gap-6 print:hidden">
        <PageHeader title="Business Expenses">
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <div className="px-4 font-bold min-w-[150px] text-center text-slate-800">
              {format(currentMonth, 'MMMM yyyy')}
            </div>
            <Button variant="outline" size="icon" onClick={() => setCurrentMonth(subMonths(currentMonth, -1))}>
              <ChevronRight className="h-4 w-4" />
            </Button>

            <Button variant="outline" className="ml-2 border-slate-200" onClick={() => setIsReportOpen(true)}>
              <FileText className="mr-2 h-4 w-4" /> Export Report
            </Button>

            <Button
              variant="outline"
              className="ml-2 border-slate-200"
              onClick={() => setIsVendorsOpen(true)}
            >
              <Building2 className="mr-2 h-4 w-4 text-indigo-600" /> Vendors
            </Button>

            <Button
              variant="outline"
              className="ml-2 border-slate-200"
              onClick={handleDownloadZip}
              disabled={isZipping}
            >
              {isZipping ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Archive className="mr-2 h-4 w-4" />}
              Receipt Archive (.zip)
            </Button>

            <Button
              className="ml-4 bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg shadow-emerald-200"
              onClick={handleNewExpense}
            >
              <PlusCircle className="mr-2 h-4 w-4" /> New Expense
            </Button>

            <ExpenseModal
              assets={assets || undefined}
              isOpen={isModalOpen}
              onOpenChange={setIsModalOpen}
              expense={editingExpense}
              mode={modalMode}
            />

            <VendorsManagerDialog
              isOpen={isVendorsOpen}
              onOpenChange={setIsVendorsOpen}
            />
          </div>
        </PageHeader>

        <ExpenseList
          expenses={expenses || undefined}
          isLoading={loadingExpenses}
          onEdit={handleEdit}
          onClone={handleClone}
        />

        {/* Report Preview Dialog */}
        <Dialog open={isReportOpen} onOpenChange={setIsReportOpen}>
          <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col p-0 overflow-hidden">
            <DialogHeader className="p-6 pb-2 border-b bg-slate-50">
              <DialogTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5 text-indigo-600" />
                Monthly Accounting Preview
              </DialogTitle>
            </DialogHeader>
            <div className="flex-1 overflow-y-auto bg-slate-100 p-8">
              <div className="mx-auto shadow-2xl bg-white rounded-sm origin-top">
                <AccountantReport expenses={expenses || []} month={currentMonth} />
              </div>
            </div>
            <DialogFooter className="p-4 border-t bg-slate-50">
              <Button variant="ghost" onClick={() => setIsReportOpen(false)}>Cancel</Button>
              <Button className="bg-slate-900 text-white" onClick={handlePrintReport}>
                <Printer className="mr-2 h-4 w-4" /> Print Report
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {/* Print-only container — OUTSIDE the print:hidden div so it actually renders */}
      <div className="hidden print:block print:absolute print:inset-0 print:z-[99999] bg-white">
        <AccountantReport expenses={expenses || []} month={currentMonth} />
      </div>
    </>
  );
}
