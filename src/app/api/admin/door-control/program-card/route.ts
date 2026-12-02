import { NextRequest, NextResponse } from 'next/server';
import AxiosDigest from 'axios-digest';

/**
 * POST /api/admin/door-control/program-card
 * 
 * Enrolls a user and associates a card on the HikVision Door Station.
 * 
 * Body: { ip, port, username, password, memberId, cardNo, memberName }
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { ip, port, username, password, memberId, cardNo, memberName } = body;

    if (!ip || !username || !password || !memberId || !cardNo || !memberName) {
      return NextResponse.json(
        { success: false, error: 'Missing required configuration: ip, username, password, memberId, cardNo, memberName' },
        { status: 400 }
      );
    }

    const hostPort = port || '80';
    const client = new AxiosDigest(username, password);

    // 1. Enroll/Update User on the HikVision device
    const userUrl = `http://${ip}:${hostPort}/ISAPI/AccessControl/UserInfo/Record?format=json`;
    const employeeNo = `m${memberId}`.substring(0, 32); // Max 32 chars, cannot start with 0
    const sanitizeName = memberName.normalize("NFD").replace(/[\u0300-\u036f]/g, "").substring(0, 32); // ASCII and max 32 chars

    // Formulate start/end times
    const beginTime = "2026-01-01T00:00:00";
    const endTime = "2036-01-01T23:59:59";

    const userPayload = {
      UserInfo: {
        employeeNo,
        name: sanitizeName,
        userType: 'normal',
        doorRight: '1',
        Valid: {
          enable: true,
          beginTime,
          endTime,
          timeType: 'local',
        },
      },
    };

    console.log(`Enrolling user ${employeeNo} (${sanitizeName}) on HikVision: ${userUrl}`);
    
    try {
      const userRes = await client.post(userUrl, userPayload, {
        headers: { 'Content-Type': 'application/json' },
        timeout: 8000,
      });
      
      console.log(`User enrollment status: ${userRes.status}`, JSON.stringify(userRes.data));
    } catch (err: any) {
      console.error('Failed to enroll user on HikVision:', err.message);
      // We check if it is a duplicate error, but generally we proceed or throw
      throw new Error(`Failed to create user record on door station: ${err.message}`);
    }

    // 2. Enroll/Associate Card on the HikVision device
    const cardUrl = `http://${ip}:${hostPort}/ISAPI/AccessControl/CardInfo/Record?format=json`;
    const cardPayload = {
      CardInfo: {
        employeeNo,
        cardNo: cardNo.trim(),
        cardType: 'normalCard',
      },
    };

    console.log(`Enrolling card ${cardNo} for user ${employeeNo} on HikVision: ${cardUrl}`);

    try {
      const cardRes = await client.post(cardUrl, cardPayload, {
        headers: { 'Content-Type': 'application/json' },
        timeout: 8000,
      });

      console.log(`Card enrollment status: ${cardRes.status}`, JSON.stringify(cardRes.data));
    } catch (err: any) {
      console.error('Failed to enroll card on HikVision:', err.message);
      throw new Error(`Failed to link card number to user on door station: ${err.message}`);
    }

    return NextResponse.json({
      success: true,
      message: 'Card successfully enrolled on HikVision Door Station.',
      employeeNo,
    });
  } catch (error: any) {
    console.error('Program card failed:', error.message);
    const isNetworkError = error.code === 'ECONNREFUSED' || error.message?.includes('timeout') || error.code === 'ETIMEDOUT';
    
    return NextResponse.json(
      {
        success: false,
        error: error.message || 'An unknown error occurred.',
      },
      { status: isNetworkError ? 503 : 500 }
    );
  }
}
