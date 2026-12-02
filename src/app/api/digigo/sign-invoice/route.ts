import { NextResponse } from 'next/server';
import { getAdminDb } from '@/firebase/admin';
import type { Invoice, DigiGoConfig } from '@/lib/types';
import { initiateDigiGoSignature } from '@/lib/digigo/digigo-client';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { invoiceId, redirectUri, invoiceData } = body;

    if (!invoiceId) {
      return NextResponse.json({ success: false, error: 'invoiceId requis' }, { status: 400 });
    }

    const strInvoiceId = String(invoiceId).trim();
    let invoice: Invoice | null = null;
    let invoiceRef: any = null;

    // 1. Fetch invoice from Firestore via Admin SDK
    try {
      const adminDb = getAdminDb();
      if (adminDb) {
        invoiceRef = adminDb.collection('invoices').doc(strInvoiceId);
        const invoiceSnap = await invoiceRef.get();
        if (invoiceSnap.exists) {
          invoice = { id: invoiceSnap.id, ...invoiceSnap.data() } as Invoice;
        }
      }
    } catch (dbErr) {
      console.warn('⚠️ Admin Firestore lookup warning:', dbErr);
    }

    // Fallback to client-provided invoice payload if firestore lookup returned null
    if (!invoice && invoiceData && invoiceData.id === strInvoiceId) {
      invoice = invoiceData as Invoice;
    }

    if (!invoice) {
      return NextResponse.json(
        { success: false, error: `Facture #${strInvoiceId} introuvable.` },
        { status: 404 }
      );
    }

    // 2. Fetch DigiGo / Fatoora settings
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

    // 3. Initiate DigiGo signature request
    const origin = new URL(request.url).origin;
    const finalRedirectUri = redirectUri || `${origin}/invoicing?digigo_callback=true`;

    const result = await initiateDigiGoSignature(invoice, config, finalRedirectUri);

    if (result.success && invoiceRef) {
      try {
        await invoiceRef.set(
          {
            digigoStatus: 'pending',
            digigoHash: result.hash,
            digigoTxId: result.txId,
          },
          { merge: true }
        );
      } catch (writeErr) {
        console.warn('⚠️ Could not update pending status in firestore admin:', writeErr);
      }
    }

    return NextResponse.json(result);
  } catch (error: any) {
    console.error('Error in /api/digigo/sign-invoice:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: error.message || 'Erreur interne lors de la préparation de la signature DigiGo.' 
      }, 
      { status: 500 }
    );
  }
}
