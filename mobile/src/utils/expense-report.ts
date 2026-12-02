import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system';
import { Platform } from 'react-native';
import { format } from 'date-fns';
import { Expense } from '../types';
import { BusinessProfile } from '../services/business';

export async function generateAndShareMonthlyExpensePdf(
  expenses: Expense[],
  month: Date,
  business?: BusinessProfile
): Promise<void> {
  const monthTitle = format(month, 'MMMM yyyy');
  const monthSlug = format(month, 'yyyy-MM');
  const businessName = business?.name || 'English Center Management';
  const currency = business?.currencyCode || 'TND';
  const decimals = business?.decimals ?? 3;

  const fmt = (n: number) =>
    n.toLocaleString('fr-FR', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });

  const sorted = [...expenses].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const totalTTC = sorted.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const totalTVA = sorted.reduce((s, e) => s + (Number(e.tvaAmount) || 0), 0);
  const totalHT = totalTTC - totalTVA;
  const pendingReimb = sorted
    .filter((e) => e.reimbursementStatus === 'pending')
    .reduce((s, e) => s + (Number(e.amount) || 0), 0);

  const rowsHtml = sorted
    .map((exp, idx) => {
      const ttc = Number(exp.amount) || 0;
      const tva = Number(exp.tvaAmount) || 0;
      const ht = ttc - tva;
      const receiptFlag = exp.receiptUrl ? '✓ Attached' : '—';
      return `
        <tr style="background:${idx % 2 === 0 ? '#ffffff' : '#f8fafc'};">
          <td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;font-size:11px;white-space:nowrap;">${exp.date || '-'}</td>
          <td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;font-size:11px;font-weight:700;">${exp.vendor || 'General Vendor'}</td>
          <td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;font-size:11px;">${exp.description || exp.category}</td>
          <td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;font-size:10px;">${exp.category}</td>
          <td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;font-size:10px;">${exp.paymentAccount}${exp.payerName ? ` (${exp.payerName})` : ''}</td>
          <td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;font-size:10px;text-align:center;">${receiptFlag}</td>
          <td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;font-size:11px;text-align:right;font-family:monospace;">${fmt(ht)}</td>
          <td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;font-size:11px;text-align:right;font-family:monospace;">${fmt(tva)}</td>
          <td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;font-size:11px;text-align:right;font-family:monospace;font-weight:700;">${fmt(ttc)}</td>
        </tr>
      `;
    })
    .join('');

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <style>
          @page { size: A4 landscape; margin: 12mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 0; }
          .header { display:flex; justify-content:space-between; border-bottom:2px solid #0f172a; padding-bottom:10px; margin-bottom:14px; }
          .title { font-size:20px; font-weight:800; margin:0; }
          .sub { font-size:11px; color:#475569; margin:3px 0 0 0; }
          .summary { display:flex; gap:12px; margin-bottom:14px; }
          .card { flex:1; border:1px solid #cbd5e1; border-radius:8px; padding:10px; background:#f8fafc; }
          .card-label { font-size:9px; font-weight:700; text-transform:uppercase; color:#64748b; }
          .card-val { font-size:15px; font-weight:800; margin-top:3px; font-family:monospace; }
          table { width:100%; border-collapse:collapse; }
          th { background:#0f172a; color:#ffffff; font-size:10px; text-transform:uppercase; padding:7px 8px; text-align:left; }
          tfoot td { background:#f1f5f9; font-weight:800; padding:8px; border-top:2px solid #0f172a; font-family:monospace; font-size:12px; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <h1 class="title">${businessName} — Monthly Expense Ledger</h1>
            <p class="sub">${business?.address || ''} ${business?.taxId ? `· M.F. ${business.taxId}` : ''}</p>
          </div>
          <div style="text-align:right;">
            <div style="font-size:14px;font-weight:800;">${monthTitle}</div>
            <div style="font-size:10px;color:#64748b;">Generated ${format(new Date(), 'yyyy-MM-dd HH:mm')}</div>
          </div>
        </div>

        <div class="summary">
          <div class="card">
            <div class="card-label">Total Expenses (TTC)</div>
            <div class="card-val">${fmt(totalTTC)} ${currency}</div>
          </div>
          <div class="card">
            <div class="card-label">Deductible TVA</div>
            <div class="card-val">${fmt(totalTVA)} ${currency}</div>
          </div>
          <div class="card">
            <div class="card-label">Net Excl. Tax (HT)</div>
            <div class="card-val">${fmt(totalHT)} ${currency}</div>
          </div>
          <div class="card">
            <div class="card-label">Pending Reimbursements</div>
            <div class="card-val">${fmt(pendingReimb)} ${currency}</div>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Vendor</th>
              <th>Description</th>
              <th>Category</th>
              <th>Account / Payer</th>
              <th style="text-align:center;">Receipt</th>
              <th style="text-align:right;">HT</th>
              <th style="text-align:right;">TVA</th>
              <th style="text-align:right;">TTC (${currency})</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || '<tr><td colspan="9" style="text-align:center;padding:20px;color:#64748b;">No expenses recorded for this month.</td></tr>'}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="6" style="font-family:sans-serif;">TOTAL (${sorted.length} entries)</td>
              <td style="text-align:right;">${fmt(totalHT)}</td>
              <td style="text-align:right;">${fmt(totalTVA)}</td>
              <td style="text-align:right;">${fmt(totalTTC)} ${currency}</td>
            </tr>
          </tfoot>
        </table>
      </body>
    </html>
  `;

  const { uri } = await Print.printToFileAsync({ html, width: 842, height: 595, base64: false });
  const targetUri = `${FileSystem.cacheDirectory}Expenses_${monthSlug}.pdf`;
  await FileSystem.copyAsync({ from: uri, to: targetUri });

  if (await Sharing.isAvailableAsync()) {
    const shareUri = Platform.OS === 'android' ? await FileSystem.getContentUriAsync(targetUri) : targetUri;
    await Sharing.shareAsync(shareUri, {
      mimeType: 'application/pdf',
      dialogTitle: `Expenses Report - ${monthTitle}`,
      UTI: Platform.OS === 'ios' ? 'com.adobe.pdf' : undefined,
    });
  } else {
    await Print.printAsync({ html });
  }
}
