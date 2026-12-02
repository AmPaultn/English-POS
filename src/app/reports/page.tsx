'use client';

import { useMemo, useState, Fragment } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
} from 'recharts';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { getNextInvoiceNumber } from '@/lib/invoice-helpers';
import { useToast } from '@/hooks/use-toast';
import { APP_CONFIG } from '@/lib/app-config';
import type { Sale, Product, Transaction, Invoice, InvoiceItem, Expense, Asset, Member, CashboxSession } from '@/lib/types';
import { REVENUE_CATEGORIES, OPERATING_EXPENSE_CATEGORIES, isOwnerCreditEntry } from '@/lib/expense-sync';
import { ZReportDialog } from '@/components/cashbox/z-report-dialog';
import PageHeader from '@/components/layout/page-header';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DateRange } from 'react-day-picker';
import {
  addDays,
  format,
  startOfMonth,
  endOfMonth,
  subMonths,
  startOfYear,
  endOfYear,
  startOfQuarter,
  endOfQuarter,
  startOfDay,
  endOfDay,
  differenceInDays,
} from 'date-fns';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import {
  Calendar as CalendarIcon,
  Download,
  ArrowDown,
  ArrowUp,
  DollarSign,
  Printer,
  Loader2,
  FilePlus,
  FileText,
  Check,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Search,
  Clock,
  CreditCard,
  TrendingUp,
  TrendingDown,
  Landmark,
  Receipt,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  PieChart as PieIcon,
  Layers,
  ArrowRightLeft,
} from 'lucide-react';
import { Calendar } from '@/components/ui/calendar';
import Papa from 'papaparse';

const PIE_CHART_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#ec4899', '#6366f1'];

/** Compute straight-line depreciation for an asset based on its schedule. */
const computeAssetDepreciation = (asset: Asset, asOfDate: Date = new Date()) => {
  const purchaseDate = new Date(asset.purchaseDate);
  const yearsElapsed = Math.max(0, (asOfDate.getTime() - purchaseDate.getTime()) / (365.25 * 24 * 60 * 60 * 1000));
  const depreciableAmount = asset.purchaseCost - asset.salvageValue;
  if (asset.usefulLifeYears <= 0 || depreciableAmount <= 0) return { accumulated: 0, bookValue: asset.purchaseCost, annualDepr: 0 };
  const annualDepr = depreciableAmount / asset.usefulLifeYears;
  const accumulated = Math.min(depreciableAmount, annualDepr * yearsElapsed);
  const bookValue = Math.max(0, asset.purchaseCost - accumulated - (asset.impairmentLoss ?? 0));
  return { accumulated, bookValue, annualDepr };
};

/** Safely formats a Firestore Timestamp or Date object. */
const formatTimestampSafe = (ts: any, formatStr = 'yyyy-MM-dd HH:mm') => {
  if (!ts) return '-';
  try {
    const d = ts.toDate ? ts.toDate() : (ts.seconds ? new Date(ts.seconds * 1000) : new Date(ts));
    if (isNaN(d.getTime())) return '-';
    return format(d, formatStr);
  } catch {
    return '-';
  }
};

