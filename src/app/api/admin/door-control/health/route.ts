import { NextRequest, NextResponse } from 'next/server';
import AxiosDigest from 'axios-digest';

/**
 * POST /api/admin/door-control/health
 * 
 * Verifies connectivity and credentials with the HikVision Door Station directly.
 * 
 * Body: { ip, port, username, password }
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { ip, port, username, password } = body;

    if (!ip || !username || !password) {
      return NextResponse.json(
        { success: false, error: 'Missing required configuration: ip, username, password' },
        { status: 400 }
      );
    }

    const hostPort = port || '80';
    const targetUrl = `http://${ip}:${hostPort}/ISAPI/System/deviceInfo`;

    console.log(`Checking doorbell health directly: ${targetUrl}`);

    const client = new AxiosDigest(username, password);
    const response = await client.get(targetUrl, {
      timeout: 5000, // 5 second timeout for health check
    });

    if (response.status === 200) {
      return NextResponse.json({
        success: true,
        status: 'online',
        device: 'doorStation',
      });
    } else {
      return NextResponse.json({
        success: false,
        status: 'offline',
        error: `Unexpected status code: ${response.status}`,
      }, { status: response.status });
    }
  } catch (error: any) {
    console.error('Doorbell health check failed:', error.message);
    const isNetworkError = error.code === 'ECONNREFUSED' || error.message?.includes('timeout') || error.code === 'ETIMEDOUT';
    
    return NextResponse.json(
      {
        success: false,
        status: 'offline',
        error: isNetworkError
          ? 'Could not connect directly to the doorbell. Ensure it is online and on the same network.'
          : error.message || 'An unknown error occurred.',
      },
      { status: error.response?.status || (isNetworkError ? 503 : 500) }
    );
  }
}
