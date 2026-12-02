import { 
  collection, 
  addDoc, 
  getDocs, 
  query, 
  orderBy, 
  limit, 
  serverTimestamp,
  Firestore,
  where,
  doc,
  writeBatch
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL, deleteObject, FirebaseStorage } from 'firebase/storage';
import { db, storage } from './firebase';
import { Expense, TransactionCategory, ExpensePaymentMethod, Owner, Staff, ReimbursementStatus } from '../types';
import { format, startOfMonth, endOfMonth, parseISO } from 'date-fns';

export async function uploadReceiptFile(
  uri: string, 
  customStorage?: FirebaseStorage
): Promise<{ downloadUrl: string; storagePath: string; isPdf: boolean }> {
  const activeStorage = customStorage || storage;
  const response = await fetch(uri);
  const blob = await response.blob();
  
  const isPdf = uri.toLowerCase().includes('.pdf') || blob.type === 'application/pdf';
  const ext = isPdf ? 'pdf' : 'jpg';
  const contentType = isPdf ? 'application/pdf' : 'image/jpeg';
  const filename = `receipts/${Date.now()}_${Math.random().toString(36).substring(7)}.${ext}`;
  
  const storageRef = ref(activeStorage, filename);
  await uploadBytes(storageRef, blob, { contentType });
  const downloadUrl = await getDownloadURL(storageRef);
  return { downloadUrl, storagePath: filename, isPdf };
}

// Backwards compatibility alias
export const uploadReceiptImage = uploadReceiptFile;

export async function getOwners(customDb?: Firestore): Promise<Owner[]> {
  const activeDb = customDb || db;
  try {
    const q = query(collection(activeDb, 'owners'), orderBy('name', 'asc'));
    const snap = await getDocs(q);
    return snap.docs.map(d => ({ id: d.id, ...(d.data() as any) })) as Owner[];
  } catch (err) {
    console.warn('Could not fetch owners:', err);
    return [];
  }
}

export async function getStaffList(customDb?: Firestore): Promise<Staff[]> {
  const activeDb = customDb || db;
  try {
    const q = query(collection(activeDb, 'staff'), orderBy('name', 'asc'));
    const snap = await getDocs(q);
    return snap.docs.map(d => ({ id: d.id, ...(d.data() as any) })) as Staff[];
  } catch (err) {
    console.warn('Could not fetch staff list:', err);
    return [];
  }
}

export interface ExpenseSaveResult {
  id: string;
  receiptUploadFailed: boolean;
}

