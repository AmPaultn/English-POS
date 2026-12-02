'use client';
import { Quote, Member } from '@/lib/types';
import {
    Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { APP_CONFIG } from '@/lib/app-config';
import { useBusinessSettings } from '@/lib/use-business-settings';

interface QuoteDocumentProps {
    quote: Quote;
    member: Member;
    lang: 'en' | 'fr';
}

/* ─── Translations ─────────────────────────────────────────────── */
const T = {
    en: {
        quote:               'QUOTE',
        quoteNum:            'Quote No.',
        billTo:              'Proposal For:',
        quoteDate:           'Date of Issue:',
        validUntil:          'Valid Until:',
        validity:            'Validity:',
        mf:                  'Tax ID:',
        designation:         'Description',
        qty:                 'Qty',
        unitPriceHT:         'Unit Price (HT)',
        montantHT:           'Amount (HT)',
        tvaRate:             'VAT',
        /* Totals */
        montantBrutHT:       'Gross Amount (HT)',
        remise:              'Discount',
        netCommercialHT:     'Net Amount (HT)',
        tva:                 'VAT',
        totalTTC:            'Total (TTC)',
        totalApresRetenue:   'Total after withholding',
        timbreFiscal:        'Fiscal Stamp',
        rs:                  'Withholding Tax (RS)',
        netAPayer:           'Net to Pay',
        taxExempt:           'TAX EXEMPT',
        thankYou:            'Thank you for your interest!',
        arrete: (amt: string) => `This quote is established for the total sum of ${amt} ${APP_CONFIG.currency.code}.`,
        /* Quote Statuses */
        statusAccepted:      'ACCEPTED',
        statusSent:          'PENDING APPROVAL',
        statusDraft:         'DRAFT',
        statusConverted:     'CONVERTED TO INVOICE',
        statusRejected:      'REJECTED',
        statusExpired:       'EXPIRED',
        /* Acceptance Box */
        acceptanceTitle:     'Client Approval & Agreement',
        acceptanceText:      'Sign and date with handwritten statement "Approved and agreed":',
        signatureLine:       'Date & Signature:',
        clientStamp:         'Client Stamp:',
        termsTitle:          'Terms & Conditions',
    },
    fr: {
        quote:               'DEVIS',
        quoteNum:            'Devis N°',
        billTo:              'Destinataire :',
        quoteDate:           'Date d\'émission :',
        validUntil:          'Valable jusqu\'au :',
        validity:            'Validité :',
        mf:                  'M.F. :',
        designation:         'Désignation',
        qty:                 'Qté',
        unitPriceHT:         'P.U. HT',
        montantHT:           'Montant HT',
        tvaRate:             'TVA',
        /* Totals */
        montantBrutHT:       'Montant brut HT',
        remise:              'Remise',
        netCommercialHT:     'Net commercial HT',
        tva:                 'TVA',
        totalTTC:            'Total TTC',
        totalApresRetenue:   'Total après retenue',
        timbreFiscal:        'Timbre fiscal',
        rs:                  'Retenue à la source',
        netAPayer:           'Net à payer',
        taxExempt:           'EXONÉRÉ DE TVA',
        thankYou:            'Merci pour votre confiance !',
        arrete: (amt: string) => `Arrêté le présent devis à la somme de ${amt} ${APP_CONFIG.currency.code}.`,
        /* Quote Statuses */
        statusAccepted:      'ACCEPTÉ',
        statusSent:          'ENVOYÉ (EN ATTENTE)',
        statusDraft:         'BROUILLON',
        statusConverted:     'CONVERTI EN FACTURE',
        statusRejected:      'REFUSÉ',
        statusExpired:       'EXPIRÉ',
        /* Acceptance Box */
        acceptanceTitle:     'Mention « Bon pour accord » & Signature du Client',
        acceptanceText:      'Date et signature précédées de la mention manuscrite « Bon pour accord » :',
        signatureLine:       'Date & Signature :',
        clientStamp:         'Cachet du Client :',
        termsTitle:          'Conditions particulières & Modalités',
    },
};

/* ─── Helpers ──────────────────────────────────────────────────── */
function getDisplayDate(timestamp: any, locale: string) {
    if (!timestamp) return 'N/A';
    try {
        const d = typeof timestamp?.toDate === 'function' ? timestamp.toDate() : new Date(timestamp);
        return d.toLocaleDateString(locale);
    } catch { return 'N/A'; }
}

function fmt(n: number, lang: 'en' | 'fr') {
    const decimals = APP_CONFIG.currency.decimals;
    return lang === 'fr'
        ? n.toLocaleString('fr-FR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
        : n.toFixed(decimals);
}

/* ─── Component ────────────────────────────────────────────────── */
export function QuoteDocument({ quote, member, lang }: QuoteDocumentProps) {
    const { config: businessConfig } = useBusinessSettings();
    const BUSINESS = {
        name:      businessConfig.business.name || APP_CONFIG.business.name,
        legalName: businessConfig.business.legalName || APP_CONFIG.business.legalName,
        address:   businessConfig.business.address || APP_CONFIG.business.address,
        phone:     businessConfig.business.phone || APP_CONFIG.business.phone,
        email:     businessConfig.business.email || APP_CONFIG.business.email,
        mf:        businessConfig.business.taxId || APP_CONFIG.business.taxId,
    };
    const t = T[lang];
    const locale = lang === 'fr' ? 'fr-TN' : 'en-US';

    const isTaxExempt      = !!quote.taxExempt;
    const pricesIncludeTax = !!quote.pricesIncludeTax;
    const taxRate          = isTaxExempt ? 0 : (quote.taxRate ?? 0.19);
    const taxPct           = Math.round(taxRate * 100);

    /* stored calculated values */
    const subtotal     = quote.subtotal  ?? 0;
    const discount     = quote.discount  ?? 0;
    const tax          = quote.tax       ?? 0;
    const total        = quote.total     ?? 0;
    const applyRS      = quote.applyRS   ?? false;
    const rsRate       = quote.rsRate    ?? 0;
    const rsAmount     = quote.rsAmount  ?? 0;
    const timbre       = quote.timbreFiscal ?? 0;
    const netAPayer    = quote.netToPay  ?? (total + timbre - rsAmount);

    const grossHT = pricesIncludeTax
        ? ((total + discount) / (1 + taxRate))
        : subtotal;
    const netCommercialHT = pricesIncludeTax
        ? (total / (1 + taxRate))
        : Math.max(0, grossHT - discount);
    const totalApresRetenue = total - rsAmount;

    const netStr = fmt(netAPayer, lang);

    const isAccepted  = quote.status === 'accepted';
    const isConverted = quote.status === 'converted';
    const isRejected  = quote.status === 'rejected';
    const isDraft     = quote.status === 'draft';
    const isExpired   = quote.status === 'expired' || (
        quote.validUntil && new Date(typeof quote.validUntil?.toDate === 'function' ? quote.validUntil.toDate() : quote.validUntil).getTime() < Date.now() && !isConverted && !isAccepted
    );

    return (
        <div className="p-6 print:p-3 bg-white text-black font-sans text-sm max-w-4xl mx-auto border print:border-0 shadow-xs print:shadow-none flex flex-col justify-between min-h-[268mm] print:min-h-[275mm]">
            {/* ── Top & Middle Content (Header, Client, Items) ── */}
            <div>
                {/* ── Header ── */}
                <header className="flex justify-between items-start mb-4 pb-3 border-b-2 border-black">
                    <div>
                        <h1 className="text-xl font-extrabold tracking-tight">{BUSINESS.name}</h1>
                        <p className="text-xs text-gray-600">{BUSINESS.legalName}</p>
                        <p className="text-xs text-gray-600 mt-0.5">{BUSINESS.address}</p>
                        <p className="text-xs text-gray-600">{t.mf} {BUSINESS.mf}</p>
                        <p className="text-xs text-gray-600">{BUSINESS.phone} · {BUSINESS.email}</p>
                    </div>
                    <div className="text-right flex flex-col items-end">
                        <h2 className="text-3xl font-black uppercase tracking-widest text-indigo-300 leading-none">{t.quote}</h2>
                        <p className="text-sm font-bold text-gray-800 mt-1">N° {quote.id}</p>

                        {isConverted && quote.convertedInvoiceId && (
                            <p className="text-[10px] font-mono text-purple-700 bg-purple-50 border border-purple-200 px-2 py-0.5 rounded mt-0.5 font-semibold">
                                Facture N° {quote.convertedInvoiceId}
                            </p>
                        )}

                        {/* Tunisian Commercial Status Stamp */}
                        {isConverted ? (
                            <div className="mt-1.5 inline-flex flex-col items-center justify-center border-2 border-purple-700 bg-purple-50/80 px-2.5 py-0.5 rounded shadow-xs text-purple-900 select-none">
                                <span className="text-[11px] font-black tracking-widest uppercase flex items-center gap-1">
                                    ✓ {t.statusConverted}
                                </span>
                                <span className="text-[8px] uppercase font-bold tracking-wider text-purple-700">
                                    {quote.convertedInvoiceId ? `FAC: ${quote.convertedInvoiceId}` : 'RÉALISÉ'}
                                </span>
                            </div>
                        ) : isAccepted ? (
                            <div className="mt-1.5 inline-flex flex-col items-center justify-center border-2 border-emerald-600 bg-emerald-50/80 px-2.5 py-0.5 rounded shadow-xs text-emerald-900 select-none">
                                <span className="text-[11px] font-black tracking-widest uppercase flex items-center gap-1">
                                    ✓ {t.statusAccepted}
                                </span>
                                <span className="text-[8px] uppercase font-bold tracking-wider text-emerald-700">
                                    BON POUR ACCORD
                                </span>
                            </div>
                        ) : isRejected ? (
                            <div className="mt-1.5 inline-flex flex-col items-center justify-center border-2 border-rose-600 bg-rose-50/80 px-2.5 py-0.5 rounded shadow-xs text-rose-900 select-none">
                                <span className="text-[11px] font-black tracking-widest uppercase">
                                    ✕ {t.statusRejected}
                                </span>
                            </div>
                        ) : isExpired ? (
                            <div className="mt-1.5 inline-flex flex-col items-center justify-center border-2 border-slate-500 bg-slate-50/80 px-2.5 py-0.5 rounded shadow-xs text-slate-800 select-none">
                                <span className="text-[11px] font-black tracking-widest uppercase">
                                    ⚠ {t.statusExpired}
                                </span>
                            </div>
                        ) : isDraft ? (
                            <div className="mt-1.5 inline-flex flex-col items-center justify-center border-2 border-gray-400 bg-gray-50/80 px-2.5 py-0.5 rounded shadow-xs text-gray-700 select-none">
                                <span className="text-[11px] font-black tracking-widest uppercase">
                                    {t.statusDraft}
                                </span>
                            </div>
                        ) : (
                            <div className="mt-1.5 inline-flex flex-col items-center justify-center border-2 border-amber-600 bg-amber-50/80 px-2.5 py-0.5 rounded shadow-xs text-amber-900 select-none">
                                <span className="text-[11px] font-black tracking-widest uppercase">
                                    {t.statusSent}
                                </span>
                            </div>
                        )}
                    </div>
                </header>

                {/* ── Bill To + Dates ── */}
                <section className="flex justify-between mb-4 text-xs gap-8">
                    <div className="flex-1">
                        <p className="font-bold text-gray-500 uppercase tracking-wider text-[10px] mb-0.5">{t.billTo}</p>
                        <p className="font-bold text-sm">{member.name}</p>
                        {member.address && <p className="text-gray-600">{member.address}</p>}
                        {member.matriculeFiscale && <p className="text-gray-600">{t.mf} {member.matriculeFiscale}</p>}
                        {member.email && <p className="text-gray-600">{member.email}</p>}
                        {member.phone && <p className="text-gray-600">{member.phone}</p>}
                    </div>
                    <div className="text-right text-xs space-y-0.5">
                        <p><span className="font-semibold">{t.quoteDate}</span>&nbsp;{getDisplayDate(quote.createdAt, locale)}</p>
                        <p><span className="font-semibold">{t.validUntil}</span>&nbsp;{getDisplayDate(quote.validUntil, locale)}</p>
                        {quote.validityDays && (
                            <p className="text-gray-500 text-[11px]"><span className="font-semibold">{t.validity}</span>&nbsp;{quote.validityDays} {lang === 'fr' ? 'jours' : 'days'}</p>
                        )}
                    </div>
                </section>

                {/* ── Line Items ── */}
                <section className="mb-4">
                    <Table>
                        <TableHeader>
                            <TableRow className="bg-gray-900 text-white">
                                <TableHead className="text-left font-bold text-white py-1.5 h-8 text-xs">{t.designation}</TableHead>
                                <TableHead className="text-center font-bold text-white w-14 py-1.5 h-8 text-xs">{t.qty}</TableHead>
                                <TableHead className="text-right font-bold text-white w-28 py-1.5 h-8 text-xs">{t.unitPriceHT}</TableHead>
                                <TableHead className="text-center font-bold text-white w-14 py-1.5 h-8 text-xs">{t.tvaRate}</TableHead>
                                <TableHead className="text-right font-bold text-white w-28 py-1.5 h-8 text-xs">{t.montantHT}</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {quote.items.map((item, index) => {
                                const unitPriceHT = pricesIncludeTax && !isTaxExempt
                                    ? item.unitPrice / (1 + taxRate)
                                    : item.unitPrice;
                                const lineTotal = unitPriceHT * item.quantity;
                                return (
                                    <TableRow key={index} className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                                        <TableCell className="py-1.5 text-xs">{item.description}</TableCell>
                                        <TableCell className="text-center py-1.5 text-xs">{item.quantity}</TableCell>
                                        <TableCell className="text-right py-1.5 font-mono text-xs">{fmt(unitPriceHT, lang)}</TableCell>
                                        <TableCell className="text-center py-1.5 text-gray-500 text-xs">
                                            {isTaxExempt ? '—' : `${taxPct}%`}
                                        </TableCell>
                                        <TableCell className="text-right py-1.5 font-mono font-semibold text-xs">{fmt(lineTotal, lang)}</TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                </section>
            </div>

            {/* ── Pinned Bottom Footer Section (Acceptance/Signature, Arrêté, Totals & Company Footer) ── */}
            <footer className="mt-auto pt-3 border-t border-gray-200 break-inside-avoid">
                <div className="grid grid-cols-12 gap-5 items-start mb-3">
                    {/* Left Column (7 cols): Quote Terms, Acceptance & Signature + Arrêté */}
                    <div className="col-span-7 space-y-2">
                        <div className="border border-indigo-400/80 bg-indigo-50/30 rounded-md p-2.5 text-xs">
                            <div className="flex justify-between items-center border-b border-indigo-200 pb-1.5 mb-2">
                                <span className="font-bold text-indigo-900 uppercase tracking-wider text-[10px]">{t.acceptanceTitle}</span>
                                <span className="text-[10px] text-gray-500">
                                    {t.validUntil} {getDisplayDate(quote.validUntil, locale)}
                                </span>
                            </div>

                            {quote.notes && (
                                <div className="mb-2 p-1.5 bg-white rounded border border-indigo-100 text-[10px] text-gray-700">
                                    <span className="font-semibold">{t.termsTitle} : </span>{quote.notes}
                                </div>
                            )}

                            <p className="text-gray-600 italic text-[10px] mb-2">
                                {t.acceptanceText}
                            </p>

                            <div className="grid grid-cols-2 gap-6 pt-1">
                                <div className="border-t border-dashed border-gray-400 pt-1">
                                    <p className="text-[9px] uppercase font-semibold text-gray-500">{t.signatureLine}</p>
                                    <div className="h-9"></div>
                                </div>
                                <div className="border-t border-dashed border-gray-400 pt-1 text-right">
                                    <p className="text-[9px] uppercase font-semibold text-gray-500">{t.clientStamp}</p>
                                    <div className="h-9"></div>
                                </div>
                            </div>
                        </div>

                        {/* Arrêté */}
                        <div className="px-2.5 py-1.5 border border-gray-300 bg-gray-50 rounded text-[11px] text-gray-700 italic">
                            {t.arrete(netStr)}
                        </div>
                    </div>

                    {/* Right Column (5 cols): Totals Table */}
                    <div className="col-span-5">
                        {isTaxExempt && (
                            <div className="text-center text-[10px] font-bold text-gray-700 uppercase tracking-widest border py-1 mb-2 bg-gray-50 rounded">
                                {t.taxExempt}
                            </div>
                        )}
                        <table className="w-full text-xs">
                            <tbody>
                                {/* 1. Montant brut HT */}
                                <TotalRow label={t.montantBrutHT} value={fmt(grossHT, lang)} />

                                {/* 2. Remise (if any) */}
                                {discount > 0 && (
                                    <TotalRow label={t.remise} value={`- ${fmt(discount, lang)}`} red />
                                )}

                                {/* 3. Net commercial HT */}
                                {discount > 0 && (
                                    <TotalRow label={t.netCommercialHT} value={fmt(netCommercialHT, lang)} borderTop dashed />
                                )}

                                {/* 4. TVA */}
                                {!isTaxExempt && (
                                    <TotalRow label={`${t.tva} (${taxPct}%)`} value={fmt(tax, lang)} />
                                )}

                                {/* 5. Total TTC */}
                                <TotalRow label={t.totalTTC} value={fmt(total, lang)} bold borderTop />

                                {/* 6. Retenue à la source (if applicable) */}
                                {applyRS && (
                                    <TotalRow label={`${t.rs} (${rsRate}%)`} value={`- ${fmt(rsAmount, lang)}`} red />
                                )}

                                {/* 7. Total après retenue */}
                                {applyRS && (
                                    <TotalRow label={t.totalApresRetenue} value={fmt(totalApresRetenue, lang)} borderTop dashed />
                                )}

                                {/* 8. Timbre fiscal (if > 0) */}
                                {timbre > 0 && (
                                    <TotalRow label={t.timbreFiscal} value={`+ ${fmt(timbre, lang)}`} />
                                )}

                                {/* 9. Net à Payer */}
                                <TotalRow label={t.netAPayer} value={`${fmt(netAPayer, lang)} TND`} bold bigBorderTop final />
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* ── Bottom Company Line ── */}
                <div className="text-center text-[11px] text-gray-400 border-t pt-2 flex flex-col sm:flex-row items-center justify-between gap-1">
                    <p className="font-semibold text-gray-700">{t.thankYou}</p>
                    <p>{BUSINESS.name} · {BUSINESS.mf} · {BUSINESS.phone} · {BUSINESS.email}</p>
                </div>
            </footer>
        </div>
    );
}

/* ─── Total Row Helper ─────────────────────────────────────────── */
interface TotalRowProps {
    label: string;
    value: string;
    bold?: boolean;
    red?: boolean;
    borderTop?: boolean;
    dashed?: boolean;
    bigBorderTop?: boolean;
    final?: boolean;
}

function TotalRow({ label, value, bold, red, borderTop, dashed, bigBorderTop, final }: TotalRowProps) {
    return (
        <tr className={cn(
            borderTop    && !dashed && 'border-t border-gray-300',
            borderTop    &&  dashed && 'border-t border-dashed border-gray-300',
            bigBorderTop && 'border-t-2 border-black',
            final        && 'bg-gray-100 font-bold text-base'
        )}>
            <td className={cn('py-1 pr-4 text-left text-xs', bold && 'font-bold', final && 'py-2 pl-2 text-sm')}>{label}</td>
            <td className={cn(
                'py-1 pl-4 text-right font-mono text-xs',
                bold  && 'font-bold',
                red   && 'text-red-600',
                final && 'py-2 pr-2 text-sm font-extrabold'
            )}>{value}</td>
        </tr>
    );
}
