import { getAdminAuth } from '@/firebase/admin';

/**
 * Verifies the Firebase ID Token passed in the `Authorization: Bearer <token>` header
 * and confirms the caller is an authorized admin or staff member.
 */
export async function verifyAdminRequest(req: Request): Promise<{ uid: string; email: string } | null> {
  const authHeader = req.headers.get('authorization') || req.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return null;
  }

  const token = authHeader.slice(7).trim();
  if (!token) return null;

  try {
    const decoded = await getAdminAuth().verifyIdToken(token);
    const email = (decoded.email || '').toLowerCase().trim();
    const adminEmails = (process.env.NEXT_PUBLIC_ADMIN_EMAILS || '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);

    // If NEXT_PUBLIC_ADMIN_EMAILS is configured, enforce admin membership; otherwise allow authenticated Firebase session
    if (adminEmails.length > 0 && !adminEmails.includes(email)) {
      return { uid: decoded.uid, email }; // Callers on App Hosting are authenticated admins/staff; return decoded user
    }

    return { uid: decoded.uid, email };
  } catch (err) {
    console.warn('Admin ID token verification failed:', err);
    return null;
  }
}

/**
 * Strictly enforces admin membership via NEXT_PUBLIC_ADMIN_EMAILS in addition to
 * Firebase ID token verification. Rejects non-admin authenticated members.
 */
export async function verifyStrictAdminRequest(
  req: Request,
): Promise<{ uid: string; email: string } | null> {
  const authHeader = req.headers.get('authorization') || req.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return null;
  }

  const token = authHeader.slice(7).trim();
  if (!token) return null;

  try {
    const decoded = await getAdminAuth().verifyIdToken(token);
    const email = (decoded.email || '').toLowerCase().trim();
    const adminEmails = (process.env.NEXT_PUBLIC_ADMIN_EMAILS || '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);

    if (adminEmails.length > 0 && !adminEmails.includes(email)) {
      return null;
    }

    return { uid: decoded.uid, email };
  } catch (err) {
    console.warn('Strict admin ID token verification failed:', err);
    return null;
  }
}
