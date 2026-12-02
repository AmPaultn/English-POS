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
import { Badge } from '@/components/ui/badge';
import { Check, FileUp, Loader2, Plus, TriangleAlert, Printer, Search, Link2 } from 'lucide-react';
import Papa from 'papaparse';
import { useCollection, useFirestore, useUser, useMemoFirebase } from '@/firebase';
import { collection, query, where, doc, writeBatch, setDoc, serverTimestamp } from 'firebase/firestore';
import { addDays, differenceInDays, parseISO } from 'date-fns';
import { Transaction, TransactionCategory, TransactionCategories } from '@/lib/types';
import { isDebitExpense, buildExpenseFromTransaction } from '@/lib/expense-sync';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { ScrollArea } from '@/components/ui/scroll-area';
import { APP_CONFIG } from '@/lib/app-config';
import { cn } from '@/lib/utils';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { EditTransactionForm } from '@/components/ledgers/edit-transaction-form';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { v4 as uuidv4 } from 'uuid';

interface BankRow {
  date: Date;
  description: string;
  amount: number;
  original: any;
  status: 'unmatched' | 'matched' | 'reconciled';
  matchId?: string;
  matchIds?: string[];
}

const findMatches = (
  bankRows: BankRow[],
  systemTxs: Transaction[],
  manualMatches: Record<string, string[]>
): BankRow[] => {
  const matchedTxIds = new Set<string>();

  // Collect all manually matched transaction IDs to exclude them from auto-matching
  Object.values(manualMatches).forEach(txIds => {
    txIds.forEach(id => matchedTxIds.add(id));
  });

  return bankRows.map((bankRow, index) => {
    const rowKey = `${index}`;
    const manualTxIds = manualMatches[rowKey];

    if (manualTxIds && manualTxIds.length > 0) {
      const firstTx = systemTxs.find(t => t.id === manualTxIds[0]);
      if (firstTx) {
        return {
          ...bankRow,
          status: firstTx.reconciled ? 'reconciled' : 'matched',
          matchId: firstTx.id,
          matchIds: manualTxIds
        };
      }
    }

    if (bankRow.status === 'reconciled') {
      if (bankRow.matchId) {
        matchedTxIds.add(bankRow.matchId);
      }
      return bankRow;
    }

    let bestMatch: Transaction | null = null;
    let bestDateDiff = Infinity;

    for (const tx of systemTxs) {
      if (matchedTxIds.has(tx.id)) continue;

      const isDebit = bankRow.amount < 0;
      const isCredit = bankRow.amount > 0;
      const txTypeMatch = (isDebit && tx.type === 'debit') || (isCredit && tx.type === 'credit');
      const amountMatch = Math.abs(bankRow.amount) === tx.amount;

      if (amountMatch && txTypeMatch) {
        const dateDiff = Math.abs(differenceInDays(bankRow.date, tx.date.toDate()));
        if (dateDiff <= 10 && dateDiff < bestDateDiff) {
          bestMatch = tx;
          bestDateDiff = dateDiff;
        }
      }
    }

    if (bestMatch) {
      matchedTxIds.add(bestMatch.id);
      return {
        ...bankRow,
        status: bestMatch.reconciled ? 'reconciled' : 'matched',
        matchId: bestMatch.id,
        matchIds: [bestMatch.id]
      };
    }

    return { ...bankRow, status: 'unmatched' };
  });
};

export default function ReconciliationPage() {
  const [bankRows, setBankRows] = useState<BankRow[]>([]);
  const [isParsing, setIsParsing] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [beginningBalance, setBeginningBalance] = useState<number>(4270.569);
  const [targetEndingBalance, setTargetEndingBalance] = useState<number>(2263.188);
  const [isPrintReportOpen, setIsPrintReportOpen] = useState(false);
  const [businessName, setBusinessName] = useState(APP_CONFIG.business.legalName);
  const [statementPeriod, setStatementPeriod] = useState('January 1, 2026 - May 31, 2026');
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);

  // States for manual matching
  const [manualMatches, setManualMatches] = useState<Record<string, string[]>>({});
  const [selectedBankRowIndex, setSelectedBankRowIndex] = useState<number | null>(null);
  const [isMatchDialogOpen, setIsMatchDialogOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTxIds, setSelectedTxIds] = useState<Set<string>>(new Set());

  // States for pre-filled creation
  const [selectedBankRowForCreate, setSelectedBankRowForCreate] = useState<BankRow | null>(null);
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [createCategory, setCreateCategory] = useState<TransactionCategory>('Sales');
  const [createDescription, setCreateDescription] = useState('');
  const [createReferenceId, setCreateReferenceId] = useState('');
  const [isCreatingTx, setIsCreatingTx] = useState(false);

  // States for sorting
  const [bankSortColumn, setBankSortColumn] = useState<'date' | 'description' | 'amount' | 'status'>('date');
  const [bankSortDirection, setBankSortDirection] = useState<'asc' | 'desc'>('asc');
  const [sysSortColumn, setSysSortColumn] = useState<'date' | 'referenceId' | 'category' | 'amount'>('date');
  const [sysSortDirection, setSysSortDirection] = useState<'asc' | 'desc'>('desc');

  const handleSortBank = (column: 'date' | 'description' | 'amount' | 'status') => {
    if (bankSortColumn === column) {
      setBankSortDirection(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setBankSortColumn(column);
      setBankSortDirection('asc');
    }
  };

  const handleSortSys = (column: 'date' | 'referenceId' | 'category' | 'amount') => {
    if (sysSortColumn === column) {
      setSysSortDirection(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setSysSortColumn(column);
      setSysSortDirection('asc');
    }
  };

  const selectedBankRowForMatch = selectedBankRowIndex !== null ? bankRows[selectedBankRowIndex] : null;

  const handlePrintFromDialog = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      toast({ variant: 'destructive', title: 'Error', description: 'Could not open print window. Please allow popups.' });
      return;
    }

    const reconciledRows = matchedBankRows.filter(row => row.status === 'reconciled');
    
    const formatDate = (d: Date) => {
      return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: '2-digit' });
    };

    const reconciledHtml = reconciledRows.length > 0 
      ? reconciledRows.map(row => `
          <tr>
            <td>${formatDate(row.date)}</td>
            <td>${row.description}</td>
            <td class="text-right ${row.amount >= 0 ? 'text-green' : 'text-red'}">
              ${row.amount >= 0 ? '+' : ''}${row.amount.toFixed(3)}
            </td>
          </tr>
        `).join('')
      : '<tr><td colspan="3" class="text-center">No reconciled transactions in this statement.</td></tr>';

    const outstandingHtml = unreconciledTxs.length > 0
      ? unreconciledTxs.map(tx => `
          <tr>
            <td>${formatDate(tx.date.toDate())}</td>
            <td>${tx.referenceId ? tx.referenceId.substring(0, 15) : 'N/A'}</td>
            <td>${tx.description || tx.category || 'N/A'}</td>
            <td class="text-right ${tx.type === 'credit' ? 'text-green' : 'text-red'}">
              ${tx.type === 'credit' ? '+' : '-'}${tx.amount.toFixed(3)}
            </td>
          </tr>
        `).join('')
      : '<tr><td colspan="4" class="text-center">No outstanding transactions.</td></tr>';

    printWindow.document.write(`
      <html>
        <head>
          <title>Bank Reconciliation Report - ${businessName}</title>
          <style>
            body {
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
              color: #1a1a1a;
              padding: 20px;
              line-height: 1.4;
            }
            .header {
              text-align: center;
              margin-bottom: 30px;
              border-bottom: 2px solid #eaeaea;
              padding-bottom: 15px;
            }
            .header h1 {
              margin: 0 0 5px 0;
              font-size: 24px;
              font-weight: 700;
            }
            .header h2 {
              margin: 0;
              font-size: 16px;
              font-weight: 500;
              color: #666;
            }
            .meta-info {
              margin-top: 5px;
              font-size: 12px;
              color: #888;
            }
            .summary-table, .detail-table {
              width: 100%;
              border-collapse: collapse;
              margin-bottom: 25px;
            }
            .summary-table th, .summary-table td, .detail-table th, .detail-table td {
              padding: 8px 12px;
              border: 1px solid #eaeaea;
              font-size: 14px;
            }
            .summary-table th, .detail-table th {
              background-color: #f7f7f7;
              font-weight: 600;
              text-align: left;
            }
            .section-title {
              font-size: 16px;
              font-weight: 600;
              margin: 25px 0 10px 0;
              border-bottom: 1px solid #eaeaea;
              padding-bottom: 5px;
            }
            .text-right {
              text-align: right;
            }
            .text-center {
              text-align: center;
            }
            .text-green {
              color: #16a34a;
            }
            .text-red {
              color: #dc2626;
            }
            .font-mono {
              font-family: Courier, monospace;
            }
            .total-row {
              font-weight: bold;
              background-color: #fafafa;
            }
            .discrepancy-row {
              font-weight: bold;
              background-color: ${Math.abs(discrepancy) < 0.005 ? '#f0fdf4' : '#fef2f2'};
              color: ${Math.abs(discrepancy) < 0.005 ? '#16a34a' : '#dc2626'};
            }
            @media print {
              body {
                padding: 0;
              }
            }
          </style>
        </head>
        <body>
          <div class="header">
            <h1>${businessName}</h1>
            <h2>Bank Reconciliation Report</h2>
            <div><strong>Statement Period:</strong> ${statementPeriod}</div>
            <div class="meta-info">Report generated on ${new Date().toLocaleString()}</div>
          </div>

          <div class="section-title">Reconciliation Summary</div>
          <table class="summary-table">
            <tbody>
              <tr>
                <td><strong>Beginning Balance</strong></td>
                <td class="text-right font-mono">${beginningBalance.toFixed(3)} TND</td>
              </tr>
              <tr>
                <td>Add: Reconciled Credits (Deposits)</td>
                <td class="text-right font-mono text-green">+${reconciledCredits.toFixed(3)} TND</td>
              </tr>
              <tr>
                <td>Less: Reconciled Debits (Withdrawals)</td>
                <td class="text-right font-mono text-red">-${reconciledDebits.toFixed(3)} TND</td>
              </tr>
              <tr class="total-row">
                <td>Calculated Ending Balance</td>
                <td class="text-right font-mono">${calculatedEnding.toFixed(3)} TND</td>
              </tr>
              <tr>
                <td>Target Statement Ending Balance</td>
                <td class="text-right font-mono">${targetEndingBalance.toFixed(3)} TND</td>
              </tr>
              <tr class="discrepancy-row">
                <td><strong>Difference (Discrepancy)</strong></td>
                <td class="text-right font-mono"><strong>${discrepancy.toFixed(3)} TND</strong></td>
              </tr>
            </tbody>
          </table>

          <div class="section-title">Reconciled Transactions (${reconciledRows.length})</div>
          <table class="detail-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Description</th>
                <th class="text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              ${reconciledHtml}
            </tbody>
          </table>

          <div class="section-title">Outstanding (Unreconciled) Transactions (${unreconciledTxs.length})</div>
          <table class="detail-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Reference</th>
                <th>Description/Category</th>
                <th class="text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              ${outstandingHtml}
            </tbody>
          </table>

          <script>
            window.onload = function() {
              window.print();
            }
          </script>
        </body>
      </html>
    `);

    printWindow.document.close();
  };
  
  const { toast } = useToast();
  const firestore = useFirestore();
  const { user } = useUser();

  const systemTransactionsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(
      collection(firestore, 'transactions'),
      where('paymentAccount', '==', 'Bank Account')
    );
  }, [firestore, user]);

  const { data: systemTransactions, isLoading: isLoadingTransactions } = useCollection<Transaction>(systemTransactionsQuery);

  const matchedBankRowsWithIndex = useMemo(() => {
    if (!bankRows.length || !systemTransactions) return [];
    const matched = findMatches(bankRows, systemTransactions, manualMatches);
    return matched.map((row, index) => ({
      ...row,
      originalIndex: index
    }));
  }, [bankRows, systemTransactions, manualMatches]);

  const matchedBankRows = matchedBankRowsWithIndex;

  const sortedMatchedBankRows = useMemo(() => {
    return [...matchedBankRowsWithIndex].sort((a, b) => {
      let aVal: any = a[bankSortColumn];
      let bVal: any = b[bankSortColumn];

      if (bankSortColumn === 'date') {
        aVal = a.date.getTime();
        bVal = b.date.getTime();
      } else if (bankSortColumn === 'amount') {
        aVal = a.amount;
        bVal = b.amount;
      }

      if (aVal === undefined || aVal === null) return 1;
      if (bVal === undefined || bVal === null) return -1;
      if (aVal < bVal) return bankSortDirection === 'asc' ? -1 : 1;
      if (aVal > bVal) return bankSortDirection === 'asc' ? 1 : -1;
      return 0;
    });
  }, [matchedBankRowsWithIndex, bankSortColumn, bankSortDirection]);

  const unreconciledTxs = useMemo(() => {
    return systemTransactions?.filter(tx => !tx.reconciled && tx.description !== "Opening 2026 Balance") || [];
  }, [systemTransactions]);

  const sortedUnreconciledTxs = useMemo(() => {
    return [...unreconciledTxs].sort((a, b) => {
      let aVal: any = a[sysSortColumn];
      let bVal: any = b[sysSortColumn];

      if (sysSortColumn === 'date') {
        aVal = a.date.toDate().getTime();
        bVal = b.date.toDate().getTime();
      } else if (sysSortColumn === 'referenceId') {
        aVal = a.referenceId || '';
        bVal = b.referenceId || '';
      }

      if (aVal === undefined || aVal === null) return 1;
      if (bVal === undefined || bVal === null) return -1;
      if (aVal < bVal) return sysSortDirection === 'asc' ? -1 : 1;
      if (aVal > bVal) return sysSortDirection === 'asc' ? 1 : -1;
      return 0;
    });
  }, [unreconciledTxs, sysSortColumn, sysSortDirection]);

  const { reconciledCredits, reconciledDebits } = useMemo(() => {
    let credits = 0;
    let debits = 0;
    matchedBankRows.forEach(row => {
      if (row.status === 'reconciled') {
        if (row.amount > 0) {
          credits += row.amount;
        } else {
          debits += Math.abs(row.amount);
        }
      }
    });
    return { reconciledCredits: credits, reconciledDebits: debits };
  }, [matchedBankRows]);

  const calculatedEnding = useMemo(() => {
    return beginningBalance + reconciledCredits - reconciledDebits;
  }, [beginningBalance, reconciledCredits, reconciledDebits]);

  const discrepancy = useMemo(() => {
    return calculatedEnding - targetEndingBalance;
  }, [calculatedEnding, targetEndingBalance]);

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) {
      setFile(event.target.files[0]);
    }
  };

  const handleFileUpload = () => {
    if (!file) return;
    setIsParsing(true);
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const parsedRows = results.data.map((row: any) => {
          const dateVal = row.Date || row['Book date'] || row['Date Date'] || row['Value Date'];
          const descVal = row.Description || row['Description Description'] || row['Details'];
          const amtVal = row.Amount || row['Amount Amount'] || row['Net Amount'];
          return {
            date: new Date(dateVal),
            description: descVal || '',
            amount: parseFloat(amtVal) || 0,
            original: row,
            status: 'unmatched',
          } as BankRow;
        });
        setBankRows(parsedRows);
        setIsParsing(false);
        toast({ title: 'Success', description: `Parsed ${parsedRows.length} rows from the bank statement.` });
      },
      error: () => {
        toast({ variant: 'destructive', title: 'Error', description: 'Failed to parse CSV file.' });
        setIsParsing(false);
      }
    });
  };

  // Calculations for manual match dialog
  const matchCandidates = useMemo(() => {
    if (!systemTransactions || selectedBankRowIndex === null) return [];
    const row = bankRows[selectedBankRowIndex];
    if (!row) return [];

    const isDebit = row.amount < 0;
    const targetType = isDebit ? 'debit' : 'credit';

    return systemTransactions.filter(tx => !tx.reconciled || (row.matchIds || []).includes(tx.id)).map(tx => {
      const matchesAmount = tx.amount === Math.abs(row.amount);
      const matchesType = tx.type === targetType;
      const isRecommended = matchesAmount && matchesType;
      
      return {
        ...tx,
        isRecommended
      };
    }).sort((a, b) => {
      if (a.isRecommended && !b.isRecommended) return -1;
      if (!a.isRecommended && b.isRecommended) return 1;
      return b.date.toDate().getTime() - a.date.toDate().getTime();
    });
  }, [systemTransactions, bankRows, selectedBankRowIndex]);

  const filteredCandidates = useMemo(() => {
    return matchCandidates.filter(tx => {
      const search = searchQuery.toLowerCase();
      const desc = (tx.description || '').toLowerCase();
      const ref = (tx.referenceId || '').toLowerCase();
      const cat = (tx.category || '').toLowerCase();
      const amt = tx.amount.toString();
      
      return desc.includes(search) || ref.includes(search) || cat.includes(search) || amt.includes(search);
    });
  }, [matchCandidates, searchQuery]);

  const selectedTotal = useMemo(() => {
    if (!systemTransactions) return 0;
    return Array.from(selectedTxIds).reduce((sum, id) => {
      const tx = systemTransactions.find(t => t.id === id);
      return sum + (tx ? tx.amount : 0);
    }, 0);
  }, [selectedTxIds, systemTransactions]);

  const difference = useMemo(() => {
    if (selectedBankRowIndex === null) return 0;
    const row = bankRows[selectedBankRowIndex];
    if (!row) return 0;
    return selectedTotal - Math.abs(row.amount);
  }, [selectedTotal, bankRows, selectedBankRowIndex]);

  // Pre-fill creation dialog values
  useEffect(() => {
    if (selectedBankRowForCreate) {
      setCreateDescription(selectedBankRowForCreate.description || '');
      setCreateReferenceId('');
      setCreateCategory(selectedBankRowForCreate.amount > 0 ? 'Sales' : 'Other Expense');
    }
  }, [selectedBankRowForCreate]);

  // Pre-fill manual match dialog selection
  useEffect(() => {
    if (selectedBankRowIndex !== null && selectedBankRowForMatch) {
      const rowKey = `${selectedBankRowIndex}`;
      const manualIds = manualMatches[rowKey];
      if (manualIds && manualIds.length > 0) {
        setSelectedTxIds(new Set(manualIds));
      } else if (selectedBankRowForMatch.matchIds && selectedBankRowForMatch.matchIds.length > 0) {
        setSelectedTxIds(new Set(selectedBankRowForMatch.matchIds));
      } else if (selectedBankRowForMatch.matchId) {
        setSelectedTxIds(new Set([selectedBankRowForMatch.matchId]));
      } else {
        setSelectedTxIds(new Set());
      }
      setSearchQuery('');
    }
  }, [selectedBankRowIndex, selectedBankRowForMatch, manualMatches]);

  const handleToggleTx = (txId: string) => {
    setSelectedTxIds(prev => {
      const next = new Set(prev);
      if (next.has(txId)) {
        next.delete(txId);
      } else {
        next.add(txId);
      }
      return next;
    });
  };

  const handleConfirmMatch = () => {
    if (selectedBankRowIndex === null) return;
    const rowKey = `${selectedBankRowIndex}`;
    setManualMatches(prev => ({
      ...prev,
      [rowKey]: Array.from(selectedTxIds)
    }));
    setIsMatchDialogOpen(false);
    toast({ title: 'Match Updated', description: 'The custom match has been applied. Review and click Reconcile to save.' });
  };

  const handleClearMatch = () => {
    if (selectedBankRowIndex === null) return;
    const rowKey = `${selectedBankRowIndex}`;
    setManualMatches(prev => {
      const next = { ...prev };
      delete next[rowKey];
      return next;
    });
    setIsMatchDialogOpen(false);
    toast({ title: 'Match Cleared', description: 'Reverted to automatic match.' });
  };

  const handleCreateAndMatch = async () => {
    if (!firestore || !selectedBankRowForCreate || !user) return;
    setIsCreatingTx(true);
    
    try {
      const transactionsRef = collection(firestore, 'transactions');
      const amount = Math.abs(selectedBankRowForCreate.amount);
      const type = selectedBankRowForCreate.amount > 0 ? 'credit' : 'debit';
      
      const newTxRef = doc(transactionsRef);
      const txData = {
        amount,
        type,
        category: createCategory,
        description: createDescription,
        referenceId: createReferenceId || `manual_${uuidv4().substring(0,8)}`,
        date: selectedBankRowForCreate.date,
        reconciled: true,
        paymentAccount: 'Bank Account' as const,
        paymentMethod: 'Transfer'
      };

      const batch = writeBatch(firestore);
      batch.set(newTxRef, txData);

      if (isDebitExpense(type, createCategory)) {
        const expRef = doc(collection(firestore, 'expenses'));
        batch.set(expRef, {
          ...buildExpenseFromTransaction({
            id: newTxRef.id,
            amount,
            description: createDescription,
            category: createCategory,
            paymentAccount: 'Bank Account',
            paymentMethod: 'Bank Transfer',
            date: selectedBankRowForCreate.date,
          }),
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit();

      // Find the index of this row in the bankRows state to create the match mapping
      const index = bankRows.findIndex(r => r.description === selectedBankRowForCreate.description && r.date === selectedBankRowForCreate.date && r.amount === selectedBankRowForCreate.amount);
      if (index !== -1) {
        const rowKey = `${index}`;
        setManualMatches(prev => ({
          ...prev,
          [rowKey]: [newTxRef.id]
        }));
        setBankRows(rows => rows.map((r, idx) => idx === index ? { ...r, status: 'reconciled', matchId: newTxRef.id, matchIds: [newTxRef.id] } : r));
      }

      setIsCreateDialogOpen(false);
      toast({ title: 'Success', description: 'Transaction created and reconciled.' });
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e.message });
    } finally {
      setIsCreatingTx(false);
    }
  };

  const handleReconcile = async (bankRow: BankRow, index: number) => {
    if (!firestore) return;

    const rowKey = `${index}`;
    const txIds = manualMatches[rowKey] || (bankRow.matchIds && bankRow.matchIds.length > 0 ? bankRow.matchIds : (bankRow.matchId ? [bankRow.matchId] : []));
    
    if (txIds.length === 0) {
      toast({ variant: 'destructive', title: 'Error', description: 'No transaction linked to reconcile.' });
      return;
    }

    const batch = writeBatch(firestore);
    txIds.forEach(id => {
      batch.update(doc(firestore, 'transactions', id), { reconciled: true });
    });

    try {
        await batch.commit();
        setBankRows(rows => rows.map((r, idx) => idx === index ? { ...r, status: 'reconciled', matchId: txIds[0], matchIds: txIds } : r));
        toast({ title: 'Success', description: `Reconciled ${txIds.length} transaction(s).` });
    } catch (e: any) {
        toast({ variant: 'destructive', title: 'Error', description: e.message });
    }
  };

  const handleUnreconcile = async (bankRow: BankRow, index: number) => {
    if (!firestore) return;

    const rowKey = `${index}`;
    const txIds = manualMatches[rowKey] || (bankRow.matchIds && bankRow.matchIds.length > 0 ? bankRow.matchIds : (bankRow.matchId ? [bankRow.matchId] : []));
    
    if (txIds.length === 0) {
      toast({ variant: 'destructive', title: 'Error', description: 'No transaction linked to unreconcile.' });
      return;
    }

    const batch = writeBatch(firestore);
    txIds.forEach(id => {
      batch.update(doc(firestore, 'transactions', id), { reconciled: false });
    });

    try {
        await batch.commit();
        setBankRows(rows => rows.map((r, idx) => idx === index ? { ...r, status: 'matched', matchId: txIds[0], matchIds: txIds } : r));
        toast({ title: 'Success', description: 'Reconciliation reverted.' });
    } catch (e: any) {
        toast({ variant: 'destructive', title: 'Error', description: e.message });
    }
  };
  
  const getStatusBadge = (status: BankRow['status']) => {
      switch(status) {
          case 'matched': return <Badge variant="default" className="bg-blue-500">Matched</Badge>;
          case 'reconciled': return <Badge variant="default" className="bg-green-500">Reconciled</Badge>;
          case 'unmatched': return <Badge variant="secondary">Unmatched</Badge>;
      }
  }

  return (
    <div className="flex flex-col gap-4 h-[calc(100vh-5rem)]">
      <PageHeader title="Bank Reconciliation">
        <div className="flex gap-2">
          {bankRows.length > 0 && (
            <Button variant="outline" onClick={() => setIsPrintReportOpen(true)}>
              <Printer className="mr-2 h-4 w-4" /> Print Report
            </Button>
          )}
          <Input type="file" accept=".csv" onChange={handleFileChange} className="max-w-xs" />
          <Button onClick={handleFileUpload} disabled={!file || isParsing}>
            {isParsing ? <Loader2 className="animate-spin" /> : <FileUp className="mr-2" />}
            Upload Statement
          </Button>
        </div>
      </PageHeader>
      
      {!bankRows.length && (
          <div className="flex flex-1 items-center justify-center">
                <Alert className='max-w-lg'>
                    <TriangleAlert className="h-4 w-4" />
                    <AlertTitle>Upload a Bank Statement</AlertTitle>
                    <AlertDescription>
                        To begin reconciliation, please upload a CSV file from your bank. The file should contain columns named 'Date' (or 'Book date'), 'Description', and 'Amount'.
                    </AlertDescription>
                </Alert>
          </div>
      )}

      {bankRows.length > 0 && (
      <div className="flex flex-col gap-4 flex-1 overflow-hidden">
        {/* Reconcile Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-4">
          <Card>
            <CardContent className="p-4 flex flex-col gap-1">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Beginning Balance</span>
              <div className="flex items-center gap-2 mt-1">
                <Input
                  type="number"
                  step="0.001"
                  value={beginningBalance}
                  onChange={(e) => setBeginningBalance(parseFloat(e.target.value) || 0)}
                  className="h-8 font-semibold text-lg"
                />
                <span className="text-sm font-semibold">TND</span>
              </div>
              <span className="text-[10px] text-muted-foreground">Statement starting balance</span>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4 flex flex-col gap-1">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Ending Balance</span>
              <div className="flex items-center gap-2 mt-1">
                <Input
                  type="number"
                  step="0.001"
                  value={targetEndingBalance}
                  onChange={(e) => setTargetEndingBalance(parseFloat(e.target.value) || 0)}
                  className="h-8 font-semibold text-lg"
                />
                <span className="text-sm font-semibold">TND</span>
              </div>
              <span className="text-[10px] text-muted-foreground">Target statement ending balance</span>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4 flex flex-col gap-1">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Reconciled Net Change</span>
              <span className="text-2xl font-bold mt-1">{(reconciledCredits - reconciledDebits).toFixed(3)} TND</span>
              <span className="text-[10px] text-muted-foreground">Credits: +{reconciledCredits.toFixed(3)} | Debits: -{reconciledDebits.toFixed(3)}</span>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4 flex flex-col gap-1">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Calculated Ending</span>
              <span className="text-2xl font-bold mt-1">{calculatedEnding.toFixed(3)} TND</span>
              <span className="text-[10px] text-muted-foreground">Beg Balance + Reconciled Net</span>
            </CardContent>
          </Card>

          <Card className={cn(
            "transition-colors",
            Math.abs(discrepancy) < 0.005 ? "bg-emerald-500/10 border-emerald-500/20" : "bg-destructive/10 border-destructive/20"
          )}>
            <CardContent className="p-4 flex flex-col gap-1">
              <span className={cn(
                "text-xs font-semibold uppercase tracking-wider",
                Math.abs(discrepancy) < 0.005 ? "text-emerald-500" : "text-destructive"
              )}>Difference</span>
              <span className={cn(
                "text-2xl font-bold mt-1",
                Math.abs(discrepancy) < 0.005 ? "text-emerald-600" : "text-destructive"
              )}>{discrepancy.toFixed(3)} TND</span>
              <span className="text-[10px] text-muted-foreground">
                {Math.abs(discrepancy) < 0.005 ? "Balanced" : "Out of balance"}
              </span>
            </CardContent>
          </Card>
        </div>

        <div className="grid md:grid-cols-2 gap-4 flex-1 overflow-hidden">
          <Card className='flex flex-col'>
            <CardHeader>
              <CardTitle>Bank Statement</CardTitle>
              <CardDescription>{bankRows.length} transactions uploaded.</CardDescription>
            </CardHeader>
            <CardContent className="flex-1 overflow-hidden">
              <ScrollArea className="h-[calc(100vh-23rem)] min-h-[350px]">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="cursor-pointer select-none" onClick={() => handleSortBank('date')}>
                        Date {bankSortColumn === 'date' && (bankSortDirection === 'asc' ? '▲' : '▼')}
                      </TableHead>
                      <TableHead className="cursor-pointer select-none" onClick={() => handleSortBank('description')}>
                        Description {bankSortColumn === 'description' && (bankSortDirection === 'asc' ? '▲' : '▼')}
                      </TableHead>
                      <TableHead className="cursor-pointer select-none" onClick={() => handleSortBank('amount')}>
                        Amount {bankSortColumn === 'amount' && (bankSortDirection === 'asc' ? '▲' : '▼')}
                      </TableHead>
                      <TableHead className="cursor-pointer select-none" onClick={() => handleSortBank('status')}>
                        Status {bankSortColumn === 'status' && (bankSortDirection === 'asc' ? '▲' : '▼')}
                      </TableHead>
                      <TableHead>Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sortedMatchedBankRows.map((row) => {
                      const idx = row.originalIndex;
                      return (
                        <TableRow key={idx} className={cn({'bg-green-500/10': row.status === 'reconciled'})}>
                          <TableCell>{row.date.toLocaleDateString()}</TableCell>
                          <TableCell className="max-w-[220px]">
                            <div className="truncate font-medium">{row.description}</div>
                            {row.status !== 'unmatched' && (
                              <div className="text-[10px] text-muted-foreground mt-0.5">
                                {(() => {
                                  const rowKey = `${idx}`;
                                  const txIds = manualMatches[rowKey] || (row.matchIds && row.matchIds.length > 0 ? row.matchIds : (row.matchId ? [row.matchId] : []));
                                  const matchedTxs = systemTransactions?.filter(tx => txIds.includes(tx.id)) || [];
                                  if (matchedTxs.length === 0) return null;
                                  return (
                                    <span className="text-blue-600 font-semibold flex items-center gap-1">
                                      <Link2 className="h-3 w-3" />
                                      {matchedTxs.map(tx => `${tx.description || tx.category || 'Tx'} (${tx.amount.toFixed(2)})`).join(' + ')}
                                    </span>
                                  );
                                })()}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="font-medium">{row.amount.toFixed(3)}</TableCell>
                          <TableCell>{getStatusBadge(row.status)}</TableCell>
                          <TableCell>
                            {row.status === 'matched' && (
                              <div className="flex gap-2">
                                <Button size="sm" onClick={() => handleReconcile(row, idx)}>
                                  <Check className="mr-2 h-4 w-4" /> Reconcile
                                </Button>
                                <Button size="sm" variant="outline" onClick={() => {
                                  setSelectedBankRowIndex(idx);
                                  setIsMatchDialogOpen(true);
                                }}>
                                  Match
                                </Button>
                                <Button size="sm" variant="outline" onClick={() => {
                                  const matchedTx = systemTransactions?.find(tx => tx.id === row.matchId);
                                  if (matchedTx) setEditingTransaction(matchedTx);
                                }}>
                                  Edit
                                </Button>
                              </div>
                            )}
                            {row.status === 'reconciled' && (
                              <div className="flex gap-2">
                                <Button size="sm" variant="ghost" className="text-destructive hover:bg-destructive/10" onClick={() => handleUnreconcile(row, idx)}>
                                  Unreconcile
                                </Button>
                                <Button size="sm" variant="outline" onClick={() => {
                                  setSelectedBankRowIndex(idx);
                                  setIsMatchDialogOpen(true);
                                }}>
                                  Match
                                </Button>
                                <Button size="sm" variant="outline" onClick={() => {
                                  const matchedTx = systemTransactions?.find(tx => tx.id === row.matchId);
                                  if (matchedTx) setEditingTransaction(matchedTx);
                                }}>
                                  Edit
                                </Button>
                              </div>
                            )}
                            {row.status === 'unmatched' && (
                              <div className="flex gap-2">
                                <Button size="sm" variant="outline" onClick={() => {
                                  setSelectedBankRowIndex(idx);
                                  setIsMatchDialogOpen(true);
                                }}>
                                  <Link2 className="mr-1 h-3.5 w-3.5" /> Match
                                </Button>
                                <Button size="sm" variant="outline" onClick={() => {
                                  setSelectedBankRowForCreate(row);
                                  setIsCreateDialogOpen(true);
                                }}>
                                  <Plus className="mr-1 h-3.5 w-3.5" /> Create
                                </Button>
                              </div>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </ScrollArea>
            </CardContent>
          </Card>
          <Card className='flex flex-col'>
            <CardHeader>
              <CardTitle>System Transactions</CardTitle>
              <CardDescription>Unreconciled transactions from your ledger.</CardDescription>
            </CardHeader>
            <CardContent className="flex-1 overflow-hidden">
              <ScrollArea className="h-[calc(100vh-23rem)] min-h-[350px]">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="cursor-pointer select-none" onClick={() => handleSortSys('date')}>
                        Date {sysSortColumn === 'date' && (sysSortDirection === 'asc' ? '▲' : '▼')}
                      </TableHead>
                      <TableHead className="cursor-pointer select-none" onClick={() => handleSortSys('referenceId')}>
                        Reference {sysSortColumn === 'referenceId' && (sysSortDirection === 'asc' ? '▲' : '▼')}
                      </TableHead>
                      <TableHead className="cursor-pointer select-none" onClick={() => handleSortSys('category')}>
                        Category {sysSortColumn === 'category' && (sysSortDirection === 'asc' ? '▲' : '▼')}
                      </TableHead>
                      <TableHead className="cursor-pointer select-none" onClick={() => handleSortSys('amount')}>
                        Amount {sysSortColumn === 'amount' && (sysSortDirection === 'asc' ? '▲' : '▼')}
                      </TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {isLoadingTransactions && <TableRow><TableCell colSpan={5}>Loading...</TableCell></TableRow>}
                    {!isLoadingTransactions && unreconciledTxs.length === 0 && (
                      <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground">All transactions reconciled!</TableCell></TableRow>
                    )}
                    {sortedUnreconciledTxs.map(tx => {
                      const isMatched = matchedBankRows.some(br => br.matchIds?.includes(tx.id) && br.status !== 'reconciled');
                      return (
                          <TableRow key={tx.id} className={cn({'bg-blue-500/10': isMatched})}>
                              <TableCell>{tx.date.toDate().toLocaleDateString()}</TableCell>
                              <TableCell className="text-xs font-mono">{tx.referenceId ? tx.referenceId.substring(0,8) : 'N/A'}</TableCell>
                              <TableCell><Badge variant="outline">{tx.category}</Badge></TableCell>
                              <TableCell className="font-medium">{tx.amount.toFixed(3)}</TableCell>
                              <TableCell className="text-right">
                                <Button size="sm" variant="outline" onClick={() => setEditingTransaction(tx)}>
                                  Edit
                                </Button>
                              </TableCell>
                          </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </ScrollArea>
            </CardContent>
          </Card>
        </div>
      </div>
      )}

      <Dialog open={isPrintReportOpen} onOpenChange={setIsPrintReportOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>Reconciliation Report Options</DialogTitle>
            <DialogDescription>
              Verify the details below before printing or exporting the report.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4 overflow-y-auto pr-2">
            <div className="grid grid-cols-4 items-center gap-4">
              <label htmlFor="businessName" className="text-right text-sm font-medium">
                Business Name
              </label>
              <Input
                id="businessName"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                className="col-span-3"
              />
            </div>
            <div className="grid grid-cols-4 items-center gap-4">
              <label htmlFor="statementPeriod" className="text-right text-sm font-medium">
                Statement Period
              </label>
              <Input
                id="statementPeriod"
                value={statementPeriod}
                onChange={(e) => setStatementPeriod(e.target.value)}
                className="col-span-3"
              />
            </div>

            <div className="border rounded-lg p-4 bg-muted/30 mt-2">
              <h4 className="font-semibold text-sm mb-3">Report Summary Preview</h4>
              <div className="grid grid-cols-2 gap-y-2 text-sm">
                <span className="text-muted-foreground">Beginning Balance:</span>
                <span className="font-mono text-right">{beginningBalance.toFixed(3)} TND</span>

                <span className="text-muted-foreground">Reconciled Credits:</span>
                <span className="font-mono text-right text-green-600">+{reconciledCredits.toFixed(3)} TND</span>

                <span className="text-muted-foreground">Reconciled Debits:</span>
                <span className="font-mono text-right text-red-600">-{reconciledDebits.toFixed(3)} TND</span>

                <span className="font-semibold">Calculated Ending Balance:</span>
                <span className="font-semibold font-mono text-right">{calculatedEnding.toFixed(3)} TND</span>

                <span className="text-muted-foreground">Target Statement Ending Balance:</span>
                <span className="font-mono text-right">{targetEndingBalance.toFixed(3)} TND</span>

                <span className="font-semibold">Difference:</span>
                <span className={cn(
                  "font-semibold font-mono text-right",
                  Math.abs(discrepancy) < 0.005 ? "text-green-600" : "text-red-600"
                )}>
                  {discrepancy.toFixed(3)} TND
                </span>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsPrintReportOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handlePrintFromDialog}>
              <Printer className="mr-2 h-4 w-4" /> Print
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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

      {/* Manual Matching Dialog */}
      <Dialog open={isMatchDialogOpen} onOpenChange={(open) => !open && setIsMatchDialogOpen(false)}>
        <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>Match Transaction Manually</DialogTitle>
            <DialogDescription>
              Select one or more outstanding system transactions that correspond to this bank statement row.
            </DialogDescription>
          </DialogHeader>
          
          {selectedBankRowForMatch && (
            <div className="flex flex-col gap-4 overflow-hidden flex-1 py-4">
              {/* Bank Statement Row Info */}
              <div className="bg-muted p-4 rounded-lg flex flex-col gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Bank Statement Entry</span>
                <div className="grid grid-cols-3 gap-4 text-sm mt-1">
                  <div>
                    <span className="text-muted-foreground block text-xs">Date</span>
                    <span className="font-semibold">{selectedBankRowForMatch.date.toLocaleDateString()}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-xs">Description</span>
                    <span className="font-semibold block truncate" title={selectedBankRowForMatch.description}>
                      {selectedBankRowForMatch.description}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-muted-foreground block text-xs">Amount</span>
                    <span className={cn("font-bold", selectedBankRowForMatch.amount > 0 ? "text-green-600" : "text-red-600")}>
                      {selectedBankRowForMatch.amount > 0 ? "+" : ""}{selectedBankRowForMatch.amount.toFixed(3)} TND
                    </span>
                  </div>
                </div>
              </div>

              {/* Search Bar */}
              <div className="relative">
                <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search by description, reference ID, category, or amount..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9"
                />
              </div>

              {/* Outstanding Transactions List */}
              <ScrollArea className="flex-1 border rounded-lg p-1">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-12"></TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Description</TableHead>
                      <TableHead>Reference</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredCandidates.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                          No matching system transactions found.
                        </TableCell>
                      </TableRow>
                    )}
                    {filteredCandidates.map((tx) => {
                      const isChecked = selectedTxIds.has(tx.id);
                      return (
                        <TableRow 
                          key={tx.id} 
                          className={cn(
                            "cursor-pointer hover:bg-muted/50",
                            isChecked && "bg-primary/5",
                            tx.isRecommended && !isChecked && "bg-emerald-500/5"
                          )}
                          onClick={() => handleToggleTx(tx.id)}
                        >
                          <TableCell onClick={(e) => e.stopPropagation()}>
                            <Checkbox
                              checked={isChecked}
                              onCheckedChange={() => handleToggleTx(tx.id)}
                            />
                          </TableCell>
                          <TableCell className="text-xs whitespace-nowrap">
                            {new Date(tx.date.toDate()).toLocaleDateString()}
                          </TableCell>
                          <TableCell className="max-w-[200px] truncate">
                            <div className="font-medium">{tx.description || "N/A"}</div>
                            {tx.isRecommended && (
                              <Badge className="bg-emerald-100 text-emerald-800 text-[9px] px-1.5 py-0 border-emerald-200 mt-0.5 ml-2 inline-block">
                                Recommended
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="font-mono text-xs max-w-[100px] truncate">
                            {tx.referenceId || "N/A"}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="text-xs">{tx.category}</Badge>
                          </TableCell>
                          <TableCell className="text-right font-semibold whitespace-nowrap">
                            {tx.amount.toFixed(2)} TND
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </ScrollArea>

              {/* Comparison Metrics */}
              <div className="grid grid-cols-3 gap-4 bg-muted/30 p-4 rounded-lg text-sm border">
                <div className="flex flex-col">
                  <span className="text-muted-foreground text-xs">Bank Amount</span>
                  <span className="font-bold text-base mt-0.5">
                    {Math.abs(selectedBankRowForMatch.amount).toFixed(3)} TND
                  </span>
                </div>
                <div className="flex flex-col">
                  <span className="text-muted-foreground text-xs">Selected Total</span>
                  <span className="font-bold text-base mt-0.5">
                    {selectedTotal.toFixed(3)} TND
                  </span>
                </div>
                <div className="flex flex-col text-right">
                  <span className="text-muted-foreground text-xs">Remaining Difference</span>
                  <span className={cn(
                    "font-bold text-base mt-0.5",
                    Math.abs(difference) < 0.005 ? "text-green-600" : "text-destructive"
                  )}>
                    {difference.toFixed(3)} TND
                  </span>
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2">
            {selectedBankRowIndex !== null && manualMatches[`${selectedBankRowIndex}`] && (
              <Button variant="ghost" className="text-destructive hover:bg-destructive/10 mr-auto" onClick={handleClearMatch}>
                Clear Custom Match
              </Button>
            )}
            <Button variant="outline" onClick={() => setIsMatchDialogOpen(false)}>
              Cancel
            </Button>
            <Button 
              disabled={selectedTxIds.size === 0 || Math.abs(difference) >= 0.005} 
              onClick={handleConfirmMatch}
            >
              Confirm Match
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Pre-filled Creation Dialog */}
      <Dialog open={isCreateDialogOpen} onOpenChange={(open) => !open && setIsCreateDialogOpen(false)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Create & Match Transaction</DialogTitle>
            <DialogDescription>
              Create a new ledger transaction pre-filled from the statement row and reconcile it immediately.
            </DialogDescription>
          </DialogHeader>

          {selectedBankRowForCreate && (
            <div className="space-y-4 py-4">
              <div className="grid grid-cols-2 gap-4 text-sm bg-muted/50 p-3 rounded-lg">
                <div>
                  <span className="text-muted-foreground text-xs block">Statement Date</span>
                  <span className="font-semibold">{selectedBankRowForCreate.date.toLocaleDateString()}</span>
                </div>
                <div>
                  <span className="text-muted-foreground text-xs block">Statement Amount</span>
                  <span className="font-semibold text-primary">
                    {Math.abs(selectedBankRowForCreate.amount).toFixed(3)} TND
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Category</label>
                <Select value={createCategory} onValueChange={(val) => setCreateCategory(val as TransactionCategory)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TransactionCategories.map(cat => (
                      <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Description</label>
                <Input
                  value={createDescription}
                  onChange={(e) => setCreateDescription(e.target.value)}
                  placeholder="Transaction description"
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Reference ID (e.g. Invoice #)</label>
                <Input
                  value={createReferenceId}
                  onChange={(e) => setCreateReferenceId(e.target.value)}
                  placeholder="e.g. 2026-00000002"
                />
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsCreateDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreateAndMatch} disabled={isCreatingTx || !createDescription}>
              {isCreatingTx ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Create & Reconcile
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
