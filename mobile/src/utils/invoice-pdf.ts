import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system';
import { Platform } from 'react-native';
import { Invoice } from '../types';
import { BusinessProfile } from '../services/business';

export interface InvoiceMemberInfo {
  name?: string;
  address?: string;
  matriculeFiscale?: string;
  email?: string;
  phone?: string;
}

const DEFAULT_BUSINESS: BusinessProfile = {
  name: 'English Center Management',
  legalName: 'Your Legal Entity Name',
  address: '123 Main Street, City, Country',
  phone: '+1 000 000 0000',
  email: 'learn@lancercommunities.com',
  taxId: 'TAX-000000',
  currencyCode: 'USD',
  decimals: 2,
};

function fmt(n: number, decimals: number = 3): string {
  return n.toLocaleString('fr-FR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function getDisplayDate(timestamp: any): string {
  if (!timestamp) return 'N/A';
  try {
    let d: Date;
    if (typeof timestamp.toDate === 'function') {
      d = timestamp.toDate();
    } else if (timestamp.seconds) {
      d = new Date(timestamp.seconds * 1000);
    } else {
      d = new Date(timestamp);
    }
    return d.toLocaleDateString('fr-TN');
  } catch {
    return 'N/A';
  }
}

function getMethodLabel(method?: string): string {
  if (!method) return 'Non spécifié';
  switch (method.toLowerCase()) {
    case 'cash':
      return 'Espèces';
    case 'check':
    case 'cheque':
      return 'Chèque bancaire';
    case 'transfer':
    case 'virement':
      return 'Virement bancaire';
    case 'card':
    case 'carte':
      return 'Carte bancaire';
    default:
      return method;
  }
}

export function generateInvoiceHtml(
  invoice: Invoice, 
  customerDisplayName?: string,
  memberInfo?: InvoiceMemberInfo,
  businessProfile?: BusinessProfile
): string {
  const BUSINESS = businessProfile || DEFAULT_BUSINESS;
  const currency = BUSINESS.currencyCode || 'TND';
  const dec = BUSINESS.decimals ?? 3;
  const f = (n: number) => fmt(n, dec);
  const items = Array.isArray(invoice.items) ? invoice.items : [];
  const clientName = customerDisplayName || memberInfo?.name || invoice.customerName || invoice.customerId || 'Client';
  const clientAddress = memberInfo?.address || '';
  const clientTaxId = memberInfo?.matriculeFiscale || '';
  const clientEmail = memberInfo?.email || '';
  const clientPhone = memberInfo?.phone || '';

  const isTaxExempt = !!(invoice as any).taxExempt;
  const pricesIncludeTax = !!(invoice as any).pricesIncludeTax;
  const taxRate = isTaxExempt ? 0 : ((invoice as any).taxRate ?? 0.19);
  const taxPct = Math.round(taxRate * 100);

  const subtotal = Number(invoice.subtotal) || 0;
  const discount = Number(invoice.discount) || 0;
  const tax = Number(invoice.tax) || 0;
  const total = Number(invoice.total) || 0;
  const applyRS = !!(invoice as any).applyRS;
  const rsRate = (invoice as any).rsRate ?? 1.5;
  const rsAmount = (invoice as any).rsAmount ?? 0;
  const timbre = Number(invoice.timbreFiscal ?? 1.000);
  const netAPayer = Number(invoice.netToPay ?? (total + timbre - rsAmount));

  const grossHT = pricesIncludeTax ? (total + discount) / (1 + taxRate) : subtotal;
  const netCommercialHT = pricesIncludeTax ? total / (1 + taxRate) : Math.max(0, grossHT - discount);
  const totalApresRetenue = total - rsAmount;

  const netStr = f(netAPayer);

  const isPaid = invoice.status === 'paid';
  const isOverdue = !isPaid && (
    invoice.status === 'overdue' || (
      invoice.dueDate && new Date(typeof invoice.dueDate.toDate === 'function' ? invoice.dueDate.toDate() : invoice.dueDate).getTime() < Date.now()
    )
  );

  const itemsHtml = items.map((item, index) => {
    const qty = Number(item.quantity) || 1;
    const unitPrice = Number(item.unitPrice) || 0;
    const unitPriceHT = pricesIncludeTax && !isTaxExempt ? unitPrice / (1 + taxRate) : unitPrice;
    const lineTotal = unitPriceHT * qty;
    const isEven = index % 2 === 0;

    return `
      <tr style="background-color: ${isEven ? '#ffffff' : '#f9fafb'};">
        <td style="padding: 10px 12px; border-bottom: 1px solid #e5e7eb; font-size: 13px; color: #111827;">
          ${item.description || 'Prestation / Article'}
        </td>
        <td style="padding: 10px 12px; border-bottom: 1px solid #e5e7eb; font-size: 13px; text-align: center; color: #374151;">
          ${qty}
        </td>
        <td style="padding: 10px 12px; border-bottom: 1px solid #e5e7eb; font-size: 13px; text-align: right; font-family: monospace; color: #374151;">
          ${f(unitPriceHT)}
        </td>
        <td style="padding: 10px 12px; border-bottom: 1px solid #e5e7eb; font-size: 13px; text-align: center; color: #6b7280;">
          ${isTaxExempt ? '—' : `${taxPct}%`}
        </td>
        <td style="padding: 10px 12px; border-bottom: 1px solid #e5e7eb; font-size: 13px; text-align: right; font-family: monospace; font-weight: 700; color: #111827;">
          ${f(lineTotal)}
        </td>
      </tr>
    `;
  }).join('');

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <style>
          @page {
            size: A4 portrait;
            margin: 12mm 15mm;
          }
          * { box-sizing: border-box; }
          body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            color: #000000;
            background: #ffffff;
            margin: 0;
            padding: 0;
            font-size: 13px;
            line-height: 1.4;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .header {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            border-bottom: 2px solid #000000;
            padding-bottom: 16px;
            margin-bottom: 20px;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .company-name {
            font-size: 24px;
            font-weight: 900;
            letter-spacing: -0.5px;
            margin: 0 0 4px 0;
            color: #000000;
          }
          .company-legal {
            font-size: 11px;
            color: #4b5563;
            margin: 0 0 2px 0;
          }
          .company-detail {
            font-size: 11px;
            color: #4b5563;
            margin: 0 0 2px 0;
          }
          .invoice-right {
            text-align: right;
            display: flex;
            flex-direction: column;
            align-items: flex-end;
          }
          .invoice-word {
            font-size: 34px;
            font-weight: 900;
            letter-spacing: 4px;
            color: #cbd5e1;
            margin: 0;
            text-transform: uppercase;
          }
          .invoice-num {
            font-size: 15px;
            font-weight: 800;
            color: #374151;
            margin: 4px 0 0 0;
          }
          .status-stamp {
            margin-top: 8px;
            display: inline-block;
            border: 2px solid;
            padding: 4px 10px;
            border-radius: 4px;
            text-align: center;
          }
          .status-stamp.paid {
            border-color: #047857;
            background-color: #ecfdf5;
            color: #065f46;
          }
          .status-stamp.overdue {
            border-color: #e11d48;
            background-color: #fff1f2;
            color: #9f1239;
          }
          .status-stamp.unpaid {
            border-color: #d97706;
            background-color: #fffbeb;
            color: #78350f;
          }
          .status-title {
            font-size: 11px;
            font-weight: 900;
            letter-spacing: 1px;
            text-transform: uppercase;
          }
          .status-sub {
            font-size: 9px;
            font-weight: 700;
            letter-spacing: 0.5px;
            text-transform: uppercase;
            display: block;
            margin-top: 1px;
          }
          .meta-section {
            display: flex;
            justify-content: space-between;
            margin-bottom: 20px;
            font-size: 12px;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .meta-billto {
            flex: 1;
          }
          .meta-label {
            font-size: 10px;
            font-weight: 800;
            color: #6b7280;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            margin-bottom: 3px;
          }
          .client-name {
            font-size: 14px;
            font-weight: 800;
            color: #000000;
            margin-bottom: 2px;
          }
          .client-info {
            color: #4b5563;
            font-size: 11px;
            margin: 1px 0;
          }
          .meta-dates {
            text-align: right;
            font-size: 12px;
          }
          .meta-date-row {
            margin-bottom: 4px;
          }
          .table-container {
            margin-bottom: 20px;
          }
          table.items-table {
            width: 100%;
            border-collapse: collapse;
          }
          table.items-table th {
            background-color: #111827;
            color: #ffffff;
            font-size: 11px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            padding: 8px 12px;
          }
          table.items-table tr {
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .totals-section {
            display: flex;
            justify-content: flex-end;
            margin-bottom: 20px;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .totals-box {
            width: 52%;
            min-width: 310px;
          }
          .totals-table {
            width: 100%;
            border-collapse: collapse;
            font-size: 12px;
          }
          .totals-table td {
            padding: 4px 6px;
          }
          .totals-table td.label-cell {
            color: #4b5563;
          }
          .totals-table td.val-cell {
            text-align: right;
            font-family: monospace;
            white-space: nowrap;
          }
          .border-t-dashed {
            border-top: 1px dashed #9ca3af;
          }
          .border-t-solid {
            border-top: 1px solid #4b5563;
          }
          .border-t-thick {
            border-top: 2px solid #000000;
          }
          .arrete-box {
            margin-top: 14px;
            margin-bottom: 18px;
            padding: 10px 14px;
            border: 1px solid #d1d5db;
            background-color: #f9fafb;
            border-radius: 6px;
            font-size: 11px;
            color: #374151;
            font-style: italic;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .acquit-box {
            margin-top: 10px;
            margin-bottom: 20px;
            border: 2px solid #059669;
            background-color: rgba(236, 253, 245, 0.4);
            border-radius: 8px;
            padding: 12px 16px;
            font-size: 11px;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .acquit-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            border-bottom: 1px solid #a7f3d0;
            padding-bottom: 6px;
            margin-bottom: 10px;
          }
          .acquit-title {
            font-weight: 800;
            color: #065f46;
            text-transform: uppercase;
            font-size: 10px;
            letter-spacing: 0.5px;
          }
          .acquit-badge {
            font-size: 9px;
            font-weight: 800;
            text-transform: uppercase;
            background: #d1fae5;
            color: #065f46;
            border: 1px solid #6ee7b7;
            padding: 2px 6px;
            border-radius: 4px;
          }
          .acquit-grid {
            display: flex;
            justify-content: space-between;
            gap: 12px;
            color: #1f2937;
          }
          .acquit-field-title {
            font-size: 9px;
            font-weight: 700;
            color: #6b7280;
            text-transform: uppercase;
            margin-bottom: 2px;
          }
          .acquit-field-val {
            font-weight: 700;
            color: #111827;
          }
          .acquit-statement {
            margin-top: 10px;
            padding-top: 8px;
            border-top: 1px solid rgba(167, 243, 208, 0.8);
            font-style: italic;
            color: #065f46;
            font-weight: 600;
          }
          .terms-box {
            margin-top: 10px;
            margin-bottom: 20px;
            border: 1px solid #cbd5e1;
            background-color: #f8fafc;
            border-radius: 8px;
            padding: 12px 16px;
            font-size: 11px;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .terms-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            border-bottom: 1px solid #e2e8f0;
            padding-bottom: 6px;
            margin-bottom: 10px;
          }
          .terms-title {
            font-weight: 800;
            color: #1e293b;
            text-transform: uppercase;
            font-size: 10px;
            letter-spacing: 0.5px;
          }
          .footer {
            margin-top: 24px;
            border-top: 1px solid #e5e7eb;
            padding-top: 14px;
            text-align: center;
            font-size: 11px;
            color: #6b7280;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .footer-thanks {
            font-weight: 700;
            color: #374151;
            margin-bottom: 3px;
          }
        </style>
      </head>
      <body>
        <!-- Header -->
        <div class="header">
          <div>
            <h1 class="company-name">${BUSINESS.name}</h1>
            <p class="company-legal">${BUSINESS.legalName}</p>
            <p class="company-detail">${BUSINESS.address}</p>
            <p class="company-detail">M.F. : ${BUSINESS.taxId}</p>
            <p class="company-detail">${BUSINESS.phone} · ${BUSINESS.email}</p>
          </div>
          <div class="invoice-right">
            <h2 class="invoice-word">FACTURE</h2>
            <p class="invoice-num">N° ${invoice.id || 'BROUILLON'}</p>
            ${(invoice as any).fatooraReference ? `
              <p style="font-size: 9px; font-family: monospace; color: #64748b; margin-top: 2px;">
                Réf. TTN: <strong>${(invoice as any).fatooraReference}</strong>
              </p>
            ` : ''}

            <!-- Tunisian Status Stamp -->
            ${isPaid ? `
              <div class="status-stamp paid">
                <span class="status-title">✓ PAYÉE</span>
                <span class="status-sub">FACTURE ACQUITTÉE</span>
              </div>
            ` : isOverdue ? `
              <div class="status-stamp overdue">
                <span class="status-title">ÉCHUE</span>
                <span class="status-sub">NON PAYÉE</span>
              </div>
            ` : `
              <div class="status-stamp unpaid">
                <span class="status-title">NON PAYÉE</span>
                <span class="status-sub">EN ATTENTE DE RÈGLEMENT</span>
              </div>
            `}
          </div>
        </div>

        <!-- Bill To & Dates -->
        <div class="meta-section">
          <div class="meta-billto">
            <div class="meta-label">Facturer à :</div>
            <div class="client-name">${clientName}</div>
            ${clientAddress ? `<div class="client-info">${clientAddress}</div>` : ''}
            ${clientTaxId ? `<div class="client-info">M.F. : ${clientTaxId}</div>` : ''}
            ${clientEmail ? `<div class="client-info">${clientEmail}</div>` : ''}
            ${clientPhone ? `<div class="client-info">${clientPhone}</div>` : ''}
          </div>
          <div class="meta-dates">
            <div class="meta-date-row">
              <span style="font-weight: 700; color: #374151;">Date de facturation :</span> ${getDisplayDate(invoice.createdAt)}
            </div>
            <div class="meta-date-row">
              <span style="font-weight: 700; color: #374151;">Date d'échéance :</span> ${getDisplayDate(invoice.dueDate)}
            </div>
          </div>
        </div>

        <!-- Line Items Table -->
        <div class="table-container">
          <table class="items-table">
            <thead>
              <tr>
                <th style="text-align: left;">Désignation</th>
                <th style="text-align: center; width: 60px;">Qté</th>
                <th style="text-align: right; width: 100px;">P.U. HT</th>
                <th style="text-align: center; width: 60px;">TVA</th>
                <th style="text-align: right; width: 120px;">Montant HT</th>
              </tr>
            </thead>
            <tbody>
              ${itemsHtml || '<tr><td colspan="5" style="text-align:center; padding: 20px; color: #9ca3af;">Aucune ligne facturée</td></tr>'}
            </tbody>
          </table>
        </div>

        <!-- Totals -->
        <div class="totals-section">
          <div class="totals-box">
            <table class="totals-table">
              <tbody>
                <tr>
                  <td class="label-cell">Montant brut HT</td>
                  <td class="val-cell">${f(grossHT)}</td>
                </tr>

                ${discount > 0 ? `
                  <tr>
                    <td class="label-cell" style="color: #dc2626;">Remise</td>
                    <td class="val-cell" style="color: #dc2626;">- ${f(discount)}</td>
                  </tr>
                  <tr class="border-t-dashed">
                    <td class="label-cell">Net commercial HT</td>
                    <td class="val-cell">${f(netCommercialHT)}</td>
                  </tr>
                ` : ''}

                ${!isTaxExempt ? `
                  <tr>
                    <td class="label-cell">TVA (${taxPct}%)</td>
                    <td class="val-cell">${f(tax)}</td>
                  </tr>
                ` : ''}

                <tr class="border-t-solid">
                  <td class="label-cell" style="font-weight: 800; color: #111827;">Total TTC</td>
                  <td class="val-cell" style="font-weight: 800; color: #111827;">${f(total)}</td>
                </tr>

                ${applyRS ? `
                  <tr>
                    <td class="label-cell" style="color: #dc2626;">Retenue à la source (${rsRate}% sur HT)</td>
                    <td class="val-cell" style="color: #dc2626;">- ${f(rsAmount)}</td>
                  </tr>
                  <tr class="border-t-dashed">
                    <td class="label-cell">Total après retenue</td>
                    <td class="val-cell">${f(totalApresRetenue)}</td>
                  </tr>
                ` : ''}

                ${timbre > 0 ? `
                  <tr>
                    <td class="label-cell">Timbre fiscal</td>
                    <td class="val-cell">+ ${f(timbre)}</td>
                  </tr>
                ` : ''}

                <tr class="border-t-thick">
                  <td class="label-cell" style="font-size: 15px; font-weight: 900; color: #000000; padding-top: 8px;">Net à payer</td>
                  <td class="val-cell" style="font-size: 15px; font-weight: 900; color: #000000; padding-top: 8px;">${f(netAPayer)} ${currency}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- Arrêté Statement -->
        <div class="arrete-box">
          Arrêté la présente facture à la somme de ${netStr} ${currency}.
        </div>

        <!-- Tunisian Standard Settlement / Acquit Block -->
        ${isPaid ? `
          <div class="acquit-box">
            <div class="acquit-header">
              <span class="acquit-title">Règlement & Mention « Pour Acquit »</span>
              <span class="acquit-badge">✓ FACTURE ACQUITTÉE</span>
            </div>
            <div class="acquit-grid">
              <div>
                <div class="acquit-field-title">Réglée le :</div>
                <div class="acquit-field-val">${getDisplayDate((invoice as any).paymentDate || invoice.createdAt)}</div>
              </div>
              <div>
                <div class="acquit-field-title">Mode de règlement :</div>
                <div class="acquit-field-val">${getMethodLabel(invoice.paymentMethod)}</div>
              </div>
              <div>
                <div class="acquit-field-title">${(invoice as any).paymentReference ? 'Référence / N° :' : 'Compte :'}</div>
                <div class="acquit-field-val">${(invoice as any).paymentReference || invoice.paymentAccount || 'Caisse Centrale'}</div>
              </div>
            </div>
            <div class="acquit-statement">
              « Pour acquit et décharge de la présente somme. »
            </div>
          </div>
        ` : `
          <div class="terms-box">
            <div class="terms-header">
              <span class="terms-title">Modalités et Échéance de Règlement</span>
              <span style="font-size: 9px; font-weight: 800; text-transform: uppercase; background: #fee2e2; color: #991b1b; padding: 2px 6px; border-radius: 4px;">
                ${isOverdue ? 'ÉCHUE' : 'NON PAYÉE'}
              </span>
            </div>
            <div style="display: flex; justify-content: space-between; gap: 12px;">
              <div>
                <div class="acquit-field-title">À régler au plus tard le :</div>
                <div class="acquit-field-val" style="color: ${isOverdue ? '#dc2626' : '#111827'};">
                  ${getDisplayDate(invoice.dueDate)}
                </div>
              </div>
              <div>
                <div class="acquit-field-title">À l'ordre de :</div>
                <div class="acquit-field-val">${BUSINESS.legalName}</div>
              </div>
            </div>
            <div style="margin-top: 8px; font-style: italic; color: #6b7280; font-size: 10px;">
              Modes acceptés : Virement bancaire, Chèque, Espèces.
            </div>
          </div>
        `}

        <!-- Footer -->
        <div class="footer">
          <p class="footer-thanks">Merci pour votre confiance !</p>
          <p>${BUSINESS.name} · M.F. : ${BUSINESS.taxId} · ${BUSINESS.phone} · ${BUSINESS.email}</p>
        </div>
      </body>
    </html>
  `;
}

export async function generateAndShareInvoicePdf(
  invoice: Invoice, 
  customerDisplayName?: string,
  memberInfo?: InvoiceMemberInfo,
  businessProfile?: BusinessProfile
): Promise<void> {
  const html = generateInvoiceHtml(invoice, customerDisplayName, memberInfo, businessProfile);
  
  try {
    // 1. Generate PDF file (Standard A4 dimensions: 595 x 842 pt)
    const { uri } = await Print.printToFileAsync({
      html,
      width: 595,
      height: 842,
      base64: false,
    });

    // 2. Normalize and copy to cache directory with clean filename
    const cleanId = (invoice.id || 'document').replace(/[^a-zA-Z0-9_-]/g, '_');
    const targetUri = `${FileSystem.cacheDirectory}Facture_${cleanId}.pdf`;
    
    await FileSystem.copyAsync({
      from: uri,
      to: targetUri,
    });

    // 3. Safely share with device
    const isAvailable = await Sharing.isAvailableAsync();
    if (isAvailable) {
      const shareUri = Platform.OS === 'android' 
        ? (await FileSystem.getContentUriAsync(targetUri)) 
        : targetUri;

      await Sharing.shareAsync(shareUri, {
        mimeType: 'application/pdf',
        dialogTitle: `Facture #${invoice.id || 'Document'}`,
        UTI: Platform.OS === 'ios' ? 'com.adobe.pdf' : undefined,
      });
      return;
    }
  } catch (err: any) {
    console.warn('File sharing failed, falling back to system print:', err);
  }

  // Fallback: Direct system print dialog
  await Print.printAsync({ html });
}
