"use client";

import React from 'react';
import { format, parseISO } from 'date-fns';
import { Expense } from '@/lib/types';
import { APP_CONFIG } from '@/lib/app-config';

interface AccountantReportProps {
  expenses: Expense[];
  month: Date;
}

export function AccountantReport({ expenses, month }: AccountantReportProps) {
  const sortedExpenses = [...expenses].sort((a, b) => a.date.localeCompare(b.date));
  
  const totals = sortedExpenses.reduce((acc, exp) => {
    const tva = exp.tvaAmount || 0;
    const ttc = exp.amount;
    const ht = ttc - tva;
    
    return {
      ht: acc.ht + ht,
      tva: acc.tva + tva,
      ttc: acc.ttc + ttc
    };
  }, { ht: 0, tva: 0, ttc: 0 });

  return (
    <div id="accountant-report-root" className="bg-white p-8 text-slate-900 font-sans" style={{ minHeight: '297mm' }}>
      {/* 1. Header Section */}
      <div className="flex justify-between items-start border-b-2 border-slate-900 pb-6 mb-8">
        <div>
          <h1 className="text-2xl font-black tracking-tight uppercase">Expense Ledger Report</h1>
          <p className="text-slate-500 font-medium">Monthly Accounting Statement</p>
          <div className="mt-4 space-y-1 text-sm">
            <p className="font-bold">{APP_CONFIG.business.legalName}</p>
            <p>{APP_CONFIG.business.address}</p>
            <p>Tax ID: {APP_CONFIG.business.taxId}</p>
          </div>
        </div>
        <div className="text-right">
          <div className="bg-slate-900 text-white px-4 py-2 rounded-sm inline-block mb-2">
            <p className="text-xs font-bold uppercase tracking-widest">Report Period</p>
            <p className="text-lg font-black">{format(month, 'MMMM yyyy')}</p>
          </div>
          <p className="text-xs text-slate-400 mt-2">Generated on {format(new Date(), 'PPP')}</p>
        </div>
      </div>

      {/* 2. Summary Stats Section */}
      <div className="grid grid-cols-3 gap-4 mb-8">
        <div className="border p-4 rounded-lg bg-slate-50">
          <p className="text-[10px] uppercase font-bold text-slate-400 mb-1">Total HT (Net)</p>
          <p className="text-xl font-black text-slate-800">{totals.ht.toFixed(APP_CONFIG.currency.decimals)} <small className="text-xs font-normal">{APP_CONFIG.currency.symbol}</small></p>
        </div>
        <div className="border p-4 rounded-lg bg-slate-50">
          <p className="text-[10px] uppercase font-bold text-slate-400 mb-1">Total TVA (Tax)</p>
          <p className="text-xl font-black text-slate-800">{totals.tva.toFixed(APP_CONFIG.currency.decimals)} <small className="text-xs font-normal">{APP_CONFIG.currency.symbol}</small></p>
        </div>
        <div className="border p-4 rounded-lg bg-emerald-50 border-emerald-100">
          <p className="text-[10px] uppercase font-bold text-emerald-600 mb-1">Total TTC (Paid)</p>
          <p className="text-xl font-black text-emerald-700">{totals.ttc.toFixed(APP_CONFIG.currency.decimals)} <small className="text-xs font-normal">{APP_CONFIG.currency.symbol}</small></p>
        </div>
      </div>

      {/* 3. Detailed Ledger Table */}
      <div className="overflow-hidden border border-slate-200 rounded-sm mb-12">
        <table className="w-full text-left border-collapse text-xs font-mono">
          <thead>
            <tr className="bg-slate-900 text-white uppercase tracking-wider font-bold">
              <th className="p-3 border-r border-slate-700">Date</th>
              <th className="p-3 border-r border-slate-700">Vendor / Payee</th>
              <th className="p-3 border-r border-slate-700">Category</th>
              <th className="p-3 border-r border-slate-700 text-right">HT</th>
              <th className="p-3 border-r border-slate-700 text-right">TVA</th>
              <th className="p-3 text-right">TTC</th>
            </tr>
          </thead>
          <tbody>
            {sortedExpenses.map((exp, idx) => {
              const tva = exp.tvaAmount || 0;
              const ttc = exp.amount;
              const ht = ttc - tva;
              
              return (
                <tr key={exp.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                  <td className="p-3 border-r border-slate-200 whitespace-nowrap">{format(parseISO(exp.date), 'dd/MM/yyyy')}</td>
                  <td className="p-3 border-r border-slate-200">
                    <div className="font-bold">{exp.vendor}</div>
                    <div className="text-[10px] text-slate-400 font-sans">{exp.description}</div>
                  </td>
                  <td className="p-3 border-r border-slate-200 font-sans">{exp.category}</td>
                  <td className="p-3 border-r border-slate-200 text-right">{ht.toFixed(3)}</td>
                  <td className="p-3 border-r border-slate-200 text-right">{tva.toFixed(3)}</td>
                  <td className="p-3 text-right font-bold">{ttc.toFixed(3)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="bg-slate-100 border-t-2 border-slate-900 font-bold">
              <td colSpan={3} className="p-3 text-right uppercase tracking-widest text-[10px]">Grand Totals</td>
              <td className="p-3 text-right">{totals.ht.toFixed(3)}</td>
              <td className="p-3 text-right">{totals.tva.toFixed(3)}</td>
              <td className="p-3 text-right underline decoration-double">{totals.ttc.toFixed(3)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* 4. Note about receipts */}
      <div className="mt-8">
        <p className="text-[10px] text-slate-400 italic">
          Digital receipts for this period are available in the accompanying Receipts Archive (.zip).
        </p>
      </div>

      {/* 5. Footer */}
      <div className="mt-auto pt-12 text-[10px] text-slate-400 flex justify-between">
        <p>Accounting Voucher - System Generated</p>
        <p>Verified for Auditor Review</p>
      </div>

      {/*
        Print styles — these use a <style> tag so they apply globally during print.
        This handles hiding the sidebar, app shell, and showing only the report.
      */}
      <style dangerouslySetInnerHTML={{ __html: `
        @media print {
          /* Ensure color fidelity */
          body {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          /* Hide the sidebar and all non-report chrome */
          [data-sidebar],
          nav,
          header,
          .print\\:hidden {
            display: none !important;
          }

          /* The SidebarInset wrapper needs to lose its layout constraints */
          [data-sidebar-inset],
          main {
            margin: 0 !important;
            padding: 0 !important;
            max-width: 100% !important;
            width: 100% !important;
          }

          /* Make report container fill the page */
          .print\\:block {
            display: block !important;
            position: fixed !important;
            inset: 0 !important;
            z-index: 99999 !important;
            background: white !important;
            overflow: visible !important;
          }

          #accountant-report-root {
            padding: 1cm !important;
          }

          @page {
            margin: 1cm;
            size: A4 portrait;
          }
        }
      `}} />
    </div>
  );
}
