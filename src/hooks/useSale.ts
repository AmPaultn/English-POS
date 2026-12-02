'use client';

import { useState } from 'react';
import { useAuth, useFirestore, useUser } from '@/firebase';
import { collection, serverTimestamp, addDoc, doc, updateDoc, getDoc, writeBatch, increment } from 'firebase/firestore';
import type { Sale, Product, SaleItem, Transaction, Member } from '@/lib/types';
import { generateWifiCode } from '@/lib/wifi-codes';
import { fetchOmadaStatus } from '@/lib/use-omada-settings';
import { useToast } from './use-toast';

export function parseHourlyPassDuration(passName?: string, explicitDurationHours?: number): number | null {
  if (explicitDurationHours && explicitDurationHours > 0) {
    return explicitDurationHours;
  }
  if (!passName) return null;
  const numericMatch = passName.match(/(\d+(?:\.\d+)?)\s*(?:hour|hours|hr|hrs|h)\b/i);
  if (numericMatch) {
    const parsed = parseFloat(numericMatch[1]);
    if (!isNaN(parsed) && parsed > 0) return parsed;
  }
  const wordMap: Record<string, number> = {
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
  };
  const wordMatch = passName.match(/\b(one|two|three|four|five|six|seven|eight)\s*(?:hour|hours|hr|hrs)\b/i);
  if (wordMatch) {
    return wordMap[wordMatch[1].toLowerCase()] || null;
  }
  return null;
}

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
            description: 'You must be logged in to make a sale.',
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
            pointsEarned: pointsEarned,
        };
      
      let passType = '';
      let passDurationHours: number | null = null;
      let linkedDeskAreaId: string | undefined = undefined;
      let isMonthPass = false;
      let isWeekPass = false;
      let isTwoWeekPass = false;
      let isFlexPass = false;
      let flexPassCount = 0;
      let flexPassValidityDays = 180;

      for (const item of cartItems) {
        const productRef = doc(firestore, 'saleableItems', item.productId);
        const productSnap = await getDoc(productRef);
        if (productSnap.exists()) {
            const productData = productSnap.data() as Product;

            // Deduct inventory stock if stock tracking is enabled
            if (productData.trackStock) {
                batch.update(productRef, {
                    stockCount: increment(-item.quantity)
                });
            }

            if (passType) continue;

            if (productData.defaultDeskAreaId) {
                linkedDeskAreaId = productData.defaultDeskAreaId;
            }

            if (productData.type === 'Month Pass' || productData.name.toLowerCase().includes('month')) {
                passType = productData.name;
                isMonthPass = true;
                continue;
            }

            if (productData.type === 'Two Week Pass' || productData.name.toLowerCase().includes('two week pass') || productData.name.toLowerCase().includes('2 week pass')) {
                passType = productData.name;
                isTwoWeekPass = true;
                continue;
            }

            if (productData.type === 'Week Pass' || productData.name.toLowerCase().includes('week pass')) {
                passType = productData.name;
                isWeekPass = true;
                continue;
            }

            if (productData.type === 'Flex Pass' || productData.name.toLowerCase().includes('flex pass') || productData.name.toLowerCase().includes('pack')) {
                passType = productData.name;
                isFlexPass = true;
                flexPassCount = productData.passCount || 10;
                flexPassValidityDays = productData.validityDays || 180;
                continue;
            }
            
            // Catch ANY kind of Day Pass or Hourly Access Pass
            const detectedHours = parseHourlyPassDuration(productData.name, productData.durationHours);
            if (productData.type === 'Day Pass' || productData.name.toLowerCase().includes('day pass') || detectedHours !== null) {
                passType = productData.name;
                if (detectedHours !== null) {
                  passDurationHours = detectedHours;
                } else {
                  passDurationHours = -1; // Sentinel: full-day pass, expires at midnight
                }
                continue;
            }
        }
    }

    const omadaWifiEnabled = passType ? (await fetchOmadaStatus(firestore)).isEnabled : false;

    if (saleData.memberId) {
      const memberRef = doc(firestore, 'members', saleData.memberId);
      const memberUpdate: { [key: string]: any } = {};

      const pointsChange = pointsEarned - (saleData.pointsRedeemed || 0);
      memberUpdate.loyaltyPoints = increment(pointsChange);

      if (passType) {
          const startDate = new Date();
          let endDate = new Date();

          if (passDurationHours === -1) {
              // Full-day pass: expire at midnight tonight
              endDate.setHours(23, 59, 59, 999);
          } else if (passDurationHours && passDurationHours > 0) { 
              endDate = new Date(startDate.getTime() + passDurationHours * 60 * 60 * 1000);
          } else if (isMonthPass) { 
              endDate.setDate(startDate.getDate() + 30);
          } else if (isTwoWeekPass) {
              endDate.setDate(startDate.getDate() + 14);
          } else if (isWeekPass) {
              endDate.setDate(startDate.getDate() + 7);
          } else if (isFlexPass) {
              endDate.setDate(startDate.getDate() + flexPassValidityDays);
              memberUpdate.remainingPasses = increment(flexPassCount);
          }


          let existingWifiCode: string | undefined;
          const memberDoc = await getDoc(memberRef);
          if (memberDoc.exists()) {
            const memberData = memberDoc.data() as Member;
            fullSaleData.memberEmail = memberData.email;
            existingWifiCode = memberData.wifiCode;
            
            // Keep a further future expiry date only for multi-day passes (not when starting a timed hourly/day pass)
            if (memberData.passExpiryDate && !passDurationHours) {
                const currentExpiry = new Date(memberData.passExpiryDate);
                if (currentExpiry > endDate) {
                    endDate = currentExpiry;
                }
            }
            
            if (memberData.walletUrl) {
               fullSaleData.walletUrl = memberData.walletUrl;
            }
          }
          
          const wifiCode = omadaWifiEnabled ? existingWifiCode || generateWifiCode() : undefined;
          memberUpdate.passStartDate = startDate.toISOString();
          memberUpdate.passExpiryDate = endDate.toISOString();
          memberUpdate.passType = passType;
          if (linkedDeskAreaId) {
            memberUpdate.roomAssignment = linkedDeskAreaId;
          }
          if (wifiCode) {
            memberUpdate.wifiCode = wifiCode;
          }
          memberUpdate.isCheckedIn = !!passDurationHours; // Day passes (both full-day and 5hr) auto-check-in
          if (passDurationHours) {
              memberUpdate.checkInTime = new Date().toISOString();
              memberUpdate.checkedInAt = new Date().toISOString();
          }

          fullSaleData.passStartDate = startDate.toISOString();
          fullSaleData.passExpiryDate = endDate.toISOString();
          if (wifiCode) {
            fullSaleData.wifiCode = wifiCode;
          }
      }
      
      batch.update(memberRef, memberUpdate);
      
      if(passType) {
          toast({
              title: 'Membership Updated',
              description: `${saleData.memberName}'s pass has been updated.`
          });
      }
    } 
    // 2. IF THEY ARE A WALK-IN GUEST BUYING A PASS (Auto-create profile for desk tracking)
    else if (passType) {
        const newMemberRef = doc(collection(firestore, 'members'));
        const startDate = new Date();
        let endDate = new Date();

        if (passDurationHours === -1) {
            // Full-day pass: expire at midnight tonight
            endDate.setHours(23, 59, 59, 999);
        } else if (passDurationHours && passDurationHours > 0) { 
            endDate = new Date(startDate.getTime() + passDurationHours * 60 * 60 * 1000);
        } else if (isMonthPass) { 
            endDate.setDate(startDate.getDate() + 30);
        } else if (isTwoWeekPass) {
            endDate.setDate(startDate.getDate() + 14);
        } else if (isWeekPass) {
            endDate.setDate(startDate.getDate() + 7);
        } else if (isFlexPass) {
            endDate.setDate(startDate.getDate() + flexPassValidityDays);
        }


        const wifiCode = omadaWifiEnabled ? generateWifiCode() : undefined;
        const nowIso = new Date().toISOString();
        const guestName = saleData.memberName && saleData.memberName !== 'Imported' ? saleData.memberName : 'Walk-in Guest';
        const newGuestProfile: any = {
            name: guestName,
            email: `guest-${Date.now()}@guest.local`, // Dummy email required by DB
            passType: passType,
            passStartDate: startDate.toISOString(),
            passExpiryDate: endDate.toISOString(),
            ...(linkedDeskAreaId ? { roomAssignment: linkedDeskAreaId } : {}),
            ...(wifiCode ? { wifiCode } : {}),
            isCheckedIn: !!passDurationHours, // Automatically checks them in if it's a day pass!
            ...(passDurationHours ? { checkInTime: nowIso, checkedInAt: nowIso } : {}),
            loyaltyPoints: pointsEarned, // They still earn points in case they register later
            role: 'member',
            createdAt: serverTimestamp()
        };

        if (isFlexPass) {
          newGuestProfile.remainingPasses = flexPassCount;
        }

        batch.set(newMemberRef, newGuestProfile);
        
        // Link this new profile back to the sale record
        fullSaleData.memberId = newMemberRef.id;
        fullSaleData.memberName = guestName;
        fullSaleData.memberEmail = newGuestProfile.email;
        fullSaleData.passStartDate = startDate.toISOString();
        fullSaleData.passExpiryDate = endDate.toISOString();
        if (wifiCode) {
          fullSaleData.wifiCode = wifiCode;
        }

        toast({
            title: 'Guest Checked In',
            description: `A temporary profile was created to track ${guestName}'s desk usage.`
        });
    }

      // Add the sale to the batch
      batch.set(saleDocRef, fullSaleData); 

      // Create and add the corresponding ledger transaction to the batch
      // Only create a transaction if there was a monetary exchange
      if (saleData.amount > 0) {
        const transactionRef = doc(collection(firestore, 'transactions'));
        
        const paymentAccount = saleData.paymentMethod === 'Cash' ? 'Cash Box' : 'Bank Account';

        const transactionData: Omit<Transaction, 'id'> = {
            date: serverTimestamp(),
            amount: saleData.amount, // This is the final amount AFTER discount
            type: 'credit',
            category: 'Sales',
            referenceId: saleDocRef.id,
            reconciled: paymentAccount !== 'Bank Account', // Cash/Owner is considered reconciled
            paymentAccount: paymentAccount,
            description: `Sale to ${fullSaleData.memberName || 'Walk-in'}`,
        };
        batch.set(transactionRef, transactionData);
      }


      await batch.commit(); // Commit all writes at once


      toast({
        title: 'Success',
        description: 'Sale completed successfully.',
      });
      
      return {
          id: saleDocRef.id,
          ...fullSaleData,
          timestamp: new Date().toISOString() 
      };

    } catch (error) {
      console.error('Error creating sale:', error);
      toast({
        variant: 'destructive',
        title: 'Error creating sale',
        description:
          error instanceof Error ? error.message : 'An unknown error occurred.',
      });
      return null;
    } finally {
      setIsCreatingSale(false);
    }
  };

  return { createSale, isCreatingSale };
}
