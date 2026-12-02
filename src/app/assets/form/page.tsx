'use client';

import { Suspense, useEffect, useState, useMemo } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useFirestore, useUser } from '@/firebase';
import { collection, addDoc, updateDoc, doc, getDoc, serverTimestamp } from 'firebase/firestore';
import { format, parseISO } from 'date-fns';
import { Asset, AssetCategories, AssetConditions, DepreciationMethods } from '@/lib/types';
import PageHeader from '@/components/layout/page-header';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { ArrowLeft, Loader2, Save, XCircle, Sparkles, Trophy, Shield, Info, Heart, DollarSign } from 'lucide-react';
import Link from 'next/link';
import { cn } from '@/lib/utils';

// --- FORM SCHEMAS ---

const assetSchema = z.object({
  name: z.string().min(2, 'Name is required'),
  category: z.enum(AssetCategories).default('Furniture'),
  purchaseDate: z.string().optional().or(z.literal('')),
  purchaseCost: z.coerce.number().min(0, 'Cost cannot be negative').default(0).optional(),
  salvageValue: z.coerce.number().min(0, 'Salvage value cannot be negative').default(0).optional(),
  usefulLifeYears: z.coerce.number().min(1, 'Life must be at least 1 year').default(5).optional(),
  depreciationMethod: z.enum(DepreciationMethods).default('straight_line'),
  serialNumber: z.string().optional(),
  location: z.string().optional(),
  condition: z.enum(AssetConditions).default('Good'),
  notes: z.string().optional(),
  assetTag: z.string().optional(),
  quantity: z.coerce.number().min(1).default(1).optional(),
  supplier: z.string().optional(),
  purchaseInvoiceRef: z.string().optional(),
  warrantyExpiry: z.string().optional(),
  impairmentLoss: z.coerce.number().min(0).optional().default(0),
  insuranceValue: z.coerce.number().min(0).optional().default(0),
  lastVerifiedDate: z.string().optional(),
});

// --- HELPER COMPONENT CONFIGS ---

const CATEGORY_CARDS = [
  { value: 'Furniture', label: 'Furniture', emoji: '🛋️', color: 'border-amber-100 hover:border-amber-300 bg-amber-50/20 text-amber-700' },
  { value: 'Technology', label: 'Technology', emoji: '💻', color: 'border-blue-100 hover:border-blue-300 bg-blue-50/20 text-blue-700' },
  { value: 'Office Supplies', label: 'Office Supplies', emoji: '📦', color: 'border-pink-100 hover:border-pink-300 bg-pink-50/20 text-pink-700' },
  { value: 'Equipment', label: 'Equipment', emoji: '🛠️', color: 'border-indigo-100 hover:border-indigo-300 bg-indigo-50/20 text-indigo-700' },
  { value: 'Fixtures', label: 'Fixtures', emoji: '💡', color: 'border-yellow-100 hover:border-yellow-300 bg-yellow-50/20 text-yellow-700' },
  { value: 'Other', label: 'Other', emoji: '🔮', color: 'border-slate-100 hover:border-slate-300 bg-slate-50/20 text-slate-700' },
] as const;

const CONDITION_SELECTION = [
  { value: 'Excellent', label: 'Excellent', emoji: '🌟', color: 'bg-emerald-50 text-emerald-700 border-emerald-100 hover:bg-emerald-100/50 hover:border-emerald-300' },
  { value: 'Good', label: 'Good', emoji: '👍', color: 'bg-blue-50 text-blue-700 border-blue-100 hover:bg-blue-100/50 hover:border-blue-300' },
  { value: 'Fair', label: 'Fair', emoji: '😐', color: 'bg-amber-50 text-amber-700 border-amber-100 hover:bg-amber-100/50 hover:border-amber-300' },
  { value: 'Poor', label: 'Poor', emoji: '🤕', color: 'bg-rose-50 text-rose-700 border-rose-100 hover:bg-rose-100/50 hover:border-rose-300' },
] as const;

