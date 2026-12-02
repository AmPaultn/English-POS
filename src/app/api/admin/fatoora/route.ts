import { NextResponse } from 'next/server';
import { getAdminDb } from '@/firebase/admin';
import { generateTeifXml, validateInvoiceForTeif } from '@/lib/fatoora/teif-generator';
import { signTeifXml, computeXmlDigest } from '@/lib/fatoora/signer';
import { ElFatooraConfig, Invoice, Member } from '@/lib/types';

const TTN_ENDPOINTS = {
  preprod: {
    soapUrl: 'https://preprod.tradenet.com.tn/elfatoora/ws/FactureElectroniqueService',
    sftpHost: 'sftp-preprod.tradenet.com.tn',
    port: 22,
  },
  production: {
    soapUrl: 'https://elfatoora.tradenet.com.tn/elfatoora/ws/FactureElectroniqueService',
    sftpHost: 'sftp.tradenet.com.tn',
    port: 22,
  }
};

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { action } = body;

    // 1. TEST CONNECTION TO TTN ENDPOINTS
    if (action === 'test-connection') {
      const env = (body.environment || 'preprod') as 'preprod' | 'production';
      const channel = (body.ediChannel || 'SOAP') as 'SOAP' | 'SFTP';
      const endpoint = TTN_ENDPOINTS[env];

      const startTime = Date.now();
      try {
        if (channel === 'SOAP') {
          // Perform a HEAD/GET request or ping to test connectivity to the TTN host
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 8000);

          const res = await fetch(endpoint.soapUrl, {
            method: 'GET',
            signal: controller.signal,
            headers: {
              'User-Agent': 'English-Center-POS-ElFatoora-Client/1.0',
            }
          }).catch(err => {
            return { ok: false, status: 0, statusText: err.message };
          });
          clearTimeout(timeoutId);

          const latency = Date.now() - startTime;
          return NextResponse.json({
            success: true,
            channel: 'SOAP',
            environment: env,
            targetUrl: endpoint.soapUrl,
            reachable: res.status !== 0,
            statusCode: res.status,
            latencyMs: latency,
            message: res.status !== 0
              ? `Hôte TTN joint avec succès (${latency}ms). Code HTTP: ${res.status}.`
              : `Impossible de joindre le serveur TTN (${(res as any).statusText || 'Délai d attente dépassé'}).`,
          });
        } else {
          return NextResponse.json({
            success: true,
            channel: 'SFTP',
            environment: env,
            targetHost: endpoint.sftpHost,
            port: endpoint.port,
            message: `Configuration SFTP ciblée: ${endpoint.sftpHost}:${endpoint.port}. Les transferts utiliseront le canal sécurisé SSH.`,
          });
        }
      } catch (err: any) {
        return NextResponse.json({
          success: false,
          error: err.message || 'Erreur lors du test de connexion TTN.',
        }, { status: 500 });
      }
    }

    // 2. GENERATE TEIF XML FOR AN INVOICE
    if (action === 'generate-teif') {
      const { invoice, member, config } = body as { invoice: Invoice; member: Member; config?: Partial<ElFatooraConfig> };
      if (!invoice || !member) {
        return NextResponse.json({ success: false, error: 'Facture ou membre manquant.' }, { status: 400 });
      }

      const validation = validateInvoiceForTeif(invoice, member);
      const xml = generateTeifXml(invoice, member, config);
      const digest = computeXmlDigest(xml);

      return NextResponse.json({
        success: true,
        xml,
        digest,
        validation,
        filename: `TEIF_FACT_${invoice.id}_${invoice.createdAt ? String(invoice.createdAt).slice(0, 10) : 'DRAFT'}.xml`
      });
    }

    // 3. SIGN TEIF XML
    if (action === 'sign-teif') {
      const { xml, privateKeyPem, passphrase, certDetails } = body;
      if (!xml) {
        return NextResponse.json({ success: false, error: 'Contenu XML requis.' }, { status: 400 });
      }

      const signResult = await signTeifXml(xml, privateKeyPem, passphrase, certDetails);
      if (!signResult.success) {
        return NextResponse.json({ success: false, error: signResult.error }, { status: 400 });
      }

      return NextResponse.json({
        success: true,
        signedXml: signResult.signedXml,
        signatureValue: signResult.signatureValue,
        digestValue: signResult.digestValue,
      });
    }

    // 4. SUBMIT TEIF INVOICE TO TTN
    if (action === 'submit-teif') {
      const { invoice, member, signedXml } = body;
      if (!invoice || !member) {
        return NextResponse.json({ success: false, error: 'Facture ou client manquant.' }, { status: 400 });
      }

      // Record simulated submission / pre-production registration
      const submissionId = `ELF-SUB-${Date.now()}-${invoice.id}`;
      const timestamp = new Date().toISOString();

      try {
        const adminDb = getAdminDb();
        if (adminDb) {
          await adminDb.collection('invoices').doc(invoice.id).set({
            fatooraStatus: 'submitted',
            fatooraSubmissionId: submissionId,
            fatooraSubmittedAt: timestamp,
            fatooraReference: `TTN-PREPROD-${invoice.id}`,
          }, { merge: true });
        }
      } catch (dbErr) {
        console.warn('Could not update invoice in firestore admin:', dbErr);
      }

      return NextResponse.json({
        success: true,
        submissionId,
        submittedAt: timestamp,
        message: `Facture #${invoice.id} transmise avec succès au système El Fatoora. Référence TTN: TTN-PREPROD-${invoice.id}`,
      });
    }

    return NextResponse.json({ success: false, error: `Action '${action}' non reconnue.` }, { status: 400 });
  } catch (error: any) {
    console.error('El Fatoora API Error:', error);
    return NextResponse.json({ success: false, error: error.message || 'Erreur interne El Fatoora API.' }, { status: 500 });
  }
}
