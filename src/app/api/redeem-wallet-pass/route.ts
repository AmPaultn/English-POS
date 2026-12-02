
import { NextRequest, NextResponse } from 'next/server';
import { google } from 'googleapis';
import { getAdminDb } from '@/firebase/admin';

export async function POST(req: NextRequest) {
  const adminDb = getAdminDb();
  
  
  const { objectId } = await req.json();
  const serviceAccountKeyJson = process.env.GOOGLE_WALLET_SERVICE_ACCOUNT_KEY;

  if (!serviceAccountKeyJson || !objectId) {
    return NextResponse.json({ error: 'Server configuration or input error.' }, { status: 500 });
  }

  let clientEmail: string;
  let privateKey: string;

  try {
    const serviceAccount = JSON.parse(serviceAccountKeyJson);
    clientEmail = serviceAccount.client_email;
    privateKey = serviceAccount.private_key.replace(/\\n/g, '\n');
  } catch (e) {
    console.error("Failed to parse GOOGLE_WALLET_SERVICE_ACCOUNT_KEY:", e);
    return NextResponse.json({ error: 'Invalid service account key configuration.' }, { status: 500 });
  }


  const auth = new google.auth.GoogleAuth({
    credentials: {
      client_email: clientEmail,
      private_key: privateKey,
    },
    scopes: ['https://www.googleapis.com/auth/wallet_object.issuer'],
  });

  const walletClient = google.walletobjects({
    version: 'v1',
    auth: auth,
  });

  try {
    await walletClient.genericobject.patch({
      resourceId: objectId,
      requestBody: {
        state: 'EXPIRED',
      },
    });

    return NextResponse.json({ success: true });

  } catch (err: any) {
    console.error("API Error - Failed to redeem wallet pass:", err);
    const errorMessage = err.response?.data?.error?.message || err.message || 'An unknown error occurred.';
    return NextResponse.json({ error: 'Failed to redeem wallet pass.', details: errorMessage }, { status: 500 });
  }
}
