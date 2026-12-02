'use client';

import { useState, useEffect } from 'react';
import { useFirestore } from '@/firebase';
import { doc, onSnapshot } from 'firebase/firestore';
import { DEFAULT_PAYROLL_CONFIG, PayrollConfig } from './payroll-config';

export function usePayrollConfig(): { config: PayrollConfig; isLoading: boolean } {
  const firestore = useFirestore();
  const [config, setConfig] = useState<PayrollConfig>(DEFAULT_PAYROLL_CONFIG);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    if (!firestore) {
      setIsLoading(false);
      return;
    }

    const unsub = onSnapshot(
      doc(firestore, 'settings', 'payroll'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<PayrollConfig>;
          setConfig((prev) => ({
            systemLabel: data.systemLabel ?? prev.systemLabel,
            taxItems: data.taxItems ?? prev.taxItems,
            incomeTax: {
              ...prev.incomeTax,
              ...(data.incomeTax || {}),
            },
            solidarityTax: {
              ...prev.solidarityTax,
              ...(data.solidarityTax || {}),
            },
            paySlip: {
              ...prev.paySlip,
              ...(data.paySlip || {}),
            },
          }));
        }
        setIsLoading(false);
      },
      (err) => {
        console.warn('Could not subscribe to settings/payroll:', err);
        setIsLoading(false);
      }
    );

    return () => unsub();
  }, [firestore]);

  return { config, isLoading };
}
