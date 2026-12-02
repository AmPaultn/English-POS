import { NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/admin-auth';
import { getAdminDb } from '@/firebase/admin';
import { loadOmadaConfig, unauthorizeOmadaClient } from '@/lib/omada';
import { normalizeMacAddress } from '@/lib/wifi-codes';

export const dynamic = 'force-dynamic';

/**
 * POST /api/admin/wifi/unauth
 * Disconnects/unauthorizes a specific clientMac OR all active MACs for a checked-out member.
 */
export async function POST(req: Request) {
  const adminUser = await verifyAdminRequest(req);
  if (!adminUser) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { clientMac, memberId, onlyIfAutoRevoke = false } = await req.json();
    const adminDb = getAdminDb();
    const cfg = await loadOmadaConfig();

    if (onlyIfAutoRevoke && (!cfg.isEnabled || !cfg.revokeOnCheckout)) {
      return NextResponse.json({ success: true, skipped: true });
    }

    if (!cfg.controllerUrl) {
      return NextResponse.json({ success: false, error: 'Omada controller URL not configured.' }, { status: 400 });
    }

    const macsToRevoke: string[] = [];
    let memberName = '';

    if (clientMac) {
      macsToRevoke.push(normalizeMacAddress(clientMac));
    }

    if (memberId && adminDb) {
      const mSnap = await adminDb.collection('members').doc(memberId).get();
      if (mSnap.exists) {
        const mData = mSnap.data() as any;
        memberName = mData.name || '';
        const list = Array.isArray(mData.wifiAuthorizedMacs) ? mData.wifiAuthorizedMacs : [];
        list.forEach((entry: any) => {
          if (entry?.mac) macsToRevoke.push(normalizeMacAddress(entry.mac));
        });
      }
    }

    const uniqueMacs = Array.from(new Set(macsToRevoke));
    const results: { mac: string; ok: boolean; error?: string }[] = [];

    for (const mac of uniqueMacs) {
      try {
        await unauthorizeOmadaClient(mac);
        results.push({ mac, ok: true });
        if (adminDb) {
          await adminDb.collection('wifi_portal_logs').add({
            timestamp: new Date(),
            status: 'revoked',
            clientMac: mac,
            memberId: memberId || '',
            memberName,
            message: `Disconnected by ${adminUser.email}`,
          });
        }
      } catch (e: any) {
        results.push({ mac, ok: false, error: e.message });
      }
    }

    if (memberId && adminDb) {
      await adminDb
        .collection('members')
        .doc(memberId)
        .update({ wifiAuthorizedMacs: [] })
        .catch(() => {});
    }

    return NextResponse.json({
      success: true,
      revokedCount: results.filter((r) => r.ok).length,
      results,
    });
  } catch (err: any) {
    console.error('Wi-Fi unauthorize error:', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to disconnect Wi-Fi client.' },
      { status: 500 }
    );
  }
}
