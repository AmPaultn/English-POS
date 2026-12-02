import crypto from 'crypto';
import type { Invoice, DigiGoConfig } from '@/lib/types';

export const DIGIGO_PROD_URL = 'https://digigo.tuntrust.tn/tunsign-proxy-webapp';

export interface DigiGoSignRequest {
  invoice: Invoice;
  config: DigiGoConfig;
  redirectUri: string;
}

export interface DigiGoSignResponse {
  success: boolean;
  authorizeUrl?: string;
  txId?: string;
  hash?: string;
  isSandbox?: boolean;
  error?: string;
}

export interface DigiGoVerifyResult {
  success: boolean;
  signatureValue?: string;
  signedAt?: string;
  timestampToken?: string;
  certSerial?: string;
  signerName?: string;
  signerEmail?: string;
  txId?: string;
  error?: string;
}

/**
 * Computes a deterministic SHA-256 Base64 hash for an invoice.
 */
export function computeInvoiceDigest(invoice: Partial<Invoice>): string {
  let createdAtStr = '';
  if (typeof invoice.createdAt === 'string') {
    createdAtStr = invoice.createdAt;
  } else if (invoice.createdAt && typeof (invoice.createdAt as any).toDate === 'function') {
    createdAtStr = (invoice.createdAt as any).toDate().toISOString();
  } else if (invoice.createdAt && typeof (invoice.createdAt as any).seconds === 'number') {
    createdAtStr = new Date((invoice.createdAt as any).seconds * 1000).toISOString();
  } else if (invoice.createdAt) {
    createdAtStr = String(invoice.createdAt);
  }

  const payload = {
    id: String(invoice.id || ''),
    customerId: String(invoice.customerId || ''),
    items: Array.isArray(invoice.items)
      ? invoice.items.map(it => ({
          description: String(it.description || ''),
          quantity: Number(it.quantity) || 0,
          unitPrice: Number(it.unitPrice) || 0,
        }))
      : [],
    subtotal: Number(invoice.subtotal) || 0,
    discount: Number(invoice.discount) || 0,
    tax: Number(invoice.tax) || 0,
    total: Number(invoice.total) || 0,
    taxRate: Number(invoice.taxRate) || 0,
    timbreFiscal: Number(invoice.timbreFiscal) || 0,
    netToPay: Number(invoice.netToPay ?? invoice.total) || 0,
    createdAt: createdAtStr,
  };

  const jsonStr = JSON.stringify(payload, Object.keys(payload).sort());
  return crypto.createHash('sha256').update(jsonStr, 'utf8').digest('base64');
}

/**
 * Initiates the DigiGo signature process according to TunTrust API Section 3.2.
 */
export async function initiateDigiGoSignature(
  invoice: Invoice,
  config: DigiGoConfig,
  redirectUri: string
): Promise<DigiGoSignResponse> {
  const hash = computeInvoiceDigest(invoice);
  const txId = `dg_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;

  const isSandbox = !config.clientId || config.clientId === 'sandbox' || config.environment === 'sandbox';

  if (isSandbox) {
    // Sandbox simulation: Return local simulation endpoint URL
    return {
      success: true,
      authorizeUrl: `/api/digigo/mock-auth?txId=${txId}&invoiceId=${invoice.id}&hash=${encodeURIComponent(hash)}`,
      txId,
      hash,
      isSandbox: true,
    };
  }

  // TunTrust requires clientId to be a valid AED UUID (Section 3.2)
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const rawClientId = (config.clientId || '').trim();

  if (!uuidRegex.test(rawClientId)) {
    return {
      success: false,
      error: `Le Client ID AED ("${rawClientId}") n'est pas un UUID valide. En mode Production, l'API TunTrust exige l'identifiant technique à 36 caractères de votre convention AED (ex: 694b650c-eceb-4765-94f7-d170b4a9807c). Ne saisissez pas d'adresse email dans ce champ. Si vous n'avez pas de convention AED avec TunTrust, basculez sur Sandbox ou signez directement sur https://digigo.tuntrust.tn/signDocument/signaturePDF.`,
    };
  }

  // Official TunTrust DigiGo Endpoint: Section 3.2
  // GET /oauth2/authorize?redirectUri=...&responseType=code&scope=credential&credentialId=...&clientId=...&numSignatures=1&hash=...
  const params = new URLSearchParams({
    redirectUri,
    responseType: 'code',
    scope: 'credential',
    credentialId: config.signatoryEmail,
    clientId: config.clientId,
    numSignatures: '1',
    hash,
  });

  const authorizeUrl = `${DIGIGO_PROD_URL}/oauth2/authorize?${params.toString()}`;

  return {
    success: true,
    authorizeUrl,
    txId,
    hash,
    isSandbox: false,
  };
}

