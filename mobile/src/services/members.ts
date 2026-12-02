import { 
  collection, 
  getDocs, 
  query, 
  orderBy, 
  Firestore 
} from 'firebase/firestore';
import { db as defaultDb } from './firebase';

export interface MemberItem {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  loyaltyPoints?: number;
}

export async function getMembers(customDb?: Firestore): Promise<MemberItem[]> {
  const firestore = customDb || defaultDb;
  try {
    const q = query(collection(firestore, 'members'), orderBy('name', 'asc'));
    const snap = await getDocs(q);
    return snap.docs.map(d => {
      const data = d.data();
      return {
        id: d.id,
        name: data.name || 'Member',
        email: data.email || '',
        phone: data.phone || '',
        loyaltyPoints: data.loyaltyPoints || 0,
      };
    });
  } catch (err) {
    console.warn('Failed to load members:', err);
    return [];
  }
}

export async function getMembersMap(customDb?: Firestore): Promise<Map<string, MemberItem>> {
  const list = await getMembers(customDb);
  const map = new Map<string, MemberItem>();
  list.forEach(m => map.set(m.id, m));
  return map;
}
