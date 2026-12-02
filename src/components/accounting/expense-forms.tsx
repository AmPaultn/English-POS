"use client";

import React, { useState, useRef } from 'react';
import { useFirestore, useUser, useCollection, useMemoFirebase } from '@/firebase';
import { collection, doc, writeBatch, serverTimestamp, updateDoc, getDoc, query, orderBy, where } from 'firebase/firestore';
import { getStorage, ref, uploadBytesResumable, getDownloadURL, deleteObject } from 'firebase/storage';
import { format, parseISO } from 'date-fns';
import { Expense, Asset, TransactionCategories, Owner, Staff } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { useToast } from '@/hooks/use-toast';
import { Checkbox } from '@/components/ui/checkbox';
import { PlusCircle, Loader2, UploadCloud, Check, X, FileImage, Trash2, Search, Plus, User, Building, Users } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormDescription } from '@/components/ui/form';
import { cn } from '@/lib/utils';
import { VendorCombobox } from './vendor-combobox';

interface NewAssetInput {
  name: string;
  category: 'Furniture' | 'Technology' | 'Office Supplies' | 'Equipment' | 'Fixtures' | 'Other';
  purchaseCost: number;
  usefulLifeYears: number;
  salvageValue: number;
  depreciationMethod: 'straight_line' | 'declining_balance';
  condition: 'Excellent' | 'Good' | 'Fair' | 'Poor';
  assetTag: string;
}

const expenseSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  amount: z.coerce.number().min(0.01, 'Amount must be greater than 0'),
  tvaAmount: z.coerce.number().min(0, 'TVA must be positive').default(0),
  vendor: z.string().min(1, 'Vendor is required'),
  vendorId: z.string().optional().default(''),
  category: z.string(),
  description: z.string().min(3, 'Description is required'),
  paymentMethod: z.enum(['Cash', 'Bank Transfer', 'Credit Card', 'Check', 'Other']),
  paymentAccount: z.enum(['Cash Box', 'Bank Account', 'Owner']),
  paidByType: z.enum(['company', 'owner', 'staff']).default('company'),
  payerId: z.string().optional().default(''),
  payerName: z.string().optional().default(''),
  reimbursementStatus: z.enum(['not_applicable', 'pending', 'reimbursed', 'equity']).default('not_applicable'),
  isRecurring: z.boolean().default(false),
});

interface ExpenseModalProps {
  assets: Asset[] | undefined;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  expense?: Expense | null; // If provided, we are in Edit or Clone mode
  mode?: 'create' | 'edit' | 'clone';
}

