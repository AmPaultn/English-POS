'use client';

import React, { useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Printer, X } from 'lucide-react';
import type { PayrollRecord } from '@/lib/types';
import type { PayrollConfig } from '@/lib/payroll-config';
import { useBusinessConfig } from '@/lib/use-business-config';
import { formatCurrency } from '@/lib/app-config';

interface PaySlipModalProps {
  record: PayrollRecord | null;
  config: PayrollConfig;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}

export function PaySlipModal({ record, config, isOpen, onOpenChange }: PaySlipModalProps) {
  const { config: businessConfig } = useBusinessConfig();
  const printRef = useRef<HTMLDivElement>(null);

  if (!record) return null;

  const handlePrint = () => {
    window.print();
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto p-0">
        <DialogHeader className="p-6 pb-2 print:hidden">
          <DialogTitle className="flex justify-between items-center text-xl font-bold">
            <span>Pay Slip — {record.staffName} ({record.period})</span>
          </DialogTitle>
        </DialogHeader>

        {/* PRINTABLE SLIP CONTENT */}
        <div ref={printRef} className="p-8 text-slate-800 bg-white text-sm font-sans print:p-0 print:m-0">
          <style dangerouslySetInnerHTML={{ __html: `
            @media print {
              body * { visibility: hidden; }
              #printable-pay-slip, #printable-pay-slip * { visibility: visible; }
              #printable-pay-slip { position: absolute; left: 0; top: 0; width: 100%; }
            }
          `}} />

          <div id="printable-pay-slip" className="border border-slate-300 rounded-lg p-6 space-y-6">
            {/* 1. Header: Employer & Slip Title */}
            <div className="flex justify-between items-start border-b pb-4">
              <div>
                <h2 className="text-xl font-black uppercase text-slate-900 tracking-wide">
                  {businessConfig.business.name}
                </h2>
                <p className="text-xs text-slate-600 max-w-sm">{businessConfig.business.address}</p>
                <div className="text-xs text-slate-600 mt-1 space-y-0.5">
                  {businessConfig.business.taxId && (
                    <p><span className="font-semibold">Tax ID / Mat. Fiscal:</span> {businessConfig.business.taxId}</p>
                  )}
                  {businessConfig.business.phone && (
                    <p><span className="font-semibold">Phone:</span> {businessConfig.business.phone}</p>
                  )}
                </div>
              </div>
              <div className="text-right">
                <div className="bg-slate-100 border border-slate-300 px-4 py-2 rounded">
                  <h3 className="text-lg font-black uppercase tracking-wider text-slate-900">
                    Bulletin de Paie / Pay Slip
                  </h3>
                  <p className="text-sm font-bold text-primary mt-0.5">Period: {record.period}</p>
                </div>
                {record.paymentDate && (
                  <p className="text-xs text-slate-500 mt-2">
                    Payment Date: <span className="font-medium text-slate-700">{record.paymentDate}</span>
                  </p>
                )}
                {record.paymentMethod && (
                  <p className="text-xs text-slate-500">
                    Method: <span className="font-medium text-slate-700">{record.paymentMethod} {record.paymentAccount ? `(${record.paymentAccount})` : ''}</span>
                  </p>
                )}
              </div>
            </div>

            {/* 2. Employee Details */}
            <div className="grid grid-cols-2 gap-4 bg-slate-50 p-3.5 rounded border border-slate-200 text-xs">
              <div>
                <p className="text-slate-500 uppercase tracking-wider text-[10px] font-bold">Employee Information</p>
                <p className="text-base font-bold text-slate-900 mt-0.5">{record.staffName}</p>
                <p className="text-slate-600 mt-1">
                  <span className="font-semibold">{config.paySlip.employeeIdLabel}:</span> {record.staffId}
                </p>
              </div>
              <div>
                <p className="text-slate-500 uppercase tracking-wider text-[10px] font-bold">Family Status & Tax Deductions</p>
                <div className="mt-1 space-y-0.5 text-slate-700">
                  <p>Head of Household: <span className="font-semibold">{record.isHeadOfHousehold ? 'Yes' : 'No'}</span></p>
                  <p>Dependent Children: <span className="font-semibold">{record.dependentChildren || 0}</span></p>
                  {(record.studentChildren || 0) > 0 && (
                    <p>Student Children: <span className="font-semibold">{record.studentChildren}</span></p>
                  )}
                  {(record.disabledChildren || 0) > 0 && (
                    <p>Disabled Children: <span className="font-semibold">{record.disabledChildren}</span></p>
                  )}
                </div>
              </div>
            </div>

            {/* 3. Earnings & Deductions Tables */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Earnings */}
              <div className="border rounded overflow-hidden">
                <div className="bg-slate-100 font-bold px-3 py-1.5 text-xs text-slate-700 uppercase tracking-wider border-b">
                  Remuneration / Earnings
                </div>
                <table className="w-full text-xs">
                  <tbody>
                    <tr className="border-b">
                      <td className="p-2 text-slate-600">Base Salary</td>
                      <td className="p-2 text-right font-medium">{formatCurrency(record.baseSalary)}</td>
                    </tr>
                    {record.overtimePay > 0 && (
                      <tr className="border-b">
                        <td className="p-2 text-slate-600">Overtime Pay</td>
                        <td className="p-2 text-right font-medium">{formatCurrency(record.overtimePay)}</td>
                      </tr>
                    )}
                    {record.transportAllowance > 0 && (
                      <tr className="border-b">
                        <td className="p-2 text-slate-600">Transport Allowance</td>
                        <td className="p-2 text-right font-medium">{formatCurrency(record.transportAllowance)}</td>
                      </tr>
                    )}
                    {record.otherAllowances > 0 && (
                      <tr className="border-b">
                        <td className="p-2 text-slate-600">Other Allowances / Bonuses</td>
                        <td className="p-2 text-right font-medium">{formatCurrency(record.otherAllowances)}</td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 font-bold border-t">
                      <td className="p-2 text-slate-900">Gross Salary</td>
                      <td className="p-2 text-right text-slate-900">{formatCurrency(record.grossSalary)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Deductions */}
              <div className="border rounded overflow-hidden">
                <div className="bg-slate-100 font-bold px-3 py-1.5 text-xs text-slate-700 uppercase tracking-wider border-b">
                  Employee Deductions / Retenues
                </div>
                <table className="w-full text-xs">
                  <tbody>
                    {record.deductions?.map((d) => (
                      <tr key={d.id} className="border-b">
                        <td className="p-2 text-slate-600">
                          {d.label} {d.rate > 0 ? `(${(d.rate * 100).toFixed(2)}%)` : ''}
                        </td>
                        <td className="p-2 text-right font-medium text-red-600">-{formatCurrency(d.amount)}</td>
                      </tr>
                    ))}
                    {record.incomeTax && record.incomeTax.amount > 0 && (
                      <tr className="border-b">
                        <td className="p-2 text-slate-600">{record.incomeTax.label}</td>
                        <td className="p-2 text-right font-medium text-red-600">-{formatCurrency(record.incomeTax.amount)}</td>
                      </tr>
                    )}
                    {record.solidarityTax && record.solidarityTax.amount > 0 && (
                      <tr className="border-b">
                        <td className="p-2 text-slate-600">{record.solidarityTax.label}</td>
                        <td className="p-2 text-right font-medium text-red-600">-{formatCurrency(record.solidarityTax.amount)}</td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 font-bold border-t">
                      <td className="p-2 text-slate-900">Total Deductions</td>
                      <td className="p-2 text-right text-red-600">-{formatCurrency(record.totalDeductions)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* 4. Net Salary Highlight Banner */}
            <div className="bg-emerald-50 border-2 border-emerald-500/40 rounded-lg p-4 flex justify-between items-center">
              <div>
                <p className="text-xs font-black uppercase tracking-wider text-emerald-800">
                  Net Salary to Pay / Net à Payer
                </p>
                <p className="text-xs text-emerald-600 mt-0.5">
                  Payment Status: <span className="font-bold uppercase">{record.status}</span>
                </p>
              </div>
              <div className="text-right">
                <span className="text-2xl sm:text-3xl font-black text-emerald-700 tracking-tight">
                  {formatCurrency(record.netPay)}
                </span>
              </div>
            </div>

            {/* 5. Employer Contributions (Informational) */}
            <div className="border border-slate-200 rounded p-3 bg-slate-50/70 text-xs">
              <p className="font-bold text-slate-700 uppercase tracking-wider text-[11px] mb-2">
                Employer Social Charges & Taxes (Charges Patronales - For Information Only)
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-slate-600">
                {record.employerContributions?.map((c) => (
                  <div key={c.id} className="bg-white p-2 rounded border border-slate-200">
                    <p className="text-[10px] text-slate-500">{c.label}</p>
                    <p className="font-bold text-slate-800 mt-0.5">{formatCurrency(c.amount)}</p>
                  </div>
                ))}
              </div>
              <div className="flex justify-between items-center mt-3 pt-2 border-t text-slate-700 font-medium">
                <span>Total Employer Cost (Gross + Contributions):</span>
                <span className="font-bold text-slate-900">{formatCurrency(record.totalEmployerCost)}</span>
              </div>
            </div>

            {/* 6. Signatures & Legal Disclaimer */}
            <div className="pt-4 border-t space-y-6">
              <div className="grid grid-cols-2 gap-8 text-center text-xs">
                <div>
                  <p className="font-bold text-slate-700 mb-8">Employer Signature & Stamp</p>
                  <div className="h-10 border-b border-dashed border-slate-400"></div>
                </div>
                <div>
                  <p className="font-bold text-slate-700 mb-8">Employee Signature</p>
                  <div className="h-10 border-b border-dashed border-slate-400"></div>
                </div>
              </div>

              <div className="text-center text-[11px] text-slate-400 italic pt-2">
                {config.paySlip.legalNotice || 'Bulletin à conserver sans limitation de durée'}
              </div>
            </div>
          </div>
        </div>

        <DialogFooter className="p-4 border-t bg-slate-50 print:hidden flex justify-between items-center">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            <X className="w-4 h-4 mr-1.5" /> Close
          </Button>
          <Button onClick={handlePrint} className="bg-primary text-white">
            <Printer className="w-4 h-4 mr-1.5" /> Print Pay Slip
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
