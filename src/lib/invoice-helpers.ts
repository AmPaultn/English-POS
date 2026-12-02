import {
  doc,
  runTransaction,
  arrayUnion,
  arrayRemove,
  setDoc,
  updateDoc
} from "firebase/firestore";
import { db } from "@/firebase/config";

/**
 * Generates the next sequential invoice number for the current year.
 * Checks for recycled numbers first, then increments counter if none are available.
 * @returns {Promise<string>} The next invoice number in the format YYYY-XXXXXXXX.
 */
export async function getNextInvoiceNumber(): Promise<string> {
  const now = new Date();
  const year = now.getFullYear();
  const counterRef = doc(db, "invoiceCounters", year.toString());

  try {
    const newInvoiceNumber = await runTransaction(db, async (transaction) => {
      const counterDoc = await transaction.get(counterRef);

      if (!counterDoc.exists()) {
        // First invoice of the year
        transaction.set(counterRef, { count: 1, year: year, recycledNumbers: [] });
        return `${year}-00000001`;
      }

      const data = counterDoc.data();
      const recycledNumbers = data.recycledNumbers || [];

      if (recycledNumbers.length > 0) {
        // Pop the lowest available recycled number
        const sortedRecycled = [...recycledNumbers].sort();
        const numberToReuse = sortedRecycled[0];
        
        // Remove it from the array using arrayRemove for safety
        transaction.update(counterRef, {
          recycledNumbers: arrayRemove(numberToReuse)
        });
        
        return numberToReuse;
      }

      // No recycled numbers, increment the count
      const nextNumber = data.count + 1;
      transaction.update(counterRef, { count: nextNumber });

      const paddedNumber = nextNumber.toString().padStart(8, "0");
      return `${year}-${paddedNumber}`;
    });
    return newInvoiceNumber;
  } catch (error) {
    console.error("Transaction failed: ", error);
    throw new Error("Failed to generate new invoice number.");
  }
}

/**
 * Recycles an invoice number by pushing it to the recycled numbers queue.
 * @param invoiceNumber The invoice number to recycle (e.g., YYYY-XXXXXXXX)
 */
export async function recycleInvoiceNumber(invoiceNumber: string): Promise<void> {
  if (!invoiceNumber) return;
  const [yearStr, numberStr] = invoiceNumber.split('-');
  if (!yearStr || !numberStr) return;

  const counterRef = doc(db, "invoiceCounters", yearStr);
  
  try {
    await updateDoc(counterRef, {
      recycledNumbers: arrayUnion(invoiceNumber)
    });
  } catch (error) {
    // Document might not exist if it's edge case, create it merged.
    await setDoc(counterRef, {
      count: parseInt(numberStr, 10),
      year: parseInt(yearStr, 10),
      recycledNumbers: [invoiceNumber]
    }, { merge: true });
  }
}