export function ExpenseModal({ assets, isOpen, onOpenChange, expense, mode = expense ? 'edit' : 'create' }: ExpenseModalProps) {
  const isEdit = mode === 'edit' && !!expense?.id;
  const isClone = mode === 'clone';
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  // Owners & Staff collections
  const ownersQuery = useMemoFirebase(() => {
    if (!firestore) return null;
    return query(collection(firestore, 'owners'), orderBy('name', 'asc'));
  }, [firestore]);
  const { data: owners } = useCollection<Owner>(ownersQuery);

  const staffQuery = useMemoFirebase(() => {
    if (!firestore) return null;
    return query(collection(firestore, 'staff'), orderBy('name', 'asc'));
  }, [firestore]);
  const { data: staffList } = useCollection<Staff>(staffQuery);

  // Receipt upload state
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Multi-asset selection state
  const [selectedAssetIds, setSelectedAssetIds] = useState<string[]>([]);
  const [assetSearch, setAssetSearch] = useState('');
  const [newAssets, setNewAssets] = useState<NewAssetInput[]>([]);

  const form = useForm<z.infer<typeof expenseSchema>>({
    resolver: zodResolver(expenseSchema),
    defaultValues: {
      date: format(new Date(), 'yyyy-MM-dd'),
      amount: 0,
      tvaAmount: 0,
      vendor: '',
      vendorId: '',
      category: 'Other Expense',
      description: '',
      paymentMethod: 'Cash',
      paymentAccount: 'Cash Box',
      paidByType: 'company',
      payerId: '',
      payerName: '',
      reimbursementStatus: 'not_applicable',
      isRecurring: false,
    },
  });

  // Sync form with expense when editing starts, and reset state on close
  React.useEffect(() => {
    if (!isOpen) {
      setReceiptFile(null);
      setUploadProgress(0);
      setAssetSearch('');
      setNewAssets([]);
      return;
    }

    // Always reset receipt upload state when opening modal
    setReceiptFile(null);
    setUploadProgress(0);
    setAssetSearch('');
    setNewAssets([]);

    if (expense) {
      const isClone = mode === 'clone';
      form.reset({
        date: isClone ? format(new Date(), 'yyyy-MM-dd') : expense.date,
        amount: expense.amount,
        tvaAmount: expense.tvaAmount || 0,
        vendor: expense.vendor,
        vendorId: expense.vendorId || '',
        category: expense.category,
        description: expense.description,
        paymentMethod: expense.paymentMethod as any,
        paymentAccount: expense.paymentAccount as any,
        paidByType: expense.paidByType || (expense.paymentAccount === 'Owner' ? 'owner' : 'company'),
        payerId: expense.payerId || '',
        payerName: expense.payerName || '',
        reimbursementStatus: isClone
          ? (expense.paidByType === 'owner' || expense.paidByType === 'staff' || expense.paymentAccount === 'Owner' ? 'pending' : 'not_applicable')
          : (expense.reimbursementStatus || (expense.paymentAccount === 'Owner' ? 'pending' : 'not_applicable')),
        isRecurring: isClone ? false : (expense.isRecurring || false),
      });
      setSelectedAssetIds(expense.linkedAssetIds || []);
    } else {
      form.reset({
        date: format(new Date(), 'yyyy-MM-dd'),
        amount: 0,
        tvaAmount: 0,
        vendor: '',
        vendorId: '',
        category: 'Other Expense',
        description: '',
        paymentMethod: 'Cash',
        paymentAccount: 'Cash Box',
        paidByType: 'company',
        payerId: '',
        payerName: '',
        reimbursementStatus: 'not_applicable',
        isRecurring: false,
      });
      setSelectedAssetIds([]);
    }
  }, [expense, mode, isOpen, form]);

  const { isSubmitting } = form.formState;

  const toggleAsset = (id: string) => {
    setSelectedAssetIds(prev =>
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const handleAddNewAsset = (name: string) => {
    const defaultAsset: NewAssetInput = {
      name,
      category: 'Furniture',
      purchaseCost: form.getValues('amount') || 0,
      usefulLifeYears: 5,
      salvageValue: 0,
      depreciationMethod: 'straight_line',
      condition: 'Good',
      assetTag: '',
    };
    setNewAssets(prev => [...prev, defaultAsset]);
    setAssetSearch('');
  };

  const updateNewAsset = (index: number, field: keyof NewAssetInput, value: any) => {
    setNewAssets(prev => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };
      return copy;
    });
  };

  const removeNewAsset = (index: number) => {
    setNewAssets(prev => prev.filter((_, i) => i !== index));
  };

  async function uploadReceipt(file: File): Promise<{ url: string; path: string }> {
    const storage = getStorage();
    const ext = file.name.split('.').pop();
    const storagePath = `receipts/${Date.now()}_${Math.random().toString(36).substring(7)}.${ext}`;
    const storageRef = ref(storage, storagePath);

    return new Promise((resolve, reject) => {
      const uploadTask = uploadBytesResumable(storageRef, file);
      uploadTask.on(
        'state_changed',
        (snapshot) => {
          setUploadProgress((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
        },
        (error) => reject(error),
        async () => {
          const downloadURL = await getDownloadURL(uploadTask.snapshot.ref);
          resolve({ url: downloadURL, path: storagePath });
        }
      );
    });
  }

  async function onSubmit(values: z.infer<typeof expenseSchema>) {
    if (!firestore || !user) return;

    setIsUploading(true);
    const batch = writeBatch(firestore);

    try {
      // 1. Handle Receipt (Upload new, maybe delete old)
      let receiptUrl = expense?.receiptUrl || null;
      let receiptStoragePath = expense?.receiptStoragePath || null;

      if (receiptFile) {
        // If editing and replacing, delete old one
        if (expense?.receiptStoragePath) {
          try {
            await deleteObject(ref(getStorage(), expense.receiptStoragePath));
          } catch (err) {
            console.error("Failed to delete old receipt:", err);
          }
        }
        const result = await uploadReceipt(receiptFile);
        receiptUrl = result.url;
        receiptStoragePath = result.path;
      }

      // 2. Resolve linked asset names
      const allLinkedAssetIds = [...selectedAssetIds];
      const allLinkedAssetNames = selectedAssetIds.map(
        id => assets?.find(a => a.id === id)?.name || 'Unknown'
      );

      // Create new assets in Firestore batch
      for (const newAsset of newAssets) {
        const newAssetId = doc(collection(firestore, 'assets')).id;
        const assetRef = doc(firestore, 'assets', newAssetId);
        
        batch.set(assetRef, {
          id: newAssetId,
          name: newAsset.name,
          category: newAsset.category,
          purchaseDate: values.date,
          purchaseCost: newAsset.purchaseCost,
          salvageValue: newAsset.salvageValue,
          usefulLifeYears: newAsset.usefulLifeYears,
          depreciationMethod: newAsset.depreciationMethod,
          condition: newAsset.condition,
          assetTag: newAsset.assetTag || '',
          isArchived: false,
          createdAt: serverTimestamp(),
        });

        // Log history entry for new asset
        const historyRef = doc(collection(firestore, 'assets', newAssetId, 'history'));
        batch.set(historyRef, {
          assetId: newAssetId,
          action: 'created',
          timestamp: serverTimestamp(),
          userId: user.uid,
          userName: user.displayName || user.email || 'Unknown',
          note: `Created from Expense: ${values.vendor}`
        });

        allLinkedAssetIds.push(newAssetId);
        allLinkedAssetNames.push(newAsset.name);
      }

      // 3. Resolve Payer & Reimbursement
      let finalPaidByType = values.paidByType;
      let finalPayerId = values.payerId || '';
      let finalPayerName = values.payerName || '';
      let finalReimbursementStatus = values.reimbursementStatus;
      let finalPaymentAccount = values.paymentAccount;

      if (finalPaidByType === 'owner') {
        finalPaymentAccount = 'Owner';
        const matchedOwner = owners?.find(o => o.id === finalPayerId);
        if (matchedOwner) {
          finalPayerName = matchedOwner.name;
        } else if (!finalPayerName) {
          finalPayerName = 'Owner';
        }
        if (!finalReimbursementStatus || finalReimbursementStatus === 'not_applicable') {
          finalReimbursementStatus = 'pending';
        }
      } else if (finalPaidByType === 'staff') {
        finalPaymentAccount = 'Owner';
        const matchedStaff = staffList?.find(s => s.id === finalPayerId);
        if (matchedStaff) {
          finalPayerName = matchedStaff.name;
        } else if (!finalPayerName) {
          finalPayerName = 'Staff';
        }
        finalReimbursementStatus = 'pending';
      } else {
        finalPaidByType = 'company';
        finalReimbursementStatus = 'not_applicable';
        finalPayerId = '';
        finalPayerName = '';
      }

      // Create/Update Transaction Record
      const transactionId = isEdit && expense?.transactionId ? expense.transactionId : doc(collection(firestore, 'transactions')).id;
      const transactionRef = doc(firestore, 'transactions', transactionId);
      
      const transactionData: any = {
        amount: values.amount,
        description: `Expense: ${values.vendor} - ${values.description}${values.isRecurring ? ' (Recurring)' : ''}${finalPayerName ? ` (Paid by ${finalPayerName})` : ''}`,
        category: values.category,
        type: 'debit',
        paymentAccount: finalPaymentAccount,
        date: parseISO(values.date),
      };

      if (finalPaidByType === 'owner') {
        transactionData.ownerId = finalPayerId;
        transactionData.ownerName = finalPayerName;
      } else if (finalPaidByType === 'staff') {
        transactionData.ownerName = `Staff: ${finalPayerName}`;
      }

      if (!isEdit) {
        transactionData.reconciled = false;
        transactionData.referenceId = `exp_${Math.random().toString(36).substring(2, 10)}`;
      }

      batch.set(transactionRef, transactionData, { merge: true });

      // 4. Create/Update Expense Record
      const expenseRef = isEdit ? doc(firestore, 'expenses', expense.id) : doc(collection(firestore, 'expenses'));
      batch.set(expenseRef, {
        ...values,
        paymentAccount: finalPaymentAccount,
        paidByType: finalPaidByType,
        payerId: finalPayerId,
        payerName: finalPayerName,
        reimbursementStatus: finalReimbursementStatus,
        receiptUrl: receiptUrl,
        receiptStoragePath: receiptStoragePath,
        linkedAssetIds: allLinkedAssetIds.length > 0 ? allLinkedAssetIds : null,
        linkedAssetNames: allLinkedAssetNames.length > 0 ? allLinkedAssetNames : null,
        transactionId: transactionId,
        updatedAt: serverTimestamp(),
        createdAt: isEdit ? (expense?.createdAt || serverTimestamp()) : serverTimestamp(),
      }, { merge: true });

      // 5. Commit
      await batch.commit();

      toast({
        title: 'Success',
        description: isEdit ? 'Expense updated.' : mode === 'clone' ? 'Expense cloned successfully.' : 'Expense recorded.'
      });
      onOpenChange(false);
      if (!isEdit) {
        form.reset();
        setReceiptFile(null);
        setSelectedAssetIds([]);
        setNewAssets([]);
        setAssetSearch('');
        setUploadProgress(0);
      }
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e.message });
    } finally {
      setIsUploading(false);
    }
  }

  const isBusy = isSubmitting || isUploading;
  const watchedPaidByType = form.watch('paidByType');

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {isEdit ? 'Edit Business Expense' : isClone ? 'Clone Business Expense' : 'Record Business Expense'}
          </DialogTitle>
          <DialogDescription>
            {isEdit
              ? 'Updating this expense will also sync the linked Ledger transaction.'
              : isClone
              ? 'Creating a new expense prefilled from an existing record.'
              : 'All expenses are automatically recorded in the relevant Ledger.'}
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid grid-cols-3 gap-4">
              <FormField control={form.control} name="date" render={({ field }) => (
                <FormItem><FormLabel>Date</FormLabel><FormControl><Input type="date" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="amount" render={({ field }) => (
                <FormItem><FormLabel>Total (TTC)</FormLabel><FormControl><Input type="number" step="0.01" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="tvaAmount" render={({ field }) => (
                <FormItem><FormLabel>TVA (Amount)</FormLabel><FormControl><Input type="number" step="0.01" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <FormField control={form.control} name="vendor" render={({ field }) => (
                <FormItem>
                  <FormLabel>Vendor / Payee</FormLabel>
                  <FormControl>
                    <VendorCombobox
                      value={field.value}
                      vendorId={form.watch('vendorId')}
                      onChange={(vendorName, vendorId, vendorObj) => {
                        field.onChange(vendorName);
                        form.setValue('vendorId', vendorId || '');
                      }}
                      onSelectCategory={(cat) => {
                        const currentCat = form.getValues('category');
                        if (!currentCat || currentCat === 'Other Expense') {
                          form.setValue('category', cat);
                        }
                      }}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="category" render={({ field }) => (
                <FormItem>
                  <FormLabel>Category</FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                    <SelectContent>
                      {TransactionCategories.filter(c => c.includes('Expense') || ['Rent','Utilities','Salaries','Marketing','Office Supplies','Food & Snacks','Bank Fees','Repairs & Maintenance'].includes(c)).map(cat => (
                        <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )} />
            </div>
            <FormField control={form.control} name="description" render={({ field }) => (
              <FormItem><FormLabel>Description</FormLabel><FormControl><Input placeholder="What was this for?" {...field} /></FormControl><FormMessage /></FormItem>
            )} />
            <div className="grid grid-cols-2 gap-4">
              <FormField control={form.control} name="paymentMethod" render={({ field }) => (
                <FormItem><FormLabel>Payment Method</FormLabel><Select onValueChange={field.onChange} defaultValue={field.value}><FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl><SelectContent>
                  {['Cash', 'Bank Transfer', 'Credit Card', 'Check', 'Other'].map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                </SelectContent></Select><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="paidByType" render={({ field }) => (
                <FormItem>
                  <FormLabel>Paid By</FormLabel>
                  <Select
                    onValueChange={(val: any) => {
                      field.onChange(val);
                      if (val === 'company') {
                        form.setValue('paymentAccount', 'Cash Box');
                        form.setValue('reimbursementStatus', 'not_applicable');
                      } else if (val === 'owner') {
                        form.setValue('paymentAccount', 'Owner');
                        form.setValue('reimbursementStatus', 'pending');
                        if (owners && owners.length > 0 && !form.getValues('payerId')) {
                          form.setValue('payerId', owners[0].id);
                          form.setValue('payerName', owners[0].name);
                        }
                      } else if (val === 'staff') {
                        form.setValue('paymentAccount', 'Owner');
                        form.setValue('reimbursementStatus', 'pending');
                        if (staffList && staffList.length > 0 && !form.getValues('payerId')) {
                          form.setValue('payerId', staffList[0].id);
                          form.setValue('payerName', staffList[0].name);
                        }
                      }
                    }}
                    value={field.value}
                  >
                    <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                    <SelectContent>
                      <SelectItem value="company">🏢 Company Account</SelectItem>
                      <SelectItem value="owner">👤 Owner / Partner</SelectItem>
                      <SelectItem value="staff">👥 Staff Member</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )} />
            </div>

            {/* Sub-selectors depending on Paid By */}
            {watchedPaidByType === 'company' && (
              <FormField control={form.control} name="paymentAccount" render={({ field }) => (
                <FormItem>
                  <FormLabel>Account Source</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                    <SelectContent>
                      <SelectItem value="Cash Box">Cash Box</SelectItem>
                      <SelectItem value="Bank Account">Bank Account</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )} />
            )}

            {watchedPaidByType === 'owner' && (
              <div className="p-3 border rounded-xl bg-amber-50/50 border-amber-200 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <FormField control={form.control} name="payerId" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-semibold text-amber-900">Select Owner / Partner</FormLabel>
                      <Select
                        onValueChange={(val) => {
                          field.onChange(val);
                          const o = owners?.find(item => item.id === val);
                          if (o) form.setValue('payerName', o.name);
                        }}
                        value={field.value}
                      >
                        <FormControl><SelectTrigger className="bg-white"><SelectValue placeholder="Choose owner..." /></SelectTrigger></FormControl>
                        <SelectContent>
                          {owners && owners.length > 0 ? (
                            owners.map(o => (
                              <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>
                            ))
                          ) : (
                            <SelectItem value="owner_default">Owner (Default)</SelectItem>
                          )}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )} />

                  <FormField control={form.control} name="reimbursementStatus" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-semibold text-amber-900">Reimbursement Treatment</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl><SelectTrigger className="bg-white"><SelectValue /></SelectTrigger></FormControl>
                        <SelectContent>
                          <SelectItem value="pending">🔄 Reimburse Me (Owed to Owner)</SelectItem>
                          <SelectItem value="equity">💼 Capital / Equity Contribution</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )} />
                </div>
              </div>
            )}

            {watchedPaidByType === 'staff' && (
              <div className="p-3 border rounded-xl bg-blue-50/50 border-blue-200 space-y-3">
                <FormField control={form.control} name="payerId" render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-semibold text-blue-900">Select Staff Member</FormLabel>
                    <Select
                      onValueChange={(val) => {
                        field.onChange(val);
                        const s = staffList?.find(item => item.id === val);
                        if (s) form.setValue('payerName', s.name);
                      }}
                      value={field.value}
                    >
                      <FormControl><SelectTrigger className="bg-white"><SelectValue placeholder="Choose staff member..." /></SelectTrigger></FormControl>
                      <SelectContent>
                        {staffList && staffList.length > 0 ? (
                          staffList.map(s => (
                            <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                          ))
                        ) : (
                          <SelectItem value="staff_default">Staff Member</SelectItem>
                        )}
                      </SelectContent>
                    </Select>
                    <FormDescription className="text-xs text-blue-700">
                      This will be flagged as Pending Reimbursement and will appear in the reimbursement queue.
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )} />
              </div>
            )}

            {/* Receipt Upload */}
            <div className="space-y-2">
              <Label className="text-sm font-medium">Receipt / Proof of Purchase</Label>
              <label className={cn(
                "flex flex-col items-center justify-center w-full h-24 border-2 border-dashed rounded-xl cursor-pointer transition-colors",
                receiptFile ? "border-emerald-300 bg-emerald-50" : "border-slate-200 bg-slate-50 hover:bg-slate-100"
              )}>
                <div className="flex flex-col items-center justify-center text-slate-500">
                  {receiptFile ? (
                    <div className="flex items-center gap-2 text-emerald-700">
                      <FileImage className="w-5 h-5" />
                      <span className="text-sm font-medium truncate max-w-[250px]">{receiptFile.name}</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 text-red-400 hover:text-red-600"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setReceiptFile(null);
                          if (fileInputRef.current) fileInputRef.current.value = '';
                        }}
                      >
                        <X className="w-4 h-4" />
                      </Button>
                    </div>
                  ) : (
                      <>
                        <UploadCloud className="w-6 h-6 mb-1" />
                        <p className="text-xs font-medium">
                          {expense?.receiptUrl ? 'Replace current receipt' : 'Click to attach receipt (image or PDF)'}
                        </p>
                      </>
                  )}
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  accept="image/*,.pdf"
                  onChange={(e) => setReceiptFile(e.target.files?.[0] || null)}
                />
              </label>
              {isUploading && uploadProgress > 0 && (
                <Progress value={uploadProgress} className="h-1.5" />
              )}
            </div>

            {/* Multi-Asset Linking & Creation */}
            <div className="space-y-3 border-t pt-4">
              <Label className="text-sm font-semibold text-slate-700 flex items-center gap-1.5">
                Link to Assets
                <span className="text-xs text-slate-400 font-normal">(Search existing or create new)</span>
              </Label>
              
              {/* Search Box */}
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                  <Input 
                    placeholder="Search existing assets by name or tag..." 
                    value={assetSearch} 
                    onChange={(e) => setAssetSearch(e.target.value)} 
                    className="pl-9 bg-white"
                  />
                </div>
                {assetSearch.trim().length >= 2 && (
                  <Button 
                    type="button" 
                    variant="secondary" 
                    onClick={() => handleAddNewAsset(assetSearch.trim())}
                    className="gap-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-200"
                  >
                    <Plus className="h-4 w-4" /> Create New Asset
                  </Button>
                )}
              </div>

              {/* Existing Search Results */}
              {assetSearch.trim().length > 0 && (
                <div className="border border-slate-200 bg-white rounded-lg p-2 max-h-48 overflow-y-auto space-y-1 shadow-sm">
                  {assets?.filter(a => {
                    if (a.isArchived) return false;
                    const q = assetSearch.toLowerCase();
                    return a.name.toLowerCase().includes(q) || (a.assetTag && a.assetTag.toLowerCase().includes(q));
                  }).slice(0, 8).map(asset => {
                    const isSelected = selectedAssetIds.includes(asset.id);
                    return (
                      <div 
                        key={asset.id} 
                        onClick={() => toggleAsset(asset.id)}
                        className={cn(
                          "flex justify-between items-center px-3 py-2 rounded-md cursor-pointer transition-colors text-sm",
                          isSelected ? "bg-indigo-50 text-indigo-800 font-medium" : "hover:bg-slate-50 text-slate-700"
                        )}
                      >
                        <span>{asset.name} {asset.assetTag ? `(${asset.assetTag})` : ''}</span>
                        {isSelected ? <Check className="h-4 w-4 text-indigo-600" /> : <Plus className="h-4 w-4 text-slate-400" />}
                      </div>
                    );
                  })}
                  {assets?.filter(a => {
                    if (a.isArchived) return false;
                    const q = assetSearch.toLowerCase();
                    return a.name.toLowerCase().includes(q) || (a.assetTag && a.assetTag.toLowerCase().includes(q));
                  }).length === 0 && (
                    <p className="text-xs text-slate-400 italic p-2 text-center">No matching assets found. Click "Create New Asset" to register it.</p>
                  )}
                </div>
              )}

              {/* Selected Existing Assets Badges */}
              {selectedAssetIds.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Linked Existing Assets:</span>
                  <div className="flex flex-wrap gap-2">
                    {selectedAssetIds.map(id => {
                      const name = assets?.find(a => a.id === id)?.name || 'Unknown Asset';
                      return (
                        <Badge 
                          key={id} 
                          variant="secondary" 
                          className="bg-indigo-50 text-indigo-800 border border-indigo-150 pl-2.5 pr-1 py-1 rounded-full gap-1 shadow-sm text-xs font-medium"
                        >
                          {name}
                          <Button 
                            type="button" 
                            variant="ghost" 
                            size="icon" 
                            onClick={() => toggleAsset(id)}
                            className="h-5 w-5 rounded-full text-indigo-400 hover:text-indigo-600 hover:bg-indigo-100 p-0"
                          >
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        </Badge>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* New Assets To Be Created Cards */}
              {newAssets.length > 0 && (
                <div className="space-y-2.5">
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">New Assets to Register:</span>
                  <div className="space-y-3">
                    {newAssets.map((newAsset, index) => (
                      <div key={index} className="border border-indigo-100 bg-indigo-50/20 rounded-xl p-4 space-y-3 relative shadow-sm animate-in fade-in zoom-in-95 duration-200">
                        <div className="flex justify-between items-center">
                          <span className="text-xs font-bold text-indigo-700 bg-indigo-50 px-2.5 py-0.5 rounded-full border border-indigo-150">Asset #{index + 1}</span>
                          <Button 
                            type="button" 
                            variant="ghost" 
                            size="icon" 
                            onClick={() => removeNewAsset(index)}
                            className="h-7 w-7 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-full"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <div className="col-span-2">
                            <Label className="text-[10px] uppercase font-bold text-slate-400">Asset Name</Label>
                            <Input 
                              value={newAsset.name} 
                              onChange={(e) => updateNewAsset(index, 'name', e.target.value)}
                              className="h-9 text-slate-800 bg-white"
                            />
                          </div>
                          <div>
                            <Label className="text-[10px] uppercase font-bold text-slate-400">Category</Label>
                            <Select 
                              value={newAsset.category} 
                              onValueChange={(val) => updateNewAsset(index, 'category', val)}
                            >
                              <SelectTrigger className="h-9 bg-white"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                {['Furniture', 'Technology', 'Office Supplies', 'Equipment', 'Fixtures', 'Other'].map(cat => (
                                  <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div>
                            <Label className="text-[10px] uppercase font-bold text-slate-400">Cost (TND)</Label>
                            <Input 
                              type="number" 
                              step="0.01" 
                              value={newAsset.purchaseCost} 
                              onChange={(e) => updateNewAsset(index, 'purchaseCost', parseFloat(e.target.value) || 0)}
                              className="h-9 text-slate-800 bg-white"
                            />
                          </div>
                          <div>
                            <Label className="text-[10px] uppercase font-bold text-slate-400">Useful Life (Years)</Label>
                            <Input 
                              type="number" 
                              value={newAsset.usefulLifeYears} 
                              onChange={(e) => updateNewAsset(index, 'usefulLifeYears', parseInt(e.target.value) || 5)}
                              className="h-9 text-slate-800 bg-white"
                            />
                          </div>
                          <div>
                            <Label className="text-[10px] uppercase font-bold text-slate-400">Asset Tag Stickers</Label>
                            <Input 
                              placeholder="e.g. TAG-1234"
                              value={newAsset.assetTag} 
                              onChange={(e) => updateNewAsset(index, 'assetTag', e.target.value)}
                              className="h-9 text-slate-800 bg-white font-mono"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <FormField control={form.control} name="isRecurring" render={({ field }) => (
              <FormItem className="flex flex-row items-start space-x-3 space-y-0 rounded-md border p-3">
                <FormControl><Checkbox checked={field.value} onCheckedChange={field.onChange} /></FormControl>
                <div className="space-y-1 leading-none">
                  <FormLabel>This is a Recurring Expense</FormLabel>
                </div>
              </FormItem>
            )} />

            <DialogFooter>
              <Button type="submit" disabled={isBusy} className="w-full bg-emerald-600 hover:bg-emerald-700 text-white">
                {isBusy ? (
                  <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> {receiptFile ? 'Uploading & Saving...' : 'Saving...'}</>
                ) : (
                  isEdit ? 'Update Expense' : isClone ? 'Save Cloned Expense' : 'Record Expense'
                )}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
