import { 
  collection, 
  getDocs, 
  getDoc,
  query, 
  orderBy, 
  limit, 
  serverTimestamp,
  Firestore,
  doc,
  writeBatch,
  increment,
  Timestamp
} from 'firebase/firestore';
import { db as defaultDb } from './firebase';
import { Sale, SaleItem } from '../types';
import { startOfDay, isAfter } from 'date-fns';

export interface CashboxSummary {
  cashInDrawer: number;
  todayCashSales: number;
  todayTransactionsCount: number;
}

export async function recordSale(saleData: {
  amount: number;
  description: string;
  paymentMethod: 'Cash' | 'Card' | 'Bank Transfer' | string;
  memberId?: string;
  memberName?: string;
  phone?: string;
  cart?: SaleItem[];
  discountAmount?: number;
}, customDb?: Firestore): Promise<string> {
  const firestore = customDb || defaultDb;
  const finalMemberName = saleData.memberName?.trim() || 'Walk-in Guest';
  const paymentMethod = saleData.paymentMethod || 'Cash';

  const batch = writeBatch(firestore);

  // 1. Add sale record
  const saleDocRef = doc(collection(firestore, 'sales'));
  batch.set(saleDocRef, {
    amount: Number(saleData.amount),
    description: saleData.description || 'Walk-in Sale',
    memberId: saleData.memberId || null,
    memberName: finalMemberName,
    phone: saleData.phone || '',
    paymentMethod,
    cart: saleData.cart || [],
    discountAmount: saleData.discountAmount || 0,
    status: 'active',
    timestamp: serverTimestamp(),
  });

  // 2. Deduct stock counts if tracked
  if (saleData.cart && saleData.cart.length > 0) {
    for (const item of saleData.cart) {
      if (!item.productId) continue;
      try {
        const prodRef = doc(firestore, 'saleableItems', item.productId);
        const prodSnap = await getDoc(prodRef);
        if (prodSnap.exists() && prodSnap.data().trackStock) {
          batch.update(prodRef, { stockCount: increment(-item.quantity) });
        }
      } catch {
        // Skip stock check if product deleted
      }
    }
  }

  // 3. Award loyalty points if linked to a member
  if (saleData.memberId && Number(saleData.amount) > 0 && !(saleData.discountAmount && saleData.discountAmount > 0)) {
    const earned = Number(saleData.amount) * 0.05;
    batch.update(doc(firestore, 'members', saleData.memberId), {
      loyaltyPoints: increment(earned),
    });
  }

  // 4. Add ledger transaction
  if (Number(saleData.amount) > 0) {
    const paymentAccount = paymentMethod === 'Cash' ? 'Cash Box' : 'Bank Account';
    const txDocRef = doc(collection(firestore, 'transactions'));
    batch.set(txDocRef, {
      date: Timestamp.fromDate(new Date()),
      amount: Number(saleData.amount),
      type: 'credit',
      category: 'Sales',
      referenceId: saleDocRef.id,
      reconciled: paymentAccount !== 'Bank Account',
      paymentAccount,
      paymentMethod,
      description: `POS Sale: ${saleData.description || finalMemberName}`,
    });
  }

  await batch.commit();
  return saleDocRef.id;
}

export async function getRecentSales(count: number = 30, customDb?: Firestore): Promise<Sale[]> {
  const firestore = customDb || defaultDb;
  const q = query(
    collection(firestore, 'sales'),
    orderBy('timestamp', 'desc'),
    limit(count)
  );
  const snap = await getDocs(q);
  return snap.docs.map(doc => ({
    id: doc.id,
    ...(doc.data() as any)
  })) as Sale[];
}

export async function getCashboxSummary(customDb?: Firestore): Promise<CashboxSummary> {
  const firestore = customDb || defaultDb;
  const today = startOfDay(new Date());

  // Fetch full transactions collection so physical Cash Box tally matches web Cash Ledger accurately
  const q = query(
    collection(firestore, 'transactions'),
    orderBy('date', 'desc')
  );
  const snap = await getDocs(q);

  let cashInDrawer = 0;
  let todayCashSales = 0;
  let todayTransactionsCount = 0;

  snap.docs.forEach(docSnap => {
    const data = docSnap.data();
    const amount = Number(data.amount) || 0;
    const type = data.type as 'credit' | 'debit';
    const account = data.paymentAccount;
    const method = data.paymentMethod;

    // Only include Cash Box account (do not subtract personal Owner/Bank expenses even if paid in cash)
    const isCashBox = account === 'Cash Box' || (!account && method && method.toLowerCase() === 'cash');
    if (isCashBox) {
      if (type === 'credit') cashInDrawer += amount;
      else if (type === 'debit') cashInDrawer -= amount;
    }

    // Today's cash sales
    let txDate: Date | null = null;
    if (data.date) {
      if (typeof data.date === 'string') txDate = new Date(data.date);
      else if (data.date.toDate) txDate = data.date.toDate();
    }

    if (txDate && isAfter(txDate, today)) {
      todayTransactionsCount++;
      if (type === 'credit' && isCashBox) {
        todayCashSales += amount;
      }
    }
  });

  return {
    cashInDrawer,
    todayCashSales,
    todayTransactionsCount,
  };
}
