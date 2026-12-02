import { 
  collection, 
  getDocs, 
  getDoc, 
  doc, 
  query, 
  orderBy, 
  where, 
  limit,
  Firestore 
} from 'firebase/firestore';
import { db as defaultDb } from './firebase';
import { Invoice } from '../types';

export async function getInvoices(statusFilter?: string, maxLimit: number = 50, customDb?: Firestore): Promise<Invoice[]> {
  const firestore = customDb || defaultDb;
  const baseColl = collection(firestore, 'invoices');
  let q;

  if (statusFilter && statusFilter !== 'all') {
    q = query(
      baseColl,
      where('status', '==', statusFilter),
      orderBy('createdAt', 'desc'),
      limit(maxLimit)
    );
  } else {
    q = query(
      baseColl,
      orderBy('createdAt', 'desc'),
      limit(maxLimit)
    );
  }

  const snap = await getDocs(q);
  return snap.docs.map(d => ({
    id: d.id,
    ...(d.data() as any)
  })) as Invoice[];
}

export async function getInvoiceById(id: string, customDb?: Firestore): Promise<Invoice | null> {
  const firestore = customDb || defaultDb;
  const docRef = doc(firestore, 'invoices', id);
  const snap = await getDoc(docRef);
  if (!snap.exists()) return null;
  return {
    id: snap.id,
    ...(snap.data() as any)
  } as Invoice;
}
