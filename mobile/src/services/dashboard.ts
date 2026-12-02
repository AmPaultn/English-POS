import { 
  collection, 
  getDocs, 
  query, 
  orderBy, 
  where,
  Firestore
} from 'firebase/firestore';
import { db } from './firebase';
import { startOfDay, startOfWeek, startOfMonth, isAfter } from 'date-fns';

export interface DashboardMetrics {
  totalIncome: number;
  totalExpenses: number;
  netMargin: number;
  cashBoxBalance: number;
  bankBalance: number;
  salesCount: number;
  expensesCount: number;
  pendingReimbursementsTotal: number;
  pendingReimbursementsCount: number;
}

export async function getDashboardMetrics(
  period: 'today' | 'week' | 'month' | 'all' = 'month',
  customDb?: Firestore
): Promise<DashboardMetrics> {
  const activeDb = customDb || db;
  const now = new Date();
  let thresholdDate: Date | null = null;

  if (period === 'today') {
    thresholdDate = startOfDay(now);
  } else if (period === 'week') {
    thresholdDate = startOfWeek(now, { weekStartsOn: 1 });
  } else if (period === 'month') {
    thresholdDate = startOfMonth(now);
  }

  // 1. Fetch all transactions (no artificial limit) & pending reimbursements in parallel
  const [txSnap, pendingExpSnap] = await Promise.all([
    getDocs(query(collection(activeDb, 'transactions'), orderBy('date', 'desc'))),
    getDocs(query(collection(activeDb, 'expenses'), where('reimbursementStatus', '==', 'pending'))).catch(() => null),
  ]);

  let totalIncome = 0;
  let totalExpenses = 0;
  let cashBoxBalance = 0;
  let bankBalance = 0;
  let salesCount = 0;
  let expensesCount = 0;
  let pendingReimbursementsTotal = 0;
  let pendingReimbursementsCount = 0;

  if (pendingExpSnap) {
    pendingExpSnap.docs.forEach(d => {
      pendingReimbursementsTotal += Number(d.data().amount) || 0;
      pendingReimbursementsCount++;
    });
  }

  const revenueCategories = [
    'Sales',
    'Membership Revenue',
    'Day Pass & Walk-in Revenue',
    'Product & Extra Sales',
    'Invoiced Revenue',
  ];
  const expenseCategories = [
    'Rent',
    'Utilities',
    'Salaries',
    'Marketing',
    'Office Supplies',
    'Food & Snacks',
    'Bank Fees',
    'Repairs & Maintenance',
    'Government Taxes',
    'Social Charges (CNSS)',
    'Other Expense',
  ];

  txSnap.docs.forEach(docSnap => {
    const data = docSnap.data();
    const amount = Number(data.amount) || 0;
    const type = data.type as 'credit' | 'debit';
    const account = data.paymentAccount;
    const category = data.category || '';
    
    // Parse date
    let txDate: Date | null = null;
    if (data.date) {
      if (typeof data.date === 'string') txDate = new Date(data.date);
      else if (data.date.toDate) txDate = data.date.toDate();
    }

    // Account Balances (All-time or up to limit)
    if (account === 'Cash Box') {
      if (type === 'credit') cashBoxBalance += amount;
      else if (type === 'debit') cashBoxBalance -= amount;
    } else if (account === 'Bank Account') {
      if (type === 'credit') bankBalance += amount;
      else if (type === 'debit') bankBalance -= amount;
    }

    // Filter for current period operating income & expenses (excluding internal transfers, equity & reimbursement legs)
    const isInPeriod = !thresholdDate || (txDate && isAfter(txDate, thresholdDate));
    if (isInPeriod && !data.reimbursementExpenseId) {
      if (revenueCategories.includes(category)) {
        if (type === 'credit') {
          totalIncome += amount;
          salesCount++;
        } else if (type === 'debit') {
          totalIncome -= amount;
        }
      } else if (expenseCategories.includes(category)) {
        if (type === 'debit') {
          totalExpenses += amount;
          expensesCount++;
        } else if (type === 'credit') {
          totalExpenses -= amount;
        }
      }
    }
  });

  return {
    totalIncome,
    totalExpenses,
    netMargin: totalIncome - totalExpenses,
    cashBoxBalance,
    bankBalance,
    salesCount,
    expensesCount,
    pendingReimbursementsTotal,
    pendingReimbursementsCount,
  };
}
