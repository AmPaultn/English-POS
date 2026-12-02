"use client";

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useFirestore, useUser, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy } from 'firebase/firestore';
import { Vendor } from '@/lib/types';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Search, Plus, Check, ChevronsUpDown, Building2, Phone, Mail, FileText, Pencil, X } from 'lucide-react';
import { VendorDialog } from './vendor-dialog';
import { cn } from '@/lib/utils';

interface VendorComboboxProps {
  value: string;
  vendorId?: string;
  onChange: (vendorName: string, vendorId?: string, vendorObj?: Vendor) => void;
  onSelectCategory?: (category: string) => void;
  disabled?: boolean;
}

export function VendorCombobox({
  value,
  vendorId,
  onChange,
  onSelectCategory,
  disabled = false,
}: VendorComboboxProps) {
  const firestore = useFirestore();
  const { user } = useUser();

  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [isVendorDialogOpen, setIsVendorDialogOpen] = useState(false);
  const [editingVendor, setEditingVendor] = useState<Vendor | null>(null);
  const [initialNameForDialog, setInitialNameForDialog] = useState('');

  const searchInputRef = useRef<HTMLInputElement>(null);

  // Fetch all vendors ordered by name
  const vendorsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'vendors'), orderBy('name', 'asc'));
  }, [firestore, user]);

  const { data: vendors, isLoading } = useCollection<Vendor>(vendorsQuery);

  // Find currently matched vendor doc if any
  const matchedVendor = useMemo(() => {
    if (!vendors) return null;
    if (vendorId) {
      const byId = vendors.find((v) => v.id === vendorId);
      if (byId) return byId;
    }
    if (value) {
      const lower = value.trim().toLowerCase();
      return vendors.find((v) => v.name.trim().toLowerCase() === lower) || null;
    }
    return null;
  }, [vendors, vendorId, value]);

  // Filter vendors based on search input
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
      return (
        name.includes(term) ||
        contact.includes(term) ||
        phone.includes(term) ||
        email.includes(term) ||
        taxId.includes(term) ||
        cat.includes(term)
      );
    });
  }, [vendors, search]);

  const hasExactMatch = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term || !vendors) return false;
    return vendors.some((v) => v.name.trim().toLowerCase() === term);
  }, [vendors, search]);

  // Handle selection of a vendor
  const handleSelectVendor = (vendor: Vendor) => {
    onChange(vendor.name, vendor.id, vendor);
    if (vendor.defaultCategory && onSelectCategory) {
      onSelectCategory(vendor.defaultCategory);
    }
    setOpen(false);
    setSearch('');
  };

  // Quick use typed text without saving vendor
  const handleUseFreeText = (text: string) => {
    onChange(text.trim(), '');
    setOpen(false);
    setSearch('');
  };

  // Open Add Vendor Dialog
  const handleOpenAddDialog = (namePreset = '') => {
    setEditingVendor(null);
    setInitialNameForDialog(namePreset);
    setIsVendorDialogOpen(true);
    setOpen(false);
  };

  // Open Edit Vendor Dialog
  const handleOpenEditDialog = (e: React.MouseEvent, vendor: Vendor) => {
    e.stopPropagation();
    setEditingVendor(vendor);
    setInitialNameForDialog('');
    setIsVendorDialogOpen(true);
  };

  // Callback when vendor is saved in Dialog
  const handleVendorSaved = (savedVendor: Vendor) => {
    onChange(savedVendor.name, savedVendor.id, savedVendor);
    if (savedVendor.defaultCategory && onSelectCategory) {
      onSelectCategory(savedVendor.defaultCategory);
    }
  };

  // Focus search input on popover open
  useEffect(() => {
    if (open) {
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 50);
    } else {
      setSearch('');
    }
  }, [open]);

  return (
    <div className="space-y-1.5 w-full">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            disabled={disabled}
            className={cn(
              "w-full justify-between font-normal text-left h-10 px-3 bg-white border-input hover:bg-slate-50",
              !value && "text-muted-foreground"
            )}
          >
            <span className="truncate flex items-center gap-2">
              <Building2 className="h-4 w-4 text-slate-400 shrink-0" />
              {value ? (
                <span className="font-medium text-slate-900">{value}</span>
              ) : (
                <span>Select or add vendor...</span>
              )}
            </span>
            <div className="flex items-center gap-1">
              {value && (
                <span
                  role="button"
                  tabIndex={0}
                  onClick={(e) => {
                    e.stopPropagation();
                    onChange('', '');
                  }}
                  className="p-0.5 rounded-full hover:bg-slate-200 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-3.5 w-3.5" />
                </span>
              )}
              <ChevronsUpDown className="h-4 w-4 opacity-50 shrink-0" />
            </div>
          </Button>
        </PopoverTrigger>

        <PopoverContent className="w-[360px] sm:w-[420px] p-0 shadow-xl border-slate-200 z-50" align="start">
          <div className="p-2 border-b bg-slate-50 flex items-center gap-2">
            <Search className="h-4 w-4 text-slate-400 shrink-0" />
            <Input
              ref={searchInputRef}
              placeholder="Search or type vendor name..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-8 border-none bg-transparent shadow-none focus-visible:ring-0 text-xs px-1"
            />
            {search && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-6 w-6 text-slate-400 hover:text-slate-600"
                onClick={() => setSearch('')}
              >
                <X className="h-3 w-3" />
              </Button>
            )}
          </div>

          <ScrollArea className="max-h-[260px] p-1">
            {isLoading && (
              <div className="p-4 text-center text-xs text-slate-400">Loading vendors...</div>
            )}

            {!isLoading && filteredVendors.length === 0 && !search && (
              <div className="p-4 text-center text-xs text-slate-500">
                No vendors saved yet. Click "+ Add New Vendor" below.
              </div>
            )}

            {filteredVendors.map((vendor) => {
              const isSelected =
                (vendorId && vendor.id === vendorId) ||
                (value && vendor.name.toLowerCase() === value.toLowerCase());

              return (
                <div
                  key={vendor.id}
                  onClick={() => handleSelectVendor(vendor)}
                  className={cn(
                    "flex items-center justify-between px-3 py-2 rounded-md cursor-pointer hover:bg-indigo-50/70 transition-colors group text-left",
                    isSelected && "bg-indigo-50 border-l-2 border-indigo-600"
                  )}
                >
                  <div className="flex-1 min-w-0 pr-2">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-xs text-slate-900 truncate">
                        {vendor.name}
                      </span>
                      {vendor.defaultCategory && (
                        <Badge
                          variant="outline"
                          className="text-[9px] px-1 py-0 h-4 bg-slate-50 border-slate-200 text-slate-600 shrink-0"
                        >
                          {vendor.defaultCategory}
                        </Badge>
                      )}
                    </div>
                    {(vendor.contactPerson || vendor.phone || vendor.taxId) && (
                      <div className="flex items-center gap-2 text-[10px] text-slate-500 truncate mt-0.5">
                        {vendor.contactPerson && <span>👤 {vendor.contactPerson}</span>}
                        {vendor.phone && <span>📞 {vendor.phone}</span>}
                        {vendor.taxId && <span>MF: {vendor.taxId}</span>}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 text-slate-400 hover:text-indigo-600 hover:bg-white"
                      title="Edit vendor details"
                      onClick={(e) => handleOpenEditDialog(e, vendor)}
                    >
                      <Pencil className="h-3 w-3" />
                    </Button>
                    {isSelected && <Check className="h-4 w-4 text-indigo-600 ml-1" />}
                  </div>
                </div>
              );
            })}

            {/* If search query has no exact match */}
            {search.trim() && !hasExactMatch && (
              <div className="p-2 border-t mt-1 space-y-1 bg-slate-50/60 rounded">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full justify-start text-xs text-indigo-600 hover:text-indigo-700 bg-white"
                  onClick={() => handleOpenAddDialog(search.trim())}
                >
                  <Plus className="h-3.5 w-3.5 mr-1.5 shrink-0" />
                  Save <span className="font-bold mx-1">"{search.trim()}"</span> with details
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="w-full justify-start text-xs text-slate-600 hover:text-slate-900"
                  onClick={() => handleUseFreeText(search.trim())}
                >
                  Use "{search.trim()}" for this expense only
                </Button>
              </div>
            )}
          </ScrollArea>

          <div className="p-2 border-t bg-slate-50 flex items-center justify-between">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-xs w-full bg-white border-slate-200 hover:bg-slate-100 text-slate-700"
              onClick={() => handleOpenAddDialog()}
            >
              <Plus className="h-3.5 w-3.5 mr-1 text-indigo-600" />
              Add New Vendor
            </Button>
          </div>
        </PopoverContent>
      </Popover>

      {/* Selected Vendor Detail Preview Badge */}
      {matchedVendor && (
        <div className="flex items-center justify-between text-[11px] bg-slate-50 border border-slate-200 rounded px-2.5 py-1 text-slate-600">
          <div className="flex items-center gap-2 truncate">
            {matchedVendor.contactPerson && (
              <span className="truncate">👤 {matchedVendor.contactPerson}</span>
            )}
            {matchedVendor.phone && <span>📞 {matchedVendor.phone}</span>}
            {matchedVendor.taxId && <span className="font-mono">MF: {matchedVendor.taxId}</span>}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-5 px-1.5 text-[10px] text-indigo-600 hover:text-indigo-800"
            onClick={(e) => handleOpenEditDialog(e, matchedVendor)}
          >
            <Pencil className="h-2.5 w-2.5 mr-1" />
            Edit Info
          </Button>
        </div>
      )}

      {/* Edit / Add Vendor Dialog */}
      <VendorDialog
        isOpen={isVendorDialogOpen}
        onOpenChange={setIsVendorDialogOpen}
        vendor={editingVendor}
        initialName={initialNameForDialog}
        onVendorSaved={handleVendorSaved}
      />
    </div>
  );
}