const calculateCompleteness = (values: any) => {
  let score = 0;
  if (values.name && values.name.trim().length >= 2) score += 20;
  if (values.category) score += 10;
  if (values.assetTag && values.assetTag.trim()) score += 10;
  if (values.serialNumber && values.serialNumber.trim()) score += 10;
  if (values.purchaseDate && values.purchaseDate.trim()) score += 5;
  if (Number(values.purchaseCost) > 0) score += 10;
  if (values.supplier && values.supplier.trim()) score += 5;
  if (Number(values.usefulLifeYears) > 0) score += 10;
  if (values.depreciationMethod) score += 5;
  if (values.location && values.location.trim()) score += 5;
  if (values.warrantyExpiry && values.warrantyExpiry.trim()) score += 5;
  if (values.notes && values.notes.trim()) score += 5;
  return score;
};

function AssetForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  const [isLoadingDoc, setIsLoadingDoc] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const id = searchParams.get('id');
  const duplicateId = searchParams.get('duplicateId');

  const form = useForm<z.infer<typeof assetSchema>>({
    resolver: zodResolver(assetSchema),
    defaultValues: {
      name: '',
      category: 'Furniture',
      purchaseDate: format(new Date(), 'yyyy-MM-dd'),
      purchaseCost: 0,
      salvageValue: 0,
      usefulLifeYears: 5,
      depreciationMethod: 'straight_line' as const,
      condition: 'Excellent',
      assetTag: '',
      quantity: 1,
      supplier: '',
      purchaseInvoiceRef: '',
      serialNumber: '',
      warrantyExpiry: '',
      impairmentLoss: 0,
      insuranceValue: 0,
      lastVerifiedDate: '',
      notes: '',
    },
  });

  // Watch form fields to trigger reactive avatar & progress meter
  const formValues = form.watch();
  const completeness = useMemo(() => calculateCompleteness(formValues), [formValues]);
  const milestone = useMemo(() => {
    if (completeness < 30) return { label: 'Bare Bones', emoji: '📁', description: 'Just the absolute essentials.', color: 'bg-slate-400 text-slate-800' };
    if (completeness < 60) return { label: 'Procured & Secured', emoji: '🛡️', description: 'Looking solid! Keep details coming.', color: 'bg-blue-500 text-white' };
    if (completeness < 85) return { label: 'Gold Standard', emoji: '🌟', description: 'Outstanding data depth!', color: 'bg-emerald-500 text-white' };
    return { label: 'Legendary Asset!', emoji: '🏆', description: 'Maximum traceability unlocked! 🚀', color: 'bg-indigo-600 text-white' };
  }, [completeness]);

  useEffect(() => {
    const fetchAsset = async (assetId: string, isDuplicate: boolean) => {
      if (!firestore) return;
      setIsLoadingDoc(true);
      try {
        const docRef = doc(firestore, 'assets', assetId);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          const data = docSnap.data() as Asset;
          form.reset({
            ...data,
            name: isDuplicate ? `${data.name} (Copy)` : data.name,
            quantity: 1,
          });
        } else {
          toast({ variant: 'destructive', title: 'Error', description: 'Asset not found' });
          router.push('/assets');
        }
      } catch (e: any) {
        toast({ variant: 'destructive', title: 'Error', description: e.message });
      } finally {
        setIsLoadingDoc(false);
      }
    };

    const targetId = id || duplicateId;
    if (targetId) {
      fetchAsset(targetId, !!duplicateId);
    }
  }, [id, duplicateId, firestore, form, router, toast]);

  async function logAssetHistory(assetId: string, action: string, changes?: Record<string, { from: any; to: any }>, note?: string) {
    if (!firestore || !user) return;
    try {
      await addDoc(collection(firestore, 'assets', assetId, 'history'), {
        assetId,
        action,
        timestamp: serverTimestamp(),
        userId: user.uid,
        userName: user.displayName || user.email || 'Unknown',
        changes: changes || null,
        note: note || null,
      });
    } catch (e) {
      console.error('Failed to log asset history:', e);
    }
  }

  async function onAssetSubmit(values: z.infer<typeof assetSchema>) {
    if (!firestore) return;
    setIsSaving(true);
    try {
      const todayStr = format(new Date(), 'yyyy-MM-dd');
      const normalizedData = {
        ...values,
        purchaseDate: values.purchaseDate || todayStr,
        purchaseCost: values.purchaseCost ?? 0,
        salvageValue: values.salvageValue ?? 0,
        usefulLifeYears: values.usefulLifeYears ?? 5,
        condition: values.condition || 'Good',
        category: values.category || 'Furniture',
        depreciationMethod: values.depreciationMethod || 'straight_line',
        quantity: values.quantity ?? 1,
      };

      if (id) {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { quantity, ...updateData } = normalizedData;
        
        const docRef = doc(firestore, 'assets', id);
        const docSnap = await getDoc(docRef);
        const originalAsset = docSnap.exists() ? docSnap.data() as Asset : null;

        const changes: Record<string, { from: any; to: any }> = {};
        if (originalAsset) {
          for (const [key, val] of Object.entries(updateData)) {
            const oldVal = (originalAsset as any)[key];
            if (oldVal !== val && !(oldVal === undefined && (val === '' || val === 0))) {
              changes[key] = { from: oldVal, to: val };
            }
          }
        }

        await updateDoc(docRef, updateData);
        await logAssetHistory(id, 'updated', Object.keys(changes).length > 0 ? changes : undefined);
        toast({ title: 'Success', description: 'Asset updated successfully' });
      } else {
        const { quantity, ...assetData } = normalizedData;
        
        if (quantity > 1) {
          const batch = [];
          for (let i = 1; i <= quantity; i++) {
            batch.push(addDoc(collection(firestore, 'assets'), {
              ...assetData,
              name: `${assetData.name} #${i}`,
              createdAt: serverTimestamp(),
            }));
          }
          const docs = await Promise.all(batch);
          for (const d of docs) {
            await logAssetHistory(d.id, 'created');
          }
          toast({ title: 'Success', description: `${quantity} assets added successfully` });
        } else {
          const newDoc = await addDoc(collection(firestore, 'assets'), {
            ...assetData,
            createdAt: serverTimestamp(),
          });
          await logAssetHistory(newDoc.id, 'created');
          toast({ title: 'Success', description: 'Asset added successfully' });
        }
      }
      router.push('/assets');
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e.message });
    } finally {
      setIsSaving(false);
    }
  }

  if (isLoadingDoc) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-slate-400 italic gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-indigo-500" />
        <span>Loading asset details...</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 max-w-6xl mx-auto pb-12 px-4">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Link href="/assets">
          <Button variant="outline" size="icon" className="h-9 w-9 rounded-full border-slate-200 hover:bg-slate-50 transition-colors">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <PageHeader 
          title={id ? `Edit Asset: ${form.watch('name') || 'Unnamed'}` : duplicateId ? `Duplicate Asset` : 'Register New Asset'} 
        />
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        
        {/* Left Column: Form Fields */}
        <div className="lg:col-span-8 space-y-6">
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onAssetSubmit)} className="space-y-6">
              
              {/* Card 1: Category Selection Grid */}
              <Card className="border-none shadow-md overflow-hidden relative bg-white">
                <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500" />
                <CardHeader className="pb-4">
                  <CardTitle className="text-base font-black text-slate-800 flex items-center gap-2">
                    <Sparkles className="h-5 w-5 text-amber-500 animate-pulse" /> Select Category
                  </CardTitle>
                  <CardDescription>What kind of business buddy is this? Tap one of the categories below.</CardDescription>
                </CardHeader>
                <CardContent>
                  <FormField control={form.control} name="category" render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                          {CATEGORY_CARDS.map(c => {
                            const isSelected = field.value === c.value;
                            return (
                              <button
                                key={c.value}
                                type="button"
                                onClick={() => field.onChange(c.value)}
                                className={cn(
                                  "flex flex-col items-center justify-center p-4 rounded-2xl border-2 transition-all duration-300 cursor-pointer text-center gap-2 select-none active:scale-95",
                                  c.color,
                                  isSelected 
                                    ? "border-indigo-500 bg-indigo-50/70 shadow-md ring-2 ring-indigo-500/20 scale-105 font-bold" 
                                    : "border-slate-100 hover:border-slate-200 hover:scale-102 hover:shadow-sm"
                                )}
                              >
                                <span className="text-4xl filter drop-shadow-sm select-none transition-transform duration-300 hover:scale-110">{c.emoji}</span>
                                <span className="text-xs font-bold text-slate-700">{c.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                </CardContent>
              </Card>

              {/* Card 2: Identity */}
              <Card className="border-none shadow-md bg-white">
                <CardHeader>
                  <CardTitle className="text-base font-black text-slate-800">Asset Identity</CardTitle>
                  <CardDescription>Give your asset a descriptive name and catalog tags.</CardDescription>
                </CardHeader>
                <CardContent className="grid gap-4 sm:grid-cols-2">
                  <FormField control={form.control} name="name" render={({ field }) => (
                    <FormItem className="sm:col-span-2">
                      <FormLabel className="text-xs uppercase font-extrabold text-slate-400 tracking-wider">Asset Name</FormLabel>
                      <FormControl>
                        <Input placeholder="e.g., UltraWide Curved Monitor" className="h-11 font-semibold text-slate-800 focus:ring-indigo-500" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  
                  <FormField control={form.control} name="assetTag" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs uppercase font-extrabold text-slate-400 tracking-wider">Asset Sticker ID / Tag</FormLabel>
                      <FormControl>
                        <Input placeholder="e.g., TAG-8092" className="h-11 font-mono focus:ring-indigo-500" {...field} />
                      </FormControl>
                      <p className="text-[10px] text-slate-400 font-semibold italic mt-1">Useful if you apply barcodes or stickers. 🏷️</p>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="serialNumber" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs uppercase font-extrabold text-slate-400 tracking-wider">Serial Number (S/N)</FormLabel>
                      <FormControl>
                        <Input placeholder="Manufacturer serial number" className="h-11 font-mono focus:ring-indigo-500" {...field} />
                      </FormControl>
                      <p className="text-[10px] text-slate-400 font-semibold italic mt-1">Found on the box or label. 🔍</p>
                      <FormMessage />
                    </FormItem>
                  )} />

                  {!id && (
                    <FormField control={form.control} name="quantity" render={({ field }) => (
                      <FormItem className="sm:col-span-2">
                        <FormLabel className="text-xs uppercase font-extrabold text-slate-400 tracking-wider">Quantity to Register</FormLabel>
                        <FormControl>
                          <Input type="number" min="1" className="h-11 font-semibold focus:ring-indigo-500" {...field} />
                        </FormControl>
                        <p className="text-[10px] text-slate-400 font-semibold italic mt-1">Registering in bulk? We will auto-number them (e.g. Chair #1, Chair #2). 📦</p>
                        <FormMessage />
                      </FormItem>
                    )} />
                  )}
                </CardContent>
              </Card>

              {/* Card 3: Physical Condition */}
              <Card className="border-none shadow-md overflow-hidden bg-white">
                <CardHeader>
                  <CardTitle className="text-base font-black text-slate-800">Physical Condition & Status</CardTitle>
                  <CardDescription>Tell us about the physical shape this asset is in right now.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <FormField control={form.control} name="condition" render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          {CONDITION_SELECTION.map(c => {
                            const isSelected = field.value === c.value;
                            return (
                              <button
                                key={c.value}
                                type="button"
                                onClick={() => field.onChange(c.value)}
                                className={cn(
                                  "flex flex-col items-center justify-center p-3 rounded-2xl border-2 transition-all duration-300 cursor-pointer text-center gap-1.5 active:scale-95 select-none",
                                  c.color,
                                  isSelected 
                                    ? "border-indigo-600 ring-2 ring-indigo-500/20 scale-105 font-bold shadow-md" 
                                    : "border-slate-100 bg-white hover:border-slate-200"
                                )}
                              >
                                <span className="text-3xl filter drop-shadow-sm select-none">{c.emoji}</span>
                                <span className="text-xs font-bold text-slate-800">{c.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                </CardContent>
              </Card>

              {/* Card 4: Procurement & Value */}
              <Card className="border-none shadow-md bg-white">
                <CardHeader>
                  <CardTitle className="text-base font-black text-slate-800">Procurement & Value</CardTitle>
                  <CardDescription>How much did it cost? Where did you purchase it? 💰</CardDescription>
                </CardHeader>
                <CardContent className="grid gap-4 sm:grid-cols-2">
                  <FormField control={form.control} name="supplier" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs uppercase font-extrabold text-slate-400 tracking-wider">Supplier / Vendor</FormLabel>
                      <FormControl>
                        <Input placeholder="Company Name" className="h-11 focus:ring-indigo-500 font-semibold" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="purchaseInvoiceRef" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs uppercase font-extrabold text-slate-400 tracking-wider">Invoice / PO Reference</FormLabel>
                      <FormControl>
                        <Input placeholder="e.g. INV-2026-004" className="h-11 font-mono focus:ring-indigo-500" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />

                  <div className="grid grid-cols-3 gap-3 sm:col-span-2">
                    <FormField control={form.control} name="purchaseDate" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs uppercase font-extrabold text-slate-400 tracking-wider">Acquisition Date</FormLabel>
                        <FormControl>
                          <Input type="date" className="h-11 focus:ring-indigo-500 font-semibold" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="purchaseCost" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs uppercase font-extrabold text-slate-400 tracking-wider">Cost (TND)</FormLabel>
                        <FormControl>
                          <Input type="number" step="0.01" className="h-11 focus:ring-indigo-500 font-semibold" {...field} />
                        </FormControl>
                        <p className="text-[9px] text-slate-400 font-bold italic mt-0.5">What did we pay? 💰</p>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="salvageValue" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs uppercase font-extrabold text-slate-400 tracking-wider">Salvage (TND)</FormLabel>
                        <FormControl>
                          <Input type="number" step="0.01" className="h-11 focus:ring-indigo-500 font-semibold" {...field} />
                        </FormControl>
                        <p className="text-[9px] text-slate-400 font-bold italic mt-0.5">Scrap price at retirement. 🏷️</p>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </div>
                </CardContent>
              </Card>

              {/* Card 5: Depreciation */}
              <Card className="border-none shadow-md bg-white">
                <CardHeader>
                  <CardTitle className="text-base font-black text-slate-800">Depreciation Settings</CardTitle>
                  <CardDescription>Determine asset lifespan, method, and impairments.</CardDescription>
                </CardHeader>
                <CardContent className="grid gap-4 sm:grid-cols-3">
                  <FormField control={form.control} name="usefulLifeYears" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs uppercase font-extrabold text-slate-400 tracking-wider">Useful Life (Years)</FormLabel>
                      <FormControl>
                        <Input type="number" min="1" className="h-11 focus:ring-indigo-500 font-semibold" {...field} />
                      </FormControl>
                      <p className="text-[9px] text-slate-400 font-bold italic mt-0.5">Lifespan of the asset. 🗓️</p>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="depreciationMethod" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs uppercase font-extrabold text-slate-400 tracking-wider">Method</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl>
                          <SelectTrigger className="h-11 font-semibold">
                            <SelectValue />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="straight_line">Straight Line</SelectItem>
                          <SelectItem value="declining_balance">Declining Balance</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="impairmentLoss" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs uppercase font-extrabold text-slate-400 tracking-wider">Impairment (TND)</FormLabel>
                      <FormControl>
                        <Input type="number" step="0.01" className="h-11 focus:ring-indigo-500 font-semibold" {...field} />
                      </FormControl>
                      <p className="text-[9px] text-slate-400 font-bold italic mt-0.5">Spill, drops, coffee stains? ☕</p>
                      <FormMessage />
                    </FormItem>
                  )} />
                </CardContent>
              </Card>

              {/* Card 6: Locations & Lifespans */}
              <Card className="border-none shadow-md bg-white">
                <CardHeader>
                  <CardTitle className="text-base font-black text-slate-800">Location, Warranty & Security</CardTitle>
                  <CardDescription>Where is the asset and when does support coverage expire?</CardDescription>
                </CardHeader>
                <CardContent className="grid gap-4 sm:grid-cols-2">
                  <FormField control={form.control} name="location" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs uppercase font-extrabold text-slate-400 tracking-wider">Location / Desk ID</FormLabel>
                      <FormControl>
                        <Input placeholder="Office Room A, Desk 4, etc." className="h-11 focus:ring-indigo-500 font-semibold" {...field} />
                      </FormControl>
                      <p className="text-[9px] text-slate-400 font-bold italic mt-0.5">Where does this live? 🏢</p>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="warrantyExpiry" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs uppercase font-extrabold text-slate-400 tracking-wider">Warranty Expiry Date</FormLabel>
                      <FormControl>
                        <Input type="date" className="h-11 focus:ring-indigo-500 font-semibold" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />

                  <div className="grid grid-cols-2 gap-3 sm:col-span-2">
                    <FormField control={form.control} name="insuranceValue" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs uppercase font-extrabold text-slate-400 tracking-wider">Insurance Value (TND)</FormLabel>
                        <FormControl>
                          <Input type="number" step="0.01" className="h-11 focus:ring-indigo-500 font-semibold" {...field} />
                        </FormControl>
                        <p className="text-[9px] text-slate-400 font-bold italic mt-0.5">If a spaceship crashes here... 🛸</p>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="lastVerifiedDate" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs uppercase font-extrabold text-slate-400 tracking-wider">Physical Verification Date</FormLabel>
                        <FormControl>
                          <Input type="date" className="h-11 focus:ring-indigo-500 font-semibold" {...field} />
                        </FormControl>
                        <p className="text-[9px] text-slate-400 font-bold italic mt-0.5">Last hand-audit date. 🔍</p>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </div>
                </CardContent>
              </Card>

              {/* Card 7: Notes */}
              <Card className="border-none shadow-md bg-white">
                <CardHeader>
                  <CardTitle className="text-base font-black text-slate-800">Additional Notes</CardTitle>
                  <CardDescription>Any special quirks or details to log?</CardDescription>
                </CardHeader>
                <CardContent>
                  <FormField control={form.control} name="notes" render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <Textarea placeholder="Lease contract codes, special warranty extensions..." className="min-h-[100px] focus:ring-indigo-500 font-medium" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                </CardContent>
              </Card>

              {/* Action Buttons */}
              <div className="flex justify-end gap-3 pt-2">
                <Link href="/assets">
                  <Button type="button" variant="outline" className="h-11 border-slate-200 hover:bg-slate-50 text-slate-600 px-6 font-semibold rounded-2xl active:scale-95 transition-transform duration-150">
                    <XCircle className="h-4 w-4 mr-2" /> Cancel
                  </Button>
                </Link>
                <Button type="submit" disabled={isSaving} className="h-11 bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-8 rounded-2xl active:scale-95 transition-transform duration-150 shadow-md shadow-indigo-600/10">
                  {isSaving ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" /> Saving...
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4 mr-2" /> Save Asset
                    </>
                  )}
                </Button>
              </div>

            </form>
          </Form>
        </div>

        {/* Right Column: Gamified Panel & Interactive Avatar */}
        <div className="lg:col-span-4 lg:sticky lg:top-6 space-y-6">
          
          {/* Completeness Card */}
          <Card className="border-none shadow-lg overflow-hidden bg-slate-900 text-white">
            <div className="p-5 flex flex-col gap-4">
              <div>
                <h3 className="text-xs uppercase font-extrabold tracking-widest text-indigo-400">Asset Data Health</h3>
                <h4 className="text-2xl font-black tracking-tight mt-1 flex items-center gap-1.5">
                  {milestone.emoji} {completeness}% Strength
                </h4>
              </div>

              {/* Animated Progress Meter */}
              <div className="w-full bg-slate-800 rounded-full h-3 overflow-hidden relative border border-slate-700/50">
                <div 
                  className="bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500 h-full rounded-full transition-all duration-700 ease-out"
                  style={{ width: `${completeness}%` }}
                />
              </div>

              {/* Dynamic badge & quote */}
              <div className="flex flex-col gap-1 p-3 bg-slate-800/40 rounded-2xl border border-slate-800/80">
                <span className={cn("text-xs font-black uppercase tracking-wider", milestone.color)}>
                  Rating: {milestone.label}
                </span>
                <p className="text-[11px] text-slate-400 leading-snug font-semibold mt-0.5">
                  {milestone.description}
                </p>
              </div>
            </div>
          </Card>

          {/* Interactive Live Preview Hologram Avatar */}
          <Card className="border-none shadow-lg overflow-hidden bg-white border border-slate-100 flex flex-col items-center p-6 text-center relative group min-h-[300px] justify-center">
            
            {/* Glossy gradient shine overlay */}
            <div className="absolute inset-0 bg-gradient-to-br from-indigo-50/10 via-purple-50/5 to-pink-50/10 pointer-events-none opacity-50 group-hover:opacity-80 transition-opacity duration-300" />
            
            {/* Category Avatar Glow Ring */}
            <div className={cn(
              "w-28 h-28 rounded-full border-4 flex items-center justify-center relative select-none animate-bounce duration-2000 shadow-xl transition-all duration-300",
              formValues.purchaseCost && Number(formValues.purchaseCost) >= 5000 
                ? "border-amber-400 bg-amber-50/80 shadow-amber-400/20 ring-4 ring-amber-400/20" 
                : "border-indigo-100 bg-indigo-50/30 shadow-indigo-100/10"
            )}>
              {/* Spinning particle effects around the avatar container if Legendary */}
              {completeness === 100 && (
                <span className="absolute inset-0 rounded-full border border-dashed border-indigo-400 animate-spin duration-6000" />
              )}
              
              {/* Animated Floating emoji */}
              <span className="text-6xl filter drop-shadow-md">
                {CATEGORY_CARDS.find(c => c.value === formValues.category)?.emoji || '🔮'}
              </span>
            </div>

            {/* Asset Profile Name */}
            <h3 className="text-lg font-black tracking-tight text-slate-800 mt-6 max-w-full truncate px-4 flex items-center gap-1.5 justify-center">
              {formValues.name && formValues.name.trim() ? formValues.name.trim() : 'Unnamed Asset 🛸'}
              {completeness === 100 && <Sparkles className="h-4 w-4 text-amber-500 shrink-0" />}
            </h3>

            {/* Sub details */}
            <div className="flex flex-col gap-1.5 items-center mt-2.5">
              <span className="text-[10px] text-slate-400 font-extrabold uppercase tracking-widest">
                Category: {formValues.category || 'Furniture'}
              </span>

              {/* Status Badge */}
              <span className={cn(
                "px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border",
                formValues.condition === 'Excellent' ? 'bg-emerald-50 text-emerald-700 border-emerald-100' :
                formValues.condition === 'Good' ? 'bg-blue-50 text-blue-700 border-blue-100' :
                formValues.condition === 'Fair' ? 'bg-amber-50 text-amber-700 border-amber-100' :
                'bg-rose-50 text-rose-700 border-rose-100 animate-pulse'
              )}>
                {formValues.condition || 'Good'} Condition
              </span>

              {/* Gold status marker */}
              {formValues.purchaseCost && Number(formValues.purchaseCost) >= 5000 && (
                <span className="text-[9px] font-black uppercase tracking-widest text-amber-500 flex items-center gap-1 mt-1 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                  👑 Premium Value Asset
                </span>
              )}
            </div>

            {/* Interactive speech bubble quote */}
            <div className="mt-6 p-3 bg-slate-50 border border-slate-100 rounded-2xl max-w-[90%] text-xs font-semibold text-slate-600 relative italic">
              {formValues.notes && formValues.notes.trim() 
                ? `"${formValues.notes.trim().substring(0, 80)}${formValues.notes.trim().length > 80 ? '...' : ''}"`
                : `"Help me reach 100% Strength! Fill in my details to make me Legendary! 🏆"`
              }
              <div className="absolute top-[-6px] left-[50%] translate-x-[-50%] border-x-4 border-x-transparent border-b-6 border-b-slate-50" />
            </div>

          </Card>
          
        </div>
        
      </div>
    </div>
  );
}

export default function AssetFormPage() {
  return (
    <Suspense fallback={
      <div className="flex flex-col items-center justify-center py-20 text-slate-400 italic gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-indigo-500" />
        <span>Loading Form...</span>
      </div>
    }>
      <AssetForm />
    </Suspense>
  );
}
