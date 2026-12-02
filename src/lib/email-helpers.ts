import { getAdminDb } from '@/firebase/admin';
import { Resend } from 'resend';
import { APP_CONFIG } from '@/lib/app-config';

export interface EmailConfig {
  apiKey: string;
  fromEmail: string;
  fromName: string;
  source: 'firestore' | 'env' | 'none';
}

/**
 * Retrieves the active email configuration.
 * Checks Firestore settings_secure/email first, then falls back to process.env.
 */
export async function getEmailConfig(): Promise<EmailConfig> {
  let apiKey = '';
  let fromEmail = '';
  let fromName = '';
  let source: EmailConfig['source'] = 'none';

  // 1. Try reading from Firestore (settings_secure/email)
  try {
    const adminDb = getAdminDb();
    const docSnap = await adminDb.collection('settings_secure').doc('email').get();
    if (docSnap.exists) {
      const data = docSnap.data();
      if (data?.resendApiKey) {
        apiKey = data.resendApiKey.trim();
        source = 'firestore';
      }
      if (data?.fromEmail) {
        fromEmail = data.fromEmail.trim();
      }
      if (data?.fromName) {
        fromName = data.fromName.trim();
      }
    }
  } catch (err) {
    console.warn('⚠️ Could not load email settings from Firestore, using env fallback:', err);
  }

  // 2. Fallback to process.env if not set in Firestore
  if (!apiKey && process.env.RESEND_API_KEY) {
    apiKey = process.env.RESEND_API_KEY.trim();
    source = 'env';
  }

  if (!fromEmail && process.env.RESEND_FROM_EMAIL) {
    fromEmail = process.env.RESEND_FROM_EMAIL.trim();
  }

  // Strip potential surrounding quotes if entered in console
  if (apiKey.startsWith('"') && apiKey.endsWith('"')) apiKey = apiKey.slice(1, -1);
  if (apiKey.startsWith("'") && apiKey.endsWith("'")) apiKey = apiKey.slice(1, -1);

  if (fromEmail.startsWith('"') && fromEmail.endsWith('"')) fromEmail = fromEmail.slice(1, -1);
  if (fromEmail.startsWith("'") && fromEmail.endsWith("'")) fromEmail = fromEmail.slice(1, -1);

  return {
    apiKey,
    fromEmail: fromEmail || APP_CONFIG.business.email,
    fromName: fromName || APP_CONFIG.business.name,
    source: apiKey ? source : 'none',
  };
}

/**
 * Returns an initialized Resend client along with sender details.
 */
export async function getResendClient(): Promise<{
  resend: Resend;
  fromEmail: string;
  fromName: string;
  senderString: string;
}> {
  const config = await getEmailConfig();

  if (!config.apiKey) {
    throw new Error(
      'Resend API Key is missing. Please configure it in Settings > Email Notifications or set RESEND_API_KEY.'
    );
  }

  const resend = new Resend(config.apiKey);
  const senderString = config.fromName
    ? `${config.fromName} <${config.fromEmail}>`
    : config.fromEmail;

  return {
    resend,
    fromEmail: config.fromEmail,
    fromName: config.fromName,
    senderString,
  };
}
