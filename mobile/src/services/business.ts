import { doc, getDoc, Firestore } from 'firebase/firestore';
import { db as defaultDb } from './firebase';

export interface BusinessProfile {
  name: string;
  legalName: string;
  address: string;
  phone: string;
  email: string;
  taxId: string;
  currencyCode: string;
  decimals: number;
}

const DEFAULT_BUSINESS_PROFILE: BusinessProfile = {
  name: 'English Center Management',
  legalName: 'Your Legal Entity Name',
  address: '123 Main Street, City, Country',
  phone: '+1 000 000 0000',
  email: 'learn@lancercommunities.com',
  taxId: 'TAX-000000',
  currencyCode: 'USD',
  decimals: 2,
};

export async function getBusinessProfile(
  customDb?: Firestore,
  fallbackSiteName?: string
): Promise<BusinessProfile> {
  const activeDb = customDb || defaultDb;
  try {
    const snap = await getDoc(doc(activeDb, 'settings', 'business'));
    if (snap.exists()) {
      const data = snap.data() as any;
      const b = data.business || {};
      const c = data.currency || {};
      return {
        name: b.name || fallbackSiteName || DEFAULT_BUSINESS_PROFILE.name,
        legalName: b.legalName || b.name || fallbackSiteName || DEFAULT_BUSINESS_PROFILE.legalName,
        address: b.address || '',
        phone: b.phone || '',
        email: b.email || '',
        taxId: b.taxId || '',
        currencyCode: c.code || 'TND',
        decimals: typeof c.decimals === 'number' ? c.decimals : 3,
      };
    }
  } catch (err) {
    console.warn('Could not load business profile from Firestore:', err);
  }

  return {
    ...DEFAULT_BUSINESS_PROFILE,
    name: fallbackSiteName || DEFAULT_BUSINESS_PROFILE.name,
  };
}
