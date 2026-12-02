import { NextResponse } from 'next/server';
import { Resend } from 'resend';
import { getEmailConfig } from '@/lib/email-helpers';
import { APP_CONFIG, formatCurrency } from '@/lib/app-config';

export async function POST(req: Request) {
  try {
    const {
      invoice,
      member,
      action,
      pdfBase64,
      apiKey: customApiKey,
      fromEmail: customFromEmail,
      fromName: customFromName
    } = await req.json();

    if (!member || !member.email) {
      return NextResponse.json({ success: false, error: 'Recipient member has no valid email address.' }, { status: 400 });
    }

    const savedConfig = await getEmailConfig();

    let apiKey = (customApiKey || savedConfig.apiKey || '').trim();
    if (apiKey.startsWith('"') && apiKey.endsWith('"')) apiKey = apiKey.slice(1, -1);
    if (apiKey.startsWith("'") && apiKey.endsWith("'")) apiKey = apiKey.slice(1, -1);

    if (!apiKey) {
      return NextResponse.json({
        success: false,
        error: 'Resend API Key is missing. Please configure it in Settings > Email Notifications.',
      }, { status: 400 });
    }

    const fromEmail = (customFromEmail || savedConfig.fromEmail || APP_CONFIG.business.email).trim();
    const fromName = (customFromName || savedConfig.fromName || APP_CONFIG.business.name).trim();
    const senderString = fromName ? `${fromName} <${fromEmail}>` : fromEmail;

    const resend = new Resend(apiKey);
    const businessName = fromName || APP_CONFIG.business.name;
    const portalUrl = APP_CONFIG.business.portalUrl;

    let subject = '';
    let htmlContent = '';
    const memberName = member.name?.split(' ')[0] || 'Member';
    const amount = invoice.netToPay || invoice.total;
    const formattedAmount = formatCurrency(amount);
    const dueDate = invoice.dueDate ? new Date(invoice.dueDate).toLocaleDateString() : 'N/A';

    if (action === 'sent') {
      subject = `New Invoice #${invoice.id} from ${businessName}`;
      htmlContent = `
        <div style="font-family: sans-serif; color: #333; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 8px; padding: 32px;">
          <h2 style="margin-top: 0;">Hi ${memberName},</h2>
          <p>A new invoice (<strong>#${invoice.id}</strong>) for <strong>${formattedAmount}</strong> has been generated for your account.</p>
          <p>It is due on <strong>${dueDate}</strong>.</p>
          <br/>
          <a href="${portalUrl}" style="background-color: #2563eb; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">View in Portal</a>
          <br/><br/>
          <p style="margin-bottom: 0;">Thank you for your business!</p>
          <p style="margin-top: 4px;"><strong>- The ${businessName} Team</strong></p>
        </div>
      `;
    } else if (action === 'paid') {
      subject = `Payment Receipt for Invoice #${invoice.id}`;
      htmlContent = `
        <div style="font-family: sans-serif; color: #333; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 8px; padding: 32px;">
          <h2 style="margin-top: 0;">Hi ${memberName},</h2>
          <p>We have successfully received your payment of <strong>${formattedAmount}</strong> for invoice <strong>#${invoice.id}</strong>.</p>
          <p>Thank you for your prompt payment!</p>
          <br/>
          <p style="margin-bottom: 0;"><strong>- The ${businessName} Team</strong></p>
        </div>
      `;
    } else if (action === 'reminder') {
      subject = `Action Required: Invoice #${invoice.id} is Past Due`;
      htmlContent = `
        <div style="font-family: sans-serif; color: #333; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 8px; padding: 32px;">
          <h2 style="margin-top: 0;">Hi ${memberName},</h2>
          <p>This is a reminder that your invoice (<strong>#${invoice.id}</strong>) for <strong>${formattedAmount}</strong> was due on <strong>${dueDate}</strong> and is currently unpaid.</p>
          <p>Please arrange for payment as soon as possible to avoid interruptions to your service.</p>
          <br/>
          <a href="${portalUrl}" style="background-color: #ef4444; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">Pay Now</a>
          <br/><br/>
          <p style="font-size: 12px; color: #64748b;">If you have already paid this invoice, please disregard this email.</p>
          <p style="margin-bottom: 0;"><strong>- The ${businessName} Team</strong></p>
        </div>
      `;
    }

    let attachments = undefined;
    if (pdfBase64) {
      const cleanBase64 = pdfBase64.includes(';base64,')
        ? pdfBase64.split(';base64,')[1]
        : pdfBase64;
      attachments = [
        {
          filename: `Invoice_${invoice.id}.pdf`,
          content: Buffer.from(cleanBase64, 'base64'),
        }
      ];
    }

    const response = await resend.emails.send({
      from: senderString,
      to: member.email,
      subject: subject,
      html: htmlContent,
      ...(attachments ? { attachments } : {})
    });

    if (response.error) {
      console.error('Resend API error:', response.error);
      return NextResponse.json({
        success: false,
        error: response.error.message || 'Resend rejected the email request.',
        details: response.error
      }, { status: 400 });
    }

    return NextResponse.json({ success: true, messageId: response.data?.id });

  } catch (error: any) {
    console.error('Email sending error:', error);
    return NextResponse.json({ success: false, error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}