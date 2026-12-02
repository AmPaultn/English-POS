import {
  doc,
  runTransaction,
  arrayUnion,
  arrayRemove,
  setDoc,
  updateDoc,
  writeBatch
} from "firebase/firestore";
import { db } from "@/firebase/config";
import type { Quote, Invoice } from "@/lib/types";
import { getNextInvoiceNumber } from "@/lib/invoice-helpers";
import { addDays } from "date-fns";

/**
 * Generates the next sequential quote (devis) number for the current year.
 * Separate from invoice numbering to ensure invoice fiscal integrity.
 * @returns {Promise<string>} Format: DEV-YYYY-XXXX (e.g. DEV-2026-0001)
 */
export async function getNextQuoteNumber(): Promise<string> {
  const now = new Date();
  const year = now.getFullYear();
  const counterRef = doc(db, "quoteCounters", year.toString());

  try {
    const newQuoteNumber = await runTransaction(db, async (transaction) => {
      const counterDoc = await transaction.get(counterRef);

      if (!counterDoc.exists()) {
        // First quote of the year
        transaction.set(counterRef, { count: 1, year: year, recycledNumbers: [] });
        return `DEV-${year}-0001`;
      }

      const data = counterDoc.data();
      const recycledNumbers = data.recycledNumbers || [];

      if (recycledNumbers.length > 0) {
        // Pop lowest available recycled number
        const sortedRecycled = [...recycledNumbers].sort();
        const numberToReuse = sortedRecycled[0];

        transaction.update(counterRef, {
          recycledNumbers: arrayRemove(numberToReuse)
        });

        return numberToReuse;
      }

      // Increment count
      const nextNumber = (data.count || 0) + 1;
      transaction.update(counterRef, { count: nextNumber });

      const paddedNumber = nextNumber.toString().padStart(4, "0");
      return `DEV-${year}-${paddedNumber}`;
    });

    return newQuoteNumber;
  } catch (error) {
    console.error("Quote counter transaction failed: ", error);
    throw new Error("Failed to generate new quote number.");
  }
}

/**
 * Recycles a cancelled or deleted quote number.
 * @param quoteNumber e.g. DEV-YYYY-XXXX
 */
export async function recycleQuoteNumber(quoteNumber: string): Promise<void> {
  if (!quoteNumber) return;
  // Format: DEV-YYYY-XXXX
  const parts = quoteNumber.split("-");
  if (parts.length < 3) return;
  const yearStr = parts[1];
  const numberStr = parts[2];

  const counterRef = doc(db, "quoteCounters", yearStr);

  try {
    await updateDoc(counterRef, {
      recycledNumbers: arrayUnion(quoteNumber)
    });
  } catch (error) {
    await setDoc(counterRef, {
      count: parseInt(numberStr, 10),
      year: parseInt(yearStr, 10),
      recycledNumbers: [quoteNumber]
    }, { merge: true });
  }
}

export interface ConvertQuoteOptions {
  invoiceStatus?: 'draft' | 'sent';
  dueDate?: Date;
  notes?: string;
}

/**
 * Converts a Quote (Devis) into a formal Invoice (Facture).
 * Consumes the next sequential tax-compliant invoice number,
 * saves the invoice in the 'invoices' collection, and updates the quote to 'converted'.
 *
 * @returns {Promise<string>} The generated invoice ID (e.g. 2026-00000001)
 */
export async function convertQuoteToInvoice(
  quote: Quote,
  firestore: any,
  options: ConvertQuoteOptions = {}
): Promise<string> {
  if (!firestore) throw new Error("Firestore instance required");
  if (!quote.id) throw new Error("Invalid quote");

  // 1. Generate the official sequential invoice number
  const nextInvoiceId = await getNextInvoiceNumber();

  // 2. Prepare invoice data mirroring the quote exactly
  const now = new Date();
  const invoiceDueDate = options.dueDate || addDays(now, 30);
  const status = options.invoiceStatus || 'sent';

  const newInvoiceData: Partial<Invoice> = {
    id: nextInvoiceId,
    customerId: quote.customerId,
    items: quote.items.map(item => ({
      description: item.description,
      quantity: Number(item.quantity),
      unitPrice: Number(item.unitPrice),
      ...(item.productId ? { productId: item.productId } : {})
    })),
    subtotal: quote.subtotal,
    discount: quote.discount || 0,
    tax: quote.tax,
    total: quote.total,
    status: status,
    createdAt: now.toISOString(),
    dueDate: invoiceDueDate.toISOString(),
    taxExempt: !!quote.taxExempt,
    taxRate: quote.taxRate,
    pricesIncludeTax: !!quote.pricesIncludeTax,
    applyRS: !!quote.applyRS,
    rsRate: quote.rsRate,
    rsAmount: quote.rsAmount,
    timbreFiscal: quote.timbreFiscal,
    netToPay: quote.netToPay,
    convertedFromQuoteId: quote.id,
    notes: options.notes || quote.notes || `Converti depuis le Devis N° ${quote.id}`,
  };

  // 3. Commit atomically via batch
  const batch = writeBatch(firestore);

  // Set new invoice
  const invoiceDocRef = doc(firestore, "invoices", nextInvoiceId);
  batch.set(invoiceDocRef, newInvoiceData);

  // Mark quote as converted
  const quoteDocRef = doc(firestore, "quotes", quote.id);
  batch.update(quoteDocRef, {
    status: "converted",
    convertedInvoiceId: nextInvoiceId,
    convertedAt: now.toISOString()
  });

  await batch.commit();

  return nextInvoiceId;
}
