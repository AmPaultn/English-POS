import { NextRequest, NextResponse } from 'next/server';
import AxiosDigest from 'axios-digest';

/**
 * POST /api/admin/door-control/snapshot
 * 
 * Retrieves camera snapshot directly from the HikVision Door Station using HTTP Digest Auth.
 * 
 * Body: { ip, port, username, password, channelId }
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { ip, port, username, password, channelId } = body;

    if (!ip || !username || !password) {
      return NextResponse.json(
        { success: false, error: 'Missing required configuration: ip, username, password' },
        { status: 400 }
      );
    }

    const hostPort = port || '80';
    const channel = channelId || '101';
    const targetUrl = `http://${ip}:${hostPort}/ISAPI/Streaming/channels/${channel}/picture`;

    console.log(`Relaying snapshot request directly to Doorbell: ${targetUrl}`);

    const client = new AxiosDigest(username, password);
    const response = await client.get(targetUrl, {
      responseType: 'arraybuffer',
      timeout: 12000, // 12 second timeout (snapshots can take slightly longer)
    });

    const base64Image = Buffer.from(response.data).toString('base64');
    const mimeType = response.headers['content-type'] || 'image/jpeg';

    return NextResponse.json({
      success: true,
      mimeType: mimeType,
      image: base64Image,
    });
  } catch (error: any) {
    console.error('Snapshot command failed:', error.message);
    const isNetworkError = error.code === 'ECONNREFUSED' || error.message?.includes('timeout') || error.code === 'ETIMEDOUT';
    
    return NextResponse.json(
      {
        success: false,
        error: isNetworkError
          ? 'Could not connect directly to the doorbell. Ensure it is online and on the same network.'
          : error.message || 'An unknown error occurred.',
      },
      { status: error.response?.status || (isNetworkError ? 503 : 500) }
    );
  }
}

