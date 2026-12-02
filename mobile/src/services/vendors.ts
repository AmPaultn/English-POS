import {
  collection,
  getDocs,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  writeBatch,
  serverTimestamp,
  Firestore,
} from 'firebase/firestore';
import { db as defaultDb } from './firebase';
import { Vendor, Expense, TransactionCategory } from '../types';

export interface VendorInput {
  name: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  address?: string;
  taxId?: string;
  defaultCategory?: TransactionCategory | null;
  website?: string;
  notes?: string;
}

function sanitizeVendorFields(input: VendorInput): Record<string, any> {
  const payload: Record<string, any> = {
    name: input.name.trim(),
  };

  if (input.contactPerson?.trim()) payload.contactPerson = input.contactPerson.trim();
  else payload.contactPerson = null;

  if (input.phone?.trim()) payload.phone = input.phone.trim();
  else payload.phone = null;

  if (input.email?.trim()) payload.email = input.email.trim();
  else payload.email = null;

  if (input.address?.trim()) payload.address = input.address.trim();
  else payload.address = null;

  if (input.taxId?.trim()) payload.taxId = input.taxId.trim();
  else payload.taxId = null;

  if (input.defaultCategory) payload.defaultCategory = input.defaultCategory;
  else payload.defaultCategory = null;

  if (input.website?.trim()) payload.website = input.website.trim();
  else payload.website = null;

  if (input.notes?.trim()) payload.notes = input.notes.trim();
  else payload.notes = null;

  return payload;
}

export async function getVendors(customDb?: Firestore): Promise<Vendor[]> {
  const activeDb = customDb || defaultDb;
  try {
    const q = query(collection(activeDb, 'vendors'), orderBy('name', 'asc'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as any),
    })) as Vendor[];
  } catch (err) {
    console.warn('Could not fetch vendors:', err);
    return [];
  }
}

export async function createVendor(
  input: VendorInput,
  customDb?: Firestore
): Promise<Vendor> {
  const activeDb = customDb || defaultDb;
  const newRef = doc(collection(activeDb, 'vendors'));
  const fields = sanitizeVendorFields(input);

  await setDoc(newRef, {
    id: newRef.id,
    ...fields,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return {
    id: newRef.id,
    name: fields.name,
    contactPerson: fields.contactPerson || undefined,
    phone: fields.phone || undefined,
    email: fields.email || undefined,
    address: fields.address || undefined,
    taxId: fields.taxId || undefined,
    defaultCategory: fields.defaultCategory || undefined,
    website: fields.website || undefined,
    notes: fields.notes || undefined,
  };
}

export async function updateVendor(
  vendorId: string,
  input: VendorInput,
  customDb?: Firestore
): Promise<Vendor> {
  const activeDb = customDb || defaultDb;
  const vendorRef = doc(activeDb, 'vendors', vendorId);
  const fields = sanitizeVendorFields(input);

  await updateDoc(vendorRef, {
    ...fields,
    updatedAt: serverTimestamp(),
  });

  return {
    id: vendorId,
    name: fields.name,
    contactPerson: fields.contactPerson || undefined,
    phone: fields.phone || undefined,
    email: fields.email || undefined,
    address: fields.address || undefined,
    taxId: fields.taxId || undefined,
    defaultCategory: fields.defaultCategory || undefined,
    website: fields.website || undefined,
    notes: fields.notes || undefined,
  };
}

export async function deleteVendor(
  vendorId: string,
  customDb?: Firestore
): Promise<void> {
  const activeDb = customDb || defaultDb;
  await deleteDoc(doc(activeDb, 'vendors', vendorId));
}

export async function importVendorsFromExpenses(
  existingVendors: Vendor[],
  customDb?: Firestore
): Promise<number> {
  const activeDb = customDb || defaultDb;
  const expSnap = await getDocs(collection(activeDb, 'expenses'));

  const existingNames = new Set(
    existingVendors.map((v) => (v.name || '').trim().toLowerCase())
  );

  const discovered = new Map<string, { name: string; category?: TransactionCategory }>();
  expSnap.docs.forEach((d) => {
    const data = d.data() as Partial<Expense>;
    const rawName = (data.vendor || '').trim();
    if (!rawName || rawName.toLowerCase() === 'general vendor') return;
    const lower = rawName.toLowerCase();
    if (!existingNames.has(lower) && !discovered.has(lower)) {
      discovered.set(lower, {
        name: rawName,
        category: data.category,
      });
    }
  });

  if (discovered.size === 0) return 0;

  // Commit in chunks of 400 to respect Firestore batch limit (500)
  const entries = Array.from(discovered.values());
  for (let i = 0; i < entries.length; i += 400) {
    const chunk = entries.slice(i, i + 400);
    const batch = writeBatch(activeDb);
    chunk.forEach((v) => {
      const newRef = doc(collection(activeDb, 'vendors'));
      batch.set(newRef, {
        id: newRef.id,
        name: v.name,
        defaultCategory: v.category || null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  }

  return entries.length;
}
