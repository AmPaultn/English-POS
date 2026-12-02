import { Invoice, Member, ElFatooraConfig } from '@/lib/types';
import { APP_CONFIG } from '@/lib/app-config';

/**
 * Escapes XML special characters to prevent invalid markup or injection.
 */
function escapeXml(unsafe: string | number | null | undefined): string {
  if (unsafe === null || unsafe === undefined) return '';
  return String(unsafe)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Formats a number to 3 decimal places (standard for Tunisian Dinar TND).
 */
function formatTnd(val: number | null | undefined): string {
  const num = typeof val === 'number' && !isNaN(val) ? val : 0;
  return num.toFixed(3);
}

/**
 * Formats a date to ISO YYYY-MM-DD.
 */
function formatDate(dateVal: any): string {
  if (!dateVal) return new Date().toISOString().split('T')[0];
  try {
    if (typeof dateVal.toDate === 'function') {
      return dateVal.toDate().toISOString().split('T')[0];
    }
    const d = new Date(dateVal);
    if (!isNaN(d.getTime())) {
      return d.toISOString().split('T')[0];
    }
  } catch {
    // fallback
  }
  return new Date().toISOString().split('T')[0];
}

export interface TeifValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * Validates whether an Invoice and Member contain all necessary fields for El Fatoora compliance.
 */
export function validateInvoiceForTeif(invoice: Invoice, member?: Member | null): TeifValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!invoice.id) errors.push("Numéro de facture manquant.");
  if (!invoice.items || invoice.items.length === 0) errors.push("La facture doit contenir au moins une ligne d'article.");
  if (!member) {
    errors.push("Informations client (destinataire) manquantes.");
  } else {
    if (!member.name) errors.push("Nom du client manquant.");
    if (!member.matriculeFiscale && !member.cin && !member.passportNumber) {
      warnings.push("Le client n'a pas de Matricule Fiscal ou CIN/Passeport renseigné.");
    }
  }

  if (invoice.total <= 0) {
    warnings.push("Le montant total de la facture est nul ou négatif.");
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings
  };
}

/**
 * Generates an El Fatoora / TTN compliant TEIF XML document for a given Invoice.
 * Standard: TEIF Version 1.8.8 (Tunisie TradeNet).
 */
