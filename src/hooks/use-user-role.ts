'use client';

import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  query,
  updateDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import { useFirestore, useUser } from '@/firebase';
import type { Staff } from '@/lib/types';

export type UserRole = 'admin' | 'teacher' | 'student' | null;

export function isAdminEmail(email?: string | null): boolean {
  const normalized = email?.trim().toLowerCase();
  if (!normalized) return false;
  const adminEmails = (process.env.NEXT_PUBLIC_ADMIN_EMAILS || '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  return adminEmails.includes(normalized);
}

/**
 * Resolves an active Staff record with `role === 'teacher'` for the authenticated user
 * using single-field equality queries (no composite Firestore index required).
 */
export async function resolveTeacherForUser(
  firestore: Firestore,
  user: User
): Promise<Staff | null> {
  const staffRef = collection(firestore, 'staff');

  // 1. Check authUid first
  const byUidSnap = await getDocs(query(staffRef, where('authUid', '==', user.uid)));
  const uidDoc = byUidSnap.docs.find((snap) => {
    const data = snap.data() as Partial<Staff>;
    return data.role === 'teacher' && data.isActive !== false;
  });
  if (uidDoc) {
    return { ...(uidDoc.data() as Staff), id: uidDoc.id };
  }

  // 2. Fallback to lowercased email match and auto-link authUid
  const normalizedEmail = user.email?.trim().toLowerCase();
  if (!normalizedEmail) return null;

  const byEmailSnap = await getDocs(query(staffRef, where('email', '==', normalizedEmail)));
  const emailDoc = byEmailSnap.docs.find((snap) => {
    const data = snap.data() as Partial<Staff>;
    return data.role === 'teacher' && data.isActive !== false;
  });
  if (!emailDoc) return null;

  const teacherData = { ...(emailDoc.data() as Staff), id: emailDoc.id };
  if (teacherData.authUid !== user.uid) {
    try {
      await updateDoc(doc(firestore, 'staff', emailDoc.id), { authUid: user.uid });
      teacherData.authUid = user.uid;
    } catch (err) {
      console.warn('Could not auto-link teacher authUid:', err);
    }
  }

  return teacherData;
}

export function useUserRole(): {
  role: UserRole;
  isAdmin: boolean;
  isTeacher: boolean;
  teacherProfile: Staff | null;
  isRoleLoading: boolean;
} {
  const { user, isUserLoading } = useUser();
  const firestore = useFirestore();

  const [teacherProfile, setTeacherProfile] = useState<Staff | null>(null);
  const [resolvedUid, setResolvedUid] = useState<string | null>(null);

  const syncIsAdmin = Boolean(user && isAdminEmail(user.email));
  const isRoleLoading = isUserLoading || (Boolean(user) && resolvedUid !== user?.uid);
  const effectiveTeacher = user && resolvedUid === user.uid ? teacherProfile : null;

  useEffect(() => {
    if (isUserLoading) {
      return;
    }

    if (!user) {
      setTeacherProfile(null);
      setResolvedUid(null);
      return;
    }

    if (!firestore) {
      setTeacherProfile(null);
      setResolvedUid(user.uid);
      return;
    }

    let cancelled = false;

    resolveTeacherForUser(firestore, user)
      .then((matchedTeacher) => {
        if (cancelled) return;
        setTeacherProfile(matchedTeacher);
      })
      .catch((err) => {
        if (cancelled) return;
        console.warn('Failed to resolve teacher profile:', err);
        setTeacherProfile(null);
      })
      .finally(() => {
        if (!cancelled) {
          setResolvedUid(user.uid);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [user, isUserLoading, firestore]);

  const role: UserRole = !user
    ? null
    : syncIsAdmin
      ? 'admin'
      : effectiveTeacher
        ? 'teacher'
        : 'student';

  return {
    role,
    isAdmin: syncIsAdmin,
    isTeacher: Boolean(effectiveTeacher),
    teacherProfile: effectiveTeacher,
    isRoleLoading,
  };
}