/**
 * Completes the DigiGo signature by exchanging code for SAD and signing the hash (Section 3.3 & 3.4).
 */
export async function finalizeDigiGoSignature(
  code: string,
  hash: string,
  config: DigiGoConfig,
  redirectUri: string
): Promise<DigiGoVerifyResult> {
  const isSandbox = !config.clientId || config.clientId === 'sandbox' || config.environment === 'sandbox';

  if (isSandbox) {
    // Generate realistic TunTrust simulation signature
    const simSigner = crypto.createSign('SHA256');
    simSigner.update(hash);
    simSigner.end();

    // Use a local RSA dummy key or pseudo-signature
    const dummySignature = crypto.randomBytes(256).toString('base64');
    const dummyTimestamp = crypto.randomBytes(128).toString('base64');
    const dummySerial = `TN-${Date.now().toString(16).toUpperCase()}-TTN`;

    return {
      success: true,
      signatureValue: dummySignature,
      signedAt: new Date().toISOString(),
      timestampToken: dummyTimestamp,
      certSerial: dummySerial,
      signerName: config.signatoryName || '',
      signerEmail: config.signatoryEmail || 'learn@lancercommunities.com',
      txId: `tx_ttn_${Date.now()}`,
    };
  }

  try {
    // 1. Exchange code for SAD (Signature Activation Data) - Section 3.3
    // Extract jti unique identifier if code is passed as a signed JWT token
    let authCode = code.trim();
    if (authCode.includes('.')) {
      try {
        const parts = authCode.split('.');
        if (parts.length >= 2) {
          const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
          const jsonStr = Buffer.from(base64, 'base64').toString('utf8');
          const parsed = JSON.parse(jsonStr);
          if (parsed.jti) {
            authCode = parsed.jti;
          }
        }
      } catch (jwtErr) {
        console.warn('Could not parse JWT token for jti extraction:', jwtErr);
      }
    }

    const tokenUrl = `${DIGIGO_PROD_URL}/services/v1/oauth2/token/${encodeURIComponent(config.clientId)}/authorization_code/${encodeURIComponent(config.clientSecret)}/${encodeURIComponent(authCode)}`;

    const tokenRes = await fetch(tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ redirectUri }),
    });

    if (!tokenRes.ok) {
      const errText = await tokenRes.text();
      throw new Error(`Erreur authentification TunTrust (code exchange): ${errText}`);
    }

    const tokenData = await tokenRes.json();
    const sad = tokenData.sad;
    if (!sad) {
      throw new Error('Jeton d\'activation de signature (sad) introuvable dans la réponse TunTrust.');
    }

    // 2. Call signHash with the SAD and document digest - Section 3.4
    const signUrl = `${DIGIGO_PROD_URL}/services/v1/signatures/signHash/${encodeURIComponent(config.clientId)}/${encodeURIComponent(config.signatoryEmail)}/${encodeURIComponent(sad)}/SHA256/RSA`;

    const signRes = await fetch(signUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([hash]),
    });

    if (!signRes.ok) {
      const errText = await signRes.text();
      throw new Error(`Échec de la signature TunTrust: ${errText}`);
    }

    const signData = await signRes.json();
    const signatureValue = Array.isArray(signData) ? signData[0]?.value : signData.value;

    // 3. Obtain official RFC 3161 Timestamp - Section 3.6
    let timestampToken = '';
    try {
      const tsUrl = `${DIGIGO_PROD_URL}/services/v1/signatures/timestamp/${encodeURIComponent(config.clientId)}/SHA256`;
      const tsRes = await fetch(tsUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: hash,
      });
      if (tsRes.ok) {
        timestampToken = await tsRes.text();
      }
    } catch (tsErr) {
      console.warn('Horodatage TunTrust non disponible, poursuite sans timestamp optionnel:', tsErr);
    }

    return {
      success: true,
      signatureValue,
      signedAt: new Date().toISOString(),
      timestampToken,
      certSerial: config.signatoryCin || 'TUNTRUST-QUALIFIED-CERT',
      signerName: config.signatoryName || '',
      signerEmail: config.signatoryEmail || 'learn@lancercommunities.com',
    };
  } catch (err: any) {
    return {
      success: false,
      error: err.message || 'Échec de la signature électronique DigiGo.',
    };
  }
}
