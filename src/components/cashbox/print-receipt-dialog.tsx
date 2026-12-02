'use client';

import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Receipt } from './receipt';
import { Sale, SaleItem } from '@/lib/types';
import { Printer, Wallet } from 'lucide-react';
import Link from 'next/link';

interface PrintReceiptDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sale: Sale;
  cart: SaleItem[];
}

export function PrintReceiptDialog({ open, onOpenChange, sale, cart }: PrintReceiptDialogProps) {
    const handlePrint = () => {
        const printContent = document.getElementById('receipt-to-print');
        
        if(printContent) {
            const printWindow = window.open('', '', 'height=600,width=400');
            printWindow?.document.write('<html><head><title>Print Receipt</title>');
            printWindow?.document.write(`
                <style>
                    body { font-family: monospace; font-size: 10pt; }
                    .receipt-container { width: 300px; margin: auto; }
                    table { width: 100%; border-collapse: collapse; }
                    th, td { padding: 4px; }
                    th { text-align: left; border-bottom: 1px dashed #000; }
                    .text-center { text-align: center; }
                    .text-right { text-align: right; }
                    .font-bold { font-weight: bold; }
                    .mb-4 { margin-bottom: 1rem; }
                    .mt-4 { margin-top: 1rem; }
                    .pt-4 { padding-top: 1rem; }
                    .border-t { border-top: 1px dashed #000; }
                    a { all: unset; }
                </style>
            `);
            printWindow?.document.write('</head><body >');
            printWindow?.document.write(printContent.innerHTML);
            printWindow?.document.write('</body></html>');
            printWindow?.document.close();
            printWindow?.focus();
            printWindow?.print();
            printWindow?.close();
        }
    };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Receipt</DialogTitle>
        </DialogHeader>
        <div className="py-4">
            <div id="receipt-to-print">
                <Receipt sale={sale} cart={cart} />
            </div>
        </div>
        <DialogFooter>
          {sale.walletUrl && (
            <a href={sale.walletUrl} target="_blank" rel="noopener noreferrer" className='w-full'>
              <Button variant="outline" className='w-full'>
                <Wallet className="mr-2" />
                Add to Wallet
              </Button>
            </a>
          )}
          <Button onClick={handlePrint} className='w-full'>
            <Printer className="mr-2" />
            Print Receipt
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
