import { NextResponse } from 'next/server';
import { getAdminDb } from '@/firebase/admin';
import type { DigiGoConfig } from '@/lib/types';
import { finalizeDigiGoSignature } from '@/lib/digigo/digigo-client';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { invoiceId, code, hash, redirectUri } = body;

    if (!invoiceId || !hash) {
      return NextResponse.json({ success: false, error: 'invoiceId et hash requis' }, { status: 400 });
    }

    const strInvoiceId = String(invoiceId).trim();
    let invoiceRef: any = null;

    try {
      const adminDb = getAdminDb();
      if (adminDb) {
        invoiceRef = adminDb.collection('invoices').doc(strInvoiceId);
        const invoiceSnap = await invoiceRef.get();
        if (!invoiceSnap.exists) {
          console.warn(`Facture #${strInvoiceId} non trouvée dans Firestore admin.`);
        }
      }
    } catch (dbErr) {
      console.warn('⚠️ Admin Firestore lookup warning in complete-signature:', dbErr);
    }

    // Load config
    let config: DigiGoConfig = {
      clientId: 'sandbox',
      clientSecret: '',
      environment: 'sandbox',
      signatoryEmail: 'learn@lancercommunities.com',
      signatoryName: '',
      signatoryCin: '',
      signatoryPhone: '',
    };

    try {
      const adminDb = getAdminDb();
      if (adminDb) {
        // Read general settings: first check dedicated settings/digigo, then fallback to settings/fatoora
        const digigoSnap = await adminDb.collection('settings').doc('digigo').get();
        if (digigoSnap.exists) {
          const data = digigoSnap.data() || {};
          if (data.signatoryEmail) config.signatoryEmail = data.signatoryEmail;
          if (data.signatoryName) config.signatoryName = data.signatoryName;
          else if (data.signatoryNom && data.signatoryPrenom) {
            config.signatoryName = `${data.signatoryPrenom} ${data.signatoryNom}`;
          }
          if (data.signatoryCin) config.signatoryCin = data.signatoryCin;
          if (data.signatoryPhone) config.signatoryPhone = data.signatoryPhone;
          if (data.clientId) config.clientId = data.clientId;
          if (data.environment) config.environment = data.environment;
        } else {
          const settingsSnap = await adminDb.collection('settings').doc('fatoora').get();
          if (settingsSnap.exists) {
            const data = settingsSnap.data() || {};
            if (data.signatoryEmail) config.signatoryEmail = data.signatoryEmail;
            if (data.signatoryNom && data.signatoryPrenom) {
              config.signatoryName = `${data.signatoryPrenom} ${data.signatoryNom}`;
            }
            if (data.signatoryCin) config.signatoryCin = data.signatoryCin;
            if (data.signatoryPhone) config.signatoryPhone = data.signatoryPhone;
            if (data.digigoClientId) config.clientId = data.digigoClientId;
            if (data.digigoClientSecret) config.clientSecret = data.digigoClientSecret;
            if (data.digigoEnvironment) config.environment = data.digigoEnvironment;
            else if (data.environment) config.environment = data.environment;
          }
        }

        // Read secure settings for private keys/secrets
        const secureDigigoSnap = await adminDb.collection('settings_secure').doc('digigo').get();
        if (secureDigigoSnap.exists) {
          const sec = secureDigigoSnap.data() || {};
          if (sec.clientSecret) config.clientSecret = sec.clientSecret;
          if (sec.clientId) config.clientId = sec.clientId;
        } else {
          const secureSnap = await adminDb.collection('settings_secure').doc('fatoora').get();
          if (secureSnap.exists) {
            const sec = secureSnap.data() || {};
            if (sec.digigoClientId) config.clientId = sec.digigoClientId;
            if (sec.digigoClientSecret) config.clientSecret = sec.digigoClientSecret;
          }
        }
      }
    } catch (cfgErr) {
      console.warn('Utilisation configuration DigiGo par défaut (non bloquant):', cfgErr);
    }

    const origin = new URL(request.url).origin;
    const finalRedirectUri = redirectUri || `${origin}/invoicing`;

    // Finalize signature
    const result = await finalizeDigiGoSignature(code || 'simulated_code', hash, config, finalRedirectUri);

    if (!result.success) {
      if (invoiceRef) {
        try {
          await invoiceRef.set(
            {
              digigoStatus: 'failed',
            },
            { merge: true }
          );
        } catch (failErr) {
          console.warn('Could not record failed status:', failErr);
        }
      }
      return NextResponse.json({ success: false, error: result.error || 'Échec de signature' }, { status: 400 });
    }

    // Seal and update invoice in Firestore via Admin SDK
    const signedPayload = {
      digigoStatus: 'signed',
      digigoSignedAt: result.signedAt || new Date().toISOString(),
      digigoSignatureValue: result.signatureValue || '',
      digigoSignerName: result.signerName || config.signatoryName,
      digigoSignerEmail: result.signerEmail || config.signatoryEmail,
      digigoCertSerial: result.certSerial || config.signatoryCin,
      digigoTimestamp: result.timestampToken || '',
      digigoHash: hash,
    };

    if (invoiceRef) {
      try {
        await invoiceRef.set(signedPayload, { merge: true });
      } catch (writeErr) {
        console.warn('⚠️ Could not update signed status in firestore admin:', writeErr);
      }
    }

    return NextResponse.json({
      success: true,
      message: `Facture #${strInvoiceId} signée électroniquement avec succès via TunTrust DigiGo.`,
      signedAt: signedPayload.digigoSignedAt,
      signerName: signedPayload.digigoSignerName,
      certSerial: signedPayload.digigoCertSerial,
      signatureValue: signedPayload.digigoSignatureValue,
      timestampToken: signedPayload.digigoTimestamp,
      hash,
    });
  } catch (error: any) {
    console.error('Error in /api/digigo/complete-signature:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: error.message || 'Erreur interne lors de la validation de signature DigiGo.' 
      }, 
      { status: 500 }
    );
  }
}
