import { NextResponse } from 'next/server';
import { getAdminDb } from '@/firebase/admin';
import { getResendClient } from '@/lib/email-helpers';
import { addDays, startOfDay, endOfDay } from 'date-fns';
import { APP_CONFIG } from '@/lib/app-config';

export async function GET(request: Request) {
  console.log('➡️ CRON TRIGGERED: Starting execution...');

  try {
    const authHeader = request.headers.get('authorization');
    if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
      console.log('❌ CRON FAILED: Unauthorized');
      return new NextResponse('Unauthorized', { status: 401 });
    }
    console.log('✅ STEP 1: Auth check passed.');

    const { resend, fromEmail, fromName, senderString } = await getResendClient();
    console.log('✅ STEP 2: Resend SDK initialized.');

    const targetDate = addDays(new Date(), 3);
    const startOfTarget = startOfDay(targetDate).toISOString();
    const endOfTarget = endOfDay(targetDate).toISOString();
    
    console.log('➡️ STEP 4: Initializing DB and querying Firestore...');
    // Lazy initialize DB right here. It will forcefully use admin.apps[0]
    const adminDb = getAdminDb();
    
    const membersRef = adminDb.collection('members');
    const snapshot = await membersRef
      .where('passExpiryDate', '>=', startOfTarget)
      .where('passExpiryDate', '<=', endOfTarget)
      .get();
    
    console.log(`✅ STEP 4: Firestore query successful. Found ${snapshot.size} records.`);

    if (snapshot.empty) {
      console.log('🛑 CRON END: No passes expiring in 3 days.');
      return NextResponse.json({ message: 'No passes expiring in 3 days.' });
    }

    let emailsSent = 0;
    const batch = adminDb.batch();

    console.log('➡️ STEP 5: Attempting to send emails...');
    const businessName = fromName || APP_CONFIG.business.name;
    const portalUrl = APP_CONFIG.business.portalUrl;

    for (const doc of snapshot.docs) {
      const member = doc.data();

      if (member.lastExpirationNoticeDate && member.lastExpirationNoticeDate >= startOfTarget) {
        continue; 
      }

      try {
        const emailResponse = await resend.emails.send({
          from: senderString, 
          to: member.email,
          subject: `Action Required: Your ${businessName} pass is expiring soon!`,
          html: `
            <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
              <h2>Hi ${member.name?.split(' ')[0] || 'Member'},</h2>
              <p>This is a quick automated reminder that your <strong>${member.passType}</strong> is scheduled to expire on <strong>${new Date(member.passExpiryDate).toLocaleDateString()}</strong>.</p>
              <br/>
              <a href="${portalUrl}" style="background-color: #2563eb; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block; font-weight: bold;">Go to Member Portal</a>
            </div>
          `
        });
        
        if (emailResponse.error) {
          console.error(`❌ RESEND ERROR for ${member.email}:`, emailResponse.error);
        } else {
          console.log(`✅ Email sent successfully to ${member.email}`);
          emailsSent++;
          batch.update(doc.ref, { lastExpirationNoticeDate: new Date().toISOString() });
        }
      } catch (emailError) {
        console.error(`❌ CRITICAL EMAIL FAILURE for ${member.email}:`, emailError);
      }
    }

    await batch.commit();
    console.log('✅ STEP 6: Batch commit successful.');

    return NextResponse.json({ 
      success: true, 
      message: `Processed ${snapshot.size} expiring passes. Sent ${emailsSent} emails.` 
    });

  } catch (error: any) {
    console.error('❌ FATAL CRON ERROR:', error.stack || error.message || error);
    return new NextResponse(`Internal Server Error: ${error.message}`, { status: 500 });
  }
}