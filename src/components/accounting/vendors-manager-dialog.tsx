"use client";

import React, { useState, useMemo } from 'react';
import { useFirestore, useUser, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy, deleteDoc, doc, writeBatch, serverTimestamp, getDocs } from 'firebase/firestore';
import { Vendor, Expense } from '@/lib/types';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useToast } from '@/hooks/use-toast';
import { Building2, Search, Plus, Pencil, Trash2, Phone, Mail, Globe, Sparkles, Loader2 } from 'lucide-react';
import { VendorDialog } from './vendor-dialog';

interface VendorsManagerDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}

export function VendorsManagerDialog({ isOpen, onOpenChange }: VendorsManagerDialogProps) {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  const [search, setSearch] = useState('');
  const [selectedVendorForEdit, setSelectedVendorForEdit] = useState<Vendor | null>(null);
  const [isAddEditDialogOpen, setIsAddEditDialogOpen] = useState(false);
  const [deletingVendor, setDeletingVendor] = useState<Vendor | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);

  // Fetch vendors
  const vendorsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'vendors'), orderBy('name', 'asc'));
  }, [firestore, user]);

  const { data: vendors, isLoading } = useCollection<Vendor>(vendorsQuery);

  // Filter vendors
  const filteredVendors = useMemo(() => {
    if (!vendors) return [];
    const term = search.trim().toLowerCase();
    if (!term) return vendors;
    return vendors.filter((v) => {
      const name = (v.name || '').toLowerCase();
      const contact = (v.contactPerson || '').toLowerCase();
      const phone = (v.phone || '').toLowerCase();
      const email = (v.email || '').toLowerCase();
      const taxId = (v.taxId || '').toLowerCase();
      const cat = (v.defaultCategory || '').toLowerCase();
      const notes = (v.notes || '').toLowerCase();
      return (
        name.includes(term) ||
        contact.includes(term) ||
        phone.includes(term) ||
        email.includes(term) ||
        taxId.includes(term) ||
        cat.includes(term) ||
        notes.includes(term)
      );
    });
  }, [vendors, search]);

  // Handle Edit Vendor
  const handleEdit = (vendor: Vendor) => {
    setSelectedVendorForEdit(vendor);
    setIsAddEditDialogOpen(true);
  };

  // Handle Add New Vendor
  const handleAddNew = () => {
    setSelectedVendorForEdit(null);
    setIsAddEditDialogOpen(true);
  };

  // Confirm delete
  const handleDeleteConfirm = async () => {
    if (!firestore || !deletingVendor) return;
    setIsDeleting(true);
    try {
      await deleteDoc(doc(firestore, 'vendors', deletingVendor.id));
      toast({
        title: 'Vendor Removed',
        description: `${deletingVendor.name} was removed from your vendors directory.`,
      });
      setDeletingVendor(null);
    } catch (err: any) {
      console.error('Delete vendor error:', err);
      toast({ variant: 'destructive', title: 'Error', description: err.message || 'Could not delete vendor.' });
    } finally {
      setIsDeleting(false);
    }
  };

  // Auto-import past vendors from expenses
  const handleScanAndImportPastVendors = async () => {
    if (!firestore || !user) return;
    setIsImporting(true);
    try {
      const expSnap = await getDocs(collection(firestore, 'expenses'));
      const existingVendorNames = new Set(
        (vendors || []).map((v) => v.name.trim().toLowerCase())
      );

      const pastVendorsMap = new Map<string, { name: string; category?: any }>();
      expSnap.docs.forEach((d) => {
        const data = d.data() as Partial<Expense>;
        if (data.vendor && data.vendor.trim()) {
          const trimmed = data.vendor.trim();
          const lower = trimmed.toLowerCase();
          if (!existingVendorNames.has(lower) && !pastVendorsMap.has(lower)) {
            pastVendorsMap.set(lower, {
              name: trimmed,
              category: data.category || undefined,
            });
          }
        }
      });

      if (pastVendorsMap.size === 0) {
        toast({
          title: 'All Caught Up',
          description: 'All vendors from past expenses are already in your directory.',
        });
        setIsImporting(false);
        return;
      }

      const batch = writeBatch(firestore);
      pastVendorsMap.forEach((v) => {
        const newRef = doc(collection(firestore, 'vendors'));
        batch.set(newRef, {
          id: newRef.id,
          name: v.name,
          defaultCategory: v.category || null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      await batch.commit();
      toast({
        title: 'Vendors Imported',
        description: `Successfully added ${pastVendorsMap.size} vendor(s) from past expenses.`,
      });
    } catch (err: any) {
      console.error('Import vendors error:', err);
      toast({
        variant: 'destructive',
        title: 'Import Failed',
        description: err.message || 'Could not import past vendors.',
      });
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <>
      <Dialog open={isOpen} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col p-0 overflow-hidden">
          <DialogHeader className="p-6 pb-4 border-b bg-slate-50 flex flex-row items-center justify-between">
            <div>
              <DialogTitle className="flex items-center gap-2 text-lg">
                <Building2 className="h-5 w-5 text-indigo-600" />
                Vendor Directory
                {vendors && (
                  <Badge variant="outline" className="ml-2 bg-white text-slate-700">
                    {vendors.length} {vendors.length === 1 ? 'vendor' : 'vendors'}
                  </Badge>
                )}
              </DialogTitle>
              <DialogDescription>
                Manage vendor profiles, contact information, tax identification, and default categories.
              </DialogDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleScanAndImportPastVendors}
                disabled={isImporting}
                className="border-slate-200 text-xs hidden sm:flex items-center gap-1.5"
                title="Scan past expenses and import unique vendors"
              >
                {isImporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5 text-amber-500" />}
                Import From Expenses
              </Button>
              <Button
                size="sm"
                onClick={handleAddNew}
                className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs"
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" />
                Add Vendor
              </Button>
            </div>
          </DialogHeader>

          {/* Search bar */}
          <div className="p-4 border-b bg-white flex items-center gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Search by vendor name, contact person, phone, email, tax ID..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 h-9 text-sm"
              />
            </div>
          </div>

          {/* Vendors Table */}
          <div className="flex-1 overflow-y-auto">
            <Table>
              <TableHeader className="bg-slate-50 sticky top-0 z-10 shadow-sm">
                <TableRow>
                  <TableHead className="font-bold text-xs">Vendor / Company</TableHead>
                  <TableHead className="font-bold text-xs">Contact Person</TableHead>
                  <TableHead className="font-bold text-xs">Phone & Email</TableHead>
                  <TableHead className="font-bold text-xs">Tax ID (MF)</TableHead>
                  <TableHead className="font-bold text-xs">Default Category</TableHead>
                  <TableHead className="font-bold text-xs text-right pr-6">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading && (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-12 text-slate-400 text-sm">
                      <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2 text-indigo-500" />
                      Loading vendor directory...
                    </TableCell>
                  </TableRow>
                )}

                {!isLoading && filteredVendors.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-12 text-slate-400 text-sm">
                      {search ? (
                        <div>No vendors match "{search}".</div>
                      ) : (
                        <div className="space-y-3">
                          <p>No vendors saved in your directory yet.</p>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={handleAddNew}
                            className="text-xs"
                          >
                            <Plus className="h-3.5 w-3.5 mr-1 text-indigo-600" />
                            Add Your First Vendor
                          </Button>
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                )}

                {filteredVendors.map((vendor) => (
                  <TableRow key={vendor.id} className="hover:bg-slate-50/70 text-xs">
                    <TableCell className="font-semibold text-slate-900 py-3">
                      <div>{vendor.name}</div>
                      {vendor.address && (
                        <div className="text-[11px] text-slate-400 font-normal mt-0.5 truncate max-w-[200px]">
                          📍 {vendor.address}
                        </div>
                      )}
                      {vendor.notes && (
                        <div className="text-[10px] text-slate-400 italic font-normal mt-0.5 truncate max-w-[200px]">
                          💬 {vendor.notes}
                        </div>
                      )}
                    </TableCell>

                    <TableCell className="text-slate-600">
                      {vendor.contactPerson || <span className="text-slate-300">—</span>}
                    </TableCell>

                    <TableCell className="text-slate-600">
                      <div className="space-y-0.5">
                        {vendor.phone && (
                          <div className="flex items-center gap-1">
                            <Phone className="h-3 w-3 text-slate-400" />
                            <span>{vendor.phone}</span>
                          </div>
                        )}
                        {vendor.email && (
                          <div className="flex items-center gap-1">
                            <Mail className="h-3 w-3 text-slate-400" />
                            <span className="truncate max-w-[150px]">{vendor.email}</span>
                          </div>
                        )}
                        {!vendor.phone && !vendor.email && <span className="text-slate-300">—</span>}
                      </div>
                    </TableCell>

                    <TableCell className="font-mono text-slate-700">
                      {vendor.taxId || <span className="text-slate-300 font-sans">—</span>}
                    </TableCell>

                    <TableCell>
                      {vendor.defaultCategory ? (
                        <Badge variant="outline" className="text-[10px] bg-slate-50">
                          {vendor.defaultCategory}
                        </Badge>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </TableCell>

                    <TableCell className="text-right pr-6">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50"
                          title="Edit vendor"
                          onClick={() => handleEdit(vendor)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                          title="Delete vendor"
                          onClick={() => setDeletingVendor(vendor)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <DialogFooter className="p-4 border-t bg-slate-50 flex items-center justify-between sm:justify-between">
            <span className="text-xs text-slate-500">
              Showing {filteredVendors.length} of {vendors?.length || 0} vendors
            </span>
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add / Edit Dialog */}
      <VendorDialog
        isOpen={isAddEditDialogOpen}
        onOpenChange={setIsAddEditDialogOpen}
        vendor={selectedVendorForEdit}
      />

      {/* Delete Confirmation Dialog */}
      <Dialog open={!!deletingVendor} onOpenChange={(open) => !open && setDeletingVendor(null)}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>Delete Vendor</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete <span className="font-semibold text-slate-900">{deletingVendor?.name}</span>?
              Existing expenses will retain this vendor's name, but it will be removed from your autocomplete list.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-4">
            <Button variant="outline" onClick={() => setDeletingVendor(null)} disabled={isDeleting}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleDeleteConfirm}
              disabled={isDeleting}
            >
              {isDeleting ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Trash2 className="h-4 w-4 mr-1" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
