'use client';

import { useState, useEffect } from 'react';
import { useFirestore } from '@/firebase';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import type { DeskAreaConfig } from '@/lib/types';

export const DEFAULT_DESK_AREAS: DeskAreaConfig[] = [
  {
    id: 'open_space',
    name: 'Open Space',
    subtitle: 'General Area',
    capacity: 26,
    color: 'blue',
  },
  {
    id: 'focus_room',
    name: 'Focus Room',
    subtitle: 'Quiet Area',
    capacity: 12,
    color: 'purple',
  },
];

export function useDeskAreas() {
  const firestore = useFirestore();
  const [deskAreas, setDeskAreas] = useState<DeskAreaConfig[]>(DEFAULT_DESK_AREAS);
  const [promptAfterCheckout, setPromptAfterCheckout] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    if (!firestore) {
      setIsLoading(false);
      return;
    }

    const unsub = onSnapshot(
      doc(firestore, 'settings', 'space-capacity'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          if (typeof data.promptAfterCheckout === 'boolean') {
            setPromptAfterCheckout(data.promptAfterCheckout);
          } else {
            setPromptAfterCheckout(true);
          }

          if (Array.isArray(data.areas) && data.areas.length > 0) {
            setDeskAreas(data.areas as DeskAreaConfig[]);
          } else {
            // Backward compatibility with legacy openSpaceDesks / focusRoomDesks fields
            const openCap = data.openSpaceDesks ?? 26;
            const focusCap = data.focusRoomDesks ?? 12;
            setDeskAreas([
              {
                id: 'open_space',
                name: 'Open Space',
                subtitle: 'General Area',
                capacity: Number(openCap) || 0,
                color: 'blue',
              },
              {
                id: 'focus_room',
                name: 'Focus Room',
                subtitle: 'Quiet Area',
                capacity: Number(focusCap) || 0,
                color: 'purple',
              },
            ]);
          }
        } else {
          setDeskAreas(DEFAULT_DESK_AREAS);
          setPromptAfterCheckout(true);
        }
        setIsLoading(false);
      },
      (err) => {
        console.warn('Could not load desk areas, using defaults:', err);
        setIsLoading(false);
      }
    );

    return () => unsub();
  }, [firestore]);

  const saveDeskAreas = async (
    nextAreas: DeskAreaConfig[],
    nextPromptAfterCheckout: boolean = promptAfterCheckout
  ) => {
    if (!firestore) return;
    // Also keep openSpaceDesks and focusRoomDesks synced for backward compatibility
    const openArea = nextAreas.find((a) => a.id === 'open_space') || nextAreas[0];
    const focusArea = nextAreas.find((a) => a.id === 'focus_room') || nextAreas[1];

    await setDoc(
      doc(firestore, 'settings', 'space-capacity'),
      {
        areas: nextAreas,
        promptAfterCheckout: nextPromptAfterCheckout,
        openSpaceDesks: openArea ? Number(openArea.capacity) || 0 : 0,
        focusRoomDesks: focusArea ? Number(focusArea.capacity) || 0 : 0,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  };

  const getDeskAreaName = (areaId?: string | null) => {
    if (!areaId) return deskAreas[0]?.name || 'Open Space';
    const found = deskAreas.find((a) => a.id === areaId);
    if (found) return found.name;
    if (areaId === 'open_space') return 'Open Space';
    if (areaId === 'focus_room') return 'Focus Room';
    return areaId;
  };

  return {
    deskAreas,
    promptAfterCheckout,
    isLoading,
    saveDeskAreas,
    getDeskAreaName,
  };
}
