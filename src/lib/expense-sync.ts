import { Firestore, collection, doc, getDocs, query, where, writeBatch, serverTimestamp } from 'firebase/firestore';
import { format } from 'date-fns';
import { Expense, Transaction, TransactionCategory, ExpensePaymentMethod } from './types';

export const REVENUE_CATEGORIES: readonly string[] = [
  'Sales',
  'Tuition Revenue',
  'Coaching Revenue',
  'Materials & Exam Fees',
  'Product & Extra Sales',
  'Invoiced Revenue',
  'Membership Revenue',
  'Day Pass & Walk-in Revenue',
];

export const OPERATING_EXPENSE_CATEGORIES: readonly string[] = [
  'Rent',
  'Utilities',
  'Salaries',
  'Teacher Salaries',
  'Teaching Materials',
  'Marketing',
  'Office Supplies',
  'Food & Snacks',
  'Bank Fees',
  'Repairs & Maintenance',
  'Government Taxes',
  'Social Charges (CNSS)',
  'Other Expense',
];

// Categories that should NEVER be mirrored as business expenses
const NON_EXPENSE_CATEGORIES = new Set<string>([
  'Transfer',
  ...REVENUE_CATEGORIES,
  'Owner Contribution',
  'Owner Draw'
]);

export function isDebitExpense(type: string, category: string, reimbursementExpenseId?: string): boolean {
  if (type !== 'debit') return false;
  if (reimbursementExpenseId) return false;
  if (NON_EXPENSE_CATEGORIES.has(category)) return false;
  return true;
}

/**
 * Determines whether a transaction on `paymentAccount === 'Owner'` increases (`true`)
 * or decreases (`false`) the balance owed by the business to the Owner/Staff.
 *
 * In double-entry accounting:
 * - Out-of-pocket expenses/assets paid by an Owner/Staff (`type: 'debit'`, expense/asset category, not a reimbursement settlement)
 *   are Dr Expense / Cr Due-to-Owner -> increases balance owed to Owner (+).
 * - Owner capital contributions and transfers from Owner into Bank/Cash -> increases balance owed to Owner (+).
 * - Owner draws, reimbursement settlements (`reimbursementExpenseId`), and transfers from Bank/Cash to Owner -> decreases balance owed (-).
 */
export function isOwnerCreditEntry(tx: Partial<Transaction>): boolean {
  const cat = tx.category || '';
  const desc = (tx.description || '').toLowerCase();

  if (tx.reimbursementExpenseId || (tx.referenceId && tx.referenceId.startsWith('reimb_'))) {
    return false;
  }
  if (cat === 'Owner Contribution') return true;
  if (cat === 'Owner Draw') return false;
  if (cat === 'Asset') return true;
  if (OPERATING_EXPENSE_CATEGORIES.includes(cat)) return true;
  if (cat === 'Transfer') {
    if (desc.includes('to bank') || desc.includes('to cash')) return true;
    if (desc.includes('drawing') || desc.includes('from cash') || desc.includes('from bank') || desc.includes('to owner') || desc.includes('reimbursement')) {
      return false;
    }
  }
  return tx.type === 'credit';
}

/**
 * Extracts a vendor and cleaned description from free-form text.
 * e.g., "Nour - Lunch" -> vendor: "Nour", description: "Lunch"
 * "Amazon: Office paper" -> vendor: "Amazon", description: "Office paper"
 * "Nour" -> vendor: "Nour", description: "Nour"
 */
export function parseVendorAndDescription(rawText: string, fallbackVendor: string = 'General Vendor'): { vendor: string; description: string } {
  const text = (rawText || '').trim();
  if (!text) {
    return { vendor: fallbackVendor, description: 'Expense' };
  }

  // Check common separators like ":", "-", "–"
  const colonSplit = text.split(/:\s*(.+)/);
  if (colonSplit.length > 1 && colonSplit[0].trim().length > 1) {
    return {
      vendor: colonSplit[0].trim().replace(/^Expense\s*[-:]?\s*/i, '') || fallbackVendor,
      description: colonSplit[1].trim() || colonSplit[0].trim()
    };
  }

  const dashSplit = text.split(/\s*[-–—]\s*(.+)/);
  if (dashSplit.length > 1 && dashSplit[0].trim().length > 1) {
    return {
      vendor: dashSplit[0].trim().replace(/^Expense\s*[-:]?\s*/i, '') || fallbackVendor,
      description: dashSplit[1].trim() || dashSplit[0].trim()
    };
  }

  return {
    vendor: text.replace(/^Expense\s*[-:]?\s*/i, '').trim() || fallbackVendor,
    description: text
  };
}

