'use client';

import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Invoice, Member } from '@/lib/types';
import { InvoiceDocument } from '@/components/invoicing/invoice-document';
import { Printer } from 'lucide-react';

interface PortalInvoiceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  invoice: Invoice | null;
  member: Member;
}

export function PortalInvoiceDialog({
  open,
  onOpenChange,
  invoice,
  member,
}: PortalInvoiceDialogProps) {
  const [lang, setLang] = useState<'en' | 'fr'>('fr');

  const handlePrint = () => {
    const printContent = document.getElementById('portal-invoice-to-print');
    if (!printContent) return;

    const printWindow = window.open('', '', 'height=800,width=800');
    if (!printWindow) return;

    const styles = Array.from(document.styleSheets)
      .map((sheet) => {
        try {
          return Array.from(sheet.cssRules)
            .map((rule) => rule.cssText)
            .join('');
        } catch {
          return '';
        }
      })
      .join('');

    printWindow.document.write('<html><head><title>Invoice</title>');
    printWindow.document.write(`<style>
      @page { size: A4 portrait; margin: 8mm; }
      @media print {
        html, body { margin: 0; padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      }
      ${styles}
    </style>`);
    printWindow.document.write('</head><body>');
    printWindow.document.write(printContent.innerHTML);
    printWindow.document.write('</body></html>');
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
      printWindow.close();
    }, 250);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>
            {invoice ? `Invoice #${invoice.id}` : 'Invoice'}
          </DialogTitle>
        </DialogHeader>

        <div className="py-2 max-h-[70vh] overflow-y-auto bg-slate-50 rounded-md p-2 sm:p-4">
          <div id="portal-invoice-to-print" className="bg-white shadow-sm">
            {invoice && (
              <InvoiceDocument invoice={invoice} member={member} lang={lang} />
            )}
          </div>
        </div>

        <DialogFooter className="sm:justify-between gap-2">
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant={lang === 'en' ? 'default' : 'outline'}
              onClick={() => setLang('en')}
            >
              English
            </Button>
            <Button
              type="button"
              size="sm"
              variant={lang === 'fr' ? 'default' : 'outline'}
              onClick={() => setLang('fr')}
            >
              Français
            </Button>
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Close
            </Button>
            <Button type="button" onClick={handlePrint} disabled={!invoice}>
              <Printer className="mr-2 h-4 w-4" />
              Print / Save PDF
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
