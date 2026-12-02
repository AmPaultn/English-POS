'use client';

import { useState, useEffect } from 'react';
import { useFirestore } from '@/firebase';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import type { ResourceTypeConfig } from '@/lib/types';

export const DEFAULT_RESOURCE_TYPES: ResourceTypeConfig[] = [
  { id: 'office', label: 'Private Office', quotaCategory: 'none' },
  { id: 'meeting', label: 'Meeting Room (Small)', quotaCategory: 'meeting' },
  { id: 'conference', label: 'Conference Room (Large)', quotaCategory: 'conference' },
  { id: 'booth', label: 'Phone Booth / Call Box', quotaCategory: 'booth' },
];

export function useResourceTypes() {
  const firestore = useFirestore();
  const [resourceTypes, setResourceTypes] = useState<ResourceTypeConfig[]>(
    DEFAULT_RESOURCE_TYPES
  );
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    if (!firestore) {
      setIsLoading(false);
      return;
    }

    const unsub = onSnapshot(
      doc(firestore, 'settings', 'resource-types'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          if (Array.isArray(data.types) && data.types.length > 0) {
            setResourceTypes(data.types as ResourceTypeConfig[]);
          } else {
            setResourceTypes(DEFAULT_RESOURCE_TYPES);
          }
        } else {
          setResourceTypes(DEFAULT_RESOURCE_TYPES);
        }
        setIsLoading(false);
      },
      (err) => {
        console.warn('Could not load resource types, using defaults:', err);
        setIsLoading(false);
      }
    );

    return () => unsub();
  }, [firestore]);

  const saveResourceTypes = async (nextTypes: ResourceTypeConfig[]) => {
    if (!firestore) return;
    await setDoc(
      doc(firestore, 'settings', 'resource-types'),
      {
        types: nextTypes,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  };

  const getResourceTypeLabel = (typeId?: string) => {
    if (!typeId) return 'Space';
    const found = resourceTypes.find((t) => t.id === typeId);
    return found ? found.label : typeId;
  };

  return {
    resourceTypes,
    isLoading,
    saveResourceTypes,
    getResourceTypeLabel,
  };
}
