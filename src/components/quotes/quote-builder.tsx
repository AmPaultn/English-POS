'use client';
import { useState, useEffect } from 'react';
import { useForm, useFieldArray } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useFirestore, useUser } from '@/firebase';
import { writeBatch, doc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { CalendarIcon, Loader2, PlusCircle, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { format, addDays } from 'date-fns';
import type { Member, Quote, Product } from '@/lib/types';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Switch } from '@/components/ui/switch';
import { APP_CONFIG } from '@/lib/app-config';
import { getNextQuoteNumber } from '@/lib/quote-helpers';

const DEFAULT_TAX_RATE = APP_CONFIG.tax.defaultRate ?? 0.19;
const DEFAULT_RS_RATE = (APP_CONFIG.tax.withholdingTaxRate ?? 0.015) * 100; // 1.5% default

const quoteSchema = z.object({
  customerId: z.string().min(1, 'Customer is required'),
  status: z.enum(['draft', 'sent', 'accepted', 'rejected']),
  createdAt: z.date().optional(),
  validUntil: z.date(),
  validityDays: z.coerce.number().min(1).default(30),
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
  notes: z.string().optional(),
});

type QuoteFormData = z.infer<typeof quoteSchema>;

interface QuoteBuilderProps {
  members: Member[];
  products: Product[];
  onQuoteCreated: () => void;
  quoteToEdit?: Quote | null;
  mode?: 'edit' | 'create' | 'duplicate';
}

export function QuoteBuilder({ members, products, onQuoteCreated, quoteToEdit, mode = 'create' }: QuoteBuilderProps) {
  const [isLoading, setIsLoading] = useState(false);
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  const getDefaultValues = (): QuoteFormData => {
    if (quoteToEdit) {
      const created = quoteToEdit.createdAt
        ? (typeof quoteToEdit.createdAt?.toDate === 'function' ? quoteToEdit.createdAt.toDate() : new Date(quoteToEdit.createdAt))
        : new Date();
      const valid = quoteToEdit.validUntil
        ? (typeof quoteToEdit.validUntil?.toDate === 'function' ? quoteToEdit.validUntil.toDate() : new Date(quoteToEdit.validUntil))
        : addDays(new Date(), quoteToEdit.validityDays || 30);

      return {
        customerId: quoteToEdit.customerId,
        status: mode === 'duplicate' ? 'draft' : (quoteToEdit.status === 'converted' ? 'accepted' : quoteToEdit.status as any),
        createdAt: mode === 'duplicate' ? new Date() : created,
        validUntil: mode === 'duplicate' ? addDays(new Date(), 30) : valid,
        validityDays: quoteToEdit.validityDays ?? 30,
        items: quoteToEdit.items.map(item => ({ ...item, productId: item.productId || 'custom' })),
        taxRate: quoteToEdit.taxRate ?? DEFAULT_TAX_RATE,
        discount: quoteToEdit.discount ?? 0,
        taxExempt: quoteToEdit.taxExempt ?? false,
        pricesIncludeTax: quoteToEdit.pricesIncludeTax ?? false,
        applyRS: quoteToEdit.applyRS ?? false,
        rsRate: quoteToEdit.rsRate ?? DEFAULT_RS_RATE,
        timbreFiscal: quoteToEdit.timbreFiscal ?? (APP_CONFIG.tax.fiscalStamp ?? 1.000),
        notes: quoteToEdit.notes || 'Devis valable 30 jours à compter de la date d\'émission. Bon pour accord nécessaire pour validation.',
      };
    }

    return {
      customerId: '',
      status: 'draft',
      createdAt: new Date(),
      validUntil: addDays(new Date(), 30),
      validityDays: 30,
      items: [{ productId: 'custom', description: '', quantity: 1, unitPrice: 0 }],
      taxRate: DEFAULT_TAX_RATE,
      discount: 0,
      taxExempt: false,
      pricesIncludeTax: false,
      applyRS: false,
      rsRate: DEFAULT_RS_RATE,
      timbreFiscal: APP_CONFIG.tax.fiscalStamp ?? 1.000,
      notes: 'Devis valable 30 jours à compter de la date d\'émission. Bon pour accord nécessaire pour validation.',
    };
  };

  const form = useForm<QuoteFormData>({
    resolver: zodResolver(quoteSchema),
    defaultValues: getDefaultValues(),
  });

  useEffect(() => {
    form.reset(getDefaultValues());
  }, [quoteToEdit, mode]);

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
  let total = 0;
  let preTaxBase = 0;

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

  let rsAmount = 0;
  const stampVal = parseFloat(String(watchedTimbreFiscal || 0));
  const totalWithStamp = total + stampVal;
  let netToPay = totalWithStamp;

  if (watchedApplyRS) {
    rsAmount = Math.round(preTaxBase * ((watchedRSRate || 0) / 100) * 1000) / 1000;
    netToPay = totalWithStamp - rsAmount;
  }

  const handleProductChange = (productId: string, index: number) => {
    const product = products.find(p => p.id === productId);
    if (product) {
      form.setValue(`items.${index}.description`, product.name);
      form.setValue(`items.${index}.unitPrice`, product.price);
    } else if (productId === 'custom') {
      form.setValue(`items.${index}.unitPrice`, 0);
    }
  };

  async function onSubmit(values: QuoteFormData) {
    if (!firestore || !user) return;
    setIsLoading(true);

    try {
      const batch = writeBatch(firestore);
      const commonData = {
        customerId: values.customerId,
        status: values.status,
        createdAt: values.createdAt ? values.createdAt.toISOString() : new Date().toISOString(),
        validUntil: values.validUntil.toISOString(),
        validityDays: values.validityDays,
        items: values.items.map(item => ({
          description: item.description,
          quantity: Number(item.quantity),
          unitPrice: Number(item.unitPrice),
          ...(item.productId ? { productId: item.productId } : {}),
        })),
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
        notes: values.notes || '',
        ...(mode === 'edit' && quoteToEdit?.convertedInvoiceId ? {
          convertedInvoiceId: quoteToEdit.convertedInvoiceId,
          convertedAt: quoteToEdit.convertedAt,
        } : {}),
      };

      let finalQuoteId = '';
      if (mode === 'edit' && quoteToEdit?.id) {
        finalQuoteId = quoteToEdit.id;
        batch.update(doc(firestore, 'quotes', quoteToEdit.id), commonData);
      } else {
        // Sequential quote number DEV-YYYY-XXXX (does not burn sequential invoice numbers!)
        finalQuoteId = await getNextQuoteNumber();
        batch.set(doc(firestore, 'quotes', finalQuoteId), { id: finalQuoteId, ...commonData });
      }

      await batch.commit();
      toast({
        title: 'Success',
        description: `Quote ${mode === 'edit' ? 'updated' : mode === 'duplicate' ? 'cloned' : 'created'} successfully (N° ${finalQuoteId}).`,
      });

      onQuoteCreated();
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e.message || 'Failed to save quote.' });
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
        <ScrollArea className="h-[60vh] p-1">
          {/* Top 3-Column Header Grid (Identical to Facture Form) */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 p-4">
            <FormField
              control={form.control}
              name="customerId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Customer / Destinataire</FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value} value={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select a customer" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {!members.some(m => m.id === 'walk-in') && (
                        <SelectItem value="walk-in">Clients Divers (Ventes au Comptant)</SelectItem>
                      )}
                      {members.map(member => (
                        <SelectItem key={member.id} value={member.id}>
                          {member.name} {member.matriculeFiscale ? `(MF: ${member.matriculeFiscale})` : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="createdAt"
              render={({ field }) => (
                <FormItem className="flex flex-col">
                  <FormLabel>Quote Date / Date d'émission</FormLabel>
                  <Popover>
                    <PopoverTrigger asChild>
                      <FormControl>
                        <Button
                          variant="outline"
                          className={cn("pl-3 text-left font-normal", !field.value && "text-muted-foreground")}
                        >
                          {field.value ? format(field.value, "PPP") : <span>Pick a date</span>}
                          <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                        </Button>
                      </FormControl>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="single"
                        selected={field.value}
                        onSelect={(d) => {
                          if (d) {
                            field.onChange(d);
                            form.setValue('validUntil', addDays(d, form.getValues('validityDays') || 30));
                          }
                        }}
                        initialFocus
                      />
                    </PopoverContent>
                  </Popover>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="validUntil"
              render={({ field }) => (
                <FormItem className="flex flex-col">
                  <FormLabel>Valid Until / Valable jusqu'au</FormLabel>
                  <Popover>
                    <PopoverTrigger asChild>
                      <FormControl>
                        <Button
                          variant="outline"
                          className={cn("pl-3 text-left font-normal", !field.value && "text-muted-foreground")}
                        >
                          {field.value ? format(field.value, "PPP") : <span>Pick a date</span>}
                          <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                        </Button>
                      </FormControl>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="single"
                        selected={field.value}
                        onSelect={field.onChange}
                        initialFocus
                      />
                    </PopoverContent>
                  </Popover>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          {/* Items Section (Identical to Facture Form) */}
          <div className="p-4">
            <h3 className="text-lg font-medium mb-2">Items</h3>
            <div className="space-y-4">
              {fields.map((field, index) => (
                <div key={field.id} className="flex gap-4 items-start p-3 border rounded-lg relative bg-card">
                  <div className="grid grid-cols-1 md:grid-cols-5 gap-4 flex-grow">
                    <FormField
                      control={form.control}
                      name={`items.${index}.productId`}
                      render={({ field }) => (
                        <FormItem className="md:col-span-2">
                          <FormLabel>Product</FormLabel>
                          <Select
                            onValueChange={(value) => {
                              field.onChange(value);
                              handleProductChange(value, index);
                            }}
                            value={field.value || 'custom'}
                          >
                            <FormControl>
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              <SelectItem value="custom">Custom Item</SelectItem>
                              {[...products]
                                .filter(p => p.isActive !== false)
                                .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
                                .map(p => (
                                  <SelectItem key={p.id} value={p.id}>
                                    {p.name} ({Number(p.price || 0).toFixed(2)} {APP_CONFIG.currency.code})
                                  </SelectItem>
                                ))}
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name={`items.${index}.description`}
                      render={({ field }) => (
                        <FormItem className="md:col-span-2">
                          <FormLabel>Description</FormLabel>
                          <FormControl>
                            <Input {...field} placeholder="e.g., B2 Group Tuition, 1-on-1 Coaching Plan" />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name={`items.${index}.quantity`}
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Qty</FormLabel>
                          <FormControl>
                            <Input
                              type="number"
                              min="1"
                              {...field}
                              onChange={e => field.onChange(parseFloat(e.target.value))}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name={`items.${index}.unitPrice`}
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Unit Price (HT)</FormLabel>
                          <FormControl>
                            <Input
                              type="number"
                              step="0.01"
                              min="0"
                              {...field}
                              onChange={e => field.onChange(parseFloat(e.target.value))}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  <Button
                    type="button"
                    variant="destructive"
                    size="icon"
                    className="mt-8"
                    onClick={() => remove(index)}
                    disabled={fields.length <= 1}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>

            <Button
              type="button"
              variant="outline"
              className="mt-4"
              onClick={() => append({ productId: 'custom', description: '', quantity: 1, unitPrice: 0 })}
            >
              <PlusCircle className="mr-2 h-4 w-4" /> Add Item
            </Button>
          </div>

          {/* Financial & Status Options Grid (Identical to Facture Form) */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6 p-4 items-start">
            <div className="space-y-4">
              <FormField
                control={form.control}
                name="status"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Status / Statut</FormLabel>
                    <Select onValueChange={field.onChange} defaultValue={field.value} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="draft">Brouillon (Draft)</SelectItem>
                        <SelectItem value="sent">Envoyé / En attente (Sent / Pending)</SelectItem>
                        <SelectItem value="accepted">Accepté / Bon pour accord (Accepted)</SelectItem>
                        <SelectItem value="rejected">Refusé (Rejected)</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="discount"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Discount (TND)</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        {...field}
                        onChange={e => field.onChange(parseFloat(e.target.value))}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="space-y-4">
              <FormField
                control={form.control}
                name="taxRate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Tax Rate (%)</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        step="1"
                        {...field}
                        value={Math.round(field.value * 100)}
                        onChange={e => field.onChange(parseFloat(e.target.value) / 100)}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {watchedApplyRS && (
                <FormField
                  control={form.control}
                  name="rsRate"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>RS Rate (%)</FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          step="0.1"
                          min="0"
                          {...field}
                          onChange={e => field.onChange(parseFloat(e.target.value))}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}
            </div>

            <div className="flex flex-col gap-4 col-span-2">
              <FormField
                control={form.control}
                name="taxExempt"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm h-12">
                    <FormLabel className="text-xs">Tax Exempt (Exonéré de TVA)</FormLabel>
                    <FormControl>
                      <Switch checked={field.value} onCheckedChange={field.onChange} />
                    </FormControl>
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="pricesIncludeTax"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm h-12">
                    <FormLabel className="text-xs">Prices Include Tax (Prix TTC)</FormLabel>
                    <FormControl>
                      <Switch checked={field.value} onCheckedChange={field.onChange} />
                    </FormControl>
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="applyRS"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-center justify-between rounded-lg border border-primary/20 bg-primary/5 p-3 shadow-sm h-12">
                    <FormLabel className="text-xs font-semibold text-primary">Apply Retenue à la Source (1.5%)</FormLabel>
                    <FormControl>
                      <Switch checked={field.value} onCheckedChange={field.onChange} />
                    </FormControl>
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="timbreFiscal"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm h-12">
                    <FormLabel className="text-xs">Stamp (Timbre fiscal)</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        step="0.1"
                        className="w-20 h-8 text-right"
                        {...field}
                        onChange={e => field.onChange(parseFloat(e.target.value))}
                      />
                    </FormControl>
                  </FormItem>
                )}
              />
            </div>
          </div>

          {/* Notes & Special Terms (Optional for Quotes) */}
          <div className="p-4 pt-0">
            <FormField
              control={form.control}
              name="notes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs">Conditions particulières & Mention de validité</FormLabel>
                  <FormControl>
                    <Textarea
                      {...field}
                      rows={2}
                      placeholder="Ex: Devis valable 30 jours. Bon pour accord nécessaire pour validation..."
                      className="text-xs"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
        </ScrollArea>

        {/* Totals Summary & Submit Section (Identical to Facture Form) */}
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
            {isLoading ? <Loader2 className="animate-spin" /> : (mode === 'edit' ? 'Save Changes' : mode === 'duplicate' ? 'Save Cloned Quote' : 'Save Quote / Enregistrer le Devis')}
          </Button>
        </div>
      </form>
    </Form>
  );
}
