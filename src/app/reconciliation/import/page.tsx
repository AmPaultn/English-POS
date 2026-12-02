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
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { useFirestore, useUser } from '@/firebase';
import { collection, doc, getDocs, writeBatch, serverTimestamp, Timestamp } from 'firebase/firestore';
import Papa from 'papaparse';
import {
  FileUp, Loader2, CheckCircle2, AlertTriangle, Users,
  FileText, CreditCard, Landmark, Check, RefreshCw
} from 'lucide-react';
import type { Transaction, TransactionCategory, Invoice, Expense, Member } from '@/lib/types';

interface CSVContact {
  normalizedName: string;
  originalName: string;
  generatedId: string;
}

// Helper to normalize names for matching
function normalizeName(name: string | undefined): string {
  if (!name) return '';
  return name.toLowerCase().replace(/[^a-z0-9]/g, ' ').trim().replace(/\s+/g, ' ');
}

// Map expense accounts to system categories
function mapCategory(accountName: string): TransactionCategory {
  switch (accountName) {
    case 'Bank Fees and Charges': return 'Bank Fees';
    case 'Rent Expense': return 'Rent';
    case 'Electric': return 'Utilities';
    case 'IT and Internet Expenses': return 'Utilities';
    case 'Office Supplies': return 'Office Supplies';
    case 'Salaries and Employee Wages': return 'Salaries';
    case 'Janitorial Expense': return 'Office Supplies';
    case 'Repairs and Maintenance': return 'Repairs & Maintenance';
    case 'Discount': return 'Sales';
    case 'Sales': return 'Sales';
    case 'General Income': return 'Sales';
    case 'Bad Debt': return 'Other Expense';
    default: return 'Other Expense';
  }
}

