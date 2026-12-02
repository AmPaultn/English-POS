'use client';
import React, { forwardRef } from 'react';

import { APP_CONFIG } from '@/lib/app-config';
import { useBusinessSettings } from '@/lib/use-business-settings';

export interface RSCertificateProps {
  date: string;
  payerName: string;
  payerAddress: string;
  payerMatricule: string;
  payeeName?: string;
  payeeAddress?: string;
  payeeMatricule?: string;
  invoiceNumber: string;
  grossAmount: number;
  withholdingRate: number;
  withholdingAmount: number;
  netAmount: number;
  nature: string;
}

export const RSCertificate = forwardRef<HTMLDivElement, RSCertificateProps>(
  ({ 
    date, 
    payerName, 
    payerAddress, 
    payerMatricule, 
    payeeName, 
    payeeAddress, 
    payeeMatricule, 
    invoiceNumber, 
    grossAmount, 
    withholdingRate, 
    withholdingAmount, 
    netAmount, 
    nature 
  }, ref) => {
    const { config: businessConfig } = useBusinessSettings();
    const resolvedPayeeName = payeeName || businessConfig.business.legalName || APP_CONFIG.business.legalName;
    const resolvedPayeeAddress = payeeAddress || businessConfig.business.address || APP_CONFIG.business.address;
    const resolvedPayeeMatricule = payeeMatricule || businessConfig.business.taxId || APP_CONFIG.business.taxId;
    return (
      <div ref={ref} className="bg-white p-12 text-black w-[210mm] min-h-[297mm] mx-auto text-sm border font-serif print:border-none print:shadow-none">
        {/* HEADER */}
        <div className="text-center mb-8">
          <p className="font-bold text-lg">REPUBLIQUE TUNISIENNE</p>
          <p className="font-bold text-md">MINISTERE DES FINANCES</p>
          <p className="text-xs mt-1">DIRECTION GENERALE DES IMPOTS</p>
        </div>

        <div className="text-center border-2 border-black py-3 mb-8 bg-slate-50 print:bg-transparent">
          <h1 className="font-bold text-xl tracking-widest">CERTIFICAT DE RETENUE A LA SOURCE</h1>
        </div>

        {/* PAYER INFO (THE CLIENT) */}
        <div className="border border-black mb-6">
          <div className="bg-slate-100 print:bg-transparent border-b border-black p-2 font-bold uppercase text-xs">
            A - PERSONNE OU ORGANISME PAYEUR (LE DEBITEUR)
          </div>
          <div className="p-4 grid grid-cols-12 gap-4">
            <div className="col-span-12 flex">
              <span className="w-64 font-semibold">Nom et Prénom ou Raison Sociale:</span>
              <span className="border-b border-dotted border-black flex-1 font-bold pl-2">{payerName}</span>
            </div>
            <div className="col-span-12 flex">
              <span className="w-64 font-semibold">Adresse:</span>
              <span className="border-b border-dotted border-black flex-1 pl-2">{payerAddress}</span>
            </div>
            <div className="col-span-12 flex">
              <span className="w-64 font-semibold">Matricule Fiscale:</span>
              <span className="border-b border-dotted border-black flex-1 font-mono tracking-widest pl-2">{payerMatricule}</span>
            </div>
          </div>
        </div>

        {/* PAYEE INFO (YOU / BUSINESS) */}
        <div className="border border-black mb-8">
          <div className="bg-slate-100 print:bg-transparent border-b border-black p-2 font-bold uppercase text-xs">
            B - BENEFICIAIRE (LE CREANCIER)
          </div>
          <div className="p-4 grid grid-cols-12 gap-4">
            <div className="col-span-12 flex">
              <span className="w-64 font-semibold">Nom et Prénom ou Raison Sociale:</span>
              <span className="border-b border-dotted border-black flex-1 font-bold pl-2">{resolvedPayeeName}</span>
            </div>
            <div className="col-span-12 flex">
              <span className="w-64 font-semibold">Adresse:</span>
              <span className="border-b border-dotted border-black flex-1 pl-2">{resolvedPayeeAddress}</span>
            </div>
            <div className="col-span-12 flex">
              <span className="w-64 font-semibold">Matricule Fiscale:</span>
              <span className="border-b border-dotted border-black flex-1 font-mono tracking-widest pl-2">{resolvedPayeeMatricule}</span>
            </div>
          </div>
        </div>

        {/* FINANCIALS TABLE */}
        <table className="w-full border-collapse border border-black text-center text-sm mb-12">
          <thead>
            <tr className="bg-slate-100 print:bg-transparent">
              <th className="border border-black p-2 w-1/3">Nature des montants payés</th>
              <th className="border border-black p-2">Montant Brut ({APP_CONFIG.currency.code})</th>
              <th className="border border-black p-2">Taux de Retenue (%)</th>
              <th className="border border-black p-2">Montant de la Retenue ({APP_CONFIG.currency.code})</th>
              <th className="border border-black p-2">Montant Net Payé ({APP_CONFIG.currency.code})</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="border border-black p-4 text-left font-medium">{nature}<br/><span className="text-xs font-normal text-slate-600">Facture N°: {invoiceNumber}</span></td>
              <td className="border border-black p-4 font-mono">{grossAmount.toFixed(3)}</td>
              <td className="border border-black p-4 font-mono">{withholdingRate}%</td>
              <td className="border border-black p-4 font-mono font-bold">{withholdingAmount.toFixed(3)}</td>
              <td className="border border-black p-4 font-mono">{netAmount.toFixed(3)}</td>
            </tr>
          </tbody>
        </table>

        {/* SIGNATURE */}
        <div className="flex justify-end mt-12">
          <div className="w-1/2 text-center">
            <p className="mb-4">Fait à ................................., le <strong>{new Date(date).toLocaleDateString('fr-TN')}</strong></p>
            <p className="font-bold mb-16">Signature et Cachet de l'Organisme Payeur</p>
            <div className="w-48 h-24 border border-dashed border-slate-300 mx-auto flex items-center justify-center text-slate-300 text-xs print:border-none">
              [ CACHET ICI ]
            </div>
          </div>
        </div>
      </div>
    );
  }
);

RSCertificate.displayName = 'RSCertificate';