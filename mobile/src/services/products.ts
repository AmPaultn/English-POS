import { 
  collection, 
  getDocs, 
  query, 
  orderBy, 
  Firestore 
} from 'firebase/firestore';
import { db as defaultDb } from './firebase';

export interface ProductItem {
  id: string;
  name: string;
  price: number;
  type: string;
  level?: string;
  description?: string;
  imageUrl?: string;
  trackStock?: boolean;
  stockCount?: number;
  isActive?: boolean;
}

export function getProductPlaceholderIcon(name: string = '', type: string = ''): { 
  name: any; 
  emoji: string;
  color: string; 
  bg: string;
} {
  const combined = `${name} ${type}`.toLowerCase();

  // Coffee & Warm Drinks
  if (
    combined.includes('coffee') || 
    combined.includes('café') || 
    combined.includes('cafe') || 
    combined.includes('espresso') || 
    combined.includes('expresso') || 
    combined.includes('cappuccino') || 
    combined.includes('latte') || 
    combined.includes('macchiato') || 
    combined.includes('americano') || 
    combined.includes('capucin') || 
    combined.includes('thé') || 
    combined.includes('tea') || 
    combined.includes('tisane')
  ) {
    return { name: 'cafe', emoji: '☕', color: '#d97706', bg: '#fef3c7' };
  }

  // Cold Drinks & Refreshments
  if (
    combined.includes('water') || 
    combined.includes('eau') || 
    combined.includes('soda') || 
    combined.includes('jus') || 
    combined.includes('juice') || 
    combined.includes('coke') || 
    combined.includes('coca') || 
    combined.includes('boisson') || 
    combined.includes('drink') || 
    combined.includes('beverage') || 
    combined.includes('red bull') || 
    combined.includes('boga')
  ) {
    return { name: 'water', emoji: '🥤', color: '#0284c7', bg: '#e0f2fe' };
  }

  // Food, Pastries & Snacks
  if (
    combined.includes('croissant') || 
    combined.includes('snack') || 
    combined.includes('food') || 
    combined.includes('sandwich') || 
    combined.includes('cookie') || 
    combined.includes('cake') || 
    combined.includes('pain') || 
    combined.includes('chocolat') || 
    combined.includes('lunch') || 
    combined.includes('biscuit') || 
    combined.includes('chips') ||
    combined.includes('toast')
  ) {
    return { name: 'fast-food', emoji: '🥪', color: '#ea580c', bg: '#ffedd5' };
  }

  // Day Passes & Flex Entries
  if (
    combined.includes('day pass') || 
    combined.includes('jour') || 
    combined.includes('daily') || 
    combined.includes('flex pass') || 
    combined.includes('pass') || 
    combined.includes('ticket') ||
    combined.includes('entrée')
  ) {
    return { name: 'ticket', emoji: '🎟️', color: '#059669', bg: '#d1fae5' };
  }

  // Monthly Memberships & Subscriptions
  if (
    combined.includes('month') || 
    combined.includes('mois') || 
    combined.includes('membership') || 
    combined.includes('abonnement') || 
    combined.includes('week') || 
    combined.includes('semaine') ||
    combined.includes('resident')
  ) {
    return { name: 'card', emoji: '💳', color: '#7c3aed', bg: '#ede9fe' };
  }

  // Meeting Rooms & Dedicated Workstations
  if (
    combined.includes('room') || 
    combined.includes('salle') || 
    combined.includes('meeting') || 
    combined.includes('reunion') || 
    combined.includes('conference') || 
    combined.includes('booth') || 
    combined.includes('desk') || 
    combined.includes('bureau') || 
    combined.includes('office')
  ) {
    return { name: 'business', emoji: '💼', color: '#2563eb', bg: '#dbeafe' };
  }

  // Printing & Office Services
  if (
    combined.includes('print') || 
    combined.includes('scan') || 
    combined.includes('copie') || 
    combined.includes('copy') || 
    combined.includes('impression') || 
    combined.includes('photocopy')
  ) {
    return { name: 'print', emoji: '🖨️', color: '#0891b2', bg: '#cffafe' };
  }

  // General Extras / Fallback
  return { name: 'sparkles', emoji: '✨', color: '#6366f1', bg: '#e0e7ff' };
}

export async function getProducts(customDb?: Firestore): Promise<ProductItem[]> {
  const firestore = customDb || defaultDb;
  try {
    // 1. Fetch saleable items
    const q = query(collection(firestore, 'saleableItems'), orderBy('name', 'asc'));
    const [snap, gallerySnap] = await Promise.all([
      getDocs(q),
      getDocs(collection(firestore, 'gallery')).catch(() => null)
    ]);

    // Build map from gallery if items were linked
    const galleryImageMap: Record<string, string> = {};
    if (gallerySnap) {
      gallerySnap.docs.forEach(d => {
        const data = d.data();
        if (data.url && Array.isArray(data.linkedItemIds)) {
          data.linkedItemIds.forEach((id: string) => {
            if (!galleryImageMap[id]) {
              galleryImageMap[id] = data.url;
            }
          });
        }
      });
    }

    return snap.docs
      .map(d => {
        const data = d.data();
        const foundImage = data.imageUrl || data.image || data.photoURL || data.url || galleryImageMap[d.id] || undefined;
        return {
          id: d.id,
          name: data.name || 'Unnamed Item',
          price: Number(data.price) || 0,
          type: data.type || 'Extras',
          level: data.level || 'Standard',
          description: data.description || '',
          imageUrl: foundImage,
          trackStock: data.trackStock || false,
          stockCount: Number(data.stockCount) || 0,
          isActive: data.isActive !== false,
        };
      })
      .filter(p => p.isActive);
  } catch (err) {
    console.warn('Failed to load products from Firestore:', err);
    return [];
  }
}
