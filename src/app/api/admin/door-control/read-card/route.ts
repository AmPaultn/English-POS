import { NextRequest, NextResponse } from 'next/server';
import AxiosDigest from 'axios-digest';

/**
 * POST /api/admin/door-control/read-card
 * 
 * Polls the HikVision Door Station for recent card swipe events using CaptureCardInfo.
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
    const targetUrl = `http://${ip}:${hostPort}/ISAPI/AccessControl/CaptureCardInfo?format=json`;

    try {
      console.log(`Polling card swipe via CaptureCardInfo from: ${targetUrl}`);
      const client = new AxiosDigest(username, password);
      const response = await client.get(targetUrl, {
        timeout: 10000, // 10 seconds timeout
      });

      const cardNo = response.data?.CardInfo?.cardNo;
      if (cardNo) {
        console.log(`Captured card swipe: ${cardNo}`);
        return NextResponse.json({
          success: true,
          cardNo,
        });
      }
    } catch (err: any) {
      // Catch connection timeouts and socket hang ups (indicating no card swiped)
      const isTimeoutOrHangup = 
        err.code === 'ECONNRESET' || 
        err.code === 'ETIMEDOUT' || 
        err.message?.includes('timeout') || 
        err.message?.includes('socket hang up') || 
        err.message?.includes('hang up');

      if (isTimeoutOrHangup) {
        console.log("No card swiped during polling window (timeout/socket hang up).");
        return NextResponse.json({
          success: true,
          cardNo: null,
        });
      }

      // Propagate actual errors (e.g. 401 unauthorized or 404 not found)
      throw err;
    }

    return NextResponse.json({
      success: true,
      cardNo: null,
    });
  } catch (error: any) {
    console.error('Read card polling failed:', error.message);
    const isNetworkError = error.code === 'ECONNREFUSED' || error.message?.includes('timeout') || error.code === 'ETIMEDOUT';
    
    return NextResponse.json(
      {
        success: false,
        error: isNetworkError
          ? 'Could not connect directly to the doorbell. Ensure it is online.'
          : error.message || 'An unknown error occurred.',
      },
      { status: error.response?.status || (isNetworkError ? 503 : 500) }
    );
  }
}
