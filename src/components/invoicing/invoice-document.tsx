'use client';
import { Invoice, Member } from '@/lib/types';
import {
    Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { APP_CONFIG } from '@/lib/app-config';
import { useBusinessSettings } from '@/lib/use-business-settings';

interface InvoiceDocumentProps {
    invoice: Invoice;
    member: Member;
    lang: 'en' | 'fr';
}

/* ─── Translations ─────────────────────────────────────────────── */
const T = {
    en: {
        invoice:             'INVOICE',
        billTo:              'Bill To:',
        invoiceDate:         'Invoice Date:',
        dueDate:             'Due Date:',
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
        thankYou:            'Thank you for your business!',
        arrete: (amt: string) => `This invoice is settled for the sum of ${amt} ${APP_CONFIG.currency.code}.`,
        /* Payment Status & Acquit (Tunisian Standard) */
        statusPaid:          'PAID',
        statusUnpaid:        'UNPAID',
        statusOverdue:       'OVERDUE',
        statusDraft:         'DRAFT',
        receiptedInvoice:    'RECEIPTED INVOICE',
        paymentPending:      'PAYMENT PENDING',
        mentionAcquit:       'Payment Settlement & Discharge',
        settledOn:           'Settled on:',
        paymentMode:         'Payment Method:',
        paymentRef:          'Reference / Memo:',
        paymentAccount:      'Receiving Account:',
        acquitStatement:     'Certified paid and settled in full.',
        paymentTerms:        'Payment Terms & Deadline',
        paymentDueBy:        'To be settled on or before:',
        payableTo:           'Payable to:',
        paymentModesAccepted:'Accepted methods: Bank Transfer, Check, Cash.',
    },
    fr: {
        invoice:             'FACTURE',
        billTo:              'Facturer à :',
        invoiceDate:         'Date de facturation :',
        dueDate:             'Date d\'échéance :',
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
        arrete: (amt: string) => `Arrêté la présente facture à la somme de ${amt} ${APP_CONFIG.currency.code}.`,
        /* Payment Status & Acquit (Tunisian Standard) */
        statusPaid:          'PAYÉE',
        statusUnpaid:        'NON PAYÉE',
        statusOverdue:       'ÉCHUE',
        statusDraft:         'BROUILLON',
        receiptedInvoice:    'FACTURE ACQUITTÉE',
        paymentPending:      'EN ATTENTE DE RÈGLEMENT',
        mentionAcquit:       'Règlement & Mention « Pour Acquit »',
        settledOn:           'Réglée le :',
        paymentMode:         'Mode de règlement :',
        paymentRef:          'Référence / N° :',
        paymentAccount:      'Compte d\'encaissement :',
        acquitStatement:     'Pour acquit et décharge de la présente somme.',
        paymentTerms:        'Modalités et Échéance de Règlement',
        paymentDueBy:        'À régler au plus tard le :',
        payableTo:           'À l\'ordre de :',
        paymentModesAccepted:'Modes acceptés : Virement bancaire, Chèque, Espèces.',
    },
};

function getMethodLabel(method: string | undefined, lang: 'en' | 'fr') {
    if (!method) return lang === 'fr' ? 'Non spécifié' : 'Not specified';
    switch (method.toLowerCase()) {
        case 'cash':
            return lang === 'fr' ? 'Espèces' : 'Cash';
        case 'check':
        case 'cheque':
            return lang === 'fr' ? 'Chèque bancaire' : 'Bank Check';
        case 'transfer':
        case 'virement':
            return lang === 'fr' ? 'Virement bancaire' : 'Bank Transfer';
        case 'card':
        case 'carte':
            return lang === 'fr' ? 'Carte bancaire' : 'Bank Card';
        default:
            return method;
    }
}

/* ─── Helpers ──────────────────────────────────────────────────── */
function getDisplayDate(timestamp: any, locale: string) {
    if (!timestamp) return 'N/A';
    try {
        const d = typeof timestamp.toDate === 'function' ? timestamp.toDate() : new Date(timestamp);
        return d.toLocaleDateString(locale);
    } catch { return 'N/A'; }
}

/** Format amount with configured decimals */
function fmt(n: number, lang: 'en' | 'fr') {
    const decimals = APP_CONFIG.currency.decimals;
    return lang === 'fr'
        ? n.toLocaleString('fr-FR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
        : n.toFixed(decimals);
}

/* ─── Component ────────────────────────────────────────────────── */
export function InvoiceDocument({ invoice, member, lang }: InvoiceDocumentProps) {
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

    const isTaxExempt      = !!invoice.taxExempt;
    const pricesIncludeTax = !!invoice.pricesIncludeTax;
    const taxRate          = isTaxExempt ? 0 : (invoice.taxRate ?? 0.19);
    const taxPct           = Math.round(taxRate * 100);

    /* stored calculated values */
    const subtotal     = invoice.subtotal  ?? 0; // always post-discount HT
    const discount     = invoice.discount  ?? 0;
    const tax          = invoice.tax       ?? 0;
    const total        = invoice.total     ?? 0; // Total TTC
    const applyRS      = invoice.applyRS   ?? false;
    const rsRate       = invoice.rsRate    ?? 0;
    const rsAmount     = invoice.rsAmount  ?? 0;
    const timbre       = invoice.timbreFiscal ?? 0;
    const netAPayer    = invoice.netToPay  ?? (total + timbre - rsAmount);

    /* derived display values
       In HT mode:
         invoice.subtotal is the raw sum of HT items (grossHT before discount)
         netCommercialHT is grossHT - discount (the tax base)
       In TTC mode:
         invoice.total is the post-discount TTC
         grossHT = (total + discount) / (1 + taxRate)
         netCommercialHT = total / (1 + taxRate)
    */
    const grossHT = pricesIncludeTax
        ? ((total + discount) / (1 + taxRate))
        : subtotal;
    const netCommercialHT = pricesIncludeTax
        ? (total / (1 + taxRate))
        : Math.max(0, grossHT - discount);
    const totalApresRetenue = total - rsAmount; // TTC after RS, before timbre

    /* Net à Payer formatted for «Arrêté» sentence */
    const netStr = fmt(netAPayer, lang);

    const isPaid = invoice.status === 'paid';
    const isOverdue = !isPaid && (
        invoice.status === 'overdue' || (
            invoice.dueDate && new Date(typeof invoice.dueDate.toDate === 'function' ? invoice.dueDate.toDate() : invoice.dueDate).getTime() < Date.now()
        )
    );

    return (
        <div className="p-6 print:p-3 bg-white text-black font-sans text-sm max-w-4xl mx-auto border print:border-0 flex flex-col justify-between min-h-[268mm] print:min-h-[275mm]">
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
                        <h2 className="text-3xl font-black uppercase tracking-widest text-gray-300 leading-none">{t.invoice}</h2>
                        <p className="text-sm font-bold text-gray-700 mt-1">N° {invoice.id}</p>
                        {invoice.fatooraReference && (
                            <p className="text-[10px] font-mono text-slate-500 mt-0.5">
                                Réf. TTN: <span className="font-semibold text-slate-700">{invoice.fatooraReference}</span>
                            </p>
                        )}
                        {invoice.convertedFromQuoteId && (
                            <p className="text-[10px] font-mono text-indigo-600 mt-0.5">
                                Devis source : <span className="font-semibold">{invoice.convertedFromQuoteId}</span>
                            </p>
                        )}
                        {invoice.digigoStatus === 'signed' && (
                            <div className="mt-1 inline-flex items-center gap-1.5 border border-cyan-600/60 bg-cyan-50 px-2 py-0.5 rounded text-cyan-900 text-[10px] font-bold shadow-2xs">
                                <span className="h-1.5 w-1.5 rounded-full bg-cyan-600"></span>
                                Signé via TunTrust DigiGo
                            </div>
                        )}

                        {/* Tunisian Standard Status Stamp */}
                        {isPaid ? (
                            <div className="mt-1.5 inline-flex flex-col items-center justify-center border-2 border-emerald-700 bg-emerald-50/70 px-2.5 py-0.5 rounded shadow-xs text-emerald-800 select-none">
                                <span className="text-[11px] font-black tracking-widest uppercase flex items-center gap-1">
                                    ✓ {t.statusPaid}
                                </span>
                                <span className="text-[8px] uppercase font-bold tracking-wider text-emerald-700">
                                    {t.receiptedInvoice}
                                </span>
                            </div>
                        ) : isOverdue ? (
                            <div className="mt-1.5 inline-flex flex-col items-center justify-center border-2 border-rose-600 bg-rose-50/70 px-2.5 py-0.5 rounded shadow-xs text-rose-800 select-none">
                                <span className="text-[11px] font-black tracking-widest uppercase">
                                    {t.statusOverdue}
                                </span>
                                <span className="text-[8px] uppercase font-bold tracking-wider text-rose-700">
                                    {t.statusUnpaid}
                                </span>
                            </div>
                        ) : (
                            <div className="mt-1.5 inline-flex flex-col items-center justify-center border-2 border-amber-600 bg-amber-50/60 px-2.5 py-0.5 rounded shadow-xs text-amber-900 select-none">
                                <span className="text-[11px] font-black tracking-widest uppercase">
                                    {t.statusUnpaid}
                                </span>
                                <span className="text-[8px] uppercase font-bold tracking-wider text-amber-700">
                                    {t.paymentPending}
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
                        <p><span className="font-semibold">{t.invoiceDate}</span>&nbsp;{getDisplayDate(invoice.createdAt, locale)}</p>
                        <p><span className="font-semibold">{t.dueDate}</span>&nbsp;{getDisplayDate(invoice.dueDate, locale)}</p>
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
                            {invoice.items.map((item, index) => {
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

            {/* ── Pinned Bottom Footer Section (Totals, Settlement/Terms, Arrêté & Company Footer) ── */}
            <footer className="mt-auto pt-3 border-t border-gray-200 break-inside-avoid">
                {/* Side-by-Side: Left = Settlement/Payment Terms + Arrêté | Right = Totals */}
                <div className="grid grid-cols-12 gap-5 items-start mb-3">
                    {/* Left Column (7 cols): Settlement / Payment Terms + Arrêté */}
                    <div className="col-span-7 space-y-2">
                        {isPaid ? (
                            <div className="border border-emerald-600/70 bg-emerald-50/40 rounded-md p-2.5 text-xs">
                                <div className="flex justify-between items-center border-b border-emerald-200 pb-1.5 mb-2">
                                    <div className="flex items-center gap-1.5">
                                        <span className="h-2 w-2 rounded-full bg-emerald-600"></span>
                                        <span className="font-bold text-emerald-900 uppercase tracking-wider text-[10px]">{t.mentionAcquit}</span>
                                    </div>
                                    <span className="font-bold text-emerald-800 uppercase text-[9px] tracking-widest border border-emerald-300 bg-emerald-100 px-2 py-0.5 rounded">
                                        ✓ {t.receiptedInvoice}
                                    </span>
                                </div>
                                <div className="grid grid-cols-3 gap-2 text-slate-800 text-[11px]">
                                    <div>
                                        <p className="text-[9px] font-semibold text-gray-500 uppercase">{t.settledOn}</p>
                                        <p className="font-semibold text-slate-900">{getDisplayDate(invoice.paymentDate || invoice.createdAt, locale)}</p>
                                    </div>
                                    <div>
                                        <p className="text-[9px] font-semibold text-gray-500 uppercase">{t.paymentMode}</p>
                                        <p className="font-semibold text-slate-900">{getMethodLabel(invoice.paymentMethod, lang)}</p>
                                    </div>
                                    {invoice.paymentReference ? (
                                        <div>
                                            <p className="text-[9px] font-semibold text-gray-500 uppercase">{t.paymentRef}</p>
                                            <p className="font-mono text-slate-900 font-bold truncate">{invoice.paymentReference}</p>
                                        </div>
                                    ) : invoice.paymentAccount ? (
                                        <div>
                                            <p className="text-[9px] font-semibold text-gray-500 uppercase">{t.paymentAccount}</p>
                                            <p className="text-slate-900 font-medium">{invoice.paymentAccount}</p>
                                        </div>
                                    ) : null}
                                </div>
                                <p className="mt-1.5 text-[10px] text-emerald-800 italic border-t border-emerald-200/80 pt-1 font-medium">
                                    « {t.acquitStatement} »
                                </p>
                            </div>
                        ) : (
                            <div className={cn(
                                "border rounded-md p-2.5 text-xs",
                                isOverdue 
                                    ? "border-rose-300 bg-rose-50/40" 
                                    : "border-slate-300 bg-slate-50/60"
                            )}>
                                <div className="flex justify-between items-center border-b border-slate-200 pb-1.5 mb-2">
                                    <div className="flex items-center gap-1.5">
                                        <span className={cn("h-2 w-2 rounded-full", isOverdue ? "bg-rose-600" : "bg-amber-500")}></span>
                                        <span className="font-bold text-slate-900 uppercase tracking-wider text-[10px]">{t.paymentTerms}</span>
                                    </div>
                                    <span className={cn(
                                        "font-bold uppercase text-[9px] tracking-widest border px-2 py-0.5 rounded",
                                        isOverdue 
                                            ? "text-rose-700 border-rose-300 bg-rose-100" 
                                            : "text-amber-800 border-amber-300 bg-amber-100"
                                    )}>
                                        {isOverdue ? t.statusOverdue : t.statusUnpaid}
                                    </span>
                                </div>
                                <div className="grid grid-cols-2 gap-2 text-slate-800 text-[11px]">
                                    <div>
                                        <p className="text-[9px] font-semibold text-gray-500 uppercase">{t.paymentDueBy}</p>
                                        <p className={cn("font-bold text-xs", isOverdue ? "text-rose-700" : "text-slate-900")}>
                                            {getDisplayDate(invoice.dueDate, locale)}
                                        </p>
                                    </div>
                                    <div>
                                        <p className="text-[9px] font-semibold text-gray-500 uppercase">{t.payableTo}</p>
                                        <p className="font-medium text-slate-900 truncate">{BUSINESS.legalName}</p>
                                    </div>
                                </div>
                                <p className="mt-1.5 text-[10px] text-gray-600 italic border-t border-slate-200 pt-1">
                                    {t.paymentModesAccepted}
                                </p>
                            </div>
                        )}

                        {/* Arrêté / Closing Statement */}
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
                                {/* 1. Montant brut HT (before discount, before tax) */}
                                <TotalRow label={t.montantBrutHT} value={fmt(grossHT, lang)} />

                                {/* 2. Remise (if any) */}
                                {discount > 0 && (
                                    <TotalRow label={t.remise} value={`- ${fmt(discount, lang)}`} red />
                                )}

                                {/* 3. Net commercial HT (after discount, = tax base) */}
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

                                {/* 7. Total après retenue = TTC − RS */}
                                {applyRS && (
                                    <TotalRow label={t.totalApresRetenue} value={fmt(totalApresRetenue, lang)} borderTop dashed />
                                )}

                                {/* 8. Timbre fiscal (if > 0) */}
                                {timbre > 0 && (
                                    <TotalRow label={t.timbreFiscal} value={`+ ${fmt(timbre, lang)}`} />
                                )}

                                {/* 9. Net à Payer — always last */}
                                <TotalRow label={t.netAPayer} value={`${fmt(netAPayer, lang)} TND`} bold bigBorderTop final />
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* ── TunTrust DigiGo Qualified Electronic Signature Stamp (Compact Footer Bar) ── */}
                {invoice.digigoStatus === 'signed' && (
                    <div className="mb-2.5 border border-cyan-700/80 bg-cyan-50/50 rounded-md p-2 text-[10px]">
                        <div className="flex flex-wrap justify-between items-center gap-2">
                            <div className="flex items-center gap-1.5">
                                <span className="h-2 w-2 rounded-full bg-cyan-600"></span>
                                <span className="font-extrabold text-cyan-950 uppercase tracking-wider">
                                    Cachet Électronique Qualifié TunTrust DigiGo
                                </span>
                                <span className="font-bold text-cyan-800 uppercase text-[8px] tracking-widest border border-cyan-300 bg-cyan-100 px-1.5 py-0.2 rounded">
                                    ✓ PAdES-BASELINE-B
                                </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-3 text-slate-700">
                                <span><strong>Signé par:</strong> {invoice.digigoSignerName || 'Authorized Signatory'}</span>
                                <span><strong>Date:</strong> {getDisplayDate(invoice.digigoSignedAt, locale)}</span>
                                <span><strong>Cert:</strong> <span className="font-mono font-bold text-cyan-800">{invoice.digigoCertSerial || 'N/A'}</span></span>
                            </div>
                        </div>
                        {invoice.digigoHash && (
                            <div className="mt-1 pt-1 border-t border-cyan-200/60 flex items-center justify-between text-[9px] text-gray-600 font-mono">
                                <span className="truncate max-w-[82%]">SHA-256 : {invoice.digigoHash}</span>
                                <span className="font-bold text-cyan-900">Certifié Conforme</span>
                            </div>
                        )}
                    </div>
                )}

                {/* ── Bottom Company Line ── */}
                <div className="text-center text-[11px] text-gray-400 border-t pt-2 flex flex-col sm:flex-row items-center justify-between gap-1">
                    <p className="font-semibold text-gray-700">{t.thankYou}</p>
                    <p>{BUSINESS.name} · {BUSINESS.mf} · {BUSINESS.phone} · {BUSINESS.email}</p>
                </div>
            </footer>
        </div>
    );
}

/* ─── Row helper ────────────────────────────────────────────────── */
interface RowProps {
    label: string;
    value: string;
    bold?: boolean;
    red?: boolean;
    indent?: boolean;
    borderTop?: boolean;
    dashed?: boolean;
    bigBorderTop?: boolean;
    final?: boolean;
}
function TotalRow({ label, value, bold, red, indent, borderTop, dashed, bigBorderTop, final }: RowProps) {
    const rowClass = [
        bigBorderTop ? 'border-t-2 border-black' : borderTop ? `border-t ${dashed ? 'border-dashed' : ''} border-gray-400` : '',
        final ? 'mt-1 pt-2' : '',
    ].join(' ');

    const labelClass = [
        indent ? 'pl-4 text-gray-500 text-xs' : '',
        bold ? 'font-bold' : '',
        red ? 'text-red-600' : '',
        final ? 'text-base' : '',
    ].join(' ');

    const valueClass = [
        indent ? 'text-gray-500 text-xs' : '',
        bold ? 'font-bold' : '',
        red ? 'text-red-600' : '',
        final ? 'text-base' : '',
        'font-mono text-right',
    ].join(' ');

    return (
        <tr className={rowClass}>
            <td className={`py-0.5 pr-4 ${labelClass}`}>{label}</td>
            <td className={`py-0.5 whitespace-nowrap ${valueClass}`}>{value}</td>
        </tr>
    );
}