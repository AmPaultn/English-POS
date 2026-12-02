'use client';
import { useState, useEffect } from 'react';
import { useForm, useFieldArray } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useFirestore, useUser } from '@/firebase';
import { serverTimestamp, writeBatch, doc, collection, query, where, getDocs } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { CalendarIcon, Loader2, PlusCircle, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { format, addDays } from 'date-fns';
import type { Member, Invoice, Product } from '@/lib/types';
import { ScrollArea } from '../ui/scroll-area';
import { getNextInvoiceNumber } from '@/lib/invoice-helpers';
import { Switch } from '@/components/ui/switch';
import { APP_CONFIG } from '@/lib/app-config';

const DEFAULT_TAX_RATE = APP_CONFIG.tax.defaultRate ?? 0.19;
const DEFAULT_RS_RATE = (APP_CONFIG.tax.withholdingTaxRate ?? 0.015) * 100; // 1.5% default

const invoiceSchema = z.object({
  customerId: z.string().min(1, 'Customer is required'),
  status: z.enum(['draft', 'sent', 'paid', 'overdue']),
  createdAt: z.date().optional(),
  dueDate: z.date(),
  items: z.array(z.object({
    productId: z.string().optional(),
    description: z.string().min(1, 'Description is required'),
    quantity: z.coerce.number().min(1, 'Quantity must be at least 1'),
    unitPrice: z.coerce.number().min(0, 'Price must be positive'),
  })).min(1, 'At least one item is required'),
  taxRate: z.coerce.number().min(0).optional().default(DEFAULT_TAX_RATE),
  discount: z.coerce.number().min(0).optional().default(0),
  taxExempt: z.boolean().default(false),
  pricesIncludeTax: z.boolean().default(false),
  applyRS: z.boolean().default(false),
  rsRate: z.coerce.number().min(0).optional().default(DEFAULT_RS_RATE), 
  timbreFiscal: z.coerce.number().min(0).optional().default(APP_CONFIG.tax.fiscalStamp ?? 1.000),
});

type InvoiceFormData = z.infer<typeof invoiceSchema>;

interface InvoiceBuilderProps {
  members: Member[];
  products: Product[];
  onInvoiceCreated: () => void;
  invoiceToEdit?: Invoice | null;
  mode?: 'edit' | 'create' | 'duplicate';
}

export function InvoiceBuilder({ members, products, onInvoiceCreated, invoiceToEdit, mode = 'create' }: InvoiceBuilderProps) {
  const [isLoading, setIsLoading] = useState(false);
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  const getDefaultValues = () => {
    if (invoiceToEdit) {
      return {
        ...invoiceToEdit,
        createdAt: mode === 'duplicate' ? new Date() : (invoiceToEdit.createdAt ? (typeof invoiceToEdit.createdAt.toDate === 'function' ? invoiceToEdit.createdAt.toDate() : new Date(invoiceToEdit.createdAt)) : new Date()),
        dueDate: mode === 'duplicate' ? addDays(new Date(), 30) : (invoiceToEdit.dueDate ? (typeof invoiceToEdit.dueDate.toDate === 'function' ? invoiceToEdit.dueDate.toDate() : new Date(invoiceToEdit.dueDate)) : addDays(new Date(), 30)),
        taxRate: invoiceToEdit.taxRate ?? DEFAULT_TAX_RATE,
        items: invoiceToEdit.items.map(item => ({...item, productId: (item as any).productId || 'custom'})),
        status: mode === 'duplicate' ? 'draft' : invoiceToEdit.status,
        taxExempt: invoiceToEdit.taxExempt ?? false,
        pricesIncludeTax: invoiceToEdit.pricesIncludeTax ?? false,
        applyRS: invoiceToEdit.applyRS ?? false,
        rsRate: invoiceToEdit.rsRate ?? DEFAULT_RS_RATE,
        timbreFiscal: invoiceToEdit.timbreFiscal ?? (APP_CONFIG.tax.fiscalStamp ?? 1.000),
      };
    }
    return {
      customerId: '',
      status: 'draft' as const,
      createdAt: new Date(),
      dueDate: addDays(new Date(), 30),
      items: [{ productId: 'custom', description: '', quantity: 1, unitPrice: 0 }],
      taxRate: DEFAULT_TAX_RATE,
      discount: 0,
      taxExempt: false,
      pricesIncludeTax: false,
      applyRS: false,
      rsRate: DEFAULT_RS_RATE,
      timbreFiscal: APP_CONFIG.tax.fiscalStamp ?? 1.000,
    };
  };

  const form = useForm<InvoiceFormData>({
    resolver: zodResolver(invoiceSchema),
    defaultValues: getDefaultValues(),
  });
  
  useEffect(() => {
    form.reset(getDefaultValues());
  }, [invoiceToEdit, mode, form]);

  const { fields, append, remove } = useFieldArray({ control: form.control, name: "items" });

  const watchedItems = form.watch('items');
  const watchedTaxRate = form.watch('taxRate');
  const watchedDiscount = form.watch('discount');
  const watchedTaxExempt = form.watch('taxExempt');
  const watchedPricesIncludeTax = form.watch('pricesIncludeTax');
  const watchedApplyRS = form.watch('applyRS');
  const watchedRSRate = form.watch('rsRate');
  const watchedTimbreFiscal = form.watch('timbreFiscal');

  // --- Calculation Logic ---
  const rawSum = (watchedItems || []).reduce((acc, item) => {
    const qty = parseFloat(String(item.quantity || 0));
    const price = parseFloat(String(item.unitPrice || 0));
    return acc + (isNaN(qty) || isNaN(price) ? 0 : qty * price);
  }, 0);

  const discountVal = parseFloat(String(watchedDiscount || 0));
  const taxRateVal = parseFloat(String(watchedTaxRate || 0));
  
  let subtotal = 0;
  let tax = 0;
  let total = 0; // Total TTC
  let preTaxBase = 0; // Net commercial HT (pre-tax base for tax and RS)

  if (watchedPricesIncludeTax) {
      const totalTTC = Math.max(0, rawSum - discountVal);
      if (watchedTaxExempt) {
          total = totalTTC; tax = 0; subtotal = totalTTC; preTaxBase = totalTTC;
      } else {
          const baseHT = totalTTC / (1 + taxRateVal);
          tax = totalTTC - baseHT; subtotal = baseHT; total = totalTTC; preTaxBase = baseHT;
      }
  } else {
      subtotal = rawSum;
      preTaxBase = Math.max(0, subtotal - discountVal);
      tax = watchedTaxExempt ? 0 : preTaxBase * taxRateVal;
      total = preTaxBase + tax;
  }

  // --- Retenue à la Source (Calculated on Pre-tax HT Amount) & Timbre Logic ---
  let rsAmount = 0;
  const stampVal = parseFloat(String(watchedTimbreFiscal || 0));
  
  // Total with Stamp
  const totalWithStamp = total + stampVal;
  let netToPay = totalWithStamp;

  if (watchedApplyRS) {
      // RS calculated on Pre-tax Amount (Net Commercial HT) per accountant requirements
      rsAmount = Math.round(preTaxBase * ((watchedRSRate || 0) / 100) * 1000) / 1000;
      netToPay = totalWithStamp - rsAmount;
  }
  // -------------------------
  
  const handleProductChange = (productId: string, index: number) => {
    const product = products.find(p => p.id === productId);
    if (product) {
      form.setValue(`items.${index}.description`, product.name);
      form.setValue(`items.${index}.unitPrice`, product.price);
    } else if (productId === 'custom') {
      form.setValue(`items.${index}.unitPrice`, 0);
    }
  };

  async function onSubmit(values: InvoiceFormData) {
    if (!firestore || !user) return;
    setIsLoading(true);

    try {
        const batch = writeBatch(firestore);
        const commonData = {
            ...values,
            items: values.items.map(item => ({ ...item, quantity: Number(item.quantity), unitPrice: Number(item.unitPrice) })),
            subtotal,
            discount: discountVal,
            tax,
            total,
            taxRate: taxRateVal,
            taxExempt: values.taxExempt,
            pricesIncludeTax: values.pricesIncludeTax,
            applyRS: values.applyRS,
            rsRate: values.rsRate,
            rsAmount,
            timbreFiscal: stampVal,
            netToPay,
            createdAt: values.createdAt ? values.createdAt.toISOString() : new Date().toISOString(),
            dueDate: values.dueDate.toISOString(),
            ...(invoiceToEdit?.isGlobalInvoice ? { isGlobalInvoice: true } : {}),
            ...(invoiceToEdit?.saleIds ? { saleIds: invoiceToEdit.saleIds } : {}),
            ...(values.status === 'paid' ? {
                paymentMethod: invoiceToEdit?.paymentMethod || 'Transfer',
                paymentAccount: invoiceToEdit?.paymentAccount || 'Bank Account',
                paymentDate: invoiceToEdit?.paymentDate || new Date().toISOString(),
                paymentReference: invoiceToEdit?.paymentReference || null,
            } : {
                paymentMethod: null,
                paymentAccount: null,
                paymentDate: null,
                paymentReference: null,
            })
        };

        let finalInvoiceId = '';
        if (mode === 'edit' && invoiceToEdit?.id) {
            finalInvoiceId = invoiceToEdit.id;
            batch.update(doc(firestore, 'invoices', invoiceToEdit.id), commonData);
        } else {
            finalInvoiceId = await getNextInvoiceNumber();
            batch.set(doc(firestore, 'invoices', finalInvoiceId), { id: finalInvoiceId, ...commonData });
        }

        // Sync ledger entry for non-consolidated invoices when status is 'paid' (or reverted from 'paid')
        const isConsolidated =
            Boolean(invoiceToEdit?.isGlobalInvoice) ||
            Boolean(invoiceToEdit?.saleIds && invoiceToEdit.saleIds.length > 0);

        if (!isConsolidated) {
            const existingTxSnap = await getDocs(
                query(collection(firestore, 'transactions'), where('referenceId', '==', finalInvoiceId))
            );
            const customerName = members.find(m => m.id === values.customerId)?.name || 'Client';
            const paidAmount = netToPay ?? total;

            if (values.status === 'paid') {
                const targetAccount = commonData.paymentAccount || 'Bank Account';
                const targetMethod = commonData.paymentMethod || 'Transfer';
                const txDate = commonData.paymentDate ? new Date(commonData.paymentDate) : new Date();

                if (existingTxSnap.empty) {
                    const txRef = doc(collection(firestore, 'transactions'));
                    batch.set(txRef, {
                        amount: paidAmount,
                        description: `Invoice Payment: #${finalInvoiceId} (${customerName})`,
                        category: 'Invoiced Revenue',
                        type: 'credit',
                        paymentAccount: targetAccount,
                        paymentMethod: targetMethod,
                        date: txDate,
                        reconciled: false,
                        referenceId: finalInvoiceId,
                    });
                } else {
                    existingTxSnap.docs.forEach((txDoc) => {
                        batch.update(txDoc.ref, {
                            amount: paidAmount,
                            description: `Invoice Payment: #${finalInvoiceId} (${customerName})`,
                            paymentAccount: targetAccount,
                            paymentMethod: targetMethod,
                        });
                    });
                }
            } else if (!existingTxSnap.empty) {
                existingTxSnap.docs.forEach((txDoc) => batch.delete(txDoc.ref));
            }
        }

        await batch.commit();
        toast({ title: 'Success', description: `Invoice ${mode === 'edit' ? 'updated' : mode === 'duplicate' ? 'cloned' : 'created'} successfully.` });
        
        if (values.status === 'sent') {
          const member = members.find(m => m.id === values.customerId);
          if (member && member.email) {
              const cleanMember = {
                  id: member.id,
                  name: member.name,
                  email: member.email,
              };
              const cleanInvoice = {
                  id: finalInvoiceId,
                  netToPay: commonData.netToPay,
                  total: commonData.total,
                  dueDate: commonData.dueDate,
                  status: commonData.status,
              };
              // Background fetch so it doesn't freeze the UI
              fetch('/api/send-invoice-email', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                      action: 'sent',
                      member: cleanMember,
                      invoice: cleanInvoice,
                  })
              }).catch(err => console.error("Failed to trigger email:", err));
          }
      }
        
        onInvoiceCreated();
    } catch (e: any) {
        toast({ variant: 'destructive', title: 'Error', description: e.message });
    } finally {
        setIsLoading(false);
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
        <ScrollArea className="h-[60vh] p-1">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 p-4">
            <FormField control={form.control} name="customerId" render={({ field }) => (
                <FormItem><FormLabel>Customer</FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl><SelectTrigger><SelectValue placeholder="Select a customer" /></SelectTrigger></FormControl>
                    <SelectContent>
                      {!members.some(m => m.id === 'walk-in') && (
                        <SelectItem value="walk-in">Clients Divers (Ventes au Comptant)</SelectItem>
                      )}
                      {members.map(member => <SelectItem key={member.id} value={member.id}>{member.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
             <FormField control={form.control} name="createdAt" render={({ field }) => (
                <FormItem className="flex flex-col"><FormLabel>Invoice Date</FormLabel>
                  <Popover>
                    <PopoverTrigger asChild>
                      <FormControl>
                        <Button variant={"outline"} className={cn("pl-3 text-left font-normal", !field.value && "text-muted-foreground")}>
                          {field.value ? format(field.value, "PPP") : <span>Pick a date</span>}
                          <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                        </Button>
                      </FormControl>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start"><Calendar mode="single" selected={field.value} onSelect={field.onChange} initialFocus /></PopoverContent>
                  </Popover>
                  <FormMessage />
                </FormItem>
              )}
            />
             <FormField control={form.control} name="dueDate" render={({ field }) => (
                <FormItem className="flex flex-col"><FormLabel>Due Date</FormLabel>
                  <Popover>
                    <PopoverTrigger asChild>
                      <FormControl>
                        <Button variant={"outline"} className={cn("pl-3 text-left font-normal", !field.value && "text-muted-foreground")}>
                          {field.value ? format(field.value, "PPP") : <span>Pick a date</span>}
                          <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                        </Button>
                      </FormControl>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start"><Calendar mode="single" selected={field.value} onSelect={field.onChange} initialFocus /></PopoverContent>
                  </Popover>
                  <FormMessage />
                </FormItem>
              )}
            />
        </div>
        <div className="p-4">
            <h3 className="text-lg font-medium mb-2">Items</h3>
            <div className="space-y-4">
                {fields.map((field, index) => (
                    <div key={field.id} className="flex gap-4 items-start p-3 border rounded-lg relative bg-card">
                        <div className="grid grid-cols-1 md:grid-cols-5 gap-4 flex-grow">
                             <FormField control={form.control} name={`items.${index}.productId`} render={({ field }) => (
                                    <FormItem className="md:col-span-2"><FormLabel>Product</FormLabel>
                                        <Select onValueChange={(value) => { field.onChange(value); handleProductChange(value, index); }} value={field.value || 'custom'}>
                                            <FormControl><SelectTrigger><SelectValue/></SelectTrigger></FormControl>
                                            <SelectContent>
                                                <SelectItem value="custom">Custom Item</SelectItem>
                                                {products.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                                            </SelectContent>
                                        </Select>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />
                            <FormField control={form.control} name={`items.${index}.description`} render={({ field }) => (
                                    <FormItem className="md:col-span-2"><FormLabel>Description</FormLabel>
                                    <FormControl><Input {...field} placeholder="e.g., Monthly Subscription" /></FormControl><FormMessage /></FormItem>
                                )}
                            />
                            <FormField control={form.control} name={`items.${index}.quantity`} render={({ field }) => (
                                    <FormItem><FormLabel>Qty</FormLabel>
                                    <FormControl><Input type="number" {...field} onChange={e => field.onChange(parseFloat(e.target.value))} /></FormControl><FormMessage /></FormItem>
                                )}
                            />
                            <FormField control={form.control} name={`items.${index}.unitPrice`} render={({ field }) => (
                                    <FormItem><FormLabel>Unit Price</FormLabel>
                                    <FormControl><Input type="number" step="0.01" {...field} onChange={e => field.onChange(parseFloat(e.target.value))} /></FormControl><FormMessage /></FormItem>
                                )}
                            />
                        </div>
                        <Button type="button" variant="destructive" size="icon" className="mt-8" onClick={() => remove(index)}><Trash2 className="h-4 w-4" /></Button>
                    </div>
                ))}
            </div>
             <Button type="button" variant="outline" className="mt-4" onClick={() => append({ productId: 'custom', description: '', quantity: 1, unitPrice: 0 })}>
                <PlusCircle className="mr-2 h-4 w-4" /> Add Item
            </Button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-6 p-4 items-start">
            <div className="space-y-4">
                <FormField control={form.control} name="status" render={({ field }) => (
                    <FormItem><FormLabel>Status / Statut</FormLabel>
                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                        <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                        <SelectContent>
                            <SelectItem value="draft">Brouillon (Draft)</SelectItem>
                            <SelectItem value="sent">Non payée / En attente (Unpaid)</SelectItem>
                            <SelectItem value="paid">Payée / Facture Acquittée (Paid)</SelectItem>
                            <SelectItem value="overdue">Non payée - Échue (Overdue)</SelectItem>
                        </SelectContent>
                    </Select><FormMessage /></FormItem>
                )} />
                <FormField control={form.control} name="discount" render={({ field }) => (
                    <FormItem><FormLabel>Discount (TND)</FormLabel>
                    <FormControl><Input type="number" step="0.01" {...field} onChange={e => field.onChange(parseFloat(e.target.value))} /></FormControl><FormMessage /></FormItem>
                )} />
            </div>

            <div className="space-y-4">
                <FormField control={form.control} name="taxRate" render={({ field }) => (
                    <FormItem><FormLabel>Tax Rate (%)</FormLabel>
                    <FormControl><Input type="number" step="1" {...field} value={Math.round(field.value * 100)} onChange={e => field.onChange(parseFloat(e.target.value) / 100)} /></FormControl><FormMessage /></FormItem>
                )} />
                {watchedApplyRS && (
                    <FormField control={form.control} name="rsRate" render={({ field }) => (
                        <FormItem><FormLabel>RS Rate (%)</FormLabel>
                        <FormControl><Input type="number" step="1" {...field} onChange={e => field.onChange(parseFloat(e.target.value))} /></FormControl><FormMessage /></FormItem>
                    )} />
                )}
            </div>

            <div className="flex flex-col gap-4 col-span-2">
              <FormField control={form.control} name="taxExempt" render={({ field }) => (
                  <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm h-12">
                    <FormLabel className="text-xs">Tax Exempt</FormLabel><FormControl><Switch checked={field.value} onCheckedChange={field.onChange}/></FormControl>
                  </FormItem>
              )} />
              <FormField control={form.control} name="pricesIncludeTax" render={({ field }) => (
                  <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm h-12">
                    <FormLabel className="text-xs">Prices Include Tax</FormLabel><FormControl><Switch checked={field.value} onCheckedChange={field.onChange}/></FormControl>
                  </FormItem>
              )} />
               <FormField control={form.control} name="applyRS" render={({ field }) => (
                  <FormItem className="flex flex-row items-center justify-between rounded-lg border border-primary/20 bg-primary/5 p-3 shadow-sm h-12">
                    <FormLabel className="text-xs font-semibold text-primary">Apply Retenue à la Source</FormLabel><FormControl><Switch checked={field.value} onCheckedChange={field.onChange}/></FormControl>
                  </FormItem>
              )} />
               <FormField control={form.control} name="timbreFiscal" render={({ field }) => (
                    <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm h-12">
                        <FormLabel className="text-xs">Stamp (Timbre)</FormLabel>
                        <FormControl>
                            <Input type="number" step="0.1" className="w-20 h-8 text-right" {...field} onChange={e => field.onChange(parseFloat(e.target.value))} />
                        </FormControl>
                    </FormItem>
              )} />
            </div>
        </div>
        </ScrollArea>

        <div className="bg-muted/50 p-6 rounded-lg mt-auto">
            <div className="grid grid-cols-2 gap-4 text-sm">
                <div className="space-y-1 text-right">
                    <p>Montant brut HT:</p>
                    {discountVal > 0 && <p className="text-red-500">Remise:</p>}
                    {discountVal > 0 && <p className="font-semibold border-t border-dashed pt-1">Net commercial HT:</p>}
                    {!watchedTaxExempt && <p>TVA ({(taxRateVal * 100).toFixed(0)}%):</p>}
                    <p className="font-bold">Total TTC:</p>
                    {watchedApplyRS && <p className="text-red-500">Retenue à la Source ({watchedRSRate}% sur HT):</p>}
                    {watchedApplyRS && <p className="font-semibold border-t border-dashed pt-1">Total après retenue:</p>}
                    {stampVal > 0 && <p>Timbre Fiscal:</p>}
                    <p className="font-bold text-xl text-primary mt-2 border-t pt-2">Net à Payer:</p>
                </div>
                <div className="space-y-1 text-right font-medium">
                    <p>{(watchedPricesIncludeTax ? ((total + discountVal) / (1 + taxRateVal)) : rawSum).toFixed(3)} TND</p>
                    {discountVal > 0 && <p className="text-red-500">-{discountVal.toFixed(3)} TND</p>}
                    {discountVal > 0 && <p className="font-semibold border-t border-dashed pt-1">{(watchedPricesIncludeTax ? subtotal : (rawSum - discountVal)).toFixed(3)} TND</p>}
                    {!watchedTaxExempt && <p>{tax.toFixed(3)} TND</p>}
                    <p className="font-bold">{total.toFixed(3)} TND</p>
                    {watchedApplyRS && <p className="text-red-500">-{rsAmount.toFixed(3)} TND</p>}
                    {watchedApplyRS && <p className="font-semibold border-t border-dashed pt-1">{(total - rsAmount).toFixed(3)} TND</p>}
                    {stampVal > 0 && <p>+{stampVal.toFixed(3)} TND</p>}
                    <p className="font-bold text-xl text-primary mt-2 border-t pt-2">{netToPay.toFixed(3)} TND</p>
                </div>
            </div>
             <Button type="submit" className="w-full mt-6" disabled={isLoading}>
                {isLoading ? <Loader2 className="animate-spin" /> : (mode === 'edit' ? 'Save Changes' : mode === 'duplicate' ? 'Save Cloned Invoice' : 'Save Invoice')}
            </Button>
        </div>
      </form>
    </Form>
  );
}