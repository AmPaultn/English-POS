'use client';

import { useState, useEffect } from 'react';
import { useFirestore } from '@/firebase';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import type { CashboxCheckpointConfig } from '@/lib/types';

export const DEFAULT_CASHBOX_CHECKPOINTS: CashboxCheckpointConfig[] = [
  {
    id: 'cp_opening',
    name: 'Morning Opening',
    time: '07:30',
    type: 'opening',
    isCloseout: false,
  },
  {
    id: 'cp_midday',
    name: 'Mid-Day Handover',
    time: '14:30',
    type: 'midday',
    isCloseout: false,
  },
  {
    id: 'cp_evening',
    name: 'Evening Closeout',
    time: '20:00',
    type: 'evening',
    isCloseout: true,
  },
];

export function formatCheckpointTime12h(time24: string): string {
  if (!time24 || !time24.includes(':')) return time24 || '';
  const [hStr, mStr] = time24.split(':');
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  if (isNaN(h) || isNaN(m)) return time24;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

export function timeToDecimalHours(time24: string): number {
  if (!time24 || !time24.includes(':')) return 0;
  const [hStr, mStr] = time24.split(':');
  const h = parseInt(hStr, 10) || 0;
  const m = parseInt(mStr, 10) || 0;
  return h + m / 60;
}

export function useCashboxCheckpoints() {
  const firestore = useFirestore();
  const [checkpoints, setCheckpoints] = useState<CashboxCheckpointConfig[]>(
    DEFAULT_CASHBOX_CHECKPOINTS
  );
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    if (!firestore) {
      setIsLoading(false);
      return;
    }

    const unsub = onSnapshot(
      doc(firestore, 'settings', 'cashbox-checkpoints'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          if (Array.isArray(data.checkpoints) && data.checkpoints.length > 0) {
            setCheckpoints(data.checkpoints as CashboxCheckpointConfig[]);
          } else {
            setCheckpoints(DEFAULT_CASHBOX_CHECKPOINTS);
          }
        } else {
          setCheckpoints(DEFAULT_CASHBOX_CHECKPOINTS);
        }
        setIsLoading(false);
      },
      (err) => {
        console.warn('Could not load cashbox checkpoints, using defaults:', err);
        setIsLoading(false);
      }
    );

    return () => unsub();
  }, [firestore]);

  const saveCheckpoints = async (nextCheckpoints: CashboxCheckpointConfig[]) => {
    if (!firestore) return;
    await setDoc(
      doc(firestore, 'settings', 'cashbox-checkpoints'),
      {
        checkpoints: nextCheckpoints,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  };

  return { checkpoints, isLoading, saveCheckpoints };
}
