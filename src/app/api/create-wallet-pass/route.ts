import { NextRequest, NextResponse } from 'next/server';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { getAdminDb } from '@/firebase/admin';
import { APP_CONFIG } from '@/lib/app-config';

export async function POST(req: NextRequest) {
  try {
    const adminDb = getAdminDb();
    const { memberId, memberName, memberTier, loyaltyPoints } = await req.json();

    if (!memberId) {
        return NextResponse.json({ error: 'Missing memberId' }, { status: 400 });
    }

    const issuerId = process.env.GOOGLE_WALLET_ISSUER_ID;
    const rawClassId = process.env.GOOGLE_WALLET_PASS_CLASS_ID; 
    const serviceAccountKeyJson = process.env.GOOGLE_WALLET_SERVICE_ACCOUNT_KEY;

    if (!issuerId || !rawClassId || !serviceAccountKeyJson) {
      return NextResponse.json({ error: 'Server configuration error. Missing required environment variables.' }, { status: 500 });
    }

    const formattedClassId = rawClassId.includes('.') ? rawClassId : `${issuerId}.${rawClassId}`;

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

    const objectId = `${issuerId}.${memberId.replace(/[^a-zA-Z0-9]/g, "_")}-${uuidv4()}`;

    const newObject = {
      id: objectId,
      classId: formattedClassId, 
      state: 'ACTIVE',
      accountId: memberId,
      accountName: memberName || 'Valued Member',
      loyaltyPoints: {
        label: "Points",
        balance: {
          int: Math.floor(loyaltyPoints || 0)
        }
      },
      heroImage: {
        sourceUri: {
          uri: APP_CONFIG.business.logoUrl
        },
        contentDescription: {
          defaultValue: {
            language: 'en-US',
            value: `${APP_CONFIG.business.name} Logo`
          }
        }
      },
      textModulesData: [
        {
          header: 'Pass Type',
          body: memberTier || 'Standard Member',
          id: 'tier'
        }
      ],
      linksModuleData: {
        uris: [
          {
            uri: APP_CONFIG.business.portalUrl, 
            description: 'Manage Membership',
            id: 'website_link'
          }
        ]
      },
      barcode: {
        type: 'QR_CODE',
        value: memberId, 
        alternateText: memberId
      }
    };

    // FAT JWT APPROACH
    const claims = {
      iss: clientEmail,
      aud: 'google',
      origins: [new URL(req.headers.get('origin') || APP_CONFIG.business.websiteUrl).origin],
      typ: 'savetowallet',
      payload: {
        loyaltyObjects: [newObject]
      }
    };

    const token = jwt.sign(claims, privateKey, { algorithm: 'RS256' });
    const walletUrl = `https://pay.google.com/gp/v/save/${token}`;

    await adminDb.collection('members').doc(memberId).update({
      walletUrl: walletUrl,
      walletObjectId: objectId
    });

    return NextResponse.json({ url: walletUrl });

  } catch (err: any) {
    console.error("API Error", err);
    return NextResponse.json({ error: 'Failed to create wallet pass.', details: err.message }, { status: 500 });
  }
}