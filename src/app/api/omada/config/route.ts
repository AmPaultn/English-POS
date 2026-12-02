import { NextResponse } from 'next/server';
import { getAdminDb } from '@/firebase/admin';
import { loadOmadaConfig } from '@/lib/omada';
import { APP_CONFIG } from '@/lib/app-config';

export const dynamic = 'force-dynamic';

/**
 * GET /api/omada/config
 * Returns non-sensitive portal branding & public settings for the Captive Portal screen.
 */
export async function GET() {
  try {
    const omadaCfg = await loadOmadaConfig();
    let businessName = APP_CONFIG.business.name;
    let businessPhone = APP_CONFIG.business.phone;

    try {
      const adminDb = getAdminDb();
      const bizSnap = await adminDb.collection('settings').doc('business').get();
      if (bizSnap.exists) {
        const b = bizSnap.data()?.business || {};
        if (b.name) businessName = b.name;
        if (b.phone) businessPhone = b.phone;
      }
    } catch {
      // Fallback to APP_CONFIG defaults
    }

    return NextResponse.json({
      businessName,
      isEnabled: omadaCfg.isEnabled,
      ssidName: omadaCfg.ssidName || 'Guest Wi-Fi',
      welcomeTitle: omadaCfg.welcomeTitle || `${businessName} Wi-Fi`,
      supportPhone: omadaCfg.supportPhone || businessPhone || '',
      fallbackRedirectUrl: omadaCfg.fallbackRedirectUrl || 'https://www.google.com',
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        businessName: APP_CONFIG.business.name,
        isEnabled: false,
        ssidName: 'Guest Wi-Fi',
        welcomeTitle: `${APP_CONFIG.business.name} Wi-Fi`,
        supportPhone: '',
        fallbackRedirectUrl: 'https://www.google.com',
      },
      { status: 200 }
    );
  }
}
