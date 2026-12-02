import { NextResponse } from 'next/server';
import { getAdminDb } from '@/firebase/admin';
import { authorizeOmadaClient, loadOmadaConfig } from '@/lib/omada';
import { buildPhoneCandidates, normalizeMacAddress } from '@/lib/wifi-codes';
import type { Member, Sale } from '@/lib/types';

export const dynamic = 'force-dynamic';

const PLACEHOLDER_NAMES = new Set([
  'walk-in guest',
  'walk in guest',
  'guest',
  'imported',
  'client passager',
]);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isPlaceholderName(name?: string): boolean {
  const clean = (name || '').trim().toLowerCase();
  if (!clean) return true;
  if (PLACEHOLDER_NAMES.has(clean)) return true;
  return /^guest[-_\s]?\d*$/.test(clean);
}

function isPlaceholderEmail(email?: string): boolean {
  const clean = (email || '').trim().toLowerCase();
  if (!clean) return true;
  return clean.endsWith('@guest.local') || clean.startsWith('guest-');
}

function hasMissingPhone(phone?: string): boolean {
  const digits = (phone || '').replace(/\D/g, '');
  return digits.length < 6;
}

type ResolvedMember = {
  member: Member;
  docRef: FirebaseFirestore.DocumentReference;
  saleRef?: FirebaseFirestore.DocumentReference;
};

async function resolveMemberFromSaleDoc(
  adminDb: FirebaseFirestore.Firestore,
  saleDoc: FirebaseFirestore.DocumentSnapshot
): Promise<ResolvedMember | null> {
  const saleData = saleDoc.data() as Sale | undefined;
  if (!saleData?.memberId) return null;
  const mSnap = await adminDb.collection('members').doc(saleData.memberId).get();
  if (!mSnap.exists) return null;
  return { member: { id: mSnap.id, ...(mSnap.data() as any) }, docRef: mSnap.ref, saleRef: saleDoc.ref };
}

async function resolveMemberFromInput(
  adminDb: FirebaseFirestore.Firestore,
  params: { identifier?: string; email?: string; phone?: string; receiptNumber?: string }
): Promise<ResolvedMember | null> {
  const rawIdentifier = (params.identifier || '').trim();
  const emailCandidate = (params.email || (rawIdentifier.includes('@') ? rawIdentifier : '')).trim();
  const codeCandidate = (params.receiptNumber || (!rawIdentifier.includes('@') ? rawIdentifier : '')).trim();
  const phoneCandidate = (params.phone || (!rawIdentifier.includes('@') ? rawIdentifier : '')).trim();

  // 1. Check direct Wi-Fi Access Code on `members` (`wifiCode`)
  if (codeCandidate && codeCandidate.length >= 4 && codeCandidate.length <= 16) {
    const upperCode = codeCandidate.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (upperCode.length >= 4) {
      const codeQuery = await adminDb
        .collection('members')
        .where('wifiCode', '==', upperCode)
        .limit(1)
        .get();
      if (!codeQuery.empty) {
        const d = codeQuery.docs[0];
        return { member: { id: d.id, ...(d.data() as any) }, docRef: d.ref };
      }

      // Also check `sales` by `wifiCode`
      const saleCodeQuery = await adminDb
        .collection('sales')
        .where('wifiCode', '==', upperCode)
        .limit(1)
        .get();
      if (!saleCodeQuery.empty) {
        const hit = await resolveMemberFromSaleDoc(adminDb, saleCodeQuery.docs[0]);
        if (hit) return hit;
      }
    }
  }

  // 2. Check Receipt ID (exact full doc ID OR 8-character prefix printed on thermal receipts)
  if (codeCandidate) {
    const cleanId = codeCandidate.trim();
    if (cleanId.length >= 16) {
      const exactSale = await adminDb.collection('sales').doc(cleanId).get();
      if (exactSale.exists) {
        const hit = await resolveMemberFromSaleDoc(adminDb, exactSale);
        if (hit) return hit;
      }
    } else if (cleanId.length >= 6) {
      const prefixLower = cleanId.toLowerCase();
      const recentSalesSnap = await adminDb
        .collection('sales')
        .orderBy('timestamp', 'desc')
        .limit(150)
        .get();
      const matchedSale = recentSalesSnap.docs.find((d) =>
        d.id.toLowerCase().startsWith(prefixLower)
      );
      if (matchedSale) {
        const hit = await resolveMemberFromSaleDoc(adminDb, matchedSale);
        if (hit) return hit;
      }
    }
  }

  // 3. Check Email address
  if (emailCandidate) {
    const emailVariants = Array.from(new Set([emailCandidate, emailCandidate.toLowerCase()]));
    for (const em of emailVariants) {
      const emailSnap = await adminDb.collection('members').where('email', '==', em).limit(1).get();
      if (!emailSnap.empty) {
        const d = emailSnap.docs[0];
        return { member: { id: d.id, ...(d.data() as any) }, docRef: d.ref };
      }
    }
  }

  // 4. Check Phone number (handles spaces, +216 prefix variations)
  if (phoneCandidate) {
    const candidates = buildPhoneCandidates(phoneCandidate);
    for (const candidate of candidates) {
      const phoneSnap = await adminDb
        .collection('members')
        .where('phone', '==', candidate)
        .limit(1)
        .get();
      if (!phoneSnap.empty) {
        const d = phoneSnap.docs[0];
        return { member: { id: d.id, ...(d.data() as any) }, docRef: d.ref };
      }
    }
  }

  return null;
}

export async function POST(request: Request) {
  let identifierLog = '';
  let clientMacLog = '';

  try {
    const body = await request.json();
    const {
      identifier,
      email,
      phone,
      receiptNumber,
      profile,
      clientMac,
      apMac,
      gatewayMac,
      ssid,
      radioId,
      vid,
      clientIp,
      site,
      omadacId,
    } = body;

    identifierLog = (identifier || email || phone || receiptNumber || '').trim();
    clientMacLog = clientMac || '';

    if (!clientMac) {
      return NextResponse.json(
        {
          success: false,
          message:
            'Device MAC address missing. Please connect to the workspace Wi-Fi network and open the sign-in popup again.',
        },
        { status: 400 }
      );
    }

    if (!identifierLog) {
      return NextResponse.json(
        { success: false, message: 'Please enter your phone number, email address, or Wi-Fi / receipt code.' },
        { status: 400 }
      );
    }

    const adminDb = getAdminDb();
    if (!adminDb) {
      return NextResponse.json(
        { success: false, message: 'Internal Server Error: Database not initialized.' },
        { status: 500 }
      );
    }

    const omadaCfg = await loadOmadaConfig();
    if (!omadaCfg.isEnabled || !omadaCfg.controllerUrl) {
      return NextResponse.json(
        {
          success: false,
          message: 'Wi-Fi Captive Portal is currently disabled or not configured for this space. Please contact the front desk.',
        },
        { status: 503 }
      );
    }

    // 1. Locate member / guest pass
    const resolved = await resolveMemberFromInput(adminDb, {
      identifier,
      email,
      phone,
      receiptNumber,
    });

    if (!resolved) {
      await adminDb.collection('wifi_portal_logs').add({
        timestamp: new Date(),
        status: 'failure',
        reason: 'member_not_found',
        identifier: identifierLog,
        clientMac: normalizeMacAddress(clientMac),
        apMac: apMac || '',
        ssid: ssid || omadaCfg.ssidName || '',
        message: 'No matching pass, receipt, phone, or email found.',
      });

      return NextResponse.json(
        {
          success: false,
          message: 'No active pass or member matched that phone number, email, or access code.',
        },
        { status: 404 }
      );
    }

    const { member, docRef, saleRef } = resolved;

    // 2. Check optional Check-In enforcement
    if (omadaCfg.requireCheckedIn && !member.isCheckedIn) {
      await adminDb.collection('wifi_portal_logs').add({
        timestamp: new Date(),
        status: 'failure',
        reason: 'not_checked_in',
        identifier: identifierLog,
        clientMac: normalizeMacAddress(clientMac),
        memberId: member.id,
        memberName: member.name,
        passType: member.passType || '',
        message: 'Member is not currently checked in.',
      });

      return NextResponse.json(
        {
          success: false,
          message: 'Please check in at the reception desk first to activate your Wi-Fi session.',
        },
        { status: 403 }
      );
    }

    // 3. Validate Pass Expiry & Remaining Time
    const now = new Date();
    const expiry = member.passExpiryDate ? new Date(member.passExpiryDate as string) : null;

    if (!expiry || isNaN(expiry.getTime()) || expiry < now) {
      await adminDb.collection('wifi_portal_logs').add({
        timestamp: new Date(),
        status: 'failure',
        reason: 'pass_expired',
        identifier: identifierLog,
        clientMac: normalizeMacAddress(clientMac),
        memberId: member.id,
        memberName: member.name,
        passType: member.passType || '',
        message: 'Pass has expired or is inactive.',
      });

      return NextResponse.json(
        {
          success: false,
          message: 'Your coworking pass has expired. Please renew at the front desk.',
        },
        { status: 403 }
      );
    }

    // 4. Enforce Concurrent Device Limit per Pass
    const normalizedMac = normalizeMacAddress(clientMac);
    const deviceLimit = Math.max(1, Number(omadaCfg.defaultDeviceLimit) || 2);
    const existingDevices = Array.isArray(member.wifiAuthorizedMacs) ? member.wifiAuthorizedMacs : [];
    const activeDevices = existingDevices.filter((d) => {
      if (!d?.mac) return false;
      if (!d.expiresAt) return true;
      const exp = new Date(d.expiresAt);
      return !isNaN(exp.getTime()) && exp > now;
    });

    const alreadyAuthorized = activeDevices.some(
      (d) => normalizeMacAddress(d.mac) === normalizedMac
    );

    if (!alreadyAuthorized && activeDevices.length >= deviceLimit) {
      await adminDb.collection('wifi_portal_logs').add({
        timestamp: new Date(),
        status: 'failure',
        reason: 'device_limit_reached',
        identifier: identifierLog,
        clientMac: normalizedMac,
        memberId: member.id,
        memberName: member.name,
        passType: member.passType || '',
        message: `Device limit (${deviceLimit}) reached.`,
      });

      return NextResponse.json(
        {
          success: false,
          message: `Maximum simultaneous devices (${deviceLimit}) already connected for this pass. Disconnect an existing device or ask staff for help.`,
        },
        { status: 403 }
      );
    }

    // 4b. Collect Name & Phone (and optional Email) for walk-in Day Pass guests or incomplete profiles
    const needsName = isPlaceholderName(member.name);
    const needsPhone = hasMissingPhone(member.phone);
    const needsEmail = isPlaceholderEmail(member.email);
    const requiresProfileCompletion = needsName || needsPhone;
    let profileCaptured = false;

    if (requiresProfileCompletion) {
      const missingFields = {
        name: needsName,
        phone: needsPhone,
        email: needsEmail,
      };

      if (!profile || typeof profile !== 'object') {
        return NextResponse.json(
          {
            success: false,
            requiresProfile: true,
            missingFields,
            passType: member.passType || 'Coworking Pass',
            message: 'Pass verified! Please complete your details to connect.',
          },
          { status: 200 }
        );
      }

      const cleanName = typeof profile.name === 'string' ? profile.name.trim() : '';
      const cleanPhone = typeof profile.phone === 'string' ? profile.phone.trim() : '';
      const cleanEmail =
        typeof profile.email === 'string' ? profile.email.trim().toLowerCase() : '';

      if (needsName && (cleanName.length < 2 || isPlaceholderName(cleanName))) {
        return NextResponse.json(
          {
            success: false,
            requiresProfile: true,
            missingFields,
            passType: member.passType || 'Coworking Pass',
            message: 'Please enter your full name to connect.',
          },
          { status: 400 }
        );
      }

      if (needsPhone && cleanPhone.replace(/\D/g, '').length < 6) {
        return NextResponse.json(
          {
            success: false,
            requiresProfile: true,
            missingFields,
            passType: member.passType || 'Coworking Pass',
            message: 'Please enter a valid phone number to connect.',
          },
          { status: 400 }
        );
      }

      if (needsEmail && cleanEmail && !EMAIL_REGEX.test(cleanEmail)) {
        return NextResponse.json(
          {
            success: false,
            requiresProfile: true,
            missingFields,
            passType: member.passType || 'Coworking Pass',
            message: 'Please enter a valid email address, or leave it blank.',
          },
          { status: 400 }
        );
      }

      const memberProfileUpdates: Record<string, any> = {};
      if (needsName) {
        memberProfileUpdates.name = cleanName;
        member.name = cleanName;
      }
      if (needsPhone) {
        memberProfileUpdates.phone = cleanPhone;
        member.phone = cleanPhone;
      }
      if (needsEmail && cleanEmail) {
        memberProfileUpdates.email = cleanEmail;
        member.email = cleanEmail;
      }

      if (Object.keys(memberProfileUpdates).length > 0) {
        await docRef.update(memberProfileUpdates);
        profileCaptured = true;

        if (saleRef) {
          const saleUpdates: Record<string, any> = {};
          if (memberProfileUpdates.name) saleUpdates.memberName = memberProfileUpdates.name;
          if (memberProfileUpdates.email) saleUpdates.memberEmail = memberProfileUpdates.email;
          if (Object.keys(saleUpdates).length > 0) {
            await saleRef.update(saleUpdates).catch(() => {});
          }
        }
      }
    }

    // 5. Calculate Exact Authorization Duration & Speed Limit
    const hoursRemaining = Math.max(0.1, (expiry.getTime() - now.getTime()) / (1000 * 60 * 60));
    // Cap each portal authorization grant to 24 hours max (monthly members auto-reauth cleanly next day)
    const authorizeHours = Math.min(hoursRemaining, 24);
    const sessionExpiresAt = new Date(now.getTime() + authorizeHours * 3600 * 1000);

    const isProPass = Boolean(member.passType?.toLowerCase().includes('pro'));
    const speedLimitKbps = isProPass
      ? Number(omadaCfg.proSpeedLimitKbps) || 0
      : Number(omadaCfg.speedLimitKbps) || 0;

    // 6. Call OC300 Omada Controller API
    try {
      await authorizeOmadaClient({
        clientMac: normalizedMac,
        apMac,
        gatewayMac,
        ssidName: ssid || omadaCfg.ssidName,
        radioId,
        vid,
        clientIp,
        site,
        omadacId,
        expireHours: authorizeHours,
        speedLimitKbps,
      });

      // Track active MAC on Member doc
      const updatedMacs = activeDevices.filter((d) => normalizeMacAddress(d.mac) !== normalizedMac);
      updatedMacs.push({
        mac: normalizedMac,
        authorizedAt: now.toISOString(),
        expiresAt: sessionExpiresAt.toISOString(),
        ssid: ssid || omadaCfg.ssidName,
      });

      await docRef.update({
        wifiAuthorizedMacs: updatedMacs,
      });

      await adminDb.collection('wifi_portal_logs').add({
        timestamp: new Date(),
        status: 'success',
        identifier: identifierLog,
        clientMac: normalizedMac,
        apMac: apMac || '',
        gatewayMac: gatewayMac || '',
        ssid: ssid || omadaCfg.ssidName || '',
        authorizeHours: Number(authorizeHours.toFixed(2)),
        speedLimitKbps,
        memberId: member.id,
        memberName: member.name,
        passType: member.passType || 'Pass',
        profileCaptured,
        message: 'Authorized temporary Wi-Fi access',
      });

      return NextResponse.json({
        success: true,
        message: `Connected! Welcome, ${member.name}.`,
        memberName: member.name,
        passType: member.passType || 'Coworking Pass',
        expiresInHrs: Number(authorizeHours.toFixed(2)),
        expiresAt: sessionExpiresAt.toISOString(),
        deviceCount: updatedMacs.length,
        deviceLimit,
      });
    } catch (omadaError: any) {
      await adminDb.collection('wifi_portal_logs').add({
        timestamp: new Date(),
        status: 'failure',
        reason: 'omada_api_error',
        message: omadaError.message || 'Controller request failed',
        identifier: identifierLog,
        clientMac: normalizedMac,
        apMac: apMac || '',
        ssid: ssid || omadaCfg.ssidName || '',
        memberId: member.id,
        memberName: member.name,
        passType: member.passType || '',
      });

      return NextResponse.json(
        {
          success: false,
          message:
            'Pass verified, but the Wi-Fi controller could not authorize your device. Please notify front desk staff.',
          details: omadaError.message,
        },
        { status: 502 }
      );
    }
  } catch (error: any) {
    console.error('Omada Auth API Error:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Unexpected error during Wi-Fi authorization.',
        details: error.message,
      },
      { status: 500 }
    );
  }
}
