"use client";

import React, { useEffect, useState } from 'react';
import { useFirestore, useUser } from '@/firebase';
import { collection, doc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { Vendor, TransactionCategories, TransactionCategory } from '@/lib/types';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Building2 } from 'lucide-react';

interface VendorDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  vendor?: Vendor | null;
  initialName?: string;
  onVendorSaved?: (vendor: Vendor) => void;
}

const expenseCategories = TransactionCategories.filter(c =>
  c.includes('Expense') ||
  ['Rent', 'Utilities', 'Salaries', 'Marketing', 'Office Supplies', 'Food & Snacks', 'Bank Fees', 'Repairs & Maintenance'].includes(c)
);

export function VendorDialog({
  isOpen,
  onOpenChange,
  vendor,
  initialName = '',
  onVendorSaved,
}: VendorDialogProps) {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  const isEdit = !!vendor?.id;

  const [name, setName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [taxId, setTaxId] = useState('');
  const [address, setAddress] = useState('');
  const [defaultCategory, setDefaultCategory] = useState<string>('none');
  const [website, setWebsite] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      if (vendor) {
        setName(vendor.name || '');
        setContactPerson(vendor.contactPerson || '');
        setPhone(vendor.phone || '');
        setEmail(vendor.email || '');
        setTaxId(vendor.taxId || '');
        setAddress(vendor.address || '');
        setDefaultCategory(vendor.defaultCategory || 'none');
        setWebsite(vendor.website || '');
        setNotes(vendor.notes || '');
      } else {
        setName(initialName || '');
        setContactPerson('');
        setPhone('');
        setEmail('');
        setTaxId('');
        setAddress('');
        setDefaultCategory('none');
        setWebsite('');
        setNotes('');
      }
    }
  }, [isOpen, vendor, initialName]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!firestore || !user) return;

    const trimmedName = name.trim();
    if (!trimmedName) {
      toast({ variant: 'destructive', title: 'Error', description: 'Vendor name is required.' });
      return;
    }

    setIsSubmitting(true);
    try {
      const vendorData: Partial<Vendor> & { updatedAt: any; createdAt?: any } = {
        name: trimmedName,
        contactPerson: contactPerson.trim() || undefined,
        phone: phone.trim() || undefined,
        email: email.trim() || undefined,
        taxId: taxId.trim() || undefined,
        address: address.trim() || undefined,
        defaultCategory: defaultCategory && defaultCategory !== 'none' ? (defaultCategory as TransactionCategory) : undefined,
        website: website.trim() || undefined,
        notes: notes.trim() || undefined,
        updatedAt: serverTimestamp(),
      };

      let savedId = vendor?.id;
      if (isEdit && vendor?.id) {
        await updateDoc(doc(firestore, 'vendors', vendor.id), vendorData);
        toast({ title: 'Vendor Updated', description: `${trimmedName} details have been saved.` });
      } else {
        const newDocRef = doc(collection(firestore, 'vendors'));
        savedId = newDocRef.id;
        vendorData.createdAt = serverTimestamp();
        await setDoc(newDocRef, { ...vendorData, id: savedId });
        toast({ title: 'Vendor Created', description: `${trimmedName} was added to your vendors.` });
      }

      const completeSavedVendor: Vendor = {
        id: savedId!,
        name: trimmedName,
        contactPerson: vendorData.contactPerson,
        phone: vendorData.phone,
        email: vendorData.email,
        taxId: vendorData.taxId,
        address: vendorData.address,
        defaultCategory: vendorData.defaultCategory,
        website: vendorData.website,
        notes: vendorData.notes,
        createdAt: isEdit ? vendor?.createdAt : new Date(),
        updatedAt: new Date(),
      };

      onVendorSaved?.(completeSavedVendor);
      onOpenChange(false);
    } catch (err: any) {
      console.error('Error saving vendor:', err);
      toast({ variant: 'destructive', title: 'Save Failed', description: err.message || 'Could not save vendor.' });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[550px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-indigo-600" />
            {isEdit ? 'Edit Vendor Details' : 'Add New Vendor'}
          </DialogTitle>
          <DialogDescription>
            {isEdit
              ? 'Update contact details, tax info, and defaults for this vendor.'
              : 'Save vendor details so you can quickly pick them in future expenses.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          {/* Vendor Name & Default Category */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="vendor-name" className="text-xs font-semibold">
                Vendor / Company Name <span className="text-rose-500">*</span>
              </Label>
              <Input
                id="vendor-name"
                placeholder="e.g. STEG, Topnet, Office Depot"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                autoFocus
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="vendor-category" className="text-xs font-semibold">
                Default Expense Category
              </Label>
              <Select value={defaultCategory} onValueChange={setDefaultCategory}>
                <SelectTrigger id="vendor-category">
                  <SelectValue placeholder="Select default category" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None / Pick during expense</SelectItem>
                  {expenseCategories.map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {cat}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Contact Person & Phone */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="vendor-contact" className="text-xs font-semibold">
                Contact Person / Representative
              </Label>
              <Input
                id="vendor-contact"
                placeholder="e.g. Ahmed Ben Ali"
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="vendor-phone" className="text-xs font-semibold">
                Phone Number
              </Label>
              <Input
                id="vendor-phone"
                placeholder="e.g. +216 71 123 456"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
          </div>

          {/* Email & Tax ID */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="vendor-email" className="text-xs font-semibold">
                Email Address
              </Label>
              <Input
                id="vendor-email"
                type="email"
                placeholder="contact@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="vendor-taxid" className="text-xs font-semibold">
                Tax ID / Matricule Fiscal (MF)
              </Label>
              <Input
                id="vendor-taxid"
                placeholder="e.g. 1234567/A/M/000"
                value={taxId}
                onChange={(e) => setTaxId(e.target.value)}
              />
            </div>
          </div>

          {/* Address & Website */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="vendor-address" className="text-xs font-semibold">
                Address / City
              </Label>
              <Input
                id="vendor-address"
                placeholder="Street address, City"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="vendor-website" className="text-xs font-semibold">
                Website
              </Label>
              <Input
                id="vendor-website"
                placeholder="https://..."
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
              />
            </div>
          </div>

          {/* Notes */}
          <div className="space-y-1.5">
            <Label htmlFor="vendor-notes" className="text-xs font-semibold">
              Notes / Account / Contract Numbers
            </Label>
            <Textarea
              id="vendor-notes"
              rows={2}
              placeholder="e.g. Customer ID #84920, billing cycle 1st of month"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting} className="bg-indigo-600 hover:bg-indigo-700 text-white">
              {isSubmitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving...
                </>
              ) : isEdit ? (
                'Save Changes'
              ) : (
                'Add Vendor'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