export function mapPaymentAccountToMethod(account?: string, explicitMethod?: string): ExpensePaymentMethod {
  if (explicitMethod) {
    if (explicitMethod.toLowerCase().includes('cash')) return 'Cash';
    if (explicitMethod.toLowerCase().includes('card')) return 'Card';
    if (explicitMethod.toLowerCase().includes('check')) return 'Check';
    if (explicitMethod.toLowerCase().includes('transfer')) return 'Bank Transfer';
  }
  if (account === 'Cash Box') return 'Cash';
  if (account === 'Bank Account') return 'Bank Transfer';
  return 'Other';
}

export function buildExpenseFromTransaction(params: {
  id: string;
  amount: number;
  description: string;
  category: TransactionCategory;
  paymentAccount: 'Cash Box' | 'Bank Account' | 'Owner';
  paymentMethod?: string;
  ownerId?: string;
  ownerName?: string;
  date: Date;
}) {
  const parsed = parseVendorAndDescription(params.description);
  const dateStr = format(params.date, 'yyyy-MM-dd');
  const paymentMethod = mapPaymentAccountToMethod(params.paymentAccount, params.paymentMethod);
  const isOwner = params.paymentAccount === 'Owner';
  const isStaff = isOwner && Boolean(params.ownerName?.startsWith('Staff:'));

  return {
    date: dateStr,
    amount: params.amount,
    tvaAmount: 0,
    vendor: parsed.vendor,
    category: params.category,
    description: params.description,
    paymentMethod,
    paymentAccount: params.paymentAccount,
    paidByType: isStaff ? ('staff' as const) : isOwner ? ('owner' as const) : ('company' as const),
    payerId: params.ownerId || '',
    payerName: isStaff ? (params.ownerName || '').replace(/^Staff:\s*/, '') : (params.ownerName || ''),
    reimbursementStatus: isOwner ? ('pending' as const) : ('not_applicable' as const),
    receiptUrl: null,
    receiptStoragePath: null,
    linkedAssetIds: null,
    linkedAssetNames: null,
    isRecurring: false,
    transactionId: params.id,
  };
}

/**
 * Creates both a transaction and a mirrored expense in a write batch.
 */
