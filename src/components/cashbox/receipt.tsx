'use client';
import { Sale, SaleItem } from '@/lib/types';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
  } from '@/components/ui/table';
import Barcode from 'react-barcode';
import { Button } from '../ui/button';
import { Wallet } from 'lucide-react';
import { APP_CONFIG, formatCurrency } from '@/lib/app-config';
import { useBusinessSettings } from '@/lib/use-business-settings';
import { useOmadaStatus } from '@/lib/use-omada-settings';

interface ReceiptProps {
    sale: Sale;
    cart: SaleItem[];
}

export function Receipt({ sale, cart }: ReceiptProps) {
    const { config: businessConfig } = useBusinessSettings();
    const { isEnabled: omadaEnabled } = useOmadaStatus();
    const businessDetails = {
        name: businessConfig.business.name || APP_CONFIG.business.name,
        legalName: businessConfig.business.legalName || APP_CONFIG.business.legalName,
        address: businessConfig.business.address || APP_CONFIG.business.address,
        mf: businessConfig.business.taxId || APP_CONFIG.business.taxId
    };

    const getDisplayDate = (timestamp: any) => {
        if (!timestamp) return 'N/A';
        if (typeof timestamp.toDate === 'function') {
          return timestamp.toDate().toLocaleString();
        }
        try {
          return new Date(timestamp).toLocaleString();
        } catch (e) {
          return 'Invalid Date';
        }
    };
    
    return (
        <div className="p-6 bg-white text-black font-mono text-sm max-w-sm mx-auto">
            <div className="text-center mb-4">
                <h1 className="text-lg font-bold">{businessDetails.name}</h1>
                {businessDetails.legalName && <p className="text-xs">{businessDetails.legalName}</p>}
                <p className="text-xs">{businessDetails.address}</p>
                {businessDetails.mf && <p className="text-xs">Tax ID / MF: {businessDetails.mf}</p>}
            </div>
            
            <div className="text-xs mb-4">
                <p>Date: {getDisplayDate(sale.timestamp)}</p>
                {sale.id && <p>Receipt No: {sale.id.slice(0,8)}</p>}
                {sale.memberName && <p>Customer: {sale.memberName}</p>}
            </div>

            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead className="text-left">Item</TableHead>
                        <TableHead className="text-center">Qty</TableHead>
                        <TableHead className="text-right">Price</TableHead>
                        <TableHead className="text-right">Total</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {(cart || []).map(item => (
                        <TableRow key={item.productId}>
                            <TableCell className="py-1">{item.name}</TableCell>
                            <TableCell className="text-center py-1">{item.quantity}</TableCell>
                            <TableCell className="text-right py-1">{formatCurrency(item.price)}</TableCell>
                            <TableCell className="text-right py-1">{formatCurrency(item.price * item.quantity)}</TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
            
            {sale.passStartDate && sale.passExpiryDate && (
                <div className="mt-4 pt-2 text-xs border-t border-dashed">
                    <p className="font-bold uppercase tracking-wider text-[10px] mb-1">Pass Validity</p>
                    <p>Start: {getDisplayDate(sale.passStartDate)}</p>
                    <p>End: {getDisplayDate(sale.passExpiryDate)}</p>
                </div>
            )}

            {omadaEnabled && (sale.wifiCode || (sale.passExpiryDate && sale.id)) && (
                <div className="mt-3 pt-2 text-xs border-t border-dashed text-center">
                    <p className="font-bold uppercase tracking-wider text-[10px] mb-1">Guest Wi-Fi Access</p>
                    <p className="font-mono font-bold text-sm tracking-widest">
                        {sale.wifiCode || sale.id?.slice(0, 8)}
                    </p>
                    <p className="text-[10px] text-gray-500 mt-0.5">
                        Connect to Wi-Fi &amp; enter this code at the login portal
                    </p>
                </div>
            )}


            <div className="mt-4 pt-4 border-t border-dashed space-y-1">
                {(sale.discountAmount && sale.discountAmount > 0) ? (
                    <>
                        <div className="flex justify-between text-xs text-gray-600">
                            <span>Subtotal</span>
                            <span>{formatCurrency(sale.amount + sale.discountAmount)}</span>
                        </div>
                        {sale.promoDiscountAmount && sale.promoDiscountAmount > 0 && (
                            <div className="flex justify-between text-xs text-gray-600">
                                <span>
                                    Promo{sale.promoDiscountLabel ? ` (${sale.promoDiscountLabel})` : ''}
                                    {sale.promoDiscountType === 'percent' && sale.promoDiscountValue ? ` -${sale.promoDiscountValue}%` : ''}
                                </span>
                                <span>-{formatCurrency(sale.promoDiscountAmount)}</span>
                            </div>
                        )}
                        {sale.pointsRedeemed && sale.pointsRedeemed > 0 && (
                            <div className="flex justify-between text-xs text-gray-600">
                                <span>Loyalty Discount</span>
                                <span>-{formatCurrency(sale.pointsRedeemed)}</span>
                            </div>
                        )}
                    </>
                ) : null}
                <div className="flex justify-between font-bold text-base">
                    <span>Total</span>
                    <span>{formatCurrency(sale.amount)}</span>
                </div>
            </div>

            {sale.memberId && (
                <div className="flex justify-center mt-4">
                    <Barcode value={sale.memberId} height={50} displayValue={false} />
                </div>
            )}

            {sale.walletUrl && (
                <div className="mt-4 text-center">
                    <a href={sale.walletUrl} target="_blank" rel="noopener noreferrer">
                        <img src="https://storage.googleapis.com/wallet-lab-tools-codelab-artifacts-public/google-wallet-logo.svg" alt="Add to Google Wallet" />
                    </a>
                </div>
            )}

            <div className="text-center mt-6 text-xs">
                <p>Thank you for your business!</p>
            </div>
        </div>
    );
}
