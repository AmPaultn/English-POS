import { NextResponse } from 'next/server';
import { getAdminDb } from '@/firebase/admin';

/**
 * Server-side cron job to automatically check out stale members.
 * Runs daily at midnight. Checks out any member who:
 *   1. Has isCheckedIn === true AND
 *   2. Their passExpiryDate has passed OR their checkInTime is from a previous day
 *
 * This ensures day pass clients don't occupy phantom desks overnight.
 */
export async function GET(request: Request) {
  console.log('➡️ AUTO-CHECKOUT CRON: Starting execution...');

  try {
    const authHeader = request.headers.get('authorization');
    if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
      console.log('❌ AUTO-CHECKOUT: Unauthorized');
      return new NextResponse('Unauthorized', { status: 401 });
    }

    const adminDb = getAdminDb();
    const now = new Date();
    const todayStr = now.toDateString();

    // Query all currently checked-in members
    const snapshot = await adminDb
      .collection('members')
      .where('isCheckedIn', '==', true)
      .get();

    if (snapshot.empty) {
      console.log('✅ AUTO-CHECKOUT: No members are currently checked in.');
      return NextResponse.json({ message: 'No members checked in. Nothing to do.' });
    }

    console.log(`➡️ AUTO-CHECKOUT: Found ${snapshot.size} checked-in members. Evaluating...`);

    const batch = adminDb.batch();
    let checkedOutCount = 0;

    for (const doc of snapshot.docs) {
      const member = doc.data();
      let shouldCheckOut = false;

      // Reason 1: Pass has expired
      if (member.passExpiryDate) {
        const expiry = new Date(member.passExpiryDate);
        if (expiry < now) {
          shouldCheckOut = true;
          console.log(`  ⏰ ${member.name}: Pass expired at ${expiry.toISOString()}`);
        }
      }

      // Reason 2: Check-in time is from a previous day (catches members with no expiry)
      if (!shouldCheckOut && member.checkInTime) {
        const checkInDay = new Date(member.checkInTime).toDateString();
        if (checkInDay !== todayStr) {
          shouldCheckOut = true;
          console.log(`  📅 ${member.name}: Checked in on ${checkInDay}, stale session`);
        }
      }

      // Reason 3: No check-in time recorded at all (orphaned state)
      if (!shouldCheckOut && !member.checkInTime) {
        shouldCheckOut = true;
        console.log(`  ⚠️ ${member.name}: No checkInTime recorded, cleaning up`);
      }

      if (shouldCheckOut) {
        batch.update(doc.ref, {
          isCheckedIn: false,
          roomAssignment: null, // Clear room assignment so it doesn't inflate capacity
        });
        checkedOutCount++;
      }
    }

    if (checkedOutCount > 0) {
      await batch.commit();
      console.log(`✅ AUTO-CHECKOUT: Successfully checked out ${checkedOutCount} stale members.`);
    } else {
      console.log('✅ AUTO-CHECKOUT: All checked-in members are still valid. No action taken.');
    }

    return NextResponse.json({
      success: true,
      message: `Evaluated ${snapshot.size} members. Checked out ${checkedOutCount}.`,
    });
  } catch (error: any) {
    console.error('❌ AUTO-CHECKOUT FATAL ERROR:', error.stack || error.message || error);
    return new NextResponse(`Internal Server Error: ${error.message}`, { status: 500 });
  }
}