export function recordExpenseWithTransaction(
  batch: ReturnType<typeof writeBatch>,
  firestore: Firestore,
  params: {
    amount: number;
    description: string;
    category: TransactionCategory;
    paymentAccount: 'Cash Box' | 'Bank Account' | 'Owner';
    paymentMethod?: string;
    vendor?: string;
    tvaAmount?: number;
    date: Date;
    referenceId?: string;
    userId?: string;
  }
) {
  const transactionRef = doc(collection(firestore, 'transactions'));
  const expenseRef = doc(collection(firestore, 'expenses'));

  const parsed = parseVendorAndDescription(params.description);
  const vendorName = params.vendor && params.vendor.trim() ? params.vendor.trim() : parsed.vendor;
  const dateStr = format(params.date, 'yyyy-MM-dd');
  const refId = params.referenceId || `manual_${params.paymentAccount === 'Cash Box' ? 'cash' : 'bank'}_${Math.random().toString(36).substring(2, 10)}`;
  const paymentMethod = mapPaymentAccountToMethod(params.paymentAccount, params.paymentMethod);

  // 1. Transaction doc
  batch.set(transactionRef, {
    amount: params.amount,
    description: params.description,
    category: params.category,
    type: 'debit',
    paymentAccount: params.paymentAccount,
    paymentMethod: params.paymentMethod || paymentMethod,
    reconciled: false,
    referenceId: refId,
    date: params.date,
  });

  // 2. Expense doc
  batch.set(expenseRef, {
    date: dateStr,
    amount: params.amount,
    tvaAmount: params.tvaAmount || 0,
    vendor: vendorName,
    category: params.category,
    description: params.description,
    paymentMethod: paymentMethod,
    paymentAccount: params.paymentAccount,
    paidByType: params.paymentAccount === 'Owner' ? 'owner' : 'company',
    payerId: '',
    payerName: '',
    reimbursementStatus: 'not_applicable',
    receiptUrl: null,
    receiptStoragePath: null,
    linkedAssetIds: null,
    linkedAssetNames: null,
    isRecurring: false,
    transactionId: transactionRef.id,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return { transactionId: transactionRef.id, expenseId: expenseRef.id };
}

/**
 * Backfills any existing debit transactions in Firestore that do not yet have
 * a corresponding document in the expenses collection.
 */
export async function backfillDebitTransactionsToExpenses(firestore: Firestore): Promise<number> {
  // 1. Fetch all expenses to find existing transactionIds and reimbursementTxIds
  const expensesSnap = await getDocs(collection(firestore, 'expenses'));
  const linkedTxIds = new Set<string>();
  expensesSnap.forEach(docSnap => {
    const data = docSnap.data();
    if (data.transactionId) {
      linkedTxIds.add(data.transactionId);
    }
    if (data.reimbursementTxId) {
      linkedTxIds.add(data.reimbursementTxId);
    }
  });

  // 2. Fetch all debit transactions
  const txQuery = query(collection(firestore, 'transactions'), where('type', '==', 'debit'));
  const txSnap = await getDocs(txQuery);

  let syncedCount = 0;
  let batch = writeBatch(firestore);
  let batchCount = 0;

  for (const docSnap of txSnap.docs) {
    const txId = docSnap.id;
    if (linkedTxIds.has(txId)) {
      continue; // already linked
    }

    const tx = docSnap.data() as Transaction;
    const category = tx.category || 'Other Expense';

    // Skip transfers, owner draws, sales, and reimbursement settlements
    if (
      !isDebitExpense('debit', category, tx.reimbursementExpenseId) ||
      (tx.referenceId && (tx.referenceId.startsWith('reimb_') || tx.referenceId.startsWith('repay_') || tx.referenceId.startsWith('owner_draw_') || tx.referenceId.startsWith('refund_')))
    ) {
      continue;
    }

    // Convert date
    let dateStr = format(new Date(), 'yyyy-MM-dd');
    if (tx.date) {
      try {
        if (typeof tx.date.toDate === 'function') {
          dateStr = format(tx.date.toDate(), 'yyyy-MM-dd');
        } else if (tx.date instanceof Date) {
          dateStr = format(tx.date, 'yyyy-MM-dd');
        } else if (typeof tx.date === 'string') {
          dateStr = tx.date.substring(0, 10);
        }
      } catch (e) {
        console.warn('Failed parsing date for transaction', txId, e);
      }
    }

    const parsed = parseVendorAndDescription(tx.description || '', 'General Payee');
    const paymentAccount = (tx.paymentAccount as any) || 'Cash Box';
    const paymentMethod = mapPaymentAccountToMethod(paymentAccount, tx.paymentMethod);

    const expenseRef = doc(collection(firestore, 'expenses'));
    batch.set(expenseRef, {
      date: dateStr,
      amount: tx.amount || 0,
      tvaAmount: 0,
      vendor: parsed.vendor,
      category: category,
      description: tx.description || 'Expense',
      paymentMethod: paymentMethod,
      paymentAccount: paymentAccount,
      paidByType: paymentAccount === 'Owner' ? (tx.ownerName?.startsWith('Staff:') ? 'staff' : 'owner') : 'company',
      payerId: tx.ownerId || '',
      payerName: tx.ownerName ? tx.ownerName.replace(/^Staff:\s*/, '') : '',
      reimbursementStatus: paymentAccount === 'Owner' ? 'pending' : 'not_applicable',
      receiptUrl: null,
      receiptStoragePath: null,
      linkedAssetIds: null,
      linkedAssetNames: null,
      isRecurring: false,
      transactionId: txId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    syncedCount++;
    batchCount++;

    if (batchCount >= 400) {
      await batch.commit();
      batch = writeBatch(firestore);
      batchCount = 0;
    }
  }

  if (batchCount > 0) {
    await batch.commit();
  }

  return syncedCount;
}
