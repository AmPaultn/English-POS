import crypto from 'crypto';

export interface SigningResult {
  success: boolean;
  signedXml?: string;
  signatureValue?: string;
  digestValue?: string;
  error?: string;
}

/**
 * Computes a standard SHA-256 Base64 digest of XML text.
 */
export function computeXmlDigest(xmlContent: string): string {
  const hash = crypto.createHash('sha256');
  hash.update(xmlContent.trim(), 'utf8');
  return hash.digest('base64');
}

/**
 * Generates an XML-DSig enveloped signature block compliant with Tunisian electronic invoicing specs.
 */
export function embedXmlSignature(
  xmlContent: string,
  signatureBase64: string,
  digestBase64: string,
  certDetails?: {
    certSerialDec?: string;
    certSerialHex?: string;
    issuerName?: string;
    x509CertificateBase64?: string;
  }
): string {
  const serialNumber = certDetails?.certSerialDec || certDetails?.certSerialHex || '0';
  const issuer = certDetails?.issuerName || 'CN=TunTrust PKI, O=Agence Nationale de Certification Electronique, C=TN';

  const signatureBlock = `  <Signature xmlns="http://www.w3.org/2000/09/xmldsig#">
    <SignedInfo>
      <CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"/>
      <SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#rsa-sha256"/>
      <Reference URI="">
        <Transforms>
          <Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"/>
          <Transform Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"/>
        </Transforms>
        <DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"/>
        <DigestValue>${digestBase64}</DigestValue>
      </Reference>
    </SignedInfo>
    <SignatureValue>${signatureBase64}</SignatureValue>
    <KeyInfo>
      <X509Data>
        <X509IssuerSerial>
          <X509IssuerName>${issuer}</X509IssuerName>
          <X509SerialNumber>${serialNumber}</X509SerialNumber>
        </X509IssuerSerial>
        ${certDetails?.x509CertificateBase64 ? `<X509Certificate>${certDetails.x509CertificateBase64}</X509Certificate>` : ''}
      </X509Data>
    </KeyInfo>
  </Signature>`;

  // Insert signature just before closing </TEIF>
  if (xmlContent.includes('</TEIF>')) {
    return xmlContent.replace('</TEIF>', `${signatureBlock}\n</TEIF>`);
  }
  return `${xmlContent}\n${signatureBlock}`;
}

/**
 * Digitally signs a TEIF XML document using an RSA private key.
 */
export async function signTeifXml(
  xmlContent: string,
  privateKeyPem: string,
  passphrase?: string,
  certDetails?: {
    certSerialDec?: string;
    certSerialHex?: string;
    issuerName?: string;
    x509CertificateBase64?: string;
  }
): Promise<SigningResult> {
  try {
    if (!xmlContent) throw new Error("Aucun contenu XML fourni.");
    if (!privateKeyPem) throw new Error("Clé privée ou certificat non configuré.");

    const digestBase64 = computeXmlDigest(xmlContent);

    const sign = crypto.createSign('SHA256');
    sign.update(xmlContent.trim());
    sign.end();

    const signatureBase64 = sign.sign(
      {
        key: privateKeyPem,
        passphrase: passphrase || undefined,
      },
      'base64'
    );

    const signedXml = embedXmlSignature(xmlContent, signatureBase64, digestBase64, certDetails);

    return {
      success: true,
      signedXml,
      signatureValue: signatureBase64,
      digestValue: digestBase64,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err.message || "Échec de la signature électronique.",
    };
  }
}
