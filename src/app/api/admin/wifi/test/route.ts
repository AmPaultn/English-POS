import { NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/admin-auth';
import { testOmadaConnectivity } from '@/lib/omada';

export const dynamic = 'force-dynamic';

/**
 * POST /api/admin/wifi/test
 * Tests live connectivity to the Omada OC300 controller and returns reachable Sites.
 * Allows passing unsaved form draft fields in request body so admins can test before saving.
 */
export async function POST(req: Request) {
  const adminUser = await verifyAdminRequest(req);
  if (!adminUser) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const result = await testOmadaConnectivity({
      authMode: body.authMode,
      controllerUrl: body.controllerUrl,
      omadacId: body.omadacId,
      siteId: body.siteId,
      clientId: body.clientId,
      clientSecret: body.clientSecret,
      operatorUsername: body.operatorUsername,
      operatorPassword: body.operatorPassword,
      allowSelfSignedSsl: body.allowSelfSignedSsl,
    });

    return NextResponse.json(result, { status: result.success ? 200 : 400 });
  } catch (err: any) {
    return NextResponse.json(
      {
        success: false,
        error: err.message || 'Failed to test OC300 connection.',
        sites: [],
      },
      { status: 500 }
    );
  }
}
