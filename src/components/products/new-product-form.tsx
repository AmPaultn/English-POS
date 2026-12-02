'use client';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormDescription } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useFirestore, useUser } from '@/firebase';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { Loader2 } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import type { Product } from '@/lib/types';
import { useDeskAreas } from '@/lib/use-desk-areas';

const PASS_TYPES = ['Day Pass', 'Week Pass', 'Two Week Pass', 'Month Pass', 'Flex Pass', 'Add-on'];

const formSchema = z.object({
  name: z.string().min(2, { message: 'Name must be at least 2 characters.' }),
  description: z.string().optional(),
  customFeatures: z.string().optional(),
  price: z.coerce.number().min(0, { message: 'Price must be a positive number.' }),
  type: z.enum(['Day Pass', 'Week Pass', 'Two Week Pass', 'Month Pass', 'Flex Pass', 'Add-on', 'Extras', 'Other']),
  level: z.enum(['Simple', 'Pro']),
  includedBoothHoursPerDay: z.coerce.number().min(0).optional(),
  includedMeetingRoomHoursPerWeek: z.coerce.number().min(0).optional(),
  includedConferenceRoomHoursPerPass: z.coerce.number().min(0).optional(),
  passCount: z.coerce.number().min(0).optional(),
  validityDays: z.coerce.number().min(0).optional(),
  durationHours: z.coerce.number().min(0).optional(),
  defaultDeskAreaId: z.string().optional(),
  hasWorkstation: z.boolean().default(false),
  isPublic: z.boolean().default(true),
  trackStock: z.boolean().default(false),
  stockCount: z.coerce.number().min(0).optional(),
});

interface NewProductFormProps {
  onProductCreated: () => void;
  initialProduct?: Product | null;
}

