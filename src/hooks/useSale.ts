'use client';

import { useState } from 'react';
import { useFirestore, useUser } from '@/firebase';
import { collection, serverTimestamp, doc, getDoc, writeBatch, increment } from 'firebase/firestore';
import type { Sale, Product, SaleItem, Transaction, Member, TransactionCategory } from '@/lib/types';
import { useToast } from './use-toast';

export function useSale() {
  const [isCreatingSale, setIsCreatingSale] = useState(false);
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  const createSale = async (saleData: Omit<Sale, 'id' | 'timestamp'>, cartItems: SaleItem[]): Promise<Sale | null> => {
    if (!firestore) {
      toast({
        variant: 'destructive',
        title: 'Error',
        description: 'Firestore is not initialized.',
      });
      return null;
    }
    if (!user) {
      toast({
        variant: 'destructive',
        title: 'Error',
        description: 'You must be logged in to record a sale.',
      });
      return null;
    }

    setIsCreatingSale(true);

    try {
      const batch = writeBatch(firestore);
      const saleDocRef = doc(collection(firestore, 'sales'));
      const pointsEarned = saleData.discountAmount && saleData.discountAmount > 0 ? 0 : (saleData.amount * 0.05);

      const fullSaleData: Omit<Sale, 'id'> = {
        ...saleData,
        cart: cartItems,
        timestamp: serverTimestamp(),
        pointsEarned,
      };

      let primaryCategory: TransactionCategory = 'Tuition Revenue';
      let hasTuition = false;
      let hasCoaching = false;
      let hasMaterials = false;

      for (const item of cartItems) {
        const productRef = doc(firestore, 'saleableItems', item.productId);
        const productSnap = await getDoc(productRef);
        if (productSnap.exists()) {
          const productData = productSnap.data() as Product;
          if (productData.trackStock) {
            batch.update(productRef, {
              stockCount: increment(-item.quantity),
            });
          }

          const t = (productData.type || '').toLowerCase();
          if (t.includes('coach')) hasCoaching = true;
          else if (t.includes('group') || t.includes('course') || t.includes('pass')) hasTuition = true;
          else if (t.includes('book') || t.includes('material') || t.includes('exam') || t.includes('reg')) hasMaterials = true;
        }
      }

      if (hasCoaching && !hasTuition) primaryCategory = 'Coaching Revenue';
      else if (hasMaterials && !hasTuition && !hasCoaching) primaryCategory = 'Materials & Exam Fees';
      else if (!hasTuition && !hasCoaching && !hasMaterials) primaryCategory = 'Sales';

      if (saleData.memberId) {
        const memberRef = doc(firestore, 'members', saleData.memberId);
        const memberSnap = await getDoc(memberRef);
        if (memberSnap.exists()) {
          const memberData = memberSnap.data() as Member;
          if (memberData.email) fullSaleData.memberEmail = memberData.email;
        }
        const pointsChange = pointsEarned - (saleData.pointsRedeemed || 0);
        batch.update(memberRef, {
          loyaltyPoints: increment(pointsChange),
        });
      }

      batch.set(saleDocRef, fullSaleData);

      if (saleData.amount > 0) {
        const transactionRef = doc(collection(firestore, 'transactions'));
        const paymentAccount = saleData.paymentMethod === 'Cash' ? 'Cash Box' : 'Bank Account';

        const transactionData: Omit<Transaction, 'id'> = {
          date: serverTimestamp(),
          amount: saleData.amount,
          type: 'credit',
          category: primaryCategory,
          referenceId: saleDocRef.id,
          reconciled: paymentAccount !== 'Bank Account',
          paymentAccount,
          description: `Tuition / POS Sale to ${fullSaleData.memberName || 'Walk-in Student'}`,
        };
        batch.set(transactionRef, transactionData);
      }

      await batch.commit();

      toast({
        title: 'Payment Recorded',
        description: 'Sale and ledger transaction saved successfully.',
      });

      return {
        id: saleDocRef.id,
        ...fullSaleData,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      console.error('Error creating sale:', error);
      toast({
        variant: 'destructive',
        title: 'Error recording payment',
        description: error instanceof Error ? error.message : 'An unknown error occurred.',
      });
      return null;
    } finally {
      setIsCreatingSale(false);
    }
  };

  return { createSale, isCreatingSale };
}