export async function recordExpense(
  expenseData: {
    amount: number;
    tvaAmount?: number;
    category: TransactionCategory;
    vendor: string;
    vendorId?: string;
    description: string;
    paymentMethod?: ExpensePaymentMethod;
    paymentAccount?: 'Cash Box' | 'Bank Account' | 'Owner';
    paidByType?: 'company' | 'owner' | 'staff';
    payerId?: string;
    payerName?: string;
    reimbursementStatus?: ReimbursementStatus;
    date?: string;
    receiptUri?: string;
    isRecurring?: boolean;
    notes?: string;
  },
  customDb?: Firestore,
  customStorage?: FirebaseStorage
): Promise<ExpenseSaveResult> {
  const activeDb = customDb || db;
  const activeStorage = customStorage || storage;

  let receiptUrl: string | undefined;
  let receiptStoragePath: string | undefined;
  let receiptUploadFailed = false;

  if (expenseData.receiptUri) {
    try {
      const uploadRes = await uploadReceiptFile(expenseData.receiptUri, activeStorage);
      receiptUrl = uploadRes.downloadUrl;
      receiptStoragePath = uploadRes.storagePath;
    } catch (err) {
      console.warn('Receipt upload failed, saving expense without attachment:', err);
      receiptUploadFailed = true;
    }
  }

  const expenseDate = expenseData.date || format(new Date(), 'yyyy-MM-dd');

  // Resolve Payer & Reimbursement exactly like the web version
  let finalPaidByType = expenseData.paidByType || 'company';
  let finalPayerId = expenseData.payerId || '';
  let finalPayerName = expenseData.payerName || '';
  let finalPaymentAccount = expenseData.paymentAccount || 'Cash Box';
  let finalReimbursementStatus: ReimbursementStatus = expenseData.reimbursementStatus || 'not_applicable';

  if (finalPaidByType === 'owner') {
    finalPaymentAccount = 'Owner';
    if (!finalPayerName) finalPayerName = 'Owner';
    if (!finalReimbursementStatus || finalReimbursementStatus === 'not_applicable') {
      finalReimbursementStatus = 'pending';
    }
  } else if (finalPaidByType === 'staff') {
    finalPaymentAccount = 'Owner';
    if (!finalPayerName) finalPayerName = 'Staff';
    finalReimbursementStatus = 'pending';
  } else {
    finalPaidByType = 'company';
    finalReimbursementStatus = 'not_applicable';
    finalPayerId = '';
    finalPayerName = '';
  }

  const batch = writeBatch(activeDb);

  // 1. Transaction doc
  const txRef = doc(collection(activeDb, 'transactions'));
  const txData: any = {
    amount: Number(expenseData.amount),
    description: `Expense: ${expenseData.vendor || 'Vendor'} - ${expenseData.description || expenseData.category}${finalPayerName ? ` (Paid by ${finalPayerName})` : ''}`,
    category: expenseData.category,
    type: 'debit',
    paymentAccount: finalPaymentAccount,
    paymentMethod: expenseData.paymentMethod || (finalPaymentAccount === 'Cash Box' ? 'Cash' : finalPaymentAccount === 'Bank Account' ? 'Bank Transfer' : 'Other'),
    date: parseISO(expenseDate),
    reconciled: false,
    referenceId: `exp_${Math.random().toString(36).substring(2, 10)}`,
  };

  if (finalPaidByType === 'owner') {
    txData.ownerId = finalPayerId;
    txData.ownerName = finalPayerName;
  } else if (finalPaidByType === 'staff') {
    txData.ownerName = `Staff: ${finalPayerName}`;
  }

  batch.set(txRef, txData);

  // 2. Expense doc
  const expRef = doc(collection(activeDb, 'expenses'));
  batch.set(expRef, {
    amount: Number(expenseData.amount),
    tvaAmount: expenseData.tvaAmount ? Number(expenseData.tvaAmount) : 0,
    category: expenseData.category,
    vendor: expenseData.vendor || 'General Vendor',
    vendorId: expenseData.vendorId || '',
    description: expenseData.description || 'Business Expense',
    paymentMethod: expenseData.paymentMethod || (finalPaymentAccount === 'Cash Box' ? 'Cash' : finalPaymentAccount === 'Bank Account' ? 'Bank Transfer' : 'Other'),
    paymentAccount: finalPaymentAccount,
    paidByType: finalPaidByType,
    payerId: finalPayerId,
    payerName: finalPayerName,
    reimbursementStatus: finalReimbursementStatus,
    date: expenseDate,
    isRecurring: !!expenseData.isRecurring,
    notes: expenseData.notes || '',
    receiptUrl: receiptUrl || null,
    receiptStoragePath: receiptStoragePath || null,
    transactionId: txRef.id,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await batch.commit();
  return { id: expRef.id, receiptUploadFailed };
}

export async function settleReimbursement(
  params: {
    expense: Expense;
    source: 'Cash Box' | 'Bank Account' | 'Owner';
    ownerId?: string;
    ownerName?: string;
    settlementDate: string;
  },
  customDb?: Firestore
): Promise<void> {
  const activeDb = customDb || db;
  const batch = writeBatch(activeDb);

  const txRef = doc(collection(activeDb, 'transactions'));
  const txId = txRef.id;
  const refId = `reimb_${Math.random().toString(36).substring(2, 10)}`;
  const settlementDateObj = parseISO(params.settlementDate);

  const payer = params.expense.payerName || 'Staff/Owner';
  const originalOwnerName =
    params.expense.paidByType === 'staff'
      ? (payer.startsWith('Staff:') ? payer : `Staff: ${payer}`)
      : payer;

  const ownerName = params.ownerName || 'Owner';

  // 1. Source leg (Cash Box / Bank Account / Reimbursing Owner)
  if (params.source === 'Owner') {
    batch.set(txRef, {
      amount: params.expense.amount,
      description: `Reimbursement to ${payer} (Paid personally by ${ownerName}) for ${params.expense.vendor}: ${params.expense.description}`,
      category: 'Owner Contribution',
      type: 'credit',
      paymentAccount: 'Owner',
      ...(params.ownerId ? { ownerId: params.ownerId } : {}),
      ownerName,
      date: settlementDateObj,
      reconciled: false,
      referenceId: refId,
      reimbursementExpenseId: params.expense.id,
    });
  } else {
    batch.set(txRef, {
      amount: params.expense.amount,
      description: `Reimbursement to ${payer} for ${params.expense.vendor}: ${params.expense.description}`,
      category: 'Transfer',
      type: 'debit',
      paymentAccount: params.source,
      date: settlementDateObj,
      reconciled: false,
      referenceId: refId,
      reimbursementExpenseId: params.expense.id,
    });
  }

  // 2. Clearing leg on Owner/Staff Ledger -> Reduces liability owed to original payer
  const clearTxRef = doc(collection(activeDb, 'transactions'));
  batch.set(clearTxRef, {
    amount: params.expense.amount,
    description: `Reimbursement settled (${params.source === 'Owner' ? `by ${ownerName}` : `from ${params.source}`}) for ${params.expense.vendor}: ${params.expense.description}`,
    category: 'Owner Draw',
    type: 'debit',
    paymentAccount: 'Owner',
    ...(params.expense.paidByType === 'owner' && params.expense.payerId
      ? { ownerId: params.expense.payerId }
      : {}),
    ownerName: originalOwnerName,
    date: settlementDateObj,
    reconciled: false,
    referenceId: refId,
    reimbursementExpenseId: params.expense.id,
  });

  if (params.expense.id) {
    const expRef = doc(activeDb, 'expenses', params.expense.id);
    batch.update(expRef, {
      reimbursementStatus: 'reimbursed',
      reimbursementDate: params.settlementDate,
      reimbursementSource: params.source,
      reimbursementTxId: txId,
      ...(params.source === 'Owner' && params.ownerId ? { reimbursedByOwnerId: params.ownerId, reimbursedByOwnerName: ownerName } : {}),
    });
  }

  await batch.commit();
}

export async function getExpensesForMonth(
  month: Date,
  customDb?: Firestore
): Promise<Expense[]> {
  const activeDb = customDb || db;
  const start = format(startOfMonth(month), 'yyyy-MM-dd');
  const end = format(endOfMonth(month), 'yyyy-MM-dd');

  try {
    const q = query(
      collection(activeDb, 'expenses'),
      where('date', '>=', start),
      where('date', '<=', end)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map(doc => ({
      id: doc.id,
      ...(doc.data() as any)
    })) as Expense[];
    return items.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  } catch (err) {
    console.warn('Monthly query failed, falling back to recent expenses query:', err);
    const fallback = await getRecentExpenses(150, activeDb);
    return fallback.filter(e => e.date && e.date >= start && e.date <= end);
  }
}

export async function updateExpense(
  expenseId: string,
  existingExpense: Expense,
  expenseData: {
    amount: number;
    tvaAmount?: number;
    category: TransactionCategory;
    vendor: string;
    vendorId?: string;
    description: string;
    paymentMethod?: ExpensePaymentMethod;
    paymentAccount?: 'Cash Box' | 'Bank Account' | 'Owner';
    paidByType?: 'company' | 'owner' | 'staff';
    payerId?: string;
    payerName?: string;
    reimbursementStatus?: ReimbursementStatus;
    date?: string;
    receiptUri?: string | null;
    clearReceipt?: boolean;
    isRecurring?: boolean;
    notes?: string;
  },
  customDb?: Firestore,
  customStorage?: FirebaseStorage
): Promise<ExpenseSaveResult> {
  const activeDb = customDb || db;
  const activeStorage = customStorage || storage;

  let receiptUrl: string | null = existingExpense.receiptUrl || null;
  let receiptStoragePath: string | null = existingExpense.receiptStoragePath || null;
  let receiptUploadFailed = false;

  if (expenseData.clearReceipt) {
    if (existingExpense.receiptStoragePath) {
      deleteObject(ref(activeStorage, existingExpense.receiptStoragePath)).catch(() => {});
    }
    receiptUrl = null;
    receiptStoragePath = null;
  } else if (expenseData.receiptUri && expenseData.receiptUri !== existingExpense.receiptUrl) {
    try {
      const uploadRes = await uploadReceiptFile(expenseData.receiptUri, activeStorage);
      if (existingExpense.receiptStoragePath) {
        deleteObject(ref(activeStorage, existingExpense.receiptStoragePath)).catch(() => {});
      }
      receiptUrl = uploadRes.downloadUrl;
      receiptStoragePath = uploadRes.storagePath;
    } catch (err) {
      console.warn('Receipt upload failed on update:', err);
      receiptUploadFailed = true;
    }
  }

  const expenseDate = expenseData.date || existingExpense.date || format(new Date(), 'yyyy-MM-dd');

  let finalPaidByType = expenseData.paidByType || 'company';
  let finalPayerId = expenseData.payerId || '';
  let finalPayerName = expenseData.payerName || '';
  let finalPaymentAccount = expenseData.paymentAccount || 'Cash Box';
  let finalReimbursementStatus: ReimbursementStatus =
    expenseData.reimbursementStatus || existingExpense.reimbursementStatus || 'not_applicable';

  if (finalPaidByType === 'owner') {
    finalPaymentAccount = 'Owner';
    if (!finalPayerName) finalPayerName = 'Owner';
    if (existingExpense.reimbursementStatus === 'reimbursed' && finalReimbursementStatus !== 'equity') {
      finalReimbursementStatus = 'reimbursed';
    } else if (!finalReimbursementStatus || finalReimbursementStatus === 'not_applicable') {
      finalReimbursementStatus = 'pending';
    }
  } else if (finalPaidByType === 'staff') {
    finalPaymentAccount = 'Owner';
    if (!finalPayerName) finalPayerName = 'Staff';
    finalReimbursementStatus =
      existingExpense.reimbursementStatus === 'reimbursed' ? 'reimbursed' : 'pending';
  } else {
    finalPaidByType = 'company';
    finalReimbursementStatus = 'not_applicable';
    finalPayerId = '';
    finalPayerName = '';
  }

  const batch = writeBatch(activeDb);

  const txId = existingExpense.transactionId || doc(collection(activeDb, 'transactions')).id;
  const txRef = doc(activeDb, 'transactions', txId);
  const txData: any = {
    amount: Number(expenseData.amount),
    description: `Expense: ${expenseData.vendor || 'Vendor'} - ${expenseData.description || expenseData.category}${finalPayerName ? ` (Paid by ${finalPayerName})` : ''}`,
    category: expenseData.category,
    type: 'debit',
    paymentAccount: finalPaymentAccount,
    paymentMethod:
      expenseData.paymentMethod ||
      (finalPaymentAccount === 'Cash Box' ? 'Cash' : finalPaymentAccount === 'Bank Account' ? 'Bank Transfer' : 'Other'),
    date: parseISO(expenseDate),
  };

  if (finalPaidByType === 'owner') {
    txData.ownerId = finalPayerId;
    txData.ownerName = finalPayerName;
  } else if (finalPaidByType === 'staff') {
    txData.ownerName = `Staff: ${finalPayerName}`;
  }

  batch.set(txRef, txData, { merge: true });

  const expRef = doc(activeDb, 'expenses', expenseId);
  batch.set(
    expRef,
    {
      amount: Number(expenseData.amount),
      tvaAmount: expenseData.tvaAmount ? Number(expenseData.tvaAmount) : 0,
      category: expenseData.category,
      vendor: expenseData.vendor || 'General Vendor',
      vendorId: expenseData.vendorId !== undefined ? expenseData.vendorId : (existingExpense.vendorId || ''),
      description: expenseData.description || 'Business Expense',
      paymentMethod:
        expenseData.paymentMethod ||
        (finalPaymentAccount === 'Cash Box' ? 'Cash' : finalPaymentAccount === 'Bank Account' ? 'Bank Transfer' : 'Other'),
      paymentAccount: finalPaymentAccount,
      paidByType: finalPaidByType,
      payerId: finalPayerId,
      payerName: finalPayerName,
      reimbursementStatus: finalReimbursementStatus,
      date: expenseDate,
      isRecurring: expenseData.isRecurring ?? existingExpense.isRecurring ?? false,
      notes: expenseData.notes ?? existingExpense.notes ?? '',
      receiptUrl,
      receiptStoragePath,
      transactionId: txId,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  await batch.commit();
  return { id: expenseId, receiptUploadFailed };
}

export async function deleteExpense(
  expense: Expense,
  customDb?: Firestore,
  customStorage?: FirebaseStorage
): Promise<void> {
  if (!expense.id) return;
  const activeDb = customDb || db;
  const activeStorage = customStorage || storage;
  const batch = writeBatch(activeDb);

  if (expense.transactionId) {
    batch.delete(doc(activeDb, 'transactions', expense.transactionId));
  }
  if (expense.reimbursementTxId) {
    batch.delete(doc(activeDb, 'transactions', expense.reimbursementTxId));
  }
  const reimbSnap = await getDocs(
    query(collection(activeDb, 'transactions'), where('reimbursementExpenseId', '==', expense.id))
  );
  reimbSnap.docs.forEach((d) => batch.delete(d.ref));

  if (expense.receiptStoragePath) {
    deleteObject(ref(activeStorage, expense.receiptStoragePath)).catch(() => {});
  }

  batch.delete(doc(activeDb, 'expenses', expense.id));
  await batch.commit();
}

export async function getRecentExpenses(
  count: number = 50,
  customDb?: Firestore
): Promise<Expense[]> {
  const activeDb = customDb || db;
  const q = query(
    collection(activeDb, 'expenses'),
    orderBy('date', 'desc'),
    limit(count)
  );
  const snap = await getDocs(q);
  return snap.docs.map(doc => ({
    id: doc.id,
    ...(doc.data() as any)
  })) as Expense[];
}
