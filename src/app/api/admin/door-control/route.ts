import { NextRequest, NextResponse } from 'next/server';
import AxiosDigest from 'axios-digest';

/**
 * POST /api/admin/door-control
 * 
 * Controls door relay states directly using HTTP Digest Auth with the HikVision Door Station.
 * Reads door settings from the request body (which the client fetches from Firestore).
 * 
 * Body: { ip, port, username, password, doorId, action }
 * action: 'open' | 'close' | 'alwaysOpen' | 'alwaysClose'
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { ip, port, username, password, doorId, action } = body;

    if (!ip || !username || !password) {
      return NextResponse.json(
        { success: false, error: 'Missing required configuration: ip, username, password' },
        { status: 400 }
      );
    }

    const hostPort = port || '80';
    const targetDoor = doorId || '1';
    const cmdAction = action || 'open';
    
    const targetUrl = `http://${ip}:${hostPort}/ISAPI/AccessControl/RemoteControl/door/${targetDoor}`;
    const payload = `<RemoteControlDoor><cmd>${cmdAction}</cmd></RemoteControlDoor>`;

    console.log(`Relaying command directly to Doorbell: ${targetUrl}`);

    const client = new AxiosDigest(username, password);
    const response = await client.put(targetUrl, payload, {
      headers: { 'Content-Type': 'application/xml' },
      timeout: 10000,
    });

    return NextResponse.json({
      success: true,
      code: response.status,
      xml: response.data,
    });
  } catch (error: any) {
    console.error('Door control command failed:', error.message);
    const isNetworkError = error.code === 'ECONNREFUSED' || error.message?.includes('timeout') || error.code === 'ETIMEDOUT';
    
    return NextResponse.json(
      {
        success: false,
        error: isNetworkError
          ? 'Could not connect directly to the doorbell. Ensure it is online and on the same network.'
          : error.message || 'An unknown error occurred.',
        xml: error.response?.data || null,
      },
      { status: error.response?.status || (isNetworkError ? 503 : 500) }
    );
  }
}

