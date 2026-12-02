'use client';

import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Printer, CheckCircle, AlertTriangle } from 'lucide-react';
import type { CashboxSession } from '@/lib/types';
import { format } from 'date-fns';
import { APP_CONFIG, formatCurrency } from '@/lib/app-config';

interface ZReportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  session: CashboxSession | null;
}

export function ZReportDialog({ open, onOpenChange, session }: ZReportDialogProps) {
  if (!session) return null;

  const isZReport = session.checkpointType === 'evening';
  const isXReport = session.checkpointType === 'midday';
  const isAdhoc = session.checkpointType === 'adhoc';
  const reportLabel = isZReport
    ? 'DAILY Z-REPORT (CLOSEOUT)'
    : isXReport
    ? 'MID-DAY X-REPORT (HANDOVER)'
    : isAdhoc
    ? 'CASH COUNT SLIP'
    : 'OPENING SHIFT SLIP';

  const handlePrint = () => {
    const printContent = document.getElementById('z-report-to-print');

    if (printContent) {
      const printWindow = window.open('', '', 'height=700,width=420');
      printWindow?.document.write('<html><head><title>Z-Report Print</title>');
      printWindow?.document.write(`
        <style>
          @page { size: 80mm auto; margin: 0; }
          body { 
            font-family: 'Courier New', Courier, monospace; 
            font-size: 11px; 
            line-height: 1.35;
            color: #000;
            padding: 10px;
            margin: 0 auto;
            width: 76mm;
          }
          .text-center { text-align: center; }
          .text-right { text-align: right; }
          .font-bold { font-weight: bold; }
          .divider { border-top: 1px dashed #000; margin: 6px 0; }
          .double-divider { border-top: 2px solid #000; margin: 8px 0; }
          table { width: 100%; border-collapse: collapse; margin: 4px 0; }
          td { padding: 2px 0; vertical-align: top; }
          .title { font-size: 14px; font-weight: bold; letter-spacing: 1px; }
          .subtitle { font-size: 12px; font-weight: bold; }
          .meta { font-size: 10px; margin-bottom: 4px; }
          .badge { display: inline-block; border: 1px solid #000; padding: 1px 4px; font-size: 10px; font-weight: bold; }
          .sig-line { border-top: 1px solid #000; margin-top: 25px; padding-top: 3px; font-size: 10px; }
        </style>
      `);
      printWindow?.document.write('</head><body>');
      printWindow?.document.write(printContent.innerHTML);
      printWindow?.document.write('</body></html>');
      printWindow?.document.close();
      printWindow?.focus();
      printWindow?.print();
      printWindow?.close();
    }
  };

  const sessionDateStr = session.timestamp?.toDate
    ? format(session.timestamp.toDate(), 'yyyy-MM-dd HH:mm')
    : session.date || format(new Date(), 'yyyy-MM-dd HH:mm');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {isZReport ? 'Evening Z-Report Closeout' : isXReport ? 'Mid-Day X-Report' : 'Cashbox Shift Slip'}
          </DialogTitle>
        </DialogHeader>

        <div className="py-2">
          {/* Thermal Paper Preview Container */}
          <div
            id="z-report-to-print"
            className="bg-white text-slate-900 font-mono text-xs p-5 rounded-lg border shadow-inner max-h-[60vh] overflow-y-auto"
          >
            <div className="text-center">
              <div className="font-bold text-sm tracking-wider uppercase">{APP_CONFIG.business.name} POS</div>
              <div className="font-bold text-xs uppercase mt-0.5">{reportLabel}</div>
              <div className="text-[10px] text-slate-600 mt-1">
                Space / Drawer: <strong>{session.spaceName || 'Main Cash Box'}</strong>
              </div>
              <div className="text-[10px] text-slate-600">
                Date: {sessionDateStr}
              </div>
              <div className="text-[10px] text-slate-600">
                Cashier: <strong>{session.cashierName}</strong>
              </div>
            </div>

            <div className="border-t border-dashed border-slate-900 my-3" />

            {/* SALES SUMMARY */}
            <div>
              <div className="font-bold text-center uppercase tracking-wide text-[11px] mb-1">
                [ SALES SUMMARY ]
              </div>
              <table className="w-full">
                <tbody>
                  <tr>
                    <td>Total Sales (TTC):</td>
                    <td className="text-right font-bold">{formatCurrency(session.totalSalesTTC || 0)}</td>
                  </tr>
                  <tr>
                    <td className="pl-2">- Cash Sales:</td>
                    <td className="text-right">{formatCurrency(session.cashSalesTotal || 0)}</td>
                  </tr>
                  <tr>
                    <td className="pl-2">- Card / Bank Transfer:</td>
                    <td className="text-right">{formatCurrency((session.cardSalesTotal || 0) + (session.bankSalesTotal || 0))}</td>
                  </tr>
                  <tr>
                    <td className="pl-2">- Cash Expenses Paid:</td>
                    <td className="text-right text-rose-700 font-medium">-{formatCurrency(session.cashExpensesTotal || 0)}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="border-t border-dashed border-slate-900 my-3" />

            {/* CASH DRAWER RECONCILIATION */}
            <div>
              <div className="font-bold text-center uppercase tracking-wide text-[11px] mb-1">
                [ DRAWER RECONCILIATION ]
              </div>
              <table className="w-full">
                <tbody>
                  <tr>
                    <td>Opening Cash Float:</td>
                    <td className="text-right">{formatCurrency(session.openingFloat || 0)}</td>
                  </tr>
                  <tr>
                    <td>(+) Cash Inflows:</td>
                    <td className="text-right text-emerald-700">+{formatCurrency(session.cashSalesTotal || 0)}</td>
                  </tr>
                  <tr>
                    <td>(-) Cash Outflows (Expenses):</td>
                    <td className="text-right text-rose-700">-{formatCurrency(session.cashExpensesTotal || 0)}</td>
                  </tr>
                  <tr className="border-t border-slate-400 font-semibold">
                    <td>Expected Drawer Cash:</td>
                    <td className="text-right">{formatCurrency(session.expectedCash || 0)}</td>
                  </tr>
                  <tr className="font-bold text-slate-900">
                    <td>Actual Cash Counted:</td>
                    <td className="text-right">{formatCurrency(session.actualCash || 0)}</td>
                  </tr>
                  <tr className="font-bold border-t border-slate-900">
                    <td>Variance (Over/Short):</td>
                    <td className="text-right">
                      {session.variance > 0
                        ? `+${formatCurrency(session.variance)} (OVER)`
                        : session.variance < 0
                        ? `${formatCurrency(session.variance)} (SHORT)`
                        : `${formatCurrency(0)} (BALANCED)`}
                    </td>
                  </tr>
                </tbody>
              </table>
              {session.varianceNote && (
                <div className="mt-1 text-[10px] italic bg-slate-100 p-1.5 rounded">
                  Note: {session.varianceNote}
                </div>
              )}
            </div>

            {/* CASH DRAWER DISTRIBUTION */}
            <div className="border-t border-dashed border-slate-900 my-3" />
            <div>
              <div className="font-bold text-center uppercase tracking-wide text-[11px] mb-1">
                [ CASH DISTRIBUTION ]
              </div>
              <table className="w-full">
                <tbody>
                  <tr>
                    <td>Float Left in Drawer:</td>
                    <td className="text-right font-bold">{formatCurrency(session.retainedFloat || 0)}</td>
                  </tr>
                  <tr>
                    <td>Bank / Safe Deposit:</td>
                    <td className="text-right font-bold">{formatCurrency(session.depositAmount || 0)}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* DENOMINATIONS (Optional breakdown) */}
            {session.denominations && Object.values(session.denominations).some((v) => (v ?? 0) > 0) && (
              <>
                <div className="border-t border-dashed border-slate-900 my-3" />
                <div>
                  <div className="font-bold text-center uppercase tracking-wide text-[10px] mb-1">
                    [ COUNT BREAKDOWN ]
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 text-[10px]">
                    {session.denominations.bills50 ? <div>50 TND x {session.denominations.bills50}</div> : null}
                    {session.denominations.bills20 ? <div>20 TND x {session.denominations.bills20}</div> : null}
                    {session.denominations.bills10 ? <div>10 TND x {session.denominations.bills10}</div> : null}
                    {session.denominations.bills5 ? <div>5 TND x {session.denominations.bills5}</div> : null}
                    {session.denominations.coins2 ? <div>2 TND x {session.denominations.coins2}</div> : null}
                    {session.denominations.coins1 ? <div>1 TND x {session.denominations.coins1}</div> : null}
                    {session.denominations.coins500 ? <div>0.500 TND x {session.denominations.coins500}</div> : null}
                    {session.denominations.coins200 ? <div>0.200 TND x {session.denominations.coins200}</div> : null}
                    {session.denominations.coins100 ? <div>0.100 TND x {session.denominations.coins100}</div> : null}
                  </div>
                </div>
              </>
            )}

            {/* SIGNATURES */}
            <div className="border-t-2 border-slate-900 mt-5 pt-3">
              <div className="grid grid-cols-2 gap-4 text-[10px] text-center">
                <div>
                  <div className="h-7 border-b border-slate-400" />
                  <div className="mt-1 font-semibold">Cashier</div>
                </div>
                <div>
                  <div className="h-7 border-b border-slate-400" />
                  <div className="mt-1 font-semibold">Manager</div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <DialogFooter className="flex-col sm:flex-row gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} className="w-full sm:w-auto">
            Close
          </Button>
          <Button onClick={handlePrint} className="w-full sm:w-auto bg-slate-900 text-white">
            <Printer className="mr-2 h-4 w-4" /> Print 80mm Z-Report
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