const ReportsPage = () => {
  const firestore = useFirestore();
  const { user } = useUser();

  // Date Range state default: Current Month
  const [date, setDate] = useState<DateRange | undefined>({
    from: startOfMonth(new Date()),
    to: endOfMonth(new Date()),
  });

  const [activeCategory, setActiveCategory] = useState<'financials' | 'sales' | 'ledgers' | 'tax'>('financials');
  const [reprintSession, setReprintSession] = useState<CashboxSession | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const { toast } = useToast();

  // --- DATE PRESET HANDLERS ---
  const applyPreset = (preset: 'today' | 'thisMonth' | 'lastMonth' | 'thisQuarter' | 'ytd' | '2026' | '2025' | '2024') => {
    const now = new Date();
    switch (preset) {
      case 'today':
        setDate({ from: startOfDay(now), to: endOfDay(now) });
        break;
      case 'thisMonth':
        setDate({ from: startOfMonth(now), to: endOfMonth(now) });
        break;
      case 'lastMonth': {
        const prev = subMonths(now, 1);
        setDate({ from: startOfMonth(prev), to: endOfMonth(prev) });
        break;
      }
      case 'thisQuarter':
        setDate({ from: startOfQuarter(now), to: endOfQuarter(now) });
        break;
      case 'ytd':
        setDate({ from: startOfYear(now), to: endOfDay(now) });
        break;
      case '2026':
        setDate({ from: new Date(2026, 0, 1), to: new Date(2026, 11, 31, 23, 59, 59) });
        break;
      case '2025':
        setDate({ from: new Date(2025, 0, 1), to: new Date(2025, 11, 31, 23, 59, 59) });
        break;
      case '2024':
        setDate({ from: new Date(2024, 0, 1), to: new Date(2024, 11, 31, 23, 59, 59) });
        break;
    }
  };

  // --- DATA FETCHING ---
  const salesQuery = useMemoFirebase(() => (!firestore || !user ? null : query(collection(firestore, 'sales'))), [firestore, user]);
  const productsQuery = useMemoFirebase(() => (!firestore || !user ? null : query(collection(firestore, 'saleableItems'))), [firestore, user]);
  const transactionsQuery = useMemoFirebase(() => (!firestore || !user ? null : query(collection(firestore, 'transactions'))), [firestore, user]);
  const invoicesQuery = useMemoFirebase(() => (!firestore || !user ? null : query(collection(firestore, 'invoices'))), [firestore, user]);
  const expensesQuery = useMemoFirebase(() => (!firestore || !user ? null : query(collection(firestore, 'expenses'))), [firestore, user]);
  const assetsQuery = useMemoFirebase(() => (!firestore || !user ? null : query(collection(firestore, 'assets'))), [firestore, user]);
  const membersQuery = useMemoFirebase(() => (!firestore || !user ? null : query(collection(firestore, 'members'))), [firestore, user]);
  const cashboxSessionsQuery = useMemoFirebase(() => (!firestore || !user ? null : query(collection(firestore, 'cashboxSessions'))), [firestore, user]);

  const { data: allSales, isLoading: isLoadingSales } = useCollection<Sale>(salesQuery);
  const { data: products, isLoading: isLoadingProducts } = useCollection<Product>(productsQuery);
  const { data: allTransactions, isLoading: isLoadingTransactions } = useCollection<Transaction>(transactionsQuery);
  const { data: allInvoices, isLoading: isLoadingInvoices } = useCollection<Invoice & { saleId?: string }>(invoicesQuery);
  const { data: allExpenses, isLoading: isLoadingExpenses } = useCollection<Expense>(expensesQuery);
  const { data: allAssets, isLoading: isLoadingAssets } = useCollection<Asset>(assetsQuery);
  const { data: allMembers, isLoading: isLoadingMembers } = useCollection<Member>(membersQuery);
  const { data: allCashboxSessions, isLoading: isLoadingSessions } = useCollection<CashboxSession>(cashboxSessionsQuery);

  const isLoading = isLoadingSales || isLoadingProducts || isLoadingTransactions || isLoadingInvoices || isLoadingExpenses || isLoadingAssets || isLoadingMembers || isLoadingSessions;

  // Members mapping for fast lookup by ID
  const membersMap = useMemo(() => {
    const map = new Map<string, Member>();
    (allMembers ?? []).forEach(m => map.set(m.id, m));
    return map;
  }, [allMembers]);

  // Filter data by selected date range
  const dateFilteredData = useMemo(() => {
    if (!date?.from || !date?.to) return { sales: [], transactions: [], invoices: [], expenses: [], assets: [], sessions: [] };
    const from = date.from.getTime();
    const to = date.to.getTime();

    const sales = allSales?.filter((s) => {
      if (s.status === 'pending' || s.status === 'refunded') return false;
      const ts = s.timestamp;
      const t = ts?.toMillis?.() ?? (ts?.seconds ? ts.seconds * 1000 : new Date(ts).getTime());
      return t >= from && t <= to;
    }) ?? [];

    const transactions = allTransactions?.filter((t) => {
      const ts = t.date;
      const time = ts?.toMillis?.() ?? (ts?.seconds ? ts.seconds * 1000 : new Date(ts).getTime());
      return time >= from && time <= to;
    }) ?? [];

    const invoices = allInvoices?.filter((i) => {
      const ts = i.createdAt;
      const time = ts?.toMillis?.() ?? (ts?.seconds ? ts.seconds * 1000 : new Date(ts).getTime());
      return time >= from && time <= to;
    }) ?? [];

    const expenses = allExpenses?.filter((e) => {
      const ts = e.createdAt;
      const time = ts?.toMillis?.() ?? (ts?.seconds ? ts.seconds * 1000 : new Date(ts).getTime());
      return time >= from && time <= to;
    }) ?? [];

    const assets = allAssets?.filter((a) => {
      if (a.isArchived) return false;
      if (!a.purchaseDate) return false;
      const purchaseTime = new Date(a.purchaseDate).getTime();
      return purchaseTime <= to;
    }) ?? [];

    const sessions = allCashboxSessions?.filter((s) => {
      const ts = s.timestamp;
      const time = ts?.toMillis?.() ?? (ts?.seconds ? ts.seconds * 1000 : (s.date ? new Date(s.date).getTime() : 0));
      return time >= from && time <= to;
    }) ?? [];

    return { sales, transactions, invoices, expenses, assets, sessions };
  }, [date, allSales, allTransactions, allInvoices, allExpenses, allAssets, allCashboxSessions]);


  // --- EXECUTIVE KPI COMPUTATIONS ---
  const kpis = useMemo(() => {
    const revenueCategories = REVENUE_CATEGORIES;
    const expenseCategories = OPERATING_EXPENSE_CATEGORIES;

    // 1. Total Sales from Sales collection
    const grossSalesTTC = dateFilteredData.sales.reduce((sum, s) => sum + (s.amount ?? 0), 0);
    const estimatedNetSalesHT = grossSalesTTC / 1.19;

    // 2. Total Cash Revenue & Expenses from Transactions (sign-aware, excluding reimbursement settlement legs)
    const txRevenue = dateFilteredData.transactions
      .filter((t) => revenueCategories.includes(t.category ?? ''))
      .reduce((sum, t) => sum + (t.amount ?? 0) * (t.type === 'credit' ? 1 : -1), 0);

    const txExpenses = dateFilteredData.transactions
      .filter((t) => expenseCategories.includes(t.category ?? '') && !t.reimbursementExpenseId)
      .reduce((sum, t) => sum + (t.amount ?? 0) * (t.type === 'debit' ? 1 : -1), 0);

    // Direct Expenses recorded in expenses collection
    const directExpenses = dateFilteredData.expenses.reduce((sum, e) => sum + (e.amount ?? 0), 0);
    const totalExpenses = Math.max(txExpenses, directExpenses);

    const netProfit = (txRevenue || grossSalesTTC) - totalExpenses;
    const profitMargin = (txRevenue || grossSalesTTC) > 0 ? (netProfit / (txRevenue || grossSalesTTC)) * 100 : 0;

    // 3. Current Cash Position (All-time up to Date To)
    const asOfTime = date?.to?.getTime() ?? new Date().getTime();
    const historicalTxs = (allTransactions ?? []).filter((t) => {
      const ts = t.date;
      const time = ts?.toMillis?.() ?? (ts?.seconds ? ts.seconds * 1000 : new Date(ts).getTime());
      return time <= asOfTime;
    });

    const bankBalance = historicalTxs
      .filter((t) => t.paymentAccount === 'Bank Account')
      .reduce((sum, t) => sum + (t.amount ?? 0) * (t.type === 'credit' ? 1 : -1), 0);

    const cashBoxBalance = historicalTxs
      .filter((t) => t.paymentAccount === 'Cash Box')
      .reduce((sum, t) => sum + (t.amount ?? 0) * (t.type === 'credit' ? 1 : -1), 0);

    const totalLiquidCash = bankBalance + cashBoxBalance;

    // 4. Accounts Receivable (All pending invoices up to date)
    const pendingInvoices = (allInvoices ?? []).filter((inv) => {
      const createdTime = inv.createdAt?.toDate?.()?.getTime() ?? new Date(inv.createdAt).getTime();
      return createdTime <= asOfTime && inv.status !== 'paid';
    });
    const totalAR = pendingInvoices.reduce((sum, inv) => sum + (inv.total ?? 0), 0);

    return {
      grossSalesTTC,
      estimatedNetSalesHT,
      txRevenue: txRevenue || grossSalesTTC,
      totalExpenses,
      netProfit,
      profitMargin,
      bankBalance,
      cashBoxBalance,
      totalLiquidCash,
      totalAR,
      pendingInvoicesCount: pendingInvoices.length,
    };
  }, [date, dateFilteredData, allTransactions, allInvoices]);

  const handleDownload = (csvData: string, filename: string) => {
    const blob = new Blob([csvData], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrint = () => {
    window.print();
  };

  // --- GLOBAL INVOICE GENERATION ---
  const handleGenerateGlobalInvoice = async () => {
    if (!firestore || !user) return;
    setIsGenerating(true);
    try {
      const invoicedSaleIds = new Set(
        (allInvoices ?? []).flatMap((inv) => [
          ...(inv.saleIds ?? []),
          ...(inv.saleId ? [inv.saleId] : []),
        ])
      );
      const uninvoiced = dateFilteredData.sales.filter((s) => s.id && !invoicedSaleIds.has(s.id));
      if (uninvoiced.length === 0) {
        toast({ title: 'No uninvoiced sales', description: 'All sales in this date range already have invoices.' });
        return;
      }

      const totalTTC = uninvoiced.reduce((sum, s) => sum + (s.amount ?? 0), 0);
      const taxRate = APP_CONFIG.tax.defaultRate || 0.19;
      const totalHT = totalTTC / (1 + taxRate);
      const tax = totalTTC - totalHT;

      // Build product lookups for accurate product mapping
      const productById = new Map<string, Product>();
      const productByName = new Map<string, Product>();
      (products ?? []).forEach((p) => {
        if (p.id) productById.set(p.id, p);
        if (p.name) productByName.set(p.name.trim().toLowerCase(), p);
      });

      // Group sold items by product / item type across all sales
      interface AggregatedGroup {
        productId?: string;
        description: string;
        totalQuantity: number;
        totalRevenue: number;
      }
      const itemGroups = new Map<string, AggregatedGroup>();

      for (const sale of uninvoiced) {
        const saleAmount = sale.amount ?? 0;
        const cart = sale.cart ?? [];

        if (cart.length > 0) {
          // Calculate raw cart sum before any sale-level discount
          const rawCartSum = cart.reduce((sum, item) => sum + ((item.price ?? 0) * (item.quantity || 1)), 0);

          for (const item of cart) {
            const qty = item.quantity || 1;
            const itemPrice = item.price ?? 0;
            const lineRaw = itemPrice * qty;
            // Proportion of actual sale revenue received after discount
            const lineShare = rawCartSum > 0 ? (lineRaw / rawCartSum) * saleAmount : (saleAmount / cart.length);

            // Match with catalog product
            const matchedProduct =
              (item.productId ? productById.get(item.productId) : undefined) ||
              (item.name ? productByName.get(item.name.trim().toLowerCase()) : undefined);

            const productId = matchedProduct?.id || (item.productId && item.productId !== 'custom' ? item.productId : undefined);
            const description = matchedProduct?.name || item.name?.trim() || 'Article Vente';
            const groupKey = `${productId || 'custom'}:::${description.toLowerCase()}`;

            const existing = itemGroups.get(groupKey);
            if (existing) {
              existing.totalQuantity += qty;
              existing.totalRevenue += lineShare;
            } else {
              itemGroups.set(groupKey, {
                productId,
                description,
                totalQuantity: qty,
                totalRevenue: lineShare,
              });
            }
          }
        } else {
          // Fallback for sales without cart items (e.g. manual / legacy sales)
          const desc = sale.description?.trim() || 'Services Coworking / Ventes au comptoir';
          const matchedProduct =
            productByName.get(desc.toLowerCase()) ||
            (products ?? []).find((p) => desc.toLowerCase().includes(p.name.toLowerCase()));

          const productId = matchedProduct?.id;
          const description = matchedProduct?.name || desc;
          const groupKey = `${productId || 'custom'}:::${description.toLowerCase()}`;

          const existing = itemGroups.get(groupKey);
          if (existing) {
            existing.totalQuantity += 1;
            existing.totalRevenue += saleAmount;
          } else {
            itemGroups.set(groupKey, {
              productId,
              description,
              totalQuantity: 1,
              totalRevenue: saleAmount,
            });
          }
        }
      }

      // Convert groups into InvoiceItem array
      let invoiceItems: InvoiceItem[] = Array.from(itemGroups.values()).map((group) => {
        const qty = group.totalQuantity > 0 ? group.totalQuantity : 1;
        const unitPrice = Number((group.totalRevenue / qty).toFixed(3));
        return {
          productId: group.productId,
          description: group.description,
          quantity: qty,
          unitPrice,
        };
      });

      if (invoiceItems.length === 0) {
        invoiceItems = [
          {
            description: 'Ventes au comptoir et services (Global)',
            quantity: 1,
            unitPrice: totalTTC,
          },
        ];
      }

      // Ensure walk-in / clients divers member exists in Firestore
      const walkInRef = doc(firestore, 'members', 'walk-in');
      await setDoc(
        walkInRef,
        {
          name: 'Clients Divers (Ventes au Comptant)',
          email: APP_CONFIG.business.email || 'learn@lancercommunities.com',
          phone: APP_CONFIG.business.phone,
          address: APP_CONFIG.business.address,
          matriculeFiscale: '0000000/P/N/000',
          role: 'member',
          createdAt: serverTimestamp(),
        },
        { merge: true }
      );

      const nextNumber = await getNextInvoiceNumber();
      const periodEnd = date?.to ? new Date(date.to) : new Date();

      const globalInvoice: Invoice = {
        id: nextNumber,
        customerId: 'walk-in',
        items: invoiceItems,
        subtotal: totalHT,
        discount: 0,
        tax,
        total: totalTTC,
        taxRate,
        taxExempt: false,
        pricesIncludeTax: true,
        // Mark as settled / paid directly since all sales were already paid in cash/pos
        status: 'paid',
        paymentMethod: 'Cash',
        paymentAccount: 'Cash Box',
        paymentDate: periodEnd.toISOString(),
        paymentReference: 'Ventes au comptant (Global Facture)',
        dueDate: periodEnd,
        createdAt: periodEnd,
        saleIds: uninvoiced.map((s) => s.id!),
        isGlobalInvoice: true,
      };

      const docRef = doc(firestore, 'invoices', globalInvoice.id);
      await setDoc(docRef, globalInvoice);

      toast({
        title: 'Facture globale générée',
        description: `Facture acquittée #${globalInvoice.id} créée avec succès (${uninvoiced.length} ventes regroupées).`,
      });
    } catch (err: any) {
      console.error(err);
      toast({
        title: 'Error generating invoice',
        description: err.message || 'An unexpected error occurred.',
        variant: 'destructive',
      });
    } finally {
      setIsGenerating(false);
    }
  };

  // ==========================================
  // 1. FINANCIAL STATEMENTS TAB COMPONENTS
  // ==========================================

  // --- PROFIT & LOSS STATEMENT ---
  const ProfitAndLossTab = ({ transactions, assets, onDownload }: { transactions: Transaction[]; assets: Asset[]; onDownload: Function }) => {
    const revenueCategories = ['Sales', 'Membership Revenue', 'Day Pass & Walk-in Revenue', 'Product & Extra Sales', 'Invoiced Revenue'];
    const expenseCategories = ['Rent', 'Utilities', 'Salaries', 'Marketing', 'Office Supplies', 'Food & Snacks', 'Bank Fees', 'Repairs & Maintenance', 'Government Taxes', 'Social Charges (CNSS)', 'Other Expense'];

    const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({});
    const [allExpanded, setAllExpanded] = useState(false);
    const [includeDepreciation, setIncludeDepreciation] = useState(true);

    const toggleCategory = (category: string) => {
      setExpandedCategories((prev) => ({ ...prev, [category]: !prev[category] }));
    };

    const toggleAllCategories = () => {
      const nextState = !allExpanded;
      setAllExpanded(nextState);
      const updated: Record<string, boolean> = {};
      [...revenueCategories, ...expenseCategories].forEach((cat) => {
        updated[cat] = nextState;
      });
      setExpandedCategories(updated);
    };

    const categoryTotals = transactions.reduce<Record<string, number>>((acc, t) => {
      const cat = t.category;
      if (!cat || t.reimbursementExpenseId) return acc;
      if (revenueCategories.includes(cat)) {
        const signed = (t.amount ?? 0) * (t.type === 'credit' ? 1 : -1);
        acc[cat] = (acc[cat] ?? 0) + signed;
      } else if (expenseCategories.includes(cat)) {
        const signed = (t.amount ?? 0) * (t.type === 'debit' ? 1 : -1);
        acc[cat] = (acc[cat] ?? 0) + signed;
      }
      return acc;
    }, {});

    const revenues = revenueCategories
      .map((cat) => ({ category: cat, amount: categoryTotals[cat] ?? 0 }))
      .filter((r) => r.amount > 0);

    const expenses = expenseCategories
      .map((cat) => ({ category: cat, amount: categoryTotals[cat] ?? 0 }))
      .filter((e) => e.amount > 0);

    const totalRevenue = revenues.reduce((sum, r) => sum + r.amount, 0);

    // Calculate straight-line depreciation for date range period
    const annualAssetDepr = assets.reduce((sum, a) => sum + computeAssetDepreciation(a, date?.to ?? new Date()).annualDepr, 0);
    // Period portion (e.g. if 1 month = annual / 12)
    const daysInPeriod = Math.max(1, differenceInDays(date?.to ?? new Date(), date?.from ?? new Date()) + 1);
    const periodDepreciation = (annualAssetDepr / 365) * daysInPeriod;

    const baseExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
    const totalExpenses = baseExpenses + (includeDepreciation ? periodDepreciation : 0);
    const netProfit = totalRevenue - totalExpenses;
    const netMargin = totalRevenue > 0 ? (netProfit / totalRevenue) * 100 : 0;

    const handleExport = () => {
      const csvData = [
        { Section: 'REVENUE', Category: '', 'Amount (TND)': '' },
        ...revenues.map((r) => ({ Section: 'Revenue', Category: r.category, 'Amount (TND)': r.amount.toFixed(2) })),
        { Section: 'Total Revenue', Category: '', 'Amount (TND)': totalRevenue.toFixed(2) },
        { Section: '', Category: '', 'Amount (TND)': '' },
        { Section: 'OPERATING EXPENSES', Category: '', 'Amount (TND)': '' },
        ...expenses.map((e) => ({ Section: 'Expense', Category: e.category, 'Amount (TND)': e.amount.toFixed(2) })),
        ...(includeDepreciation ? [{ Section: 'Expense (Non-Cash)', Category: 'Asset Depreciation', 'Amount (TND)': periodDepreciation.toFixed(2) }] : []),
        { Section: 'Total Operating Expenses', Category: '', 'Amount (TND)': totalExpenses.toFixed(2) },
        { Section: '', Category: '', 'Amount (TND)': '' },
        { Section: 'NET PROFIT / LOSS', Category: '', 'Amount (TND)': netProfit.toFixed(2) },
        { Section: 'NET MARGIN (%)', Category: '', 'Amount (TND)': `${netMargin.toFixed(1)}%` },
      ];
      onDownload(Papa.unparse(csvData), 'profit-and-loss.csv');
    };

    return (
      <Card className="shadow-sm">
        <CardHeader className="flex flex-col md:flex-row md:items-center justify-between gap-4 space-y-0 pb-6 border-b">
          <div>
            <CardTitle className="text-xl">Profit & Loss Statement (Income Statement)</CardTitle>
            <CardDescription>
              {date?.from && date?.to ? `${format(date.from, 'MMMM dd, yyyy')} - ${format(date.to, 'MMMM dd, yyyy')}` : 'Full Period'}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={includeDepreciation ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => setIncludeDepreciation(!includeDepreciation)}
              className="text-xs h-8"
            >
              {includeDepreciation ? '✓ Depreciation Included' : '+ Include Depreciation'}
            </Button>
            <Button variant="outline" size="sm" onClick={toggleAllCategories} className="text-xs h-8">
              {allExpanded ? 'Collapse Details' : 'Expand Details'}
            </Button>
            <Button variant="outline" size="sm" onClick={handleExport} className="text-xs h-8">
              <Download className="mr-1.5 h-3.5 w-3.5" /> Export CSV
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-6 pt-6">
          {/* Revenue Section */}
          <div>
            <div className="flex justify-between items-center bg-emerald-50/70 p-3 rounded-lg border border-emerald-200/60 mb-2">
              <span className="font-bold text-emerald-900 flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-emerald-600" /> Total Revenue
              </span>
              <span className="font-bold text-lg text-emerald-700">{totalRevenue.toFixed(2)} TND</span>
            </div>
            <Table>
              <TableBody>
                {revenues.map((r) => {
                  const hasDetails = transactions.some((t) => t.category === r.category);
                  const isExpanded = !!expandedCategories[r.category];
                  return (
                    <Fragment key={r.category}>
                      <TableRow className="hover:bg-slate-50/80 cursor-pointer" onClick={() => hasDetails && toggleCategory(r.category)}>
                        <TableCell className="font-medium py-2.5">
                          <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                            {hasDetails && (
                              <button onClick={() => toggleCategory(r.category)} className="p-1 rounded hover:bg-slate-100">
                                {isExpanded ? <ChevronUp className="h-4 w-4 text-slate-500" /> : <ChevronDown className="h-4 w-4 text-slate-500" />}
                              </button>
                            )}
                            <span className="text-slate-800">{r.category}</span>
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-semibold py-2.5 pr-4 text-slate-800">{r.amount.toFixed(2)} TND</TableCell>
                      </TableRow>
                      {isExpanded && hasDetails && (
                        <TableRow className="bg-slate-50/40">
                          <TableCell colSpan={2} className="p-0 border-t-0">
                            <div className="px-6 py-3 border-t border-b border-slate-100 bg-slate-50/30">
                              <Table>
                                <TableHeader>
                                  <TableRow className="hover:bg-transparent text-xs text-slate-500">
                                    <TableHead className="h-7 font-semibold w-28">Date</TableHead>
                                    <TableHead className="h-7 font-semibold">Description</TableHead>
                                    <TableHead className="h-7 font-semibold w-36">Reference</TableHead>
                                    <TableHead className="h-7 font-semibold w-32">Account</TableHead>
                                    <TableHead className="h-7 font-semibold text-right w-28">Amount</TableHead>
                                  </TableRow>
                                </TableHeader>
                                <TableBody>
                                  {transactions
                                    .filter((t) => t.category === r.category)
                                    .map((t) => (
                                      <TableRow key={t.id} className="border-b border-slate-100/60 text-xs">
                                        <TableCell className="py-1.5 text-slate-600">{formatTimestampSafe(t.date, 'yyyy-MM-dd')}</TableCell>
                                        <TableCell className="py-1.5 font-medium text-slate-700">{t.description || '-'}</TableCell>
                                        <TableCell className="py-1.5 font-mono text-[10px] text-slate-500">{t.referenceId || '-'}</TableCell>
                                        <TableCell className="py-1.5 text-slate-600">{t.paymentAccount || '-'}</TableCell>
                                        <TableCell className="py-1.5 text-right font-semibold text-slate-800">{t.amount?.toFixed(2)} TND</TableCell>
                                      </TableRow>
                                    ))}
                                </TableBody>
                              </Table>
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {/* Expenses Section */}
          <div>
            <div className="flex justify-between items-center bg-rose-50/70 p-3 rounded-lg border border-rose-200/60 mb-2">
              <span className="font-bold text-rose-900 flex items-center gap-2">
                <TrendingDown className="h-4 w-4 text-rose-600" /> Total Operating Expenses
              </span>
              <span className="font-bold text-lg text-rose-700">{totalExpenses.toFixed(2)} TND</span>
            </div>
            <Table>
              <TableBody>
                {expenses.map((e) => {
                  const hasDetails = transactions.some((t) => t.category === e.category);
                  const isExpanded = !!expandedCategories[e.category];
                  return (
                    <Fragment key={e.category}>
                      <TableRow className="hover:bg-slate-50/80 cursor-pointer" onClick={() => hasDetails && toggleCategory(e.category)}>
                        <TableCell className="font-medium py-2.5">
                          <div className="flex items-center gap-2" onClick={(ev) => ev.stopPropagation()}>
                            {hasDetails && (
                              <button onClick={() => toggleCategory(e.category)} className="p-1 rounded hover:bg-slate-100">
                                {isExpanded ? <ChevronUp className="h-4 w-4 text-slate-500" /> : <ChevronDown className="h-4 w-4 text-slate-500" />}
                              </button>
                            )}
                            <span className="text-slate-800">{e.category}</span>
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-semibold py-2.5 pr-4 text-slate-800">{e.amount.toFixed(2)} TND</TableCell>
                      </TableRow>
                      {isExpanded && hasDetails && (
                        <TableRow className="bg-slate-50/40">
                          <TableCell colSpan={2} className="p-0 border-t-0">
                            <div className="px-6 py-3 border-t border-b border-slate-100 bg-slate-50/30">
                              <Table>
                                <TableHeader>
                                  <TableRow className="hover:bg-transparent text-xs text-slate-500">
                                    <TableHead className="h-7 font-semibold w-28">Date</TableHead>
                                    <TableHead className="h-7 font-semibold">Description</TableHead>
                                    <TableHead className="h-7 font-semibold w-36">Reference</TableHead>
                                    <TableHead className="h-7 font-semibold w-32">Account</TableHead>
                                    <TableHead className="h-7 font-semibold text-right w-28">Amount</TableHead>
                                  </TableRow>
                                </TableHeader>
                                <TableBody>
                                  {transactions
                                    .filter((t) => t.category === e.category)
                                    .map((t) => (
                                      <TableRow key={t.id} className="border-b border-slate-100/60 text-xs">
                                        <TableCell className="py-1.5 text-slate-600">{formatTimestampSafe(t.date, 'yyyy-MM-dd')}</TableCell>
                                        <TableCell className="py-1.5 font-medium text-slate-700">{t.description || '-'}</TableCell>
                                        <TableCell className="py-1.5 font-mono text-[10px] text-slate-500">{t.referenceId || '-'}</TableCell>
                                        <TableCell className="py-1.5 text-slate-600">{t.paymentAccount || '-'}</TableCell>
                                        <TableCell className="py-1.5 text-right font-semibold text-slate-800">{t.amount?.toFixed(2)} TND</TableCell>
                                      </TableRow>
                                    ))}
                                </TableBody>
                              </Table>
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  );
                })}
                {includeDepreciation && periodDepreciation > 0 && (
                  <TableRow className="bg-slate-50/50">
                    <TableCell className="py-2.5 font-medium text-slate-700 italic">
                      Asset Depreciation Expense (Non-Cash Amortization)
                    </TableCell>
                    <TableCell className="text-right font-semibold py-2.5 pr-4 text-slate-800">{periodDepreciation.toFixed(2)} TND</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>

          {/* Net Profit Summary Card */}
          <div className="border-t pt-4">
            <div className={cn(
              "flex flex-col sm:flex-row justify-between items-start sm:items-center p-4 rounded-xl border gap-2",
              netProfit >= 0 ? "bg-emerald-50 text-emerald-950 border-emerald-200" : "bg-rose-50 text-rose-950 border-rose-200"
            )}>
              <div>
                <span className="font-bold text-lg block">Net Operating Profit / (Loss)</span>
                <span className="text-xs text-muted-foreground">
                  Net Profit Margin: <strong className="text-foreground">{netMargin.toFixed(1)}%</strong>
                </span>
              </div>
              <span className={cn(
                "font-extrabold text-2xl px-4 py-1.5 rounded-lg border",
                netProfit >= 0 ? "text-emerald-700 bg-white border-emerald-300 shadow-sm" : "text-rose-700 bg-white border-rose-300 shadow-sm"
              )}>
                {netProfit.toFixed(2)} TND
              </span>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  };

  // --- BALANCE SHEET ---
  const BalanceSheetTab = ({
    allTransactions,
    allAssets,
    allInvoices,
    allExpenses,
    dateTo,
    onDownload,
  }: {
    allTransactions: Transaction[];
    allAssets: Asset[];
    allInvoices: Invoice[];
    allExpenses: Expense[];
    dateTo: Date;
    onDownload: Function;
  }) => {
    const asOfTime = dateTo.getTime();

    const historicalTxs = allTransactions.filter((t) => {
      const ts = t.date;
      const time = ts?.toMillis?.() ?? (ts?.seconds ? ts.seconds * 1000 : new Date(ts).getTime());
      return time <= asOfTime;
    });

    const bankBalance = historicalTxs
      .filter((t) => t.paymentAccount === 'Bank Account')
      .reduce((sum, t) => sum + (t.amount ?? 0) * (t.type === 'credit' ? 1 : -1), 0);

    const cashBoxBalance = historicalTxs
      .filter((t) => t.paymentAccount === 'Cash Box')
      .reduce((sum, t) => sum + (t.amount ?? 0) * (t.type === 'credit' ? 1 : -1), 0);

    const totalCash = bankBalance + cashBoxBalance;

    const arBalance = allInvoices
      .filter((inv) => {
        const createdTime = inv.createdAt?.toDate?.()?.getTime() ?? new Date(inv.createdAt).getTime();
        return createdTime <= asOfTime && inv.status !== 'paid';
      })
      .reduce((sum, inv) => sum + (inv.total ?? 0), 0);

    const historicalAssets = allAssets.filter((a) => {
      if (a.isArchived) return false;
      if (!a.purchaseDate) return false;
      const purchaseTime = new Date(a.purchaseDate).getTime();
      return purchaseTime <= asOfTime;
    });

    const fixedAssetsCost = historicalAssets.reduce((sum, a) => sum + a.purchaseCost, 0);
    const accumulatedDepreciation = historicalAssets.reduce((sum, a) => sum + computeAssetDepreciation(a, dateTo).accumulated, 0);
    const fixedAssetsBookValue = fixedAssetsCost - accumulatedDepreciation;

    const totalAssets = totalCash + arBalance + fixedAssetsBookValue;

    const tvaCollected = allInvoices
      .filter((inv) => (inv.createdAt?.toDate?.()?.getTime() ?? new Date(inv.createdAt).getTime()) <= asOfTime)
      .reduce((sum, inv) => sum + (inv.tax ?? 0), 0);

    const tvaDeductible = allExpenses
      .filter((exp) => (exp.createdAt?.toDate?.()?.getTime() ?? new Date(exp.createdAt).getTime()) <= asOfTime)
      .reduce((sum, exp) => sum + (exp.tvaAmount ?? 0), 0);

    const netTvaLiability = Math.max(0, tvaCollected - tvaDeductible);
    const totalLiabilities = netTvaLiability;

    const revenueCategories = REVENUE_CATEGORIES;
    const expenseCategories = OPERATING_EXPENSE_CATEGORIES;

    const ownerBalance = historicalTxs
      .filter((t) => t.paymentAccount === 'Owner')
      .reduce((sum, t) => {
        const amount = t.amount ?? 0;
        return sum + (isOwnerCreditEntry(t) ? amount : -amount);
      }, 0);

    const historicalRevenue = historicalTxs
      .filter((t) => revenueCategories.includes(t.category ?? ''))
      .reduce((sum, t) => sum + (t.amount ?? 0) * (t.type === 'credit' ? 1 : -1), 0);

    const historicalExpenses = historicalTxs
      .filter((t) => expenseCategories.includes(t.category ?? '') && !t.reimbursementExpenseId)
      .reduce((sum, t) => sum + (t.amount ?? 0) * (t.type === 'debit' ? 1 : -1), 0);

    const retainedEarnings = historicalRevenue - historicalExpenses;
    const equity = ownerBalance + retainedEarnings;
    const totalLiabilitiesAndEquity = totalLiabilities + equity;

    const handleExport = () => {
      const csvData = [
        { Section: 'ASSETS', Category: '', 'Amount (TND)': '' },
        { Section: 'Current Assets', Category: 'Cash in Bank', 'Amount (TND)': bankBalance.toFixed(2) },
        { Section: 'Current Assets', Category: 'Cash Box', 'Amount (TND)': cashBoxBalance.toFixed(2) },
        { Section: 'Current Assets', Category: 'Accounts Receivable', 'Amount (TND)': arBalance.toFixed(2) },
        { Section: 'Non-Current Assets', Category: 'Fixed Assets (Net Book Value)', 'Amount (TND)': fixedAssetsBookValue.toFixed(2) },
        { Section: 'Total Assets', Category: '', 'Amount (TND)': totalAssets.toFixed(2) },
        { Section: '', Category: '', 'Amount (TND)': '' },
        { Section: 'LIABILITIES & EQUITY', Category: '', 'Amount (TND)': '' },
        { Section: 'Liabilities', Category: 'TVA Payable', 'Amount (TND)': netTvaLiability.toFixed(2) },
        { Section: 'Total Liabilities', Category: '', 'Amount (TND)': totalLiabilities.toFixed(2) },
        { Section: 'Equity', Category: 'Owner Capital (Net Contrib.)', 'Amount (TND)': ownerBalance.toFixed(2) },
        { Section: 'Equity', Category: 'Retained Earnings', 'Amount (TND)': retainedEarnings.toFixed(2) },
        { Section: 'Total Equity', Category: '', 'Amount (TND)': equity.toFixed(2) },
        { Section: 'Total Liabilities & Equity', Category: '', 'Amount (TND)': totalLiabilitiesAndEquity.toFixed(2) },
      ];
      onDownload(Papa.unparse(csvData), 'balance-sheet.csv');
    };

    return (
      <Card className="shadow-sm">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-6 border-b">
          <div>
            <CardTitle className="text-xl">Balance Sheet (Financial Position)</CardTitle>
            <CardDescription>As of {format(dateTo, 'MMMM dd, yyyy')} (Double-Entry Standard)</CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={handleExport} className="text-xs h-8">
            <Download className="mr-1.5 h-3.5 w-3.5" /> Export CSV
          </Button>
        </CardHeader>
        <CardContent className="space-y-6 pt-6">
          <div className="grid md:grid-cols-2 gap-6">
            {/* Assets */}
            <div className="space-y-4">
              <div className="flex justify-between items-center pb-2 border-b-2 border-slate-800">
                <span className="font-bold text-lg text-slate-900">Assets</span>
                <span className="font-extrabold text-lg text-slate-900">{totalAssets.toFixed(2)} TND</span>
              </div>
              <div>
                <h4 className="font-semibold text-xs text-muted-foreground uppercase tracking-wider mb-2">Current Assets</h4>
                <Table>
                  <TableBody>
                    <TableRow>
                      <TableCell className="py-2">Cash in Bank</TableCell>
                      <TableCell className="text-right font-medium py-2">{bankBalance.toFixed(2)} TND</TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell className="py-2">Cash Box (Drawer)</TableCell>
                      <TableCell className="text-right font-medium py-2">{cashBoxBalance.toFixed(2)} TND</TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell className="py-2">Accounts Receivable</TableCell>
                      <TableCell className="text-right font-medium py-2">{arBalance.toFixed(2)} TND</TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
                <h4 className="font-semibold text-xs text-muted-foreground uppercase tracking-wider mt-4 mb-2">Non-Current Assets</h4>
                <Table>
                  <TableBody>
                    <TableRow>
                      <TableCell className="py-2">Fixed Assets (Gross Cost)</TableCell>
                      <TableCell className="text-right font-medium py-2">{fixedAssetsCost.toFixed(2)} TND</TableCell>
                    </TableRow>
                    <TableRow className="text-slate-500 text-xs">
                      <TableCell className="py-1 pl-4 italic">Less: Accumulated Depreciation</TableCell>
                      <TableCell className="text-right py-1">-{accumulatedDepreciation.toFixed(2)} TND</TableCell>
                    </TableRow>
                    <TableRow className="font-semibold bg-slate-50/50">
                      <TableCell className="py-2">Net Fixed Assets (Book Value)</TableCell>
                      <TableCell className="text-right py-2">{fixedAssetsBookValue.toFixed(2)} TND</TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
            </div>

            {/* Liabilities & Equity */}
            <div className="space-y-4">
              <div className="flex justify-between items-center pb-2 border-b-2 border-slate-800">
                <span className="font-bold text-lg text-slate-900">Liabilities & Equity</span>
                <span className="font-extrabold text-lg text-slate-900">{totalLiabilitiesAndEquity.toFixed(2)} TND</span>
              </div>
              <div>
                <h4 className="font-semibold text-xs text-muted-foreground uppercase tracking-wider mb-2">Liabilities</h4>
                <Table>
                  <TableBody>
                    <TableRow>
                      <TableCell className="py-2">TVA Payable to State</TableCell>
                      <TableCell className="text-right font-medium py-2">{netTvaLiability.toFixed(2)} TND</TableCell>
                    </TableRow>
                    <TableRow className="font-semibold bg-slate-50/50">
                      <TableCell className="py-2">Total Liabilities</TableCell>
                      <TableCell className="text-right py-2">{totalLiabilities.toFixed(2)} TND</TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
                <h4 className="font-semibold text-xs text-muted-foreground uppercase tracking-wider mt-4 mb-2">Equity</h4>
                <Table>
                  <TableBody>
                    <TableRow>
                      <TableCell className="py-2">Owner Capital (Net Contributions)</TableCell>
                      <TableCell className="text-right font-medium py-2">{ownerBalance.toFixed(2)} TND</TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell className="py-2">Retained Earnings (Cumulative)</TableCell>
                      <TableCell className="text-right font-medium py-2">{retainedEarnings.toFixed(2)} TND</TableCell>
                    </TableRow>
                    <TableRow className="font-semibold bg-slate-50/50">
                      <TableCell className="py-2">Total Equity</TableCell>
                      <TableCell className="text-right py-2">{equity.toFixed(2)} TND</TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
            </div>
          </div>

          {/* Equation Banner */}
          <div className="border-t pt-4">
            <div className={cn(
              'flex flex-col sm:flex-row justify-between items-center p-3.5 rounded-lg border text-sm gap-2',
              Math.abs(totalAssets - totalLiabilitiesAndEquity) < 0.05
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            )}>
              <span className="font-semibold flex items-center gap-1.5">
                {Math.abs(totalAssets - totalLiabilitiesAndEquity) < 0.05 ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-600" />
                    Double-Entry Equation Balanced
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-4 w-4 text-amber-600" />
                    Variance Detected: {Math.abs(totalAssets - totalLiabilitiesAndEquity).toFixed(2)} TND
                  </>
                )}
              </span>
              <span className="font-mono text-xs">
                Assets ({totalAssets.toFixed(2)}) {Math.abs(totalAssets - totalLiabilitiesAndEquity) < 0.05 ? '=' : '≠'} Liabilities + Equity ({totalLiabilitiesAndEquity.toFixed(2)})
              </span>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  };

  // --- CASH FLOW STATEMENT ---
  const CashFlowTab = ({ transactions, onDownload }: { transactions: Transaction[]; onDownload: Function }) => {
    // Only liquid cash accounts (Cash Box & Bank Account) represent actual cash flows
    const liquidTxs = transactions.filter(
      (t) => t.paymentAccount === 'Cash Box' || t.paymentAccount === 'Bank Account'
    );

    const operatingInflow = liquidTxs
      .filter((t) => REVENUE_CATEGORIES.includes(t.category))
      .reduce((sum, t) => sum + (t.amount ?? 0) * (t.type === 'credit' ? 1 : -1), 0);

    const operatingOutflow = liquidTxs
      .filter(
        (t) =>
          (OPERATING_EXPENSE_CATEGORIES.includes(t.category) || Boolean(t.reimbursementExpenseId)) &&
          t.type === 'debit'
      )
      .reduce((sum, t) => sum + (t.amount ?? 0), 0);

    const netOperating = operatingInflow - operatingOutflow;

    const netInvesting = -liquidTxs
      .filter((t) => t.category === 'Asset' && t.type === 'debit')
      .reduce((sum, t) => sum + (t.amount ?? 0), 0);

    const financingInflow = liquidTxs
      .filter((t) => t.category === 'Owner Contribution' && t.type === 'credit')
      .reduce((sum, t) => sum + (t.amount ?? 0), 0);

    const financingOutflow = liquidTxs
      .filter(
        (t) =>
          !t.reimbursementExpenseId &&
          t.type === 'debit' &&
          (t.category === 'Owner Draw' ||
            (t.category === 'Transfer' &&
              Boolean(t.referenceId?.startsWith('repay_') || t.referenceId?.startsWith('owner_draw_'))))
      )
      .reduce((sum, t) => sum + (t.amount ?? 0), 0);

    const netFinancing = financingInflow - financingOutflow;
    const netCashFlow = netOperating + netInvesting + netFinancing;

    const handleExport = () => {
      const csvData = [
        { Section: 'OPERATING ACTIVITIES', Category: '', 'Amount (TND)': '' },
        { Section: 'Operating Inflows', Category: 'Sales & Revenues Collected', 'Amount (TND)': operatingInflow.toFixed(2) },
        { Section: 'Operating Outflows', Category: 'Operating Expenses Paid', 'Amount (TND)': `-${operatingOutflow.toFixed(2)}` },
        { Section: 'Net Cash from Operating Activities', Category: '', 'Amount (TND)': netOperating.toFixed(2) },
        { Section: '', Category: '', 'Amount (TND)': '' },
        { Section: 'INVESTING ACTIVITIES', Category: '', 'Amount (TND)': '' },
        { Section: 'Capital Expenditure', Category: 'Asset Purchases', 'Amount (TND)': netInvesting.toFixed(2) },
        { Section: 'Net Cash from Investing Activities', Category: '', 'Amount (TND)': netInvesting.toFixed(2) },
        { Section: '', Category: '', 'Amount (TND)': '' },
        { Section: 'FINANCING ACTIVITIES', Category: '', 'Amount (TND)': '' },
        { Section: 'Financing Inflows', Category: 'Owner Capital Contributions', 'Amount (TND)': financingInflow.toFixed(2) },
        { Section: 'Financing Outflows', Category: 'Owner Drawings', 'Amount (TND)': `-${financingOutflow.toFixed(2)}` },
        { Section: 'Net Cash from Financing Activities', Category: '', 'Amount (TND)': netFinancing.toFixed(2) },
        { Section: '', Category: '', 'Amount (TND)': '' },
        { Section: 'NET CHANGE IN LIQUID CASH', Category: '', 'Amount (TND)': netCashFlow.toFixed(2) },
      ];
      onDownload(Papa.unparse(csvData), 'cash-flow.csv');
    };

    return (
      <Card className="shadow-sm">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-6 border-b">
          <div>
            <CardTitle className="text-xl">Statement of Cash Flows</CardTitle>
            <CardDescription>Direct Method (IAS 7 International Accounting Standard)</CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={handleExport} className="text-xs h-8">
            <Download className="mr-1.5 h-3.5 w-3.5" /> Export CSV
          </Button>
        </CardHeader>
        <CardContent className="space-y-6 pt-6">
          <div>
            <div className="flex justify-between items-center pb-2 border-b mb-2">
              <span className="font-bold text-slate-800">1. Operating Activities</span>
              <span className={cn('font-bold', netOperating >= 0 ? 'text-emerald-700' : 'text-rose-700')}>{netOperating.toFixed(2)} TND</span>
            </div>
            <Table>
              <TableBody>
                <TableRow>
                  <TableCell className="py-2">Cash Inflows from Customers & Sales</TableCell>
                  <TableCell className="text-right font-medium text-emerald-600 py-2">+{operatingInflow.toFixed(2)} TND</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="py-2">Cash Outflows for Operating Expenses & Suppliers</TableCell>
                  <TableCell className="text-right font-medium text-rose-600 py-2">-{operatingOutflow.toFixed(2)} TND</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>

          <div>
            <div className="flex justify-between items-center pb-2 border-b mb-2">
              <span className="font-bold text-slate-800">2. Investing Activities</span>
              <span className={cn('font-bold', netInvesting >= 0 ? 'text-emerald-700' : 'text-rose-700')}>{netInvesting.toFixed(2)} TND</span>
            </div>
            <Table>
              <TableBody>
                <TableRow>
                  <TableCell className="py-2">Capital Expenditure (Equipment & Asset Purchases)</TableCell>
                  <TableCell className="text-right font-medium text-rose-600 py-2">{netInvesting.toFixed(2)} TND</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>

          <div>
            <div className="flex justify-between items-center pb-2 border-b mb-2">
              <span className="font-bold text-slate-800">3. Financing Activities</span>
              <span className={cn('font-bold', netFinancing >= 0 ? 'text-emerald-700' : 'text-rose-700')}>{netFinancing.toFixed(2)} TND</span>
            </div>
            <Table>
              <TableBody>
                <TableRow>
                  <TableCell className="py-2">Owner Capital Injected</TableCell>
                  <TableCell className="text-right font-medium text-emerald-600 py-2">+{financingInflow.toFixed(2)} TND</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="py-2">Owner Drawings & Capital Repayments</TableCell>
                  <TableCell className="text-right font-medium text-rose-600 py-2">-{financingOutflow.toFixed(2)} TND</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>

          <div className="border-t pt-4">
            <div className={cn(
              'flex justify-between items-center p-4 rounded-xl border',
              netCashFlow >= 0 ? 'bg-emerald-50 border-emerald-200 text-emerald-950' : 'bg-rose-50 border-rose-200 text-rose-950'
            )}>
              <span className="font-bold text-lg">Net Increase / (Decrease) in Cash</span>
              <span className={cn(
                'font-extrabold text-2xl px-4 py-1.5 rounded-lg border shadow-sm',
                netCashFlow >= 0 ? 'bg-white text-emerald-700 border-emerald-300' : 'bg-white text-rose-700 border-rose-300'
              )}>
                {netCashFlow.toFixed(2)} TND
              </span>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  };

  // ==========================================
  // 2. SALES & RECEIVABLES TAB COMPONENTS
  // ==========================================

  // --- SALES REPORT WITH SEARCH & PAGINATION ---
  const SalesReportsTab = ({
    sales,
    invoices,
    onDownload,
  }: {
    sales: Sale[];
    invoices: (Invoice & { saleId?: string })[];
    onDownload: Function;
  }) => {
    const [searchTerm, setSearchTerm] = useState('');
    const [page, setPage] = useState(1);
    const pageSize = 25;

    const rows = useMemo(() => {
      return sales.map((sale) => {
        const linkedInvoice = invoices.find((inv) => inv.saleId === sale.id || inv.saleIds?.includes(sale.id ?? ''));
        const amountTTC = sale.amount ?? 0;
        const taxRate = linkedInvoice?.taxRate ?? 0.19;
        const amountHT = linkedInvoice ? amountTTC - (linkedInvoice.tax ?? 0) : amountTTC / (1 + taxRate);
        const tax = amountTTC - amountHT;
        return { sale, amountHT, tax, amountTTC, linkedInvoice };
      });
    }, [sales, invoices]);

    const filteredRows = useMemo(() => {
      if (!searchTerm) return rows;
      const lower = searchTerm.toLowerCase();
      return rows.filter((r) => {
        return (
          (r.sale.id || '').toLowerCase().includes(lower) ||
          (r.sale.memberName || '').toLowerCase().includes(lower) ||
          (r.linkedInvoice?.id || '').toLowerCase().includes(lower)
        );
      });
    }, [rows, searchTerm]);

    const totalPages = Math.ceil(filteredRows.length / pageSize) || 1;
    const paginatedRows = filteredRows.slice((page - 1) * pageSize, page * pageSize);

    const handleExport = () => {
      const csvData = rows.map((r) => {
        const invDate = r.linkedInvoice?.createdAt ? formatTimestampSafe(r.linkedInvoice.createdAt, 'yyyy-MM-dd') : '-';
        return {
          'Sale ID': r.sale.id || '',
          Date: formatTimestampSafe(r.sale.timestamp),
          Customer: r.sale.memberName || 'Walk-in',
          Invoiced: r.linkedInvoice ? 'Yes' : 'No',
          'Invoice #': r.linkedInvoice ? r.linkedInvoice.id : '-',
          'Invoice Date': invDate,
          'HT (TND)': r.amountHT.toFixed(2),
          'TVA (TND)': r.tax.toFixed(2),
          'TTC (TND)': r.amountTTC.toFixed(2),
        };
      });
      onDownload(Papa.unparse(csvData), 'sales-report.csv');
    };

    return (
      <Card className="shadow-sm">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 space-y-0 pb-4 border-b">
          <div>
            <CardTitle className="text-xl">Sales Activity Report</CardTitle>
            <CardDescription>{filteredRows.length} sales recorded in this period</CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search sale, customer, invoice..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPage(1);
                }}
                className="pl-8 h-8 w-60 text-xs"
              />
            </div>
            <Button variant="outline" size="sm" onClick={handleExport} className="text-xs h-8">
              <Download className="mr-1.5 h-3.5 w-3.5" /> Export CSV
            </Button>
          </div>
        </CardHeader>
        <CardContent className="pt-4">
          <Table>
            <TableHeader>
              <TableRow className="text-xs">
                <TableHead>Sale ID</TableHead>
                <TableHead>Date & Time</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Invoiced</TableHead>
                <TableHead>Invoice #</TableHead>
                <TableHead className="text-right">HT</TableHead>
                <TableHead className="text-right">TVA</TableHead>
                <TableHead className="text-right">TTC</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginatedRows.map((r) => (
                <TableRow key={r.sale.id} className="text-xs hover:bg-slate-50">
                  <TableCell className="font-mono text-slate-600">{r.sale.id}</TableCell>
                  <TableCell>{formatTimestampSafe(r.sale.timestamp)}</TableCell>
                  <TableCell className="font-medium text-slate-800">{r.sale.memberName || 'Walk-in'}</TableCell>
                  <TableCell>
                    <Badge
                      className={
                        r.linkedInvoice
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-slate-50 text-slate-500 border-slate-200'
                      }
                    >
                      {r.linkedInvoice ? 'Invoiced' : 'Pending'}
                    </Badge>
                  </TableCell>
                  <TableCell className="font-mono">{r.linkedInvoice ? r.linkedInvoice.id : '-'}</TableCell>
                  <TableCell className="text-right">{r.amountHT.toFixed(2)} TND</TableCell>
                  <TableCell className="text-right">{r.tax.toFixed(2)} TND</TableCell>
                  <TableCell className="text-right font-semibold text-slate-900">{r.amountTTC.toFixed(2)} TND</TableCell>
                </TableRow>
              ))}
              {paginatedRows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-6 text-muted-foreground">
                    No sales found for the selected criteria
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-4 border-t mt-4 text-xs text-muted-foreground">
              <span>
                Showing {(page - 1) * pageSize + 1} to {Math.min(page * pageSize, filteredRows.length)} of {filteredRows.length} entries
              </span>
              <div className="flex items-center gap-1">
                <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className="h-7 w-7 p-0">
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span className="px-2 font-medium text-slate-700">
                  {page} / {totalPages}
                </span>
                <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages} className="h-7 w-7 p-0">
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    );
  };

  // --- ACCOUNTS RECEIVABLE & AGING ANALYSIS ---
  const AccountsReceivableTab = ({
    invoices,
    membersMap,
    onDownload,
  }: {
    invoices: Invoice[];
    membersMap: Map<string, Member>;
    onDownload: Function;
  }) => {
    const [searchTerm, setSearchTerm] = useState('');
    const now = new Date();

    const pending = useMemo(() => {
      return (invoices ?? [])
        .filter((inv) => inv.status !== 'paid')
        .map((inv) => {
          const dueDate = inv.dueDate?.toDate?.() ?? (inv.dueDate ? new Date(inv.dueDate) : now);
          const daysOverdue = Math.max(0, differenceInDays(now, dueDate));
          let agingBucket: 'Current' | '1-30 Days' | '31-60 Days' | '61-90 Days' | '90+ Days' = 'Current';

          if (daysOverdue > 90) agingBucket = '90+ Days';
          else if (daysOverdue > 60) agingBucket = '61-90 Days';
          else if (daysOverdue > 30) agingBucket = '31-60 Days';
          else if (daysOverdue > 0) agingBucket = '1-30 Days';

          const member = membersMap.get(inv.customerId);
          const customerName = member?.name || inv.customerId || 'Walk-in';

          return {
            ...inv,
            dueDate,
            daysOverdue,
            agingBucket,
            customerName,
            memberEmail: member?.email,
            memberPhone: member?.phone,
          };
        });
    }, [invoices, membersMap, now]);

    // Aging Buckets Totals
    const agingSummary = useMemo(() => {
      const summary = {
        current: 0,
        days1_30: 0,
        days31_60: 0,
        days61_90: 0,
        days90Plus: 0,
        total: 0,
      };

      pending.forEach((inv) => {
        const amt = inv.total ?? 0;
        summary.total += amt;
        if (inv.agingBucket === 'Current') summary.current += amt;
        else if (inv.agingBucket === '1-30 Days') summary.days1_30 += amt;
        else if (inv.agingBucket === '31-60 Days') summary.days31_60 += amt;
        else if (inv.agingBucket === '61-90 Days') summary.days61_90 += amt;
        else if (inv.agingBucket === '90+ Days') summary.days90Plus += amt;
      });

      return summary;
    }, [pending]);

    const filteredPending = useMemo(() => {
      if (!searchTerm) return pending;
      const lower = searchTerm.toLowerCase();
      return pending.filter((inv) => inv.id.toLowerCase().includes(lower) || inv.customerName.toLowerCase().includes(lower));
    }, [pending, searchTerm]);

    const handleExport = () => {
      const csvData = pending.map((inv) => ({
        'Invoice #': inv.id || '',
        Customer: inv.customerName,
        'Due Date': format(inv.dueDate, 'yyyy-MM-dd'),
        'Days Overdue': inv.daysOverdue,
        'Aging Category': inv.agingBucket,
        'Amount TTC (TND)': inv.total?.toFixed(2) || '0.00',
        Status: inv.status || '',
      }));
      onDownload(Papa.unparse(csvData), 'accounts-receivable-aging.csv');
    };

    return (
      <div className="space-y-6">
        {/* Aging Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <Card className="bg-slate-50 border-slate-200">
            <CardContent className="p-3">
              <span className="text-[11px] font-bold text-muted-foreground uppercase">Current (Not Due)</span>
              <div className="text-base font-bold text-slate-800 mt-1">{agingSummary.current.toFixed(2)} TND</div>
            </CardContent>
          </Card>
          <Card className="bg-blue-50/50 border-blue-200">
            <CardContent className="p-3">
              <span className="text-[11px] font-bold text-blue-700 uppercase">1 – 30 Days</span>
              <div className="text-base font-bold text-blue-900 mt-1">{agingSummary.days1_30.toFixed(2)} TND</div>
            </CardContent>
          </Card>
          <Card className="bg-amber-50/50 border-amber-200">
            <CardContent className="p-3">
              <span className="text-[11px] font-bold text-amber-700 uppercase">31 – 60 Days</span>
              <div className="text-base font-bold text-amber-900 mt-1">{agingSummary.days31_60.toFixed(2)} TND</div>
            </CardContent>
          </Card>
          <Card className="bg-orange-50/50 border-orange-200">
            <CardContent className="p-3">
              <span className="text-[11px] font-bold text-orange-700 uppercase">61 – 90 Days</span>
              <div className="text-base font-bold text-orange-900 mt-1">{agingSummary.days61_90.toFixed(2)} TND</div>
            </CardContent>
          </Card>
          <Card className="bg-rose-50/70 border-rose-200">
            <CardContent className="p-3">
              <span className="text-[11px] font-bold text-rose-700 uppercase">90+ Days (Critical)</span>
              <div className="text-base font-bold text-rose-900 mt-1">{agingSummary.days90Plus.toFixed(2)} TND</div>
            </CardContent>
          </Card>
          <Card className="bg-slate-900 text-white border-slate-900">
            <CardContent className="p-3">
              <span className="text-[11px] font-bold text-slate-300 uppercase">Total Receivables</span>
              <div className="text-base font-extrabold text-white mt-1">{agingSummary.total.toFixed(2)} TND</div>
            </CardContent>
          </Card>
        </div>

        <Card className="shadow-sm">
          <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 space-y-0 pb-4 border-b">
            <div>
              <CardTitle className="text-xl">Outstanding Invoices & Aging</CardTitle>
              <CardDescription>{pending.length} unpaid invoices require collection</CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search invoice or customer..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-8 h-8 w-56 text-xs"
                />
              </div>
              <Button variant="outline" size="sm" onClick={handleExport} className="text-xs h-8">
                <Download className="mr-1.5 h-3.5 w-3.5" /> Export CSV
              </Button>
            </div>
          </CardHeader>
          <CardContent className="pt-4">
            <Table>
              <TableHeader>
                <TableRow className="text-xs">
                  <TableHead>Invoice #</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Due Date</TableHead>
                  <TableHead>Aging Bucket</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Outstanding Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredPending.map((inv) => (
                  <TableRow key={inv.id} className="text-xs hover:bg-slate-50">
                    <TableCell className="font-mono font-semibold">{inv.id}</TableCell>
                    <TableCell>
                      <div>
                        <span className="font-medium text-slate-800 block">{inv.customerName}</span>
                        {inv.memberPhone && <span className="text-[10px] text-muted-foreground">{inv.memberPhone}</span>}
                      </div>
                    </TableCell>
                    <TableCell>{format(inv.dueDate, 'yyyy-MM-dd')}</TableCell>
                    <TableCell>
                      <Badge
                        className={cn(
                          'text-[10px] font-semibold',
                          inv.agingBucket === 'Current' && 'bg-slate-100 text-slate-700 border-slate-200',
                          inv.agingBucket === '1-30 Days' && 'bg-blue-50 text-blue-700 border-blue-200',
                          inv.agingBucket === '31-60 Days' && 'bg-amber-50 text-amber-700 border-amber-200',
                          inv.agingBucket === '61-90 Days' && 'bg-orange-50 text-orange-700 border-orange-200',
                          inv.agingBucket === '90+ Days' && 'bg-rose-50 text-rose-700 border-rose-200 animate-pulse'
                        )}
                      >
                        {inv.agingBucket}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="capitalize text-[10px]">
                        {inv.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-bold text-slate-900">{inv.total?.toFixed(2)} TND</TableCell>
                  </TableRow>
                ))}
                {filteredPending.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-6 text-muted-foreground">
                      No outstanding accounts receivable found
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    );
  };

  // ==========================================
  // 3. LEDGERS & BANKING TAB COMPONENTS
  // ==========================================

  const LedgerReportTab = ({
    account,
    transactions,
    onDownload,
  }: {
    account: string;
    transactions: Transaction[];
    onDownload: Function;
  }) => {
    const [searchTerm, setSearchTerm] = useState('');
    const [page, setPage] = useState(1);
    const pageSize = 25;

    const filtered = useMemo(() => {
      return transactions.filter((t) => t.paymentAccount === account);
    }, [transactions, account]);

    const searched = useMemo(() => {
      if (!searchTerm) return filtered;
      const lower = searchTerm.toLowerCase();
      return filtered.filter(
        (t) => (t.description || '').toLowerCase().includes(lower) || (t.category || '').toLowerCase().includes(lower)
      );
    }, [filtered, searchTerm]);

    const totalPages = Math.ceil(searched.length / pageSize) || 1;
    const paginated = searched.slice((page - 1) * pageSize, page * pageSize);

    const totalCredits = filtered.filter((t) => t.type === 'credit').reduce((s, t) => s + (t.amount ?? 0), 0);
    const totalDebits = filtered.filter((t) => t.type === 'debit').reduce((s, t) => s + (t.amount ?? 0), 0);
    const netShift = totalCredits - totalDebits;

    const handleExport = () => {
      const csvData = filtered.map((t) => ({
        Date: format(t.date?.toDate?.() ?? new Date(), 'yyyy-MM-dd'),
        Category: t.category || '',
        Description: t.description || '',
        Type: t.type === 'credit' ? 'Inflow (+)' : 'Outflow (-)',
        'Amount (TND)': t.amount?.toFixed(2) || '0.00',
      }));
      onDownload(Papa.unparse(csvData), `${account.toLowerCase().replace(/\s+/g, '-')}-ledger.csv`);
    };

    return (
      <Card className="shadow-sm">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 space-y-0 pb-4 border-b">
          <div>
            <CardTitle className="text-xl">{account} Activity Ledger</CardTitle>
            <CardDescription>
              Inflows: +{totalCredits.toFixed(2)} TND | Outflows: -{totalDebits.toFixed(2)} TND | Net: {netShift >= 0 ? '+' : ''}{netShift.toFixed(2)} TND
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search transactions..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPage(1);
                }}
                className="pl-8 h-8 w-56 text-xs"
              />
            </div>
            <Button variant="outline" size="sm" onClick={handleExport} className="text-xs h-8">
              <Download className="mr-1.5 h-3.5 w-3.5" /> Export CSV
            </Button>
          </div>
        </CardHeader>
        <CardContent className="pt-4">
          <Table>
            <TableHeader>
              <TableRow className="text-xs">
                <TableHead>Date</TableHead>
                <TableHead>Description</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Type</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginated.map((t) => (
                <TableRow key={t.id} className="text-xs hover:bg-slate-50">
                  <TableCell>{format(t.date?.toDate?.() ?? new Date(), 'yyyy-MM-dd')}</TableCell>
                  <TableCell className="font-medium text-slate-800">{t.description || '-'}</TableCell>
                  <TableCell>{t.category}</TableCell>
                  <TableCell>
                    <Badge
                      className={
                        t.type === 'credit'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }
                    >
                      {t.type === 'credit' ? 'Inflow' : 'Outflow'}
                    </Badge>
                  </TableCell>
                  <TableCell className={cn('text-right font-semibold', t.type === 'credit' ? 'text-emerald-600' : 'text-rose-600')}>
                    {t.type === 'credit' ? '+' : '-'}{t.amount?.toFixed(2)} TND
                  </TableCell>
                </TableRow>
              ))}
              {paginated.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-6 text-muted-foreground">
                    No transactions recorded for {account} in this period
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>

          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-4 border-t mt-4 text-xs text-muted-foreground">
              <span>
                Showing {(page - 1) * pageSize + 1} to {Math.min(page * pageSize, searched.length)} of {searched.length} entries
              </span>
              <div className="flex items-center gap-1">
                <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className="h-7 w-7 p-0">
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span className="px-2 font-medium text-slate-700">
                  {page} / {totalPages}
                </span>
                <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages} className="h-7 w-7 p-0">
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    );
  };

  const GeneralLedgerTab = ({ transactions, onDownload }: { transactions: Transaction[]; onDownload: Function }) => {
    const [searchTerm, setSearchTerm] = useState('');
    const [page, setPage] = useState(1);
    const pageSize = 25;

    const filtered = useMemo(() => transactions.filter((t) => t.category !== 'Transfer'), [transactions]);

    const searched = useMemo(() => {
      if (!searchTerm) return filtered;
      const lower = searchTerm.toLowerCase();
      return filtered.filter(
        (t) =>
          (t.description || '').toLowerCase().includes(lower) ||
          (t.category || '').toLowerCase().includes(lower) ||
          (t.paymentAccount || '').toLowerCase().includes(lower)
      );
    }, [filtered, searchTerm]);

    const totalPages = Math.ceil(searched.length / pageSize) || 1;
    const paginated = searched.slice((page - 1) * pageSize, page * pageSize);

    const handleExport = () => {
      const csvData = filtered.map((t) => ({
        Date: format(t.date?.toDate?.() ?? new Date(), 'yyyy-MM-dd'),
        Account: t.paymentAccount || '',
        Description: t.description || '',
        Category: t.category || '',
        Type: t.type === 'credit' ? 'Income' : 'Expense',
        'Amount (TND)': t.amount?.toFixed(2) || '0.00',
      }));
      onDownload(Papa.unparse(csvData), 'general-ledger.csv');
    };

    return (
      <Card className="shadow-sm">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 space-y-0 pb-4 border-b">
          <div>
            <CardTitle className="text-xl">General Ledger</CardTitle>
            <CardDescription>Unified double-entry transaction record across all accounts (excluding transfers)</CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search ledger..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPage(1);
                }}
                className="pl-8 h-8 w-56 text-xs"
              />
            </div>
            <Button variant="outline" size="sm" onClick={handleExport} className="text-xs h-8">
              <Download className="mr-1.5 h-3.5 w-3.5" /> Export CSV
            </Button>
          </div>
        </CardHeader>
        <CardContent className="pt-4">
          <Table>
            <TableHeader>
              <TableRow className="text-xs">
                <TableHead>Date</TableHead>
                <TableHead>Account</TableHead>
                <TableHead>Description</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Type</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginated.map((t) => (
                <TableRow key={t.id} className="text-xs hover:bg-slate-50">
                  <TableCell>{format(t.date?.toDate?.() ?? new Date(), 'yyyy-MM-dd')}</TableCell>
                  <TableCell className="font-medium text-slate-700">{t.paymentAccount}</TableCell>
                  <TableCell className="text-slate-800">{t.description || '-'}</TableCell>
                  <TableCell>{t.category}</TableCell>
                  <TableCell>
                    <Badge
                      className={
                        t.type === 'credit'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }
                    >
                      {t.type === 'credit' ? 'Income' : 'Expense'}
                    </Badge>
                  </TableCell>
                  <TableCell className={cn('text-right font-semibold', t.type === 'credit' ? 'text-emerald-600' : 'text-rose-600')}>
                    {t.type === 'credit' ? '+' : '-'}{t.amount?.toFixed(2)} TND
                  </TableCell>
                </TableRow>
              ))}
              {paginated.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-6 text-muted-foreground">
                    No transactions found
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>

          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-4 border-t mt-4 text-xs text-muted-foreground">
              <span>
                Showing {(page - 1) * pageSize + 1} to {Math.min(page * pageSize, searched.length)} of {searched.length} entries
              </span>
              <div className="flex items-center gap-1">
                <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className="h-7 w-7 p-0">
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span className="px-2 font-medium text-slate-700">
                  {page} / {totalPages}
                </span>
                <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages} className="h-7 w-7 p-0">
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    );
  };

  // ==========================================
  // 4. TAX & ASSETS TAB COMPONENTS
  // ==========================================

  // --- FISCAL & TVA SUMMARY (Tunisian/Regional Tax Compliance) ---
  const TVASummaryTab = ({
    invoices,
    expenses,
    onDownload,
  }: {
    invoices: Invoice[];
    expenses: Expense[];
    onDownload: Function;
  }) => {
    const tvaCollected = invoices.reduce((sum, inv) => sum + (inv.tax ?? 0), 0);
    const tvaDeductible = expenses.reduce((sum, exp) => sum + (exp.tvaAmount ?? 0), 0);
    const netTva = Math.max(0, tvaCollected - tvaDeductible);
    const tvaCredit = Math.max(0, tvaDeductible - tvaCollected);

    // Retenue à la Source (Withholding Tax) & Timbre Fiscal
    const timbreFiscalCollected = invoices.reduce((sum, inv) => sum + (inv.timbreFiscal ?? 0), 0);
    const rsWithheldByClients = invoices.filter((i) => i.applyRS).reduce((sum, inv) => sum + (inv.rsAmount ?? 0), 0);
    const totalTaxDue = netTva + timbreFiscalCollected;

    const handleExport = () => {
      const csvData = [
        { Code: 'TVA-01', Description: 'TVA Collected (Invoiced Sales)', 'Amount (TND)': tvaCollected.toFixed(2) },
        { Code: 'TVA-02', Description: 'TVA Deductible (Purchases & Expenses)', 'Amount (TND)': tvaDeductible.toFixed(2) },
        { Code: 'TVA-03', Description: 'Net TVA Payable to Treasury', 'Amount (TND)': netTva.toFixed(2) },
        { Code: 'TVA-04', Description: 'TVA Tax Credit (Reportable)', 'Amount (TND)': tvaCredit.toFixed(2) },
        { Code: 'TAX-05', Description: 'Timbre Fiscal (1.000 TND Stamp Duty)', 'Amount (TND)': timbreFiscalCollected.toFixed(2) },
        { Code: 'TAX-06', Description: 'Retenue à la Source (RS Withheld by Clients)', 'Amount (TND)': rsWithheldByClients.toFixed(2) },
        { Code: 'TAX-07', Description: 'Total Net Fiscal Liability', 'Amount (TND)': totalTaxDue.toFixed(2) },
      ];
      onDownload(Papa.unparse(csvData), 'fiscal-tva-summary.csv');
    };

    return (
      <Card className="shadow-sm">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-6 border-b">
          <div>
            <CardTitle className="text-xl">Fiscal & TVA Summary (Tax Declaration)</CardTitle>
            <CardDescription>Monthly fiscal obligations for the selected period</CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={handleExport} className="text-xs h-8">
            <Download className="mr-1.5 h-3.5 w-3.5" /> Export Tax Package
          </Button>
        </CardHeader>
        <CardContent className="space-y-6 pt-6">
          <div className="grid md:grid-cols-3 gap-4">
            <Card className="bg-slate-50 border-slate-200">
              <CardContent className="p-4">
                <span className="text-xs font-bold text-muted-foreground uppercase">TVA Collected</span>
                <div className="text-xl font-bold text-slate-800 mt-1">{tvaCollected.toFixed(2)} TND</div>
                <span className="text-[11px] text-muted-foreground">{invoices.length} invoices issued</span>
              </CardContent>
            </Card>
            <Card className="bg-slate-50 border-slate-200">
              <CardContent className="p-4">
                <span className="text-xs font-bold text-muted-foreground uppercase">TVA Deductible</span>
                <div className="text-xl font-bold text-slate-800 mt-1">{tvaDeductible.toFixed(2)} TND</div>
                <span className="text-[11px] text-muted-foreground">{expenses.length} expense receipts</span>
              </CardContent>
            </Card>
            <Card className="bg-emerald-50/70 border-emerald-200">
              <CardContent className="p-4">
                <span className="text-xs font-bold text-emerald-800 uppercase">Net TVA Payable</span>
                <div className="text-xl font-extrabold text-emerald-700 mt-1">{netTva.toFixed(2)} TND</div>
                {tvaCredit > 0 && <span className="text-[11px] text-emerald-600">Tax Credit: {tvaCredit.toFixed(2)} TND</span>}
              </CardContent>
            </Card>
          </div>

          <div>
            <h4 className="font-semibold text-sm text-slate-800 mb-3">Fiscal Duties & Withholdings Breakdown</h4>
            <Table>
              <TableBody>
                <TableRow>
                  <TableCell className="py-2.5 font-medium">Net TVA Payable (TVA Collectée - Déductible)</TableCell>
                  <TableCell className="text-right font-semibold py-2.5">{netTva.toFixed(2)} TND</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="py-2.5 font-medium">Timbre Fiscal Collected (Fiscal Stamps)</TableCell>
                  <TableCell className="text-right font-semibold py-2.5">{timbreFiscalCollected.toFixed(2)} TND</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="py-2.5 font-medium">
                    Retenue à la Source (RS Withheld by Clients - Certificats de Retenue)
                  </TableCell>
                  <TableCell className="text-right font-semibold text-blue-600 py-2.5">{rsWithheldByClients.toFixed(2)} TND</TableCell>
                </TableRow>
                <TableRow className="bg-slate-50/80 font-bold border-t-2">
                  <TableCell className="py-3 text-base">Total Estimated Tax Due to Treasury</TableCell>
                  <TableCell className="text-right py-3 text-base text-slate-900">{totalTaxDue.toFixed(2)} TND</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    );
  };

  // --- EXPENSE SUMMARY ANALYTICS ---
  const ExpenseSummaryTab = ({ expenses, onDownload }: { expenses: Expense[]; onDownload: Function }) => {
    const byCategory = expenses.reduce<Record<string, number>>((acc, exp) => {
      const cat = exp.category ?? 'Other';
      acc[cat] = (acc[cat] ?? 0) + (exp.amount ?? 0);
      return acc;
    }, {});

    const data = Object.entries(byCategory)
      .map(([category, value]) => ({ name: category, value }))
      .sort((a, b) => b.value - a.value);

    const totalExpense = data.reduce((sum, d) => sum + d.value, 0);

    const handleExport = () => {
      const csvData = data.map((d) => ({
        Category: d.name,
        'Amount (TND)': d.value.toFixed(2),
        'Share (%)': totalExpense > 0 ? `${((d.value / totalExpense) * 100).toFixed(1)}%` : '0%',
      }));
      onDownload(Papa.unparse(csvData), 'expense-summary.csv');
    };

    return (
      <Card className="shadow-sm">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-6 border-b">
          <div>
            <CardTitle className="text-xl">Expense Analytics & Cost Breakdown</CardTitle>
            <CardDescription>Total Operating Outflow: {totalExpense.toFixed(2)} TND</CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={handleExport} className="text-xs h-8">
            <Download className="mr-1.5 h-3.5 w-3.5" /> Export CSV
          </Button>
        </CardHeader>
        <CardContent className="space-y-6 pt-6">
          <div className="grid md:grid-cols-2 gap-6 items-center">
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={data} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={95} innerRadius={45} paddingAngle={2}>
                    {data.map((_, i) => (
                      <Cell key={`cell-${i}`} fill={PIE_CHART_COLORS[i % PIE_CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value: any) => `${Number(value).toFixed(2)} TND`} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div>
              <Table>
                <TableHeader>
                  <TableRow className="text-xs">
                    <TableHead>Category</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead className="text-right">Share (%)</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.map((item, idx) => (
                    <TableRow key={item.name} className="text-xs">
                      <TableCell className="py-2 flex items-center gap-2">
                        <span className="h-3 w-3 rounded-full" style={{ backgroundColor: PIE_CHART_COLORS[idx % PIE_CHART_COLORS.length] }} />
                        <span className="font-medium text-slate-800">{item.name}</span>
                      </TableCell>
                      <TableCell className="text-right font-semibold py-2">{item.value.toFixed(2)} TND</TableCell>
                      <TableCell className="text-right text-muted-foreground py-2">
                        {totalExpense > 0 ? ((item.value / totalExpense) * 100).toFixed(1) : 0}%
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  };

  // --- FIXED ASSET DEPRECIATION SCHEDULE ---
  const DepreciationReportTab = ({
    assets,
    dateTo,
    onDownload,
  }: {
    assets: Asset[];
    dateTo: Date;
    onDownload: Function;
  }) => {
    const assetsWithDepr = assets.map((a) => {
      const { accumulated, bookValue, annualDepr } = computeAssetDepreciation(a, dateTo);
      return { asset: a, accumulated, bookValue, annualDepr };
    });

    const totalCost = assetsWithDepr.reduce((sum, ad) => sum + ad.asset.purchaseCost, 0);
    const totalAccum = assetsWithDepr.reduce((sum, ad) => sum + ad.accumulated, 0);
    const totalBookValue = assetsWithDepr.reduce((sum, ad) => sum + ad.bookValue, 0);

    const handleExport = () => {
      const csvData = assetsWithDepr.map((ad) => ({
        'Asset Tag': ad.asset.assetTag || '',
        Name: ad.asset.name || '',
        Category: ad.asset.category || '',
        'Purchase Date': ad.asset.purchaseDate || '',
        'Purchase Cost (TND)': ad.asset.purchaseCost.toFixed(2),
        'Salvage Value (TND)': ad.asset.salvageValue.toFixed(2),
        'Useful Life (Years)': ad.asset.usefulLifeYears,
        'Annual Depr. (TND)': ad.annualDepr.toFixed(2),
        'Accumulated Depreciation (TND)': ad.accumulated.toFixed(2),
        'Net Book Value (TND)': ad.bookValue.toFixed(2),
      }));
      onDownload(Papa.unparse(csvData), 'asset-depreciation-schedule.csv');
    };

    return (
      <Card className="shadow-sm">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-6 border-b">
          <div>
            <CardTitle className="text-xl">Fixed Asset Register & Depreciation Schedule</CardTitle>
            <CardDescription>Straight-line amortization as of {format(dateTo, 'MMMM dd, yyyy')}</CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={handleExport} className="text-xs h-8">
            <Download className="mr-1.5 h-3.5 w-3.5" /> Export Schedule
          </Button>
        </CardHeader>
        <CardContent className="space-y-6 pt-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card className="bg-slate-50 border-slate-200">
              <CardContent className="p-3.5">
                <span className="text-xs font-bold text-muted-foreground uppercase">Total Acquisition Cost</span>
                <div className="text-lg font-bold text-slate-800 mt-1">{totalCost.toFixed(2)} TND</div>
              </CardContent>
            </Card>
            <Card className="bg-amber-50/60 border-amber-200">
              <CardContent className="p-3.5">
                <span className="text-xs font-bold text-amber-800 uppercase">Accumulated Depreciation</span>
                <div className="text-lg font-bold text-amber-700 mt-1">-{totalAccum.toFixed(2)} TND</div>
              </CardContent>
            </Card>
            <Card className="bg-emerald-50/60 border-emerald-200">
              <CardContent className="p-3.5">
                <span className="text-xs font-bold text-emerald-800 uppercase">Net Book Value</span>
                <div className="text-lg font-bold text-emerald-700 mt-1">{totalBookValue.toFixed(2)} TND</div>
              </CardContent>
            </Card>
          </div>

          <Table>
            <TableHeader>
              <TableRow className="text-xs">
                <TableHead>Tag</TableHead>
                <TableHead>Asset Name</TableHead>
                <TableHead>Acquisition Date</TableHead>
                <TableHead>Useful Life</TableHead>
                <TableHead className="text-right">Original Cost</TableHead>
                <TableHead className="text-right">Accum. Depr.</TableHead>
                <TableHead className="text-right">Net Book Value</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {assetsWithDepr.map((ad) => (
                <TableRow key={ad.asset.id} className="text-xs hover:bg-slate-50">
                  <TableCell className="font-mono text-slate-600">{ad.asset.assetTag || '-'}</TableCell>
                  <TableCell className="font-medium text-slate-800">{ad.asset.name}</TableCell>
                  <TableCell>{ad.asset.purchaseDate || '-'}</TableCell>
                  <TableCell>{ad.asset.usefulLifeYears} Years</TableCell>
                  <TableCell className="text-right">{ad.asset.purchaseCost.toFixed(2)} TND</TableCell>
                  <TableCell className="text-right text-rose-600">-{ad.accumulated.toFixed(2)} TND</TableCell>
                  <TableCell className="text-right font-bold text-slate-900">{ad.bookValue.toFixed(2)} TND</TableCell>
                </TableRow>
              ))}
              {assetsWithDepr.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-6 text-muted-foreground">
                    No fixed assets registered in the system
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    );
  };

  // --- DAILY REGISTER CLOSEOUTS & Z-REPORTS ---
  const DailyCloseoutsTab = ({
    sessions,
    onDownload,
    onReprint,
  }: {
    sessions: CashboxSession[];
    onDownload: Function;
    onReprint: (session: CashboxSession) => void;
  }) => {
    const [searchTerm, setSearchTerm] = useState('');
    const [page, setPage] = useState(1);
    const pageSize = 25;

    const filtered = useMemo(() => {
      let res = [...sessions].sort((a, b) => {
        const timeA = a.timestamp?.toMillis?.() ?? (a.timestamp?.seconds ? a.timestamp.seconds * 1000 : (a.date ? new Date(a.date).getTime() : 0));
        const timeB = b.timestamp?.toMillis?.() ?? (b.timestamp?.seconds ? b.timestamp.seconds * 1000 : (b.date ? new Date(b.date).getTime() : 0));
        return timeB - timeA;
      });

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        res = res.filter(
          (s) =>
            s.title?.toLowerCase().includes(q) ||
            s.cashierName?.toLowerCase().includes(q) ||
            s.checkpointType?.toLowerCase().includes(q) ||
            s.varianceNote?.toLowerCase().includes(q)
        );
      }
      return res;
    }, [sessions, searchTerm]);

    const totalActualCounted = useMemo(() => sessions.reduce((sum, s) => sum + (s.actualCash || 0), 0), [sessions]);
    const totalVariance = useMemo(() => sessions.reduce((sum, s) => sum + (s.variance || 0), 0), [sessions]);
    const totalDeposited = useMemo(() => sessions.reduce((sum, s) => sum + (s.depositAmount || 0), 0), [sessions]);

    const totalPages = Math.ceil(filtered.length / pageSize) || 1;
    const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

    const handleExport = () => {
      const csvData = filtered.map((s) => ({
        ID: s.id,
        Date: s.date || '',
        Title: s.title || '',
        Checkpoint: s.checkpointType || '',
        Cashier: s.cashierName || '',
        'Opening Float (TND)': (s.openingFloat || 0).toFixed(2),
        'Expected Cash (TND)': (s.expectedCash || 0).toFixed(2),
        'Actual Counted (TND)': (s.actualCash || 0).toFixed(2),
        'Variance (TND)': (s.variance || 0).toFixed(2),
        'Variance Note': s.varianceNote || '',
        'Retained Float (TND)': (s.retainedFloat || 0).toFixed(2),
        'Bank Deposit (TND)': (s.depositAmount || 0).toFixed(2),
        'Cash Sales (TND)': (s.cashSalesTotal || 0).toFixed(2),
        'Cash Expenses (TND)': (s.cashExpensesTotal || 0).toFixed(2),
      }));
      onDownload(Papa.unparse(csvData), 'register-closeouts-history.csv');
    };

    return (
      <div className="space-y-4">
        {/* KPI Mini-cards */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <Card className="p-4 bg-slate-50 border">
            <span className="text-xs text-muted-foreground font-semibold uppercase">Total Checks Logged</span>
            <div className="text-2xl font-black text-slate-800 mt-1">{sessions.length}</div>
            <span className="text-[11px] text-muted-foreground">Morning, Mid-Day, Evening</span>
          </Card>
          <Card className="p-4 bg-slate-50 border">
            <span className="text-xs text-muted-foreground font-semibold uppercase">Net Drawer Variance</span>
            <div className={cn('text-2xl font-black mt-1', totalVariance >= 0 ? 'text-emerald-700' : 'text-rose-700')}>
              {totalVariance > 0 ? `+${totalVariance.toFixed(2)}` : totalVariance.toFixed(2)} TND
            </div>
            <span className="text-[11px] text-muted-foreground">Over / (Short) cumulative</span>
          </Card>
          <Card className="p-4 bg-slate-50 border">
            <span className="text-xs text-muted-foreground font-semibold uppercase">Safe / Bank Deposits</span>
            <div className="text-2xl font-black text-primary mt-1">{totalDeposited.toFixed(2)} TND</div>
            <span className="text-[11px] text-muted-foreground">Cash transferred from drawer</span>
          </Card>
          <Card className="p-4 bg-slate-50 border">
            <span className="text-xs text-muted-foreground font-semibold uppercase">Total Cash Counted</span>
            <div className="text-2xl font-black text-slate-900 mt-1">{totalActualCounted.toFixed(2)} TND</div>
            <span className="text-[11px] text-muted-foreground">Across all register sessions</span>
          </Card>
        </div>

        <Card className="shadow-sm">
          <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 space-y-0 pb-4 border-b">
            <div>
              <CardTitle className="text-xl">Daily Register Closeouts & Z-Reports</CardTitle>
              <CardDescription>Audit history for 7:30 AM Opening, 2:30 PM Handover, and 8:00 PM Closeout checks</CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search cashier, checkpoint, notes..."
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setPage(1);
                  }}
                  className="pl-8 h-8 w-64 text-xs"
                />
              </div>
              <Button variant="outline" size="sm" onClick={handleExport} className="text-xs h-8">
                <Download className="mr-1.5 h-3.5 w-3.5" /> Export CSV
              </Button>
            </div>
          </CardHeader>
          <CardContent className="pt-4">
            <Table>
              <TableHeader>
                <TableRow className="text-xs">
                  <TableHead>Date & Time</TableHead>
                  <TableHead>Checkpoint</TableHead>
                  <TableHead>Cashier</TableHead>
                  <TableHead className="text-right">Opening Float</TableHead>
                  <TableHead className="text-right">Expected</TableHead>
                  <TableHead className="text-right">Actual Counted</TableHead>
                  <TableHead className="text-right">Variance</TableHead>
                  <TableHead className="text-right">Retained / Deposit</TableHead>
                  <TableHead>Notes</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginated.map((s) => (
                  <TableRow key={s.id} className="text-xs hover:bg-slate-50">
                    <TableCell className="font-mono text-slate-700">
                      {formatTimestampSafe(s.timestamp)}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={cn(
                          'text-[10px] font-bold',
                          s.checkpointType === 'opening'
                            ? 'border-amber-300 bg-amber-50 text-amber-900'
                            : s.checkpointType === 'midday'
                            ? 'border-blue-300 bg-blue-50 text-blue-900'
                            : 'border-purple-300 bg-purple-50 text-purple-900'
                        )}
                      >
                        {s.title || s.checkpointType}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-medium text-slate-800">{s.cashierName}</TableCell>
                    <TableCell className="text-right font-mono">{(s.openingFloat || 0).toFixed(2)} TND</TableCell>
                    <TableCell className="text-right font-mono">{(s.expectedCash || 0).toFixed(2)} TND</TableCell>
                    <TableCell className="text-right font-mono font-bold text-slate-900">
                      {(s.actualCash || 0).toFixed(2)} TND
                    </TableCell>
                    <TableCell className="text-right font-mono font-bold">
                      {Math.abs(s.variance || 0) < 0.01 ? (
                        <span className="text-emerald-700">0.00 (Balanced)</span>
                      ) : (s.variance || 0) > 0 ? (
                        <span className="text-amber-700">+{s.variance.toFixed(2)} (Over)</span>
                      ) : (
                        <span className="text-rose-700">{s.variance.toFixed(2)} (Short)</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-mono text-[11px]">
                      <div>Float: {(s.retainedFloat || 0).toFixed(2)}</div>
                      <div className="font-semibold text-primary">Dep: {(s.depositAmount || 0).toFixed(2)}</div>
                    </TableCell>
                    <TableCell className="max-w-[150px] truncate text-slate-600 italic">
                      {s.varianceNote || '-'}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs gap-1 hover:bg-slate-200"
                        onClick={() => onReprint(s)}
                      >
                        <Printer className="h-3.5 w-3.5 text-slate-700" />
                        Reprint
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {paginated.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={10} className="text-center py-6 text-muted-foreground">
                      No register closeout records found for this period
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-4 border-t mt-4 text-xs text-muted-foreground">
                <span>
                  Showing {(page - 1) * pageSize + 1} to {Math.min(page * pageSize, filtered.length)} of {filtered.length} entries
                </span>
                <div className="flex items-center gap-1">
                  <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className="h-7 w-7 p-0">
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <span className="px-2 font-medium text-slate-700">
                    {page} / {totalPages}
                  </span>
                  <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages} className="h-7 w-7 p-0">
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    );
  };

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-[1600px] mx-auto">
      {/* PAGE HEADER & CONTROLS */}
      <PageHeader title="Financial & Operational Reports">
        <div className="flex flex-wrap items-center gap-2">
          {/* Quick Date Presets */}
          <div className="flex items-center gap-1 border rounded-lg p-0.5 bg-muted/40 shadow-sm">
            <Button variant="ghost" size="sm" className="h-8 px-2.5 text-xs font-medium" onClick={() => applyPreset('thisMonth')}>
              This Month
            </Button>
            <Button variant="ghost" size="sm" className="h-8 px-2.5 text-xs font-medium" onClick={() => applyPreset('lastMonth')}>
              Last Month
            </Button>
            <Button variant="ghost" size="sm" className="h-8 px-2.5 text-xs font-medium" onClick={() => applyPreset('thisQuarter')}>
              QTD
            </Button>
            <Button variant="ghost" size="sm" className="h-8 px-2.5 text-xs font-medium" onClick={() => applyPreset('ytd')}>
              YTD
            </Button>
            <Button variant="ghost" size="sm" className="h-8 px-2.5 text-xs font-medium" onClick={() => applyPreset('2026')}>
              2026
            </Button>
            <Button variant="ghost" size="sm" className="h-8 px-2.5 text-xs font-medium" onClick={() => applyPreset('2025')}>
              2025
            </Button>
          </div>

          {/* Date Range Picker */}
          <Popover>
            <PopoverTrigger asChild>
              <Button
                id="date"
                variant="outline"
                size="sm"
                className={cn('h-8 justify-start text-left font-normal bg-card shadow-sm border-slate-200 rounded-lg min-w-[220px]', !date && 'text-muted-foreground')}
              >
                <CalendarIcon className="mr-2 h-3.5 w-3.5 text-slate-400" />
                {date?.from ? (
                  date.to ? (
                    <>
                      {format(date.from, 'LLL dd, yyyy')} - {format(date.to, 'LLL dd, yyyy')}
                    </>
                  ) : (
                    format(date.from, 'LLL dd, yyyy')
                  )
                ) : (
                  <span>Pick a date range</span>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="end">
              <Calendar initialFocus mode="range" defaultMonth={date?.from} selected={date} onSelect={setDate} numberOfMonths={2} />
            </PopoverContent>
          </Popover>

          {/* Global Actions */}
          <Button variant="outline" size="sm" onClick={handlePrint} className="h-8 gap-1.5 shadow-sm text-xs">
            <Printer className="h-3.5 w-3.5" /> Print
          </Button>

          <Button
            size="sm"
            onClick={handleGenerateGlobalInvoice}
            disabled={isGenerating || !dateFilteredData.sales.length}
            className="h-8 gap-1.5 shadow-sm text-xs"
          >
            {isGenerating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FilePlus className="h-3.5 w-3.5" />}
            Global Invoice
          </Button>
        </div>
      </PageHeader>

      {/* EXECUTIVE KPI RIBBON */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        <Card className="bg-card border-slate-200/80 shadow-sm">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-muted-foreground uppercase">Gross Revenue (TTC)</span>
              <DollarSign className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-black text-slate-900 mt-1.5">{kpis.grossSalesTTC.toFixed(2)} TND</div>
            <div className="text-[11px] text-muted-foreground mt-0.5">HT: ~{kpis.estimatedNetSalesHT.toFixed(2)} TND</div>
          </CardContent>
        </Card>

        <Card className="bg-card border-slate-200/80 shadow-sm">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-muted-foreground uppercase">Total Expenses</span>
              <TrendingDown className="h-4 w-4 text-rose-500" />
            </div>
            <div className="text-2xl font-black text-slate-900 mt-1.5">{kpis.totalExpenses.toFixed(2)} TND</div>
            <div className="text-[11px] text-muted-foreground mt-0.5">Operating Outflows</div>
          </CardContent>
        </Card>

        <Card className="bg-card border-slate-200/80 shadow-sm">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-muted-foreground uppercase">Net Operating Profit</span>
              <TrendingUp className="h-4 w-4 text-blue-600" />
            </div>
            <div className={cn('text-2xl font-black mt-1.5', kpis.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700')}>
              {kpis.netProfit.toFixed(2)} TND
            </div>
            <div className="text-[11px] text-muted-foreground mt-0.5">
              Net Margin: <strong className="text-foreground">{kpis.profitMargin.toFixed(1)}%</strong>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border-slate-200/80 shadow-sm">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-muted-foreground uppercase">Liquid Cash Position</span>
              <Landmark className="h-4 w-4 text-indigo-600" />
            </div>
            <div className="text-2xl font-black text-slate-900 mt-1.5">{kpis.totalLiquidCash.toFixed(2)} TND</div>
            <div className="text-[11px] text-muted-foreground mt-0.5">
              Bank: {kpis.bankBalance.toFixed(0)} | Cash: {kpis.cashBoxBalance.toFixed(0)}
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border-slate-200/80 shadow-sm col-span-2 sm:col-span-1">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-muted-foreground uppercase">Accounts Receivable</span>
              <Receipt className="h-4 w-4 text-amber-600" />
            </div>
            <div className="text-2xl font-black text-amber-700 mt-1.5">{kpis.totalAR.toFixed(2)} TND</div>
            <div className="text-[11px] text-muted-foreground mt-0.5">{kpis.pendingInvoicesCount} unpaid invoices</div>
          </CardContent>
        </Card>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center p-12 text-muted-foreground gap-2">
          <Loader2 className="h-5 w-5 animate-spin" /> Loading report data...
        </div>
      ) : (
        /* 2-TIER NAVIGATION ARCHITECTURE */
        <div className="space-y-4">
          {/* Primary Suite Tabs */}
          <div className="border-b pb-2">
            <div className="flex flex-wrap gap-2">
              <Button
                variant={activeCategory === 'financials' ? 'default' : 'ghost'}
                size="sm"
                onClick={() => setActiveCategory('financials')}
                className="gap-2 h-9 text-xs font-bold rounded-lg"
              >
                <Layers className="h-4 w-4" /> Financial Statements
              </Button>
              <Button
                variant={activeCategory === 'sales' ? 'default' : 'ghost'}
                size="sm"
                onClick={() => setActiveCategory('sales')}
                className="gap-2 h-9 text-xs font-bold rounded-lg"
              >
                <CreditCard className="h-4 w-4" /> Sales & Receivables
              </Button>
              <Button
                variant={activeCategory === 'ledgers' ? 'default' : 'ghost'}
                size="sm"
                onClick={() => setActiveCategory('ledgers')}
                className="gap-2 h-9 text-xs font-bold rounded-lg"
              >
                <Landmark className="h-4 w-4" /> Ledgers & Cash
              </Button>
              <Button
                variant={activeCategory === 'tax' ? 'default' : 'ghost'}
                size="sm"
                onClick={() => setActiveCategory('tax')}
                className="gap-2 h-9 text-xs font-bold rounded-lg"
              >
                <ShieldCheck className="h-4 w-4" /> Tax & Assets
              </Button>
            </div>
          </div>

          {/* SUITE 1: FINANCIAL STATEMENTS */}
          {activeCategory === 'financials' && (
            <Tabs defaultValue="pnl" className="space-y-4">
              <TabsList className="bg-muted/50 p-1 border">
                <TabsTrigger value="pnl" className="text-xs font-semibold">
                  Profit & Loss (P&L)
                </TabsTrigger>
                <TabsTrigger value="balance" className="text-xs font-semibold">
                  Balance Sheet
                </TabsTrigger>
                <TabsTrigger value="cashflow" className="text-xs font-semibold">
                  Cash Flow Statement
                </TabsTrigger>
              </TabsList>
              <TabsContent value="pnl">
                <ProfitAndLossTab
                  transactions={dateFilteredData.transactions}
                  assets={dateFilteredData.assets}
                  onDownload={handleDownload}
                />
              </TabsContent>
              <TabsContent value="balance">
                <BalanceSheetTab
                  allTransactions={allTransactions || []}
                  allAssets={allAssets || []}
                  allInvoices={allInvoices || []}
                  allExpenses={allExpenses || []}
                  dateTo={date?.to ?? new Date()}
                  onDownload={handleDownload}
                />
              </TabsContent>
              <TabsContent value="cashflow">
                <CashFlowTab transactions={dateFilteredData.transactions} onDownload={handleDownload} />
              </TabsContent>
            </Tabs>
          )}

          {/* SUITE 2: SALES & RECEIVABLES */}
          {activeCategory === 'sales' && (
            <Tabs defaultValue="sales" className="space-y-4">
              <TabsList className="bg-muted/50 p-1 border">
                <TabsTrigger value="sales" className="text-xs font-semibold">
                  Sales Activity Report
                </TabsTrigger>
                <TabsTrigger value="ar" className="text-xs font-semibold">
                  Accounts Receivable & Aging
                </TabsTrigger>
              </TabsList>
              <TabsContent value="sales">
                <SalesReportsTab
                  sales={dateFilteredData.sales}
                  invoices={allInvoices || []}
                  onDownload={handleDownload}
                />
              </TabsContent>
              <TabsContent value="ar">
                <AccountsReceivableTab
                  invoices={allInvoices || []}
                  membersMap={membersMap}
                  onDownload={handleDownload}
                />
              </TabsContent>
            </Tabs>
          )}

          {/* SUITE 3: LEDGERS & BANKING */}
          {activeCategory === 'ledgers' && (
            <Tabs defaultValue="ledger" className="space-y-4">
              <TabsList className="bg-muted/50 p-1 border">
                <TabsTrigger value="ledger" className="text-xs font-semibold">
                  General Ledger
                </TabsTrigger>
                <TabsTrigger value="bank" className="text-xs font-semibold">
                  Bank Account Ledger
                </TabsTrigger>
                <TabsTrigger value="cash" className="text-xs font-semibold">
                  Cash Box Ledger
                </TabsTrigger>
                <TabsTrigger value="owner" className="text-xs font-semibold">
                  Owner Equity Ledger
                </TabsTrigger>
                <TabsTrigger value="closeouts" className="text-xs font-semibold">
                  Daily Register Closeouts
                </TabsTrigger>
              </TabsList>
              <TabsContent value="ledger">
                <GeneralLedgerTab transactions={dateFilteredData.transactions} onDownload={handleDownload} />
              </TabsContent>
              <TabsContent value="bank">
                <LedgerReportTab account="Bank Account" transactions={dateFilteredData.transactions} onDownload={handleDownload} />
              </TabsContent>
              <TabsContent value="cash">
                <LedgerReportTab account="Cash Box" transactions={dateFilteredData.transactions} onDownload={handleDownload} />
              </TabsContent>
              <TabsContent value="owner">
                <LedgerReportTab account="Owner" transactions={dateFilteredData.transactions} onDownload={handleDownload} />
              </TabsContent>
              <TabsContent value="closeouts">
                <DailyCloseoutsTab
                  sessions={dateFilteredData.sessions}
                  onDownload={handleDownload}
                  onReprint={(s) => setReprintSession(s)}
                />
              </TabsContent>
            </Tabs>
          )}

          {/* SUITE 4: TAX & ASSETS */}
          {activeCategory === 'tax' && (
            <Tabs defaultValue="tva" className="space-y-4">
              <TabsList className="bg-muted/50 p-1 border">
                <TabsTrigger value="tva" className="text-xs font-semibold">
                  Fiscal & TVA Summary
                </TabsTrigger>
                <TabsTrigger value="expenses" className="text-xs font-semibold">
                  Expense Breakdown
                </TabsTrigger>
                <TabsTrigger value="depr" className="text-xs font-semibold">
                  Asset Depreciation Schedule
                </TabsTrigger>
              </TabsList>
              <TabsContent value="tva">
                <TVASummaryTab
                  invoices={dateFilteredData.invoices}
                  expenses={dateFilteredData.expenses}
                  onDownload={handleDownload}
                />
              </TabsContent>
              <TabsContent value="expenses">
                <ExpenseSummaryTab expenses={dateFilteredData.expenses} onDownload={handleDownload} />
              </TabsContent>
              <TabsContent value="depr">
                <DepreciationReportTab
                  assets={dateFilteredData.assets}
                  dateTo={date?.to ?? new Date()}
                  onDownload={handleDownload}
                />
              </TabsContent>
            </Tabs>
          )}
        </div>
      )}

      {/* REPRINT Z-REPORT DIALOG */}
      <ZReportDialog
        open={!!reprintSession}
        onOpenChange={(open) => !open && setReprintSession(null)}
        session={reprintSession}
      />
    </div>
  );
};


export default ReportsPage;
