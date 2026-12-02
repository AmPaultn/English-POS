import { NextResponse } from 'next/server';
import { Resend } from 'resend';
import { getEmailConfig } from '@/lib/email-helpers';
import { APP_CONFIG } from '@/lib/app-config';

export async function POST(req: Request) {
  try {
    const { to, apiKey: customApiKey, fromEmail: customFromEmail, fromName: customFromName } =
      await req.json();

    if (!to || typeof to !== 'string' || !to.includes('@')) {
      return NextResponse.json({ success: false, error: 'A valid recipient email address is required.' }, { status: 400 });
    }

    const savedConfig = await getEmailConfig();

    let apiKey = (customApiKey || savedConfig.apiKey || '').trim();
    if (apiKey.startsWith('"') && apiKey.endsWith('"')) apiKey = apiKey.slice(1, -1);
    if (apiKey.startsWith("'") && apiKey.endsWith("'")) apiKey = apiKey.slice(1, -1);

    if (!apiKey) {
      return NextResponse.json({
        success: false,
        error: 'No Resend API key provided or found. Please enter an API key starting with re_.',
      }, { status: 400 });
    }

    const fromEmail = (customFromEmail || savedConfig.fromEmail || APP_CONFIG.business.email).trim();
    const fromName = (customFromName || savedConfig.fromName || APP_CONFIG.business.name).trim();
    const sender = fromName ? `${fromName} <${fromEmail}>` : fromEmail;

    const resend = new Resend(apiKey);

    const response = await resend.emails.send({
      from: sender,
      to,
      subject: `Test Email from ${fromName} (Resend Integration)`,
      html: `
        <div style="font-family: sans-serif; color: #1e293b; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 8px; padding: 32px; background-color: #ffffff;">
          <div style="border-bottom: 2px solid #2563eb; padding-bottom: 16px; margin-bottom: 20px;">
            <h2 style="margin: 0; color: #0f172a;">${fromName}</h2>
            <p style="margin: 4px 0 0 0; color: #64748b; font-size: 13px;">Automated Email Service Verification</p>
          </div>
          
          <div style="background-color: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 6px; padding: 16px; margin-bottom: 20px;">
            <h3 style="margin: 0 0 8px 0; color: #166534; font-size: 16px;">✅ Email Service is Working!</h3>
            <p style="margin: 0; color: #15803d; font-size: 14px;">
              Your Resend API key and sender configuration (<code>${fromEmail}</code>) have been successfully verified.
            </p>
          </div>

          <p style="font-size: 13px; color: #475569; line-height: 1.5;">
            This test confirms that your system can now automatically send:
          </p>
          <ul style="font-size: 13px; color: #475569; padding-left: 20px; line-height: 1.6;">
            <li>Invoice receipts and PDF attachments</li>
            <li>Past-due payment reminders</li>
            <li>Membership and pass expiration alerts</li>
          </ul>

          <div style="border-top: 1px solid #e2e8f0; padding-top: 16px; margin-top: 24px; font-size: 12px; color: #94a3b8;">
            Sent on ${new Date().toUTCString()} · Powered by Resend
          </div>
        </div>
      `,
    });

    if (response.error) {
      return NextResponse.json({
        success: false,
        error: response.error.message || 'Resend rejected the email.',
        details: response.error,
      }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      messageId: response.data?.id,
    });
  } catch (error: any) {
    console.error('Test email error:', error);
    return NextResponse.json({
      success: false,
      error: error.message || 'Internal server error while sending test email.',
    }, { status: 500 });
  }
}
