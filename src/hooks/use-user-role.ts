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

  const [role, setRole] = useState<UserRole>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [teacherProfile, setTeacherProfile] = useState<Staff | null>(null);
  const [isRoleLoading, setIsRoleLoading] = useState(true);

  useEffect(() => {
    if (isUserLoading) {
      setIsRoleLoading(true);
      return;
    }

    if (!user) {
      setRole(null);
      setIsAdmin(false);
      setTeacherProfile(null);
      setIsRoleLoading(false);
      return;
    }

    const admin = isAdminEmail(user.email);
    setIsAdmin(admin);

    if (!firestore) {
      setTeacherProfile(null);
      setRole(admin ? 'admin' : 'student');
      setIsRoleLoading(false);
      return;
    }

    let cancelled = false;
    setIsRoleLoading(true);

    resolveTeacherForUser(firestore, user)
      .then((matchedTeacher) => {
        if (cancelled) return;
        setTeacherProfile(matchedTeacher);
        setRole(admin ? 'admin' : matchedTeacher ? 'teacher' : 'student');
      })
      .catch((err) => {
        if (cancelled) return;
        console.warn('Failed to resolve teacher profile:', err);
        setTeacherProfile(null);
        setRole(admin ? 'admin' : 'student');
      })
      .finally(() => {
        if (!cancelled) {
          setIsRoleLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [user, isUserLoading, firestore]);

  return {
    role,
    isAdmin,
    isTeacher: Boolean(teacherProfile),
    teacherProfile,
    isRoleLoading,
  };
}