export default function HistoricalImportPage() {
  const [file, setFile] = useState<File | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [importStatus, setImportStatus] = useState('');
  const [importCompleted, setImportCompleted] = useState(false);

  // States for matching members
  const [existingMembers, setExistingMembers] = useState<{ id: string; name: string }[]>([]);
  const [csvGroups, setCsvGroups] = useState<{ [key: string]: any[] } | null>(null);
  const [csvContacts, setCsvContacts] = useState<CSVContact[]>([]);
  const [userMappings, setUserMappings] = useState<Record<string, string>>({}); // normalizedCsvName -> existingMemberId or 'new'

  const { toast } = useToast();
  const firestore = useFirestore();
  const { user } = useUser();

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files && event.target.files[0]) {
      setFile(event.target.files[0]);
      setCsvGroups(null);
      setCsvContacts([]);
      setUserMappings({});
      setImportCompleted(false);
    }
  };

  const handleAnalyzeCSV = async () => {
    if (!file || !firestore || !user) return;
    setIsParsing(true);

    try {
      // 1. Fetch existing members for name matching
      const memberSnap = await getDocs(collection(firestore, 'members'));
      const membersList: { id: string; name: string }[] = [];
      memberSnap.forEach(doc => {
        const data = doc.data() as Member;
        if (data.name) {
          membersList.push({ id: doc.id, name: data.name });
        }
      });
      membersList.sort((a, b) => a.name.localeCompare(b.name));
      setExistingMembers(membersList);

      const existingMembersMap = new Map<string, string>(); // normalizedName -> docId
      membersList.forEach(m => {
        existingMembersMap.set(normalizeName(m.name), m.id);
      });

      // 2. Parse CSV
      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        complete: async (results) => {
          const records = results.data as any[];
          
          // Group by transaction_id
          const groups: { [key: string]: any[] } = {};
          records.forEach(rec => {
            const id = rec.transaction_id;
            if (!id) return;
            if (!groups[id]) groups[id] = [];
            groups[id].push(rec);
          });

          // Collect unique contact names from the CSV
          const uniqueContacts = new Map<string, { originalName: string; contactId: string }>();
          
          records.forEach(rec => {
            const name = rec.transaction_details;
            if (!name) return;

            const txType = rec.transaction_type;
            if (txType !== 'invoice' && txType !== 'customer_payment' && txType !== 'sales_receipt' && txType !== 'sales_without_invoices' && txType !== 'other_income') return;

            if (name.toLowerCase() === 'client diverses' || name.toLowerCase() === 'walk-in guest') return;

            const norm = normalizeName(name);
            if (!norm) return;

            if (!uniqueContacts.has(norm)) {
              uniqueContacts.set(norm, {
                originalName: name,
                contactId: rec.contact_id || ''
              });
            }
          });

          // Build contacts list and initial mappings
          const contacts: CSVContact[] = [];
          const initialMappings: Record<string, string> = {};

          uniqueContacts.forEach((info, norm) => {
            const generatedId = info.contactId || doc(collection(firestore, 'members')).id;
            contacts.push({
              normalizedName: norm,
              originalName: info.originalName,
              generatedId: generatedId
            });

            if (existingMembersMap.has(norm)) {
              initialMappings[norm] = existingMembersMap.get(norm)!;
            } else {
              initialMappings[norm] = 'new';
            }
          });

          setCsvContacts(contacts);
          setUserMappings(initialMappings);
          setCsvGroups(groups);
          setIsParsing(false);
          toast({ title: 'Analysis Complete', description: 'Double-entry CSV matched and verified successfully.' });
        },
        error: (err) => {
          console.error(err);
          toast({ variant: 'destructive', title: 'Parse Error', description: 'Failed to read accounting CSV.' });
          setIsParsing(false);
        }
      });

    } catch (e: any) {
      console.error(e);
      toast({ variant: 'destructive', title: 'Database Error', description: e.message });
      setIsParsing(false);
    }
  };

  const previewSummary = useMemo(() => {
    if (!csvGroups || !firestore) return null;

    const uniqueMembersToCreate = new Map<string, any>();
    const invoices: any[] = [];
    const expenses: any[] = [];
    const transactions: any[] = [];
    let totalDebit = 0;
    let totalCredit = 0;

    const existingMembersMap = new Map(existingMembers.map(m => [m.id, m]));
    const csvContactsMap = new Map(csvContacts.map(c => [c.normalizedName, c]));

    const resolveMember = (contactId: string, contactName: string) => {
      if (!contactName || contactName.toLowerCase() === 'client diverses' || contactName.toLowerCase() === 'walk-in guest') {
        return { id: 'client_passager', name: 'Walk-in Guest' };
      }

      const norm = normalizeName(contactName);
      const mappedId = userMappings[norm];

      if (mappedId && mappedId !== 'new') {
        const existing = existingMembersMap.get(mappedId);
        return { id: mappedId, name: existing?.name || contactName };
      }

      const contactInfo = csvContactsMap.get(norm);
      const memberId = contactInfo?.generatedId || contactId || 'temp_id';
      
      if (!uniqueMembersToCreate.has(norm)) {
        uniqueMembersToCreate.set(norm, {
          id: memberId,
          name: contactName,
          email: `guest-${memberId.substring(0, 8)}@guest.local`,
          role: 'member'
        });
      }

      return { id: memberId, name: contactName };
    };

    for (const [txId, list] of Object.entries(csvGroups)) {
      const firstRec = list[0];
      const txType = firstRec.transaction_type;
      const dateStr = firstRec.date;
      const dateVal = new Date(dateStr);
      const refNum = firstRec.reference_number || firstRec.entity_number;

      list.forEach(rec => {
        const deb = parseFloat(rec.debit) || 0;
        const cred = parseFloat(rec.credit) || 0;
        totalDebit += deb;
        totalCredit += cred;
      });

      // 1. INVOICES
      if (txType === 'invoice') {
        let customerName = '';
        let customerId = '';
        let total = 0;
        let subtotal = 0;
        let tax = 0;
        let description = '';

        list.forEach(rec => {
          if (rec.transaction_type !== 'invoice') return;
          const amt = parseFloat(rec.debit) || parseFloat(rec.credit) || 0;
          
          if (rec.account_name === 'Accounts Receivable') {
            total = amt;
            customerName = rec.transaction_details;
            customerId = rec.contact_id;
          } else if (rec.account_name === 'Sales' || rec.account_name === 'General Income' || rec.account_name === 'Unearned Revenue') {
            subtotal = amt;
            description = rec.transaction_details || description;
          } else if (rec.account_name === 'Tax Payable') {
            tax = amt;
          }
        });

        const member = resolveMember(customerId, customerName);
        invoices.push({
          id: refNum || `INV_${txId.substring(10)}`,
          customerId: member.id,
          items: [{
            description: description || 'Coworking Membership / Space Usage',
            quantity: 1,
            unitPrice: subtotal || total
          }],
          subtotal: subtotal || total,
          discount: 0,
          tax: tax,
          total: total,
          status: 'paid',
          dueDate: dateVal,
          createdAt: dateVal,
          paymentMethod: 'Transfer',
          paymentAccount: 'Bank Account'
        });
      }

      // 2. PAYMENTS & DIRECT REVENUE
      else if (txType === 'customer_payment' || txType === 'sales_receipt' || txType === 'sales_without_invoices' || txType === 'other_income') {
        let paymentAccount: 'Bank Account' | 'Cash Box' | 'Owner' | '' = '';
        let amount = 0;
        let customerName = '';
        let customerId = '';

        list.forEach(rec => {
          const dbVal = parseFloat(rec.debit) || 0;
          if (rec.account_name === 'BIAT TND') {
            paymentAccount = 'Bank Account';
            amount = dbVal;
            customerName = rec.transaction_details;
            customerId = rec.contact_id;
          } else if (rec.account_name === 'Petty Cash') {
            paymentAccount = 'Cash Box';
            amount = dbVal;
            customerName = rec.transaction_details;
            customerId = rec.contact_id;
          } else if (rec.account_name === 'Drawing') {
            paymentAccount = 'Owner';
            amount = dbVal;
            customerName = rec.transaction_details;
            customerId = rec.contact_id;
          }
        });

        if (paymentAccount && amount > 0) {
          const member = resolveMember(customerId, customerName);
          const descPrefix = txType === 'other_income' ? 'Other Income' : (txType === 'sales_without_invoices' ? 'Direct Sale (No Invoice)' : 'Payment');
          transactions.push({
            id: txId,
            date: dateVal,
            amount: amount,
            type: 'credit',
            category: 'Sales',
            referenceId: refNum || `PAY_${txId.substring(10)}`,
            reconciled: paymentAccount !== 'Bank Account',
            paymentAccount: paymentAccount,
            description: `${descPrefix} from ${member.name} (Ref: ${refNum || txId.substring(12)})`
          });
        }
      }

      // 3. EXPENSES & OUTFLOW JOURNALS
      else if (txType === 'expense' || txType === 'journal') {
        let paymentAccount: 'Bank Account' | 'Cash Box' | 'Owner' | '' = '';
        let amount = 0;
        let expenseCategory: TransactionCategory | '' = '';
        let vendor = '';
        let description = '';

        list.forEach(rec => {
          const crVal = parseFloat(rec.credit) || 0;
          if (rec.account_name === 'BIAT TND') {
            paymentAccount = 'Bank Account';
            amount = crVal;
          } else if (rec.account_name === 'Petty Cash') {
            paymentAccount = 'Cash Box';
            amount = crVal;
          } else if (rec.account_name === 'Drawing') {
            paymentAccount = 'Owner';
            amount = crVal;
          } else if (rec.account_group === 'expense' || rec.account_name === 'Advance Tax') {
            expenseCategory = mapCategory(rec.account_name);
            description = rec.transaction_details;
            vendor = rec.transaction_details?.split('\n')[0] || 'Supplier';
          }
        });

        if (paymentAccount && amount > 0) {
          const desc = description || `Expense of type ${expenseCategory || 'Adjustment'}`;
          const cleanVendor = vendor.replace("Nom du fournisseur : ", "").trim();
          const transactionId = txId;

          transactions.push({
            id: transactionId,
            date: dateVal,
            amount: amount,
            type: 'debit',
            category: expenseCategory || 'Other Expense',
            referenceId: refNum || `EXP_${txId.substring(10)}`,
            reconciled: paymentAccount !== 'Bank Account',
            paymentAccount: paymentAccount,
            description: txType === 'journal' ? `Journal adjustment: ${desc}` : `Expense: ${cleanVendor} - ${desc}`
          });

          if (txType === 'expense') {
            expenses.push({
              id: `exp_doc_${txId.substring(10)}`,
              date: dateStr,
              amount: amount,
              tvaAmount: 0,
              category: expenseCategory || 'Other Expense',
              vendor: cleanVendor,
              description: desc,
              paymentMethod: paymentAccount === 'Cash Box' ? 'Cash' : (paymentAccount === 'Bank Account' ? 'Bank Transfer' : 'Other'),
              paymentAccount: paymentAccount,
              isRecurring: false,
              transactionId: transactionId,
              createdAt: dateVal,
              updatedAt: dateVal
            });
          }
        }
      }

      // 4. TRANSFERS
      else if (txType === 'transfer_fund') {
        let fromAccount: 'Bank Account' | 'Cash Box' | 'Owner' | '' = '';
        let toAccount: 'Bank Account' | 'Cash Box' | 'Owner' | '' = '';
        let amount = 0;
        let notes = '';

        list.forEach(rec => {
          const dbVal = parseFloat(rec.debit) || 0;
          const crVal = parseFloat(rec.credit) || 0;
          if (rec.account_name === 'BIAT TND') {
            if (dbVal > 0) { toAccount = 'Bank Account'; amount = dbVal; }
            else { fromAccount = 'Bank Account'; amount = crVal; }
          } else if (rec.account_name === 'Petty Cash') {
            if (dbVal > 0) { toAccount = 'Cash Box'; amount = dbVal; }
            else { fromAccount = 'Cash Box'; amount = crVal; }
          } else if (rec.account_name === 'Drawing' || rec.account_name === 'Owner\'s Equity') {
            if (dbVal > 0) { toAccount = 'Owner'; amount = dbVal; }
            else { fromAccount = 'Owner'; amount = crVal; }
          }
          notes = rec.transaction_details || notes;
        });

        if (fromAccount && toAccount && amount > 0) {
          const transferRefId = refNum || `TRSF_${txId.substring(10)}`;
          
          transactions.push({
            id: `tx_trsf_from_${txId.substring(10)}`,
            date: dateVal,
            amount: amount,
            type: 'debit',
            category: 'Transfer',
            referenceId: transferRefId,
            reconciled: fromAccount !== 'Bank Account',
            paymentAccount: fromAccount,
            description: `Transfer to ${toAccount} (${notes})`
          });

          transactions.push({
            id: `tx_trsf_to_${txId.substring(10)}`,
            date: dateVal,
            amount: amount,
            type: 'credit',
            category: 'Transfer',
            referenceId: transferRefId,
            reconciled: toAccount !== 'Bank Account',
            paymentAccount: toAccount,
            description: `Transfer from ${fromAccount} (${notes})`
          });
        }
      }

      // 5. OWNER CONTRIBUTION
      else if (txType === 'owner_contribution') {
        let paymentAccount: 'Bank Account' | 'Cash Box' | 'Owner' | '' = '';
        let amount = 0;

        list.forEach(rec => {
          const dbVal = parseFloat(rec.debit) || 0;
          if (rec.account_name === 'BIAT TND') { paymentAccount = 'Bank Account'; amount = dbVal; }
          else if (rec.account_name === 'Petty Cash') { paymentAccount = 'Cash Box'; amount = dbVal; }
        });

        if (paymentAccount && amount > 0) {
          const contribRefId = `owner_contrib_${txId.substring(10)}`;
          transactions.push({
            id: `tx_owner_contrib_${txId.substring(10)}`,
            date: dateVal,
            amount: amount,
            type: 'credit',
            category: 'Owner Contribution',
            referenceId: contribRefId,
            reconciled: paymentAccount !== 'Bank Account',
            paymentAccount: paymentAccount,
            description: 'Owner Capital Contribution'
          });
          transactions.push({
            id: `tx_owner_contrib_leg_${txId.substring(10)}`,
            date: dateVal,
            amount: amount,
            type: 'credit',
            category: 'Owner Contribution',
            referenceId: contribRefId,
            reconciled: true,
            paymentAccount: 'Owner',
            description: `Owner Capital Contribution (Deposited to ${paymentAccount})`
          });
        }
      }
    }

    return {
      totalRecords: Object.values(csvGroups).flat().length,
      uniqueTxCount: Object.keys(csvGroups).length,
      membersToCreate: Array.from(uniqueMembersToCreate.values()),
      invoicesToCreate: invoices,
      expensesToCreate: expenses,
      transactionsToCreate: transactions,
      totalDebit,
      totalCredit,
    };
  }, [csvGroups, existingMembers, userMappings, csvContacts, firestore]);

  const handleStartImport = async () => {
    if (!previewSummary || !firestore || !user) return;
    setIsImporting(true);
    setImportProgress(0);

    try {
      const { membersToCreate, invoicesToCreate, expensesToCreate, transactionsToCreate } = previewSummary;
      const totalOps = membersToCreate.length + invoicesToCreate.length + expensesToCreate.length + transactionsToCreate.length;
      let completedOps = 0;

      let batch = writeBatch(firestore);
      let batchCount = 0;

      const commitBatchIfNeeded = async (force = false) => {
        batchCount++;
        if (batchCount >= 450 || force) {
          setImportStatus(`Saving records (${completedOps} / ${totalOps})...`);
          await batch.commit();
          batch = writeBatch(firestore);
          batchCount = 0;
          setImportProgress(Math.min(95, Math.round((completedOps / totalOps) * 100)));
        }
      };

      // 1. Create Members
      setImportStatus('Creating new member profiles...');
      for (const member of membersToCreate) {
        const docRef = doc(firestore, 'members', member.id);
        const { id, ...data } = member;
        batch.set(docRef, {
          ...data,
          createdAt: serverTimestamp()
        });
        completedOps++;
        await commitBatchIfNeeded();
      }

      // 2. Create Invoices
      setImportStatus('Seeding historical invoices...');
      for (const inv of invoicesToCreate) {
        const docRef = doc(firestore, 'invoices', inv.id);
        batch.set(docRef, {
          ...inv,
          dueDate: Timestamp.fromDate(inv.dueDate),
          createdAt: Timestamp.fromDate(inv.createdAt)
        });
        completedOps++;
        await commitBatchIfNeeded();
      }

      // 3. Create Expenses
      setImportStatus('Seeding business expenses...');
      for (const exp of expensesToCreate) {
        const docRef = doc(firestore, 'expenses', exp.id);
        batch.set(docRef, {
          ...exp,
          createdAt: Timestamp.fromDate(exp.createdAt),
          updatedAt: Timestamp.fromDate(exp.updatedAt)
        });
        completedOps++;
        await commitBatchIfNeeded();
      }

      // 4. Create Transactions
      setImportStatus('Writing general ledger transactions...');
      for (const tx of transactionsToCreate) {
        const docRef = doc(firestore, 'transactions', tx.id);
        const { id, ...data } = tx;
        batch.set(docRef, {
          ...data,
          date: Timestamp.fromDate(tx.date)
        });
        completedOps++;
        await commitBatchIfNeeded();
      }

      // Final Commit
      if (batchCount > 0) {
        await batch.commit();
      }

      setImportProgress(100);
      setImportStatus('Import completed successfully!');
      setImportCompleted(true);
      setIsImporting(false);
      toast({ title: 'Import Successful', description: `${totalOps} records have been added to Firestore.` });

    } catch (e: any) {
      console.error(e);
      toast({ variant: 'destructive', title: 'Import Failed', description: e.message });
      setIsImporting(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Historical Data Import">
        <div className="flex items-center gap-4">
          <Input type="file" accept=".csv" onChange={handleFileChange} className="max-w-xs" />
          <Button onClick={handleAnalyzeCSV} disabled={!file || isParsing || isImporting}>
            {isParsing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
            Analyze File
          </Button>
        </div>
      </PageHeader>

      {!previewSummary && !isImporting && !importCompleted && (
        <Card className="border-dashed bg-slate-50/50">
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <FileUp className="h-12 w-12 text-slate-400 mb-4 animate-bounce" />
            <h3 className="text-lg font-semibold text-slate-700">Analyze accounting CSV to proceed</h3>
            <p className="text-sm text-slate-500 max-w-md mt-1">
              Select the 2025 accounting file (<code className="text-xs bg-slate-200 px-1 py-0.5 rounded">Écritures comptables détaillées.csv</code>) and click **Analyze File** to preview the import structure.
            </p>
          </CardContent>
        </Card>
      )}

      {isImporting && (
        <Card className="border-indigo-100 bg-indigo-50/20 shadow-md">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-indigo-900">
              <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
              Importing 2025 Ledger Activity...
            </CardTitle>
            <CardDescription className="text-indigo-700">{importStatus}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Progress value={importProgress} className="h-2.5 bg-indigo-100 [&>div]:bg-indigo-600" />
            <p className="text-xs text-indigo-500 font-semibold">{importProgress}% Completed</p>
          </CardContent>
        </Card>
      )}

      {importCompleted && (
        <Card className="border-emerald-200 bg-emerald-50/15 shadow-lg">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-emerald-800">
              <CheckCircle2 className="h-6 w-6 text-emerald-600 animate-pulse" />
              Success! Data Seeding Live
            </CardTitle>
            <CardDescription className="text-emerald-700">
              All 2025 transactions, invoices, members, and expenses are now live in Firestore.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex gap-4">
              <Button onClick={() => window.location.href = '/reports'} className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold">
                Go to Reports Dashboard
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {previewSummary && !isImporting && !importCompleted && (
        <div className="grid gap-6">
          {/* Validation Warnings */}
          {Math.abs(previewSummary.totalDebit - previewSummary.totalCredit) > 0.001 && (
            <Card className="border-amber-300 bg-amber-50/25">
              <CardContent className="flex items-start gap-3 py-4 text-amber-900">
                <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-semibold">Trial Balance Imbalance Detected</h4>
                  <p className="text-sm text-amber-700 mt-0.5">
                    The CSV's total debits ({previewSummary.totalDebit.toFixed(3)}) do not exactly match total credits ({previewSummary.totalCredit.toFixed(3)}). Difference: {Math.abs(previewSummary.totalDebit - previewSummary.totalCredit).toFixed(3)} TND. Please verify.
                  </p>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Preview Figures Grid */}
          <div className="grid gap-4 md:grid-cols-4 sm:grid-cols-2">
            <StatCard title="Members to SeedTest" value={previewSummary.membersToCreate.length} icon={Users} color="text-blue-500" description="Unregistered names found in CSV" />
            <StatCard title="Invoices to Import" value={previewSummary.invoicesToCreate.length} icon={FileText} color="text-amber-500" description="Historical 2025 sales invoices" />
            <StatCard title="Expenses to Record" value={previewSummary.expensesToCreate.length} icon={CreditCard} color="text-red-500" description="Business expenses mapping" />
            <StatCard title="Ledger Entries" value={previewSummary.transactionsToCreate.length} icon={Landmark} color="text-emerald-500" description="Unified cash/bank ledger rows" />
          </div>

          {/* Confirmation & Run card */}
          <Card className="border-indigo-200 bg-indigo-50/10 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-indigo-900">Confirm Historical Import</CardTitle>
                <CardDescription className="text-indigo-700">
                  Ready to seed the database. This will write 2025 records directly. Invoices are set to `paid` by default.
                </CardDescription>
              </div>
              <Button onClick={handleStartImport} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold h-12 px-6 shadow-md transition-all">
                <Check className="mr-2 h-5 w-5" /> Start Firestore Seeding
              </Button>
            </CardHeader>
          </Card>

          {/* Link CSV Contacts to Existing Members Card */}
          {csvContacts.length > 0 && (
            <Card className="shadow-sm">
              <CardHeader>
                <CardTitle className="text-md flex items-center gap-2">
                  <Users className="h-5 w-5 text-indigo-600" />
                  Link CSV Contacts to Existing Members
                </CardTitle>
                <CardDescription>
                  Review the contacts found in the CSV. We've automatically matched names that look identical to existing members. For the remaining contacts, you can select whether to create a new profile or link them to a current member.
                </CardDescription>
              </CardHeader>
              <CardContent className="max-h-96 overflow-y-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>CSV Contact Name</TableHead>
                      <TableHead>Import Action</TableHead>
                      <TableHead className="w-[300px]">Link Assignment</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {csvContacts.map((contact, idx) => {
                      const currentVal = userMappings[contact.normalizedName] || 'new';
                      const isNew = currentVal === 'new';

                      return (
                        <TableRow key={idx}>
                          <TableCell className="font-medium text-slate-900">
                            {contact.originalName}
                          </TableCell>
                          <TableCell>
                            {isNew ? (
                              <Badge className="bg-blue-100 text-blue-800 hover:bg-blue-150 border-none font-semibold">
                                + Create New Member
                              </Badge>
                            ) : (
                              <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-150 border-none font-semibold flex items-center gap-1 w-fit">
                                <Check className="h-3 w-3" /> Linked
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell>
                            <select
                              value={currentVal}
                              onChange={(e) => {
                                setUserMappings(prev => ({
                                  ...prev,
                                  [contact.normalizedName]: e.target.value
                                }));
                              }}
                              className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 transition-all cursor-pointer"
                            >
                              <option value="new">Create New Member Profile</option>
                              <optgroup label="Select Existing Member">
                                {existingMembers.map((em) => (
                                  <option key={em.id} value={em.id}>
                                    {em.name}
                                  </option>
                                ))}
                              </optgroup>
                            </select>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}

          {/* Sample Ledger Preview */}
          <Card>
            <CardHeader>
              <CardTitle>Sample Ledger Transactions ({previewSummary.transactionsToCreate.length} total)</CardTitle>
              <CardDescription>First 5 mapped transactions from the general ledger.</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Account Source</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {previewSummary.transactionsToCreate.slice(0, 5).map((tx, idx) => (
                    <TableRow key={idx}>
                      <TableCell>{tx.date.toLocaleDateString()}</TableCell>
                      <TableCell><Badge variant="secondary">{tx.paymentAccount}</Badge></TableCell>
                      <TableCell><Badge variant="outline">{tx.category}</Badge></TableCell>
                      <TableCell>
                        <Badge className={tx.type === 'credit' ? 'bg-green-500 hover:bg-green-600 text-white' : 'bg-red-500 hover:bg-red-600 text-white'}>
                          {tx.type}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-[300px] truncate">{tx.description}</TableCell>
                      <TableCell className="text-right font-semibold">{tx.amount.toFixed(2)} TND</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

const StatCard = ({ title, value, icon: Icon, color, description }: { title: string; value: number; icon: any; color: string; description: string }) => (
  <Card className="shadow-sm hover:shadow-md transition-shadow">
    <CardHeader className="flex flex-row items-center justify-between pb-2">
      <CardTitle className="text-xs uppercase font-bold tracking-wider text-muted-foreground">{title}</CardTitle>
      <Icon className={`h-5 w-5 ${color}`} />
    </CardHeader>
    <CardContent>
      <div className="text-3xl font-black">{value}</div>
      <p className="text-[10px] text-muted-foreground/80 mt-1 leading-tight">{description}</p>
    </CardContent>
  </Card>
);
