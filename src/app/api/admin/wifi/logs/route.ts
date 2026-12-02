import { NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/admin-auth';
import { getAdminDb } from '@/firebase/admin';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/wifi/logs
 * Returns recent captive portal connection & revocation logs.
 */
export async function GET(req: Request) {
  const adminUser = await verifyAdminRequest(req);
  if (!adminUser) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const adminDb = getAdminDb();
    const snap = await adminDb
      .collection('wifi_portal_logs')
      .orderBy('timestamp', 'desc')
      .limit(50)
      .get();

    const logs = snap.docs.map((d) => {
      const data = d.data() as any;
      return {
        id: d.id,
        ...data,
        timestamp: data.timestamp?.toDate ? data.timestamp.toDate().toISOString() : data.timestamp,
      };
    });

    return NextResponse.json({ success: true, logs });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message, logs: [] }, { status: 500 });
  }
}
