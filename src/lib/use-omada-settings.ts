'use client';

import { useEffect, useState } from 'react';
import { doc, getDoc, onSnapshot, type Firestore } from 'firebase/firestore';
import { useFirestore } from '@/firebase';

export interface OmadaFeatureStatus {
  isEnabled: boolean;
  revokeOnCheckout: boolean;
}

const DEFAULT_OMADA_STATUS: OmadaFeatureStatus = {
  isEnabled: false,
  revokeOnCheckout: true,
};

function parseOmadaStatus(data?: Record<string, any>): OmadaFeatureStatus {
  if (!data) return DEFAULT_OMADA_STATUS;
  return {
    isEnabled: data.isEnabled === true,
    revokeOnCheckout: data.revokeOnCheckout !== false,
  };
}

/**
 * Reads the current coworking space's Omada Wi-Fi toggle flags once from `settings/omada`.
 */
export async function fetchOmadaStatus(firestore: Firestore): Promise<OmadaFeatureStatus> {
  try {
    const snap = await getDoc(doc(firestore, 'settings', 'omada'));
    return snap.exists() ? parseOmadaStatus(snap.data()) : DEFAULT_OMADA_STATUS;
  } catch {
    return DEFAULT_OMADA_STATUS;
  }
}

/**
 * Subscribes to the current space's `settings/omada` enable/disable flags.
 */
export function useOmadaStatus(): OmadaFeatureStatus & { isLoading: boolean } {
  const firestore = useFirestore();
  const [status, setStatus] = useState<OmadaFeatureStatus>(DEFAULT_OMADA_STATUS);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    if (!firestore) {
      setIsLoading(false);
      return;
    }

    const unsub = onSnapshot(
      doc(firestore, 'settings', 'omada'),
      (snap) => {
        setStatus(snap.exists() ? parseOmadaStatus(snap.data()) : DEFAULT_OMADA_STATUS);
        setIsLoading(false);
      },
      () => {
        setStatus(DEFAULT_OMADA_STATUS);
        setIsLoading(false);
      }
    );

    return () => unsub();
  }, [firestore]);

  return { ...status, isLoading };
}
