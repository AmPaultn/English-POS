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
import { APP_CONFIG, formatMoney } from '@/lib/app-config';
import { useBusinessSettings } from '@/lib/use-business-settings';

interface ReceiptProps {
    sale: Sale;
    cart: SaleItem[];
}

export function Receipt({ sale, cart }: ReceiptProps) {
    const { config: businessConfig } = useBusinessSettings();
    const businessDetails = {
        name: businessConfig.business.name || APP_CONFIG.business.name,
        legalName: businessConfig.business.legalName || APP_CONFIG.business.legalName,
        address: businessConfig.business.address || APP_CONFIG.business.address,
        taxId: businessConfig.business.taxId || APP_CONFIG.business.taxId
    };

    const getDisplayDate = (timestamp: any) => {
        if (!timestamp) return 'N/A';
        if (typeof timestamp.toDate === 'function') {
          return timestamp.toDate().toLocaleString();
        }
        try {
          return new Date(timestamp).toLocaleString();
        } catch {
          return 'Invalid Date';
        }
    };
    
    return (
        <div className="p-6 bg-white text-black font-mono text-sm max-w-sm mx-auto">
            <div className="text-center mb-4">
                <h1 className="text-lg font-bold">{businessDetails.name}</h1>
                {businessDetails.legalName && <p className="text-xs">{businessDetails.legalName}</p>}
                <p className="text-xs">{businessDetails.address}</p>
                {businessDetails.taxId && <p className="text-xs">Tax ID: {businessDetails.taxId}</p>}
            </div>
            
            <div className="text-xs mb-4">
                <p>Date: {getDisplayDate(sale.timestamp)}</p>
                {sale.id && <p>Receipt No: {sale.id.slice(0,8)}</p>}
                {sale.memberName && <p>Student: {sale.memberName}</p>}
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
                            <TableCell className="text-right py-1">{formatMoney(item.price, businessConfig)}</TableCell>
                            <TableCell className="text-right py-1">{formatMoney(item.price * item.quantity, businessConfig)}</TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>

            <div className="mt-4 pt-4 border-t border-dashed space-y-1">
                {(sale.discountAmount && sale.discountAmount > 0) ? (
                    <>
                        <div className="flex justify-between text-xs text-gray-600">
                            <span>Subtotal</span>
                            <span>{formatMoney(sale.amount + sale.discountAmount, businessConfig)}</span>
                        </div>
                        {sale.promoDiscountAmount && sale.promoDiscountAmount > 0 && (
                            <div className="flex justify-between text-xs text-gray-600">
                                <span>
                                    Promo{sale.promoDiscountLabel ? ` (${sale.promoDiscountLabel})` : ''}
                                    {sale.promoDiscountType === 'percent' && sale.promoDiscountValue ? ` -${sale.promoDiscountValue}%` : ''}
                                </span>
                                <span>-{formatMoney(sale.promoDiscountAmount, businessConfig)}</span>
                            </div>
                        )}
                        {sale.pointsRedeemed && sale.pointsRedeemed > 0 && (
                            <div className="flex justify-between text-xs text-gray-600">
                                <span>Credit / Discount</span>
                                <span>-{formatMoney(sale.pointsRedeemed, businessConfig)}</span>
                            </div>
                        )}
                    </>
                ) : null}
                <div className="flex justify-between font-bold text-base">
                    <span>Total</span>
                    <span>{formatMoney(sale.amount, businessConfig)}</span>
                </div>
            </div>

            {sale.memberId && (
                <div className="flex justify-center mt-4">
                    <Barcode value={sale.memberId} height={50} displayValue={false} />
                </div>
            )}

            <div className="text-center mt-6 text-xs">
                <p>Thank you for learning with us!</p>
            </div>
        </div>
    );
}