export function generateTeifXml(
  invoice: Invoice,
  member: Member,
  config?: Partial<ElFatooraConfig>
): string {
  const issueDate = formatDate(invoice.createdAt);
  const dueDate = formatDate(invoice.dueDate);
  const currency = 'TND';

  // Seller Details
  const sellerLegalName = config?.legalName || APP_CONFIG.business.legalName;
  const sellerTaxId = config?.matriculeFiscal || APP_CONFIG.business.taxId;
  const sellerAddress = APP_CONFIG.business.address;
  const sellerPhone = APP_CONFIG.business.phone;
  const sellerEmail = APP_CONFIG.business.email;

  // Buyer Details
  const buyerName = member.name || 'Client';
  const buyerTaxId = member.matriculeFiscale || member.cin || member.passportNumber || 'PARTICULIER';
  const buyerAddress = member.address || 'N/A';
  const buyerEmail = member.email || '';
  const buyerPhone = member.phone || '';

  // Financial calculations
  const taxRatePercent = (invoice.taxRate ?? 0.19) * 100;
  const subtotalHT = invoice.subtotal || 0;
  const discountAmount = invoice.discount || 0;
  const totalTax = invoice.tax || 0;
  const fiscalStamp = invoice.timbreFiscal ?? 1.000;
  const rsAmount = invoice.applyRS ? (invoice.rsAmount ?? 0) : 0;
  const netToPay = invoice.netToPay ?? (invoice.total + fiscalStamp - rsAmount);

  // Generate Items XML
  const itemsXml = (invoice.items || []).map((item, index) => {
    const lineNum = index + 1;
    const qty = Number(item.quantity) || 1;
    const unitPriceHT = Number(item.unitPrice) || 0;
    const lineTotalHT = qty * unitPriceHT;
    const lineTaxRate = invoice.taxExempt ? 0 : taxRatePercent;
    const lineTaxAmount = lineTotalHT * (lineTaxRate / 100);
    const lineTotalTTC = lineTotalHT + lineTaxAmount;

    return `      <LigneFacture>
        <NumeroLigne>${lineNum}</NumeroLigne>
        <ReferenceArticle>${escapeXml(item.productId || `ART-${lineNum}`)}</ReferenceArticle>
        <Designation>${escapeXml(item.description || 'Article / Service')}</Designation>
        <Quantite>${qty}</Quantite>
        <UniteMesure>U</UniteMesure>
        <PrixUnitaireHT>${formatTnd(unitPriceHT)}</PrixUnitaireHT>
        <MontantTotalHT>${formatTnd(lineTotalHT)}</MontantTotalHT>
        <TauxTVA>${lineTaxRate.toFixed(2)}</TauxTVA>
        <MontantTVA>${formatTnd(lineTaxAmount)}</MontantTVA>
        <MontantTotalTTC>${formatTnd(lineTotalTTC)}</MontantTotalTTC>
      </LigneFacture>`;
  }).join('\n');

  // Build the complete TEIF XML document
  return `<?xml version="1.0" encoding="UTF-8"?>
<TEIF xmlns="http://www.tradenet.com.tn/TEIF" version="1.8.8">
  <EnTete>
    <IdDossierTTN>${escapeXml(config?.dossierRef || '')}</IdDossierTTN>
    <IdClientERP>${escapeXml(config?.erpClientId || 'En attente d attribution')}</IdClientERP>
    <TypeDocument>380</TypeDocument>
    <NumeroFacture>${escapeXml(invoice.id)}</NumeroFacture>
    <DateFacture>${issueDate}</DateFacture>
    <DateEcheance>${dueDate}</DateEcheance>
    <Devise>${currency}</Devise>
    <ModeReglement>${escapeXml(invoice.paymentMethod || 'Virement')}</ModeReglement>
    <StatutDocument>${invoice.status === 'paid' ? 'ACQUITTEE' : 'NON_ACQUITTEE'}</StatutDocument>
    ${invoice.paymentDate ? `<DateReglement>${formatDate(invoice.paymentDate)}</DateReglement>` : ''}
    ${invoice.paymentReference ? `<ReferencePaiement>${escapeXml(invoice.paymentReference)}</ReferencePaiement>` : ''}
  </EnTete>

  <Vendeur>
    <MatriculeFiscal>${escapeXml(sellerTaxId)}</MatriculeFiscal>
    <RaisonSociale>${escapeXml(sellerLegalName)}</RaisonSociale>
    <Adresse>${escapeXml(sellerAddress)}</Adresse>
    <Pays>TN</Pays>
    <Telephone>${escapeXml(sellerPhone)}</Telephone>
    <Email>${escapeXml(sellerEmail)}</Email>
  </Vendeur>

  <Acheteur>
    <IdentifiantClient>${escapeXml(buyerTaxId)}</IdentifiantClient>
    <RaisonSociale>${escapeXml(buyerName)}</RaisonSociale>
    <Adresse>${escapeXml(buyerAddress)}</Adresse>
    <Pays>TN</Pays>
    ${buyerEmail ? `<Email>${escapeXml(buyerEmail)}</Email>` : ''}
    ${buyerPhone ? `<Telephone>${escapeXml(buyerPhone)}</Telephone>` : ''}
  </Acheteur>

  <LignesFacture>
${itemsXml}
  </LignesFacture>

  <RecapitulatifTVA>
    <DetailTVA>
      <TauxTVA>${(invoice.taxExempt ? 0 : taxRatePercent).toFixed(2)}</TauxTVA>
      <BaseHT>${formatTnd(subtotalHT - discountAmount)}</BaseHT>
      <MontantTVA>${formatTnd(totalTax)}</MontantTVA>
    </DetailTVA>
  </RecapitulatifTVA>

  <Totaux>
    <TotalBrutHT>${formatTnd(subtotalHT)}</TotalBrutHT>
    <TotalRemise>${formatTnd(discountAmount)}</TotalRemise>
    <TotalNetHT>${formatTnd(subtotalHT - discountAmount)}</TotalNetHT>
    <TotalTVA>${formatTnd(totalTax)}</TotalTVA>
    <DroitTimbreFiscal>${formatTnd(fiscalStamp)}</DroitTimbreFiscal>
    ${invoice.applyRS ? `
    <RetenueSource>
      <Taux>${((invoice.rsRate ?? 1.5)).toFixed(2)}</Taux>
      <Assiette>${formatTnd(subtotalHT - discountAmount)}</Assiette>
      <Montant>${formatTnd(rsAmount)}</Montant>
    </RetenueSource>` : ''}
    <TotalTTC>${formatTnd(invoice.total + fiscalStamp)}</TotalTTC>
    <NetAPayer>${formatTnd(netToPay)}</NetAPayer>
  </Totaux>
</TEIF>`;
}

/**
 * Triggers a browser download of the generated TEIF XML.
 */
export function downloadXmlString(content: string, filename: string): void {
  const blob = new Blob([content], { type: 'application/xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.xml') ? filename : `${filename}.xml`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
