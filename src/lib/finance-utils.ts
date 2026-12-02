import { isDebitExpense, OPERATING_EXPENSE_CATEGORIES, REVENUE_CATEGORIES } from './expense-sync';
import type { Expense, Sale, Transaction } from './types';

/**
 * Safely converts Firestore Timestamps, serialized {seconds} objects, Date objects,
 * or ISO/date strings into a valid JavaScript Date.
 */
export function parseFirestoreDate(value: any): Date | null {
  if (!value) return null;
  try {
    if (value instanceof Date) {
      return Number.isNaN(value.getTime()) ? null : value;
    }
    if (typeof value.toDate === 'function') {
      const d = value.toDate();
      return Number.isNaN(d.getTime()) ? null : d;
    }
    if (typeof value.seconds === 'number') {
      const d = new Date(value.seconds * 1000);
      return Number.isNaN(d.getTime()) ? null : d;
    }
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  } catch {
    return null;
  }
}

export interface PeriodFinanceSummary {
  income: number;
  expenses: number;
  netProfit: number;
}

/**
 * Aggregates income, expenses, and net profit over a date window [from, to]
 * using the shared accounting category classification rules.
 */
export function computePeriodFinanceSummary(
  transactions: Transaction[],
  expenses: Expense[],
  sales: Sale[],
  from: Date,
  to: Date
): PeriodFinanceSummary {
  const fromMs = from.getTime();
  const toMs = to.getTime();

  const inRange = (rawDate: any) => {
    const d = parseFirestoreDate(rawDate);
    if (!d) return false;
    const ms = d.getTime();
    return ms >= fromMs && ms <= toMs;
  };

  let txIncome = 0;
  let txExpenses = 0;

  for (const tx of transactions) {
    if (!inRange(tx.date)) continue;
    const amount = Number(tx.amount) || 0;
    const cat = tx.category ?? '';
    if (REVENUE_CATEGORIES.includes(cat)) {
      txIncome += tx.type === 'credit' ? amount : -amount;
    } else if (
      (OPERATING_EXPENSE_CATEGORIES.includes(cat) ||
        isDebitExpense(tx.type, cat, tx.reimbursementExpenseId)) &&
      !tx.reimbursementExpenseId
    ) {
      txExpenses += tx.type === 'debit' ? amount : -amount;
    }
  }

  let directExpenses = 0;
  for (const exp of expenses) {
    if (!inRange(exp.date || exp.createdAt)) continue;
    directExpenses += Number(exp.amount) || 0;
  }

  let salesIncome = 0;
  for (const sale of sales) {
    if (sale.status === 'refunded' || sale.status === 'pending') continue;
    if (!inRange(sale.timestamp)) continue;
    salesIncome += Number(sale.amount) || 0;
  }

  const income = Math.max(0, txIncome > 0 ? txIncome : salesIncome);
  const totalExpenses = Math.max(0, txExpenses, directExpenses);

  return {
    income,
    expenses: totalExpenses,
    netProfit: income - totalExpenses,
  };
}
