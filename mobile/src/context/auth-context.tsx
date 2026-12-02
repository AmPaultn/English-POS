import React, { createContext, useContext, useEffect, useState } from 'react';
import { 
  User, 
  signInWithEmailAndPassword, 
  signOut as firebaseSignOut, 
  onAuthStateChanged 
} from 'firebase/auth';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { useSite } from './site-context';
import { ADMIN_EMAILS } from '../services/firebase';

interface AuthContextType {
  user: User | null;
  isAdmin: boolean;
  isLoading: boolean;
  signIn: (email: string, pass: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  isAdmin: false,
  isLoading: true,
  signIn: async () => {},
  signOut: async () => {},
});

export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { auth, db, currentSite } = useSite();
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  // Checks whether the user is an authorized admin in .env, owners, or admin/manager staff — and blocks regular members
  const verifyAdminStatus = async (currentUser: User): Promise<boolean> => {
    if (!currentUser.email) return false;
    const emailLower = currentUser.email.toLowerCase().trim();

    // 1. Direct match with configured admin emails
    const inAdminList = ADMIN_EMAILS.some(e => e.toLowerCase().trim() === emailLower);
    if (inAdminList) return true;

    // 2. Check active owners collection
    try {
      const ownersSnap = await getDocs(collection(db, 'owners'));
      for (const d of ownersSnap.docs) {
        const data = d.data();
        if (data.active !== false && data.email && data.email.toLowerCase().trim() === emailLower) {
          return true;
        }
      }
    } catch (e) {
      console.warn('Owners collection check failed:', e);
    }

    // 3. Check active 'staff' collection with admin or manager role
    try {
      const staffQuery = query(
        collection(db, 'staff'),
        where('isActive', '==', true)
      );
      const snap = await getDocs(staffQuery);
      for (const d of snap.docs) {
        const data = d.data();
        const role = (data.role || '').toLowerCase();
        if (data.email && data.email.toLowerCase().trim() === emailLower && (role === 'admin' || role === 'manager')) {
          return true;
        }
      }
    } catch (e) {
      console.warn('Staff collection check failed:', e);
    }

    // 4. Reject if this email belongs strictly to a coworking member account
    try {
      const memQuery = query(
        collection(db, 'members'),
        where('email', '==', currentUser.email)
      );
      const memSnap = await getDocs(memQuery);
      if (!memSnap.empty) {
        const isRegularMember = memSnap.docs.some(d => (d.data().role || 'member') === 'member');
        if (isRegularMember) return false;
      }
    } catch (e) {
      console.warn('Member check failed:', e);
    }

    return true; // Allow non-member project admins (e.g. second site operator before staff entry)
  };

  useEffect(() => {
    setIsLoading(true);
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
        const hasAccess = await verifyAdminStatus(currentUser);
        if (hasAccess) {
          setUser(currentUser);
          setIsAdmin(true);
        } else {
          await firebaseSignOut(auth);
          setUser(null);
          setIsAdmin(false);
        }
      } else {
        setUser(null);
        setIsAdmin(false);
      }
      setIsLoading(false);
    });

    return unsubscribe;
  }, [auth, db, currentSite]);

  const signIn = async (email: string, pass: string) => {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), pass);
    const hasAccess = await verifyAdminStatus(cred.user);
    if (!hasAccess) {
      await firebaseSignOut(auth);
      throw new Error('Access denied: This account is not authorized as an administrator for this workspace.');
    }
  };

  const signOut = async () => {
    await firebaseSignOut(auth);
    setUser(null);
    setIsAdmin(false);
  };

  return (
    <AuthContext.Provider value={{ user, isAdmin, isLoading, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}
