'use client';

import { useState, useEffect } from 'react';
import { useFirestore } from '@/firebase';
import { doc, onSnapshot } from 'firebase/firestore';
import { APP_CONFIG, AppConfig } from './app-config';

export function useBusinessConfig(): { config: AppConfig; isLoading: boolean } {
  const firestore = useFirestore();
  const [config, setConfig] = useState<AppConfig>(APP_CONFIG);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    if (!firestore) {
      setIsLoading(false);
      return;
    }

    const unsub = onSnapshot(
      doc(firestore, 'settings', 'business'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setConfig({
            business: {
              ...APP_CONFIG.business,
              ...(data.business || {}),
            },
            currency: {
              ...APP_CONFIG.currency,
              ...(data.currency || {}),
            },
            tax: {
              ...APP_CONFIG.tax,
              ...(data.tax || {}),
            },
          });
        }
        setIsLoading(false);
      },
      (err) => {
        console.warn('Could not subscribe to settings/business:', err);
        setIsLoading(false);
      }
    );

    return () => unsub();
  }, [firestore]);

  return { config, isLoading };
}