export function NewProductForm({ onProductCreated, initialProduct }: NewProductFormProps) {
  const [isLoading, setIsLoading] = useState(false);
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();
  const { deskAreas } = useDeskAreas();

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: initialProduct ? `${initialProduct.name} (Copy)` : '',
      description: initialProduct?.description || '',
      customFeatures: initialProduct?.customFeatures?.join(', ') || '',
      price: initialProduct?.price ?? 0,
      type: (initialProduct?.type as any) || 'Other',
      level: (initialProduct?.level as any) || 'Simple',
      includedBoothHoursPerDay: initialProduct?.includedBoothHoursPerDay ?? 0,
      includedMeetingRoomHoursPerWeek: initialProduct?.includedMeetingRoomHoursPerWeek ?? 0,
      includedConferenceRoomHoursPerPass: initialProduct?.includedConferenceRoomHoursPerPass ?? 0,
      passCount: initialProduct?.passCount ?? 10,
      validityDays: initialProduct?.validityDays ?? 180,
      durationHours: initialProduct?.durationHours ?? 0,
      defaultDeskAreaId: initialProduct?.defaultDeskAreaId || 'none',
      hasWorkstation: initialProduct?.hasWorkstation ?? false,
      isPublic: initialProduct?.isPublic ?? true,
      trackStock: initialProduct?.trackStock ?? false,
      stockCount: initialProduct?.stockCount ?? 0,
    },
  });

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (!firestore || !user) return;
    setIsLoading(true);
    try {
      const dataToSave = {
          ...values,
          defaultDeskAreaId: values.defaultDeskAreaId && values.defaultDeskAreaId !== 'none' ? values.defaultDeskAreaId : '',
          // Convert comma-separated string into an array of strings
          customFeatures: values.customFeatures ? values.customFeatures.split(',').map((f: string) => f.trim()).filter(Boolean) : [],
          createdAt: serverTimestamp()
      };
      
      await addDoc(collection(firestore, 'saleableItems'), dataToSave);
      toast({ title: 'Product Created', description: `${values.name} has been added.` });
      onProductCreated();
      form.reset();
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Error', description: error.message });
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <FormField control={form.control} name="name" render={({ field }) => (<FormItem><FormLabel>Product Name</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
        
        {/* NEW DESCRIPTION AND FEATURES FIELDS */}
        <FormField control={form.control} name="description" render={({ field }) => (
            <FormItem><FormLabel>Public Description</FormLabel><FormControl><Input placeholder="E.g., Perfect for occasional use." {...field} /></FormControl></FormItem>
        )} />
        <FormField control={form.control} name="customFeatures" render={({ field }) => (
            <FormItem>
                <FormLabel>Custom Features</FormLabel>
                <FormControl><Textarea placeholder="Free parking, 24/7 access, Pet friendly..." {...field} /></FormControl>
                <FormDescription>Separate each feature with a comma.</FormDescription>
            </FormItem>

        )} />
        <FormField control={form.control} name="isPublic" render={({ field }) => (
    <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm">
        <div className="space-y-0.5">
            <FormLabel>Publicly Visible</FormLabel>
            <FormDescription>Show this pass on the public website and member portal.</FormDescription>
        </div>
        <FormControl><Switch checked={field.value} onCheckedChange={field.onChange}/></FormControl>
    </FormItem>
)} />

        <div className="grid grid-cols-2 gap-4">
            <FormField control={form.control} name="price" render={({ field }) => (<FormItem><FormLabel>Price (TND)</FormLabel><FormControl><Input type="number" step="0.1" {...field} /></FormControl><FormMessage /></FormItem>)} />
            <FormField control={form.control} name="level" render={({ field }) => (
                <FormItem><FormLabel>Level</FormLabel>
                <Select onValueChange={field.onChange} defaultValue={field.value}><FormControl><SelectTrigger><SelectValue/></SelectTrigger></FormControl><SelectContent><SelectItem value="Simple">Simple</SelectItem><SelectItem value="Pro">Pro</SelectItem></SelectContent></Select><FormMessage />
                </FormItem>
            )} />
        </div>
        <FormField control={form.control} name="type" render={({ field }) => (
            <FormItem><FormLabel>Type</FormLabel>
            <Select onValueChange={field.onChange} defaultValue={field.value}>
                <FormControl><SelectTrigger><SelectValue/></SelectTrigger></FormControl>
                <SelectContent>
                    <SelectItem value="Day Pass">Day Pass</SelectItem>
                    <SelectItem value="Week Pass">Week Pass</SelectItem>
                    <SelectItem value="Two Week Pass">Two Week Pass</SelectItem>
                    <SelectItem value="Month Pass">Month Pass</SelectItem>
                    <SelectItem value="Flex Pass">Flex Pass (10/20 Visits)</SelectItem>
                    <SelectItem value="Add-on">Add-on</SelectItem>
                    <SelectItem value="Extras">Extras</SelectItem>
                    <SelectItem value="Other">Other</SelectItem>
                </SelectContent>
            </Select><FormMessage />
            </FormItem>
        )} />
        {PASS_TYPES.includes(form.watch('type')) && (
          <div className="space-y-4 p-4 bg-slate-50 border rounded-md">
            <h4 className="text-sm font-semibold text-slate-700">Membership Quotas</h4>
            <div className="grid grid-cols-2 gap-4">
                <FormField control={form.control} name="includedBoothHoursPerDay" render={({ field }) => (<FormItem><FormLabel className="text-xs">Booth Hrs / Day</FormLabel><FormControl><Input type="number" step="0.5" {...field} /></FormControl></FormItem>)} />
                <FormField control={form.control} name="includedMeetingRoomHoursPerWeek" render={({ field }) => (<FormItem><FormLabel className="text-xs">Meeting Hrs / Week</FormLabel><FormControl><Input type="number" step="0.5" {...field} /></FormControl></FormItem>)} />
                <FormField control={form.control} name="includedConferenceRoomHoursPerPass" render={({ field }) => (<FormItem><FormLabel className="text-xs">Conf Hrs / Pass</FormLabel><FormControl><Input type="number" step="0.5" {...field} /></FormControl></FormItem>)} />
            </div>
            <FormField control={form.control} name="hasWorkstation" render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm bg-white">
                    <FormLabel className="text-xs font-semibold">Includes Dedicated Workstation</FormLabel>
                    <FormControl><Switch checked={field.value} onCheckedChange={field.onChange}/></FormControl>
                </FormItem>
            )} />
            <FormField
              control={form.control}
              name="defaultDeskAreaId"
              render={({ field }) => (
                <FormItem className="rounded-lg border p-3 shadow-sm bg-white">
                  <FormLabel className="text-xs font-bold text-slate-800">Auto-Assign to Space / Desk Area</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value || 'none'}>
                    <FormControl>
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue placeholder="Ask Staff on Checkout / Check-in" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="none">Ask Staff on Checkout / Check-in (Manual)</SelectItem>
                      {deskAreas.map((area) => (
                        <SelectItem key={area.id} value={area.id}>
                          {area.name} ({area.subtitle || `${area.capacity} desks`})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormDescription className="text-[10px]">
                    If selected, buying or checking in with this pass automatically assigns the customer to that area without prompting.
                  </FormDescription>
                </FormItem>
              )}
            />
            {form.watch('type') === 'Day Pass' && (
                <div className="pt-2 border-t mt-2">
                    <FormField
                      control={form.control}
                      name="durationHours"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="text-xs font-bold text-primary">Access Duration (Hours)</FormLabel>
                          <FormControl><Input type="number" step="0.5" min="0" placeholder="0 = Full Day" {...field} /></FormControl>
                          <FormDescription className="text-[10px]">
                            Set to 0 for a full-day pass (expires at midnight), or enter hours (e.g. 2, 3, 5) for an hourly pass.
                          </FormDescription>
                        </FormItem>
                      )}
                    />
                </div>
            )}
            {form.watch('type') === 'Flex Pass' && (
                <div className="grid grid-cols-2 gap-4 pt-2 border-t mt-2">
                    <FormField control={form.control} name="passCount" render={({ field }) => (<FormItem><FormLabel className="text-xs font-bold text-primary">Number of Passes</FormLabel><FormControl><Input type="number" {...field} /></FormControl><FormDescription className="text-[10px]">Total visits included</FormDescription></FormItem>)} />
                    <FormField control={form.control} name="validityDays" render={({ field }) => (<FormItem><FormLabel className="text-xs font-bold text-primary">Validity (Days)</FormLabel><FormControl><Input type="number" {...field} /></FormControl><FormDescription className="text-[10px]">Expires after X days</FormDescription></FormItem>)} />
                </div>
            )}
          </div>
        )}
        <div className="space-y-4 p-4 bg-slate-50 border rounded-md">
            <h4 className="text-sm font-semibold text-slate-700">Inventory Tracking</h4>
            <FormField control={form.control} name="trackStock" render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm bg-white">
                    <div className="space-y-0.5">
                        <FormLabel className="text-sm font-semibold">Track Stock</FormLabel>
                        <FormDescription className="text-xs">Monitor inventory levels for this item.</FormDescription>
                    </div>
                    <FormControl><Switch checked={field.value} onCheckedChange={field.onChange}/></FormControl>
                </FormItem>
            )} />
            {form.watch('trackStock') && (
                <FormField control={form.control} name="stockCount" render={({ field }) => (
                    <FormItem>
                        <FormLabel>Current Stock</FormLabel>
                        <FormControl><Input type="number" {...field} /></FormControl>
                        <FormDescription>The total amount currently in your inventory.</FormDescription>
                    </FormItem>
                )} />
            )}
        </div>
        <Button type="submit" className="w-full" disabled={isLoading}>{isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Create Product'}</Button>
      </form>
    </Form>
  );
}