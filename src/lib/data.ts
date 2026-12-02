// This file contains mock data for development and testing.
// It is not used when fetching live data from Firestore.

import type { Product, Sale } from './types';

// Note: The Member type is complex and comes directly from Firestore,
// so we don't mock it here to avoid inconsistencies.

export const products: Product[] = [
  { id: 'p1', name: 'Espresso Shot', type: 'Drink', price: 2.5, level: 'Other' },
  { id: 'p2', name: 'Latte', type: 'Drink', price: 4.0, level: 'Other' },
  { id: 'p3', name: 'Protein Bar', type: 'Snack', price: 3.0, level: 'Other' },
  { id: 'p4', name: 'Notebook', type: 'Office Supply', price: 5.0, level: 'Other' },
  { id: 'p5', name: 'Pens (3-pack)', type: 'Office Supply', price: 2.0, level: 'Other' },
  { id: 'p6', name: 'Bottled Water', type: 'Drink', price: 1.5, level: 'Other' },
  { id: 'p7', name: 'Printing Service (per page)', type: 'Service', price: 0.1, level: 'Other' },
  { id: 'p8', name: 'Vegan Cookie', type: 'Snack', price: 2.75, level: 'Other' },
];

export const sales: Sale[] = [
    // This data structure is now out of sync with the new `Sale` type.
    // The live data will be pulled from Firestore. This mock data is for reference only.
];

    