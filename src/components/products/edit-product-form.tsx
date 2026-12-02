'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useFirestore } from '@/firebase';
import { doc, updateDoc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { useBusinessSettings } from '@/lib/use-business-settings';
import type { Product } from '@/lib/types';
import { Loader2 } from 'lucide-react';

const CATALOG_CATEGORIES = [
  'Group Course',
  '1-on-1 Coaching',
  'Textbook / Materials',
  'Exam Fee',
  'Registration Fee',
  'Other',
] as const;

const formSchema = z.object({
  name: z.string().min(2, { message: 'Name must be at least 2 characters.' }),
  description: z.string().optional(),
  price: z.coerce.number().min(0, { message: 'Price must be non-negative.' }),
  category: z.enum(CATALOG_CATEGORIES),
  level: z.string().optional(),
  defaultSessions: z.coerce.number().min(0).optional(),
  sessionDurationMinutes: z.coerce.number().min(0).optional(),
  isPublic: z.boolean().default(true),
  trackStock: z.boolean().default(false),
  stockCount: z.coerce.number().min(0).optional(),
});

export function EditProductForm({
  product,
  onProductUpdated,
}: {
  product: Product;
  onProductUpdated: () => void;
}) {
  const [isLoading, setIsLoading] = useState(false);
  const firestore = useFirestore();
  const { toast } = useToast();
  const { config: businessConfig } = useBusinessSettings();

  const initialCat = CATALOG_CATEGORIES.includes((product.category || product.type) as any)
    ? ((product.category || product.type) as (typeof CATALOG_CATEGORIES)[number])
    : 'Other';

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: product.name || '',
      description: product.description || '',
      price: product.price || 0,
      category: initialCat,
      level: product.level || 'none',
      defaultSessions: product.defaultSessions || 0,
      sessionDurationMinutes:
        product.sessionDurationMinutes || businessConfig.academic.defaultSessionMinutes || 90,
      isPublic: product.isPublic ?? true,
      trackStock: product.trackStock || false,
      stockCount: product.stockCount || 0,
    },
  });

  const watchedCategory = form.watch('category');
  const watchedTrackStock = form.watch('trackStock');
  const isEducational =
    watchedCategory === 'Group Course' || watchedCategory === '1-on-1 Coaching';

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (!firestore || !product.id) return;
    setIsLoading(true);
    try {
      await updateDoc(doc(firestore, 'saleableItems', product.id), {
        name: values.name.trim(),
        description: values.description?.trim() || '',
        price: values.price,
        category: values.category,
        type: values.category,
        level: isEducational && values.level !== 'none' ? values.level || '' : '',
        defaultSessions: isEducational ? values.defaultSessions || 0 : 0,
        sessionDurationMinutes: isEducational ? values.sessionDurationMinutes || 0 : 0,
        isPublic: values.isPublic,
        trackStock: values.trackStock,
        stockCount: values.trackStock ? values.stockCount || 0 : 0,
      });
      toast({ title: 'Catalog Item Updated', description: `${values.name} has been updated.` });
      onProductUpdated();
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Error', description: error.message });
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Item / Package Name *</FormLabel>
              <FormControl>
                <Input {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormField
            control={form.control}
            name="category"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Category</FormLabel>
                <Select onValueChange={field.onChange} value={field.value}>
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {CATALOG_CATEGORIES.map((cat) => (
                      <SelectItem key={cat} value={cat}>
                        {cat}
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
            name="price"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Price ({businessConfig.currency.symbol})</FormLabel>
                <FormControl>
                  <Input type="number" step="0.01" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        {isEducational && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-lg border bg-slate-50">
            <FormField
              control={form.control}
              name="level"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs">Target Level</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value || 'none'}>
                    <FormControl>
                      <SelectTrigger className="bg-white h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="none">Any Level</SelectItem>
                      {businessConfig.academic.levels.map((lvl) => (
                        <SelectItem key={lvl} value={lvl}>
                          {lvl}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="defaultSessions"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs">Sessions</FormLabel>
                  <FormControl>
                    <Input type="number" min={0} className="bg-white h-9" {...field} />
                  </FormControl>
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="sessionDurationMinutes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs">Min / Session</FormLabel>
                  <FormControl>
                    <Input type="number" min={0} step={15} className="bg-white h-9" {...field} />
                  </FormControl>
                </FormItem>
              )}
            />
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormField
            control={form.control}
            name="isPublic"
            render={({ field }) => (
              <FormItem className="flex items-center justify-between rounded-lg border p-3">
                <div>
                  <FormLabel className="text-sm">Show on Landing Page</FormLabel>
                  <FormDescription className="text-xs">Public tuition catalog</FormDescription>
                </div>
                <FormControl>
                  <Switch checked={field.value} onCheckedChange={field.onChange} />
                </FormControl>
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="trackStock"
            render={({ field }) => (
              <FormItem className="flex items-center justify-between rounded-lg border p-3">
                <div>
                  <FormLabel className="text-sm">Track Inventory</FormLabel>
                  <FormDescription className="text-xs">Textbooks &amp; kits</FormDescription>
                </div>
                <FormControl>
                  <Switch checked={field.value} onCheckedChange={field.onChange} />
                </FormControl>
              </FormItem>
            )}
          />
        </div>

        {watchedTrackStock && (
          <FormField
            control={form.control}
            name="stockCount"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Stock Quantity on Hand</FormLabel>
                <FormControl>
                  <Input type="number" min={0} {...field} />
                </FormControl>
              </FormItem>
            )}
          />
        )}

        <FormField
          control={form.control}
          name="description"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Description</FormLabel>
              <FormControl>
                <Textarea rows={2} {...field} />
              </FormControl>
            </FormItem>
          )}
        />

        <Button type="submit" disabled={isLoading} className="w-full">
          {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Save Changes
        </Button>
      </form>
    </Form>
  );
}
