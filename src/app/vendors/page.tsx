'use client';

import React, { useState, useMemo } from 'react';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, orderBy, deleteDoc, doc, writeBatch, serverTimestamp, getDocs } from 'firebase/firestore';
import { Vendor, Expense, TransactionCategories } from '@/lib/types';
import PageHeader from '@/components/layout/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useToast } from '@/hooks/use-toast';
import {
  Store,
  Search,
  Plus,
  Pencil,
  Trash2,
  Phone,
  Mail,
  Globe,
  Sparkles,
  Loader2,
  Building2,
  CreditCard,
  FileText,
  ExternalLink,
  PlusCircle,
  Receipt,
  X,
  Eye,
  Calendar
} from 'lucide-react';
import { VendorDialog } from '@/components/accounting/vendor-dialog';
import { ExpenseModal } from '@/components/accounting/expense-forms';
import { format, parseISO } from 'date-fns';

export default function VendorsPage() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  // Dialog states
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedVendorForEdit, setSelectedVendorForEdit] = useState<Vendor | null>(null);
  const [isAddEditDialogOpen, setIsAddEditDialogOpen] = useState(false);
  const [deletingVendor, setDeletingVendor] = useState<Vendor | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);

  // Vendor Details & History Modal
  const [viewingVendor, setViewingVendor] = useState<Vendor | null>(null);

  // Expense modal for recording new expense directly for a vendor
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [prefilledExpense, setPrefilledExpense] = useState<Partial<Expense> | null>(null);

  // 1. Fetch Vendors
  const vendorsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'vendors'), orderBy('name', 'asc'));
  }, [firestore, user]);

  const { data: vendors, isLoading: loadingVendors } = useCollection<Vendor>(vendorsQuery);

  // 2. Fetch Expenses to calculate spend & history per vendor
  const expensesQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'expenses'), orderBy('date', 'desc'));
  }, [firestore, user]);

  const { data: expenses, isLoading: loadingExpenses } = useCollection<Expense>(expensesQuery);

  // Calculate spend stats per vendor name / vendorId
  const vendorSpendStats = useMemo(() => {
    const stats: Record<string, { totalSpend: number; count: number; lastDate?: string }> = {};
    if (!expenses) return stats;

    expenses.forEach((exp) => {
      const key = (exp.vendor || '').trim().toLowerCase();
      if (!key) return;

      if (!stats[key]) {
        stats[key] = { totalSpend: 0, count: 0, lastDate: exp.date };
      }
      stats[key].totalSpend += exp.amount || 0;
      stats[key].count += 1;
      if (!stats[key].lastDate || exp.date > stats[key].lastDate!) {
        stats[key].lastDate = exp.date;
      }
    });

    return stats;
  }, [expenses]);

  // Filtered Vendors
  const filteredVendors = useMemo(() => {
    if (!vendors) return [];
    return vendors.filter((v) => {
      // Category filter
      if (selectedCategory !== 'all') {
        if (selectedCategory === 'uncategorized') {
          if (v.defaultCategory) return false;
        } else if (v.defaultCategory !== selectedCategory) {
          return false;
        }
      }

      // Search filter
      const term = search.trim().toLowerCase();
      if (!term) return true;

      const name = (v.name || '').toLowerCase();
      const contact = (v.contactPerson || '').toLowerCase();
      const phone = (v.phone || '').toLowerCase();
      const email = (v.email || '').toLowerCase();
      const taxId = (v.taxId || '').toLowerCase();
      const cat = (v.defaultCategory || '').toLowerCase();
      const notes = (v.notes || '').toLowerCase();
      const address = (v.address || '').toLowerCase();

      return (
        name.includes(term) ||
        contact.includes(term) ||
        phone.includes(term) ||
        email.includes(term) ||
        taxId.includes(term) ||
        cat.includes(term) ||
        notes.includes(term) ||
        address.includes(term)
      );
    });
  }, [vendors, search, selectedCategory]);

  // Overall metric statistics
  const summary = useMemo(() => {
    const totalVendors = vendors?.length || 0;
    const withTaxId = (vendors || []).filter((v) => Boolean(v.taxId && v.taxId.trim())).length;
    const totalRecordedSpend = (expenses || []).reduce((acc, e) => acc + (e.amount || 0), 0);
    const uniqueCategories = new Set(
      (vendors || []).map((v) => v.defaultCategory).filter(Boolean)
    ).size;

    return { totalVendors, withTaxId, totalRecordedSpend, uniqueCategories };
  }, [vendors, expenses]);

  // Expenses for currently viewed vendor
  const viewedVendorExpenses = useMemo(() => {
    if (!viewingVendor || !expenses) return [];
    const vNameLower = viewingVendor.name.trim().toLowerCase();
    const vId = viewingVendor.id;
    return expenses.filter(
      (exp) =>
        (exp.vendorId && exp.vendorId === vId) ||
        (exp.vendor && exp.vendor.trim().toLowerCase() === vNameLower)
    );
  }, [viewingVendor, expenses]);

  // Handlers
  const handleEdit = (vendor: Vendor) => {
    setSelectedVendorForEdit(vendor);
    setIsAddEditDialogOpen(true);
  };

  const handleAddNew = () => {
    setSelectedVendorForEdit(null);
    setIsAddEditDialogOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!firestore || !deletingVendor) return;
    setIsDeleting(true);
    try {
      await deleteDoc(doc(firestore, 'vendors', deletingVendor.id));
      toast({
        title: 'Vendor Removed',
        description: `${deletingVendor.name} was removed from your directory.`,
      });
      setDeletingVendor(null);
      if (viewingVendor?.id === deletingVendor.id) {
        setViewingVendor(null);
      }
    } catch (err: any) {
      console.error('Delete vendor error:', err);
      toast({ variant: 'destructive', title: 'Error', description: err.message || 'Could not delete vendor.' });
    } finally {
      setIsDeleting(false);
    }
  };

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
          title: 'Up To Date',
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

  const handleCreateExpenseForVendor = (vendor: Vendor) => {
    setPrefilledExpense({
      vendor: vendor.name,
      vendorId: vendor.id,
      category: vendor.defaultCategory || 'Other Expense',
      date: format(new Date(), 'yyyy-MM-dd'),
      amount: 0,
      description: '',
      paymentMethod: 'Cash',
      paymentAccount: 'Cash Box',
      paidByType: 'company',
      isRecurring: false,
    });
    setIsExpenseModalOpen(true);
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Vendors & Suppliers"
        description="Manage vendor details, tax identification (Matricule Fiscal), contact info, and track expenses per vendor."
      >
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={handleScanAndImportPastVendors}
            disabled={isImporting}
            className="border-slate-200 text-xs hidden sm:flex items-center gap-1.5"
            title="Scan past expenses and import unique vendors into directory"
          >
            {isImporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5 text-amber-500" />}
            Import From Expenses
          </Button>

          <Button
            className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-md text-xs"
            onClick={handleAddNew}
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" /> Add Vendor
          </Button>
        </div>
      </PageHeader>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="border-none shadow-sm bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-2">
              <Store className="h-4 w-4 text-indigo-600" />
              Total Vendors
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-black text-slate-800">{summary.totalVendors}</div>
            <p className="text-[11px] text-slate-400 mt-0.5">Registered suppliers & payees</p>
          </CardContent>
        </Card>

        <Card className="border-none shadow-sm bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-2">
              <Building2 className="h-4 w-4 text-emerald-600" />
              Tax ID (MF) Registered
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-black text-emerald-600">{summary.withTaxId}</div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {summary.totalVendors > 0
                ? `${Math.round((summary.withTaxId / summary.totalVendors) * 100)}% compliance coverage`
                : 'No vendors recorded'}
            </p>
          </CardContent>
        </Card>

        <Card className="border-none shadow-sm bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-blue-600" />
              Active Categories
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-black text-blue-600">{summary.uniqueCategories}</div>
            <p className="text-[11px] text-slate-400 mt-0.5">Expense classification types</p>
          </CardContent>
        </Card>

        <Card className="border-none shadow-sm bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-2">
              <Receipt className="h-4 w-4 text-purple-600" />
              Total Expense Spend
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-black text-purple-600 font-mono">
              {summary.totalRecordedSpend.toLocaleString('fr-TN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} <span className="text-xs font-normal text-slate-400">TND</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">Tracked across all expenses</p>
          </CardContent>
        </Card>
      </div>

      {/* Search & Category Filter Toolbar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-3 rounded-lg shadow-sm border border-slate-100">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input
            placeholder="Search vendor name, contact person, phone, email, tax ID, notes..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-9 text-sm border-slate-200"
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Select value={selectedCategory} onValueChange={setSelectedCategory}>
            <SelectTrigger className="w-[180px] h-9 text-xs border-slate-200">
              <SelectValue placeholder="Category" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Categories</SelectItem>
              <SelectItem value="uncategorized">Uncategorized</SelectItem>
              {TransactionCategories.filter(
                (c) =>
                  c.includes('Expense') ||
                  ['Rent', 'Utilities', 'Salaries', 'Marketing', 'Office Supplies', 'Food & Snacks', 'Bank Fees', 'Repairs & Maintenance'].includes(c)
              ).map((cat) => (
                <SelectItem key={cat} value={cat}>
                  {cat}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {(search || selectedCategory !== 'all') && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearch('');
                setSelectedCategory('all');
              }}
              className="text-xs text-slate-500 hover:text-slate-800 h-9"
            >
              Reset
            </Button>
          )}
        </div>
      </div>

      {/* Vendors Table */}
      <Card className="border-none shadow-md overflow-hidden bg-white">
        <CardContent className="p-0">
          <Table>
            <TableHeader className="bg-slate-50">
              <TableRow>
                <TableHead className="font-bold text-xs">Vendor / Company</TableHead>
                <TableHead className="font-bold text-xs">Contact Person</TableHead>
                <TableHead className="font-bold text-xs">Contact Details</TableHead>
                <TableHead className="font-bold text-xs">Tax ID (MF)</TableHead>
                <TableHead className="font-bold text-xs">Default Category</TableHead>
                <TableHead className="font-bold text-xs text-right">Lifetime Spend</TableHead>
                <TableHead className="font-bold text-xs text-right pr-6">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loadingVendors && (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-12 text-slate-400 text-sm">
                    <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2 text-indigo-500" />
                    Loading vendor directory...
                  </TableCell>
                </TableRow>
              )}

              {!loadingVendors && filteredVendors.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-16 text-slate-400 text-sm">
                    {search || selectedCategory !== 'all' ? (
                      <div className="space-y-2">
                        <p>No vendors match your search criteria.</p>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setSearch('');
                            setSelectedCategory('all');
                          }}
                          className="text-xs"
                        >
                          Clear Filters
                        </Button>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <Store className="h-10 w-10 text-slate-300 mx-auto" />
                        <p className="font-medium text-slate-600">No vendors saved in your directory yet.</p>
                        <p className="text-xs text-slate-400">
                          Add your regular suppliers or import past vendors automatically from existing expenses.
                        </p>
                        <div className="flex items-center justify-center gap-2 pt-2">
                          <Button size="sm" onClick={handleAddNew} className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs">
                            <Plus className="h-3.5 w-3.5 mr-1" /> Add First Vendor
                          </Button>
                          <Button size="sm" variant="outline" onClick={handleScanAndImportPastVendors} className="text-xs">
                            <Sparkles className="h-3.5 w-3.5 mr-1 text-amber-500" /> Import From Expenses
                          </Button>
                        </div>
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              )}

              {filteredVendors.map((vendor) => {
                const stats = vendorSpendStats[vendor.name.trim().toLowerCase()] || { totalSpend: 0, count: 0 };

                return (
                  <TableRow key={vendor.id} className="hover:bg-slate-50/70 text-xs transition-colors">
                    <TableCell className="py-3">
                      <div className="font-bold text-slate-900 flex items-center gap-1.5">
                        <span
                          role="button"
                          tabIndex={0}
                          className="hover:text-indigo-600 cursor-pointer"
                          onClick={() => setViewingVendor(vendor)}
                        >
                          {vendor.name}
                        </span>
                        {vendor.website && (
                          <a
                            href={vendor.website.startsWith('http') ? vendor.website : `https://${vendor.website}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-slate-400 hover:text-indigo-600"
                            title="Visit website"
                          >
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                      {vendor.address && (
                        <div className="text-[11px] text-slate-400 mt-0.5 truncate max-w-[220px]">
                          📍 {vendor.address}
                        </div>
                      )}
                      {vendor.notes && (
                        <div className="text-[10px] text-slate-400 italic mt-0.5 truncate max-w-[220px]">
                          💬 {vendor.notes}
                        </div>
                      )}
                    </TableCell>

                    <TableCell className="text-slate-700">
                      {vendor.contactPerson ? (
                        <span>{vendor.contactPerson}</span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </TableCell>

                    <TableCell className="text-slate-600">
                      <div className="space-y-0.5">
                        {vendor.phone && (
                          <div className="flex items-center gap-1">
                            <Phone className="h-3 w-3 text-slate-400 shrink-0" />
                            <a href={`tel:${vendor.phone}`} className="hover:text-indigo-600">
                              {vendor.phone}
                            </a>
                          </div>
                        )}
                        {vendor.email && (
                          <div className="flex items-center gap-1">
                            <Mail className="h-3 w-3 text-slate-400 shrink-0" />
                            <a href={`mailto:${vendor.email}`} className="truncate max-w-[160px] hover:text-indigo-600">
                              {vendor.email}
                            </a>
                          </div>
                        )}
                        {!vendor.phone && !vendor.email && <span className="text-slate-300">—</span>}
                      </div>
                    </TableCell>

                    <TableCell className="font-mono text-slate-700">
                      {vendor.taxId ? (
                        <Badge variant="outline" className="font-mono text-[10px] bg-slate-50 border-slate-200">
                          {vendor.taxId}
                        </Badge>
                      ) : (
                        <span className="text-slate-300 font-sans">—</span>
                      )}
                    </TableCell>

                    <TableCell>
                      {vendor.defaultCategory ? (
                        <Badge variant="outline" className="text-[10px] bg-indigo-50/50 border-indigo-100 text-indigo-700">
                          {vendor.defaultCategory}
                        </Badge>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </TableCell>

                    <TableCell className="text-right font-mono">
                      {stats.count > 0 ? (
                        <div>
                          <span className="font-bold text-slate-800">
                            {stats.totalSpend.toFixed(2)}
                          </span>{' '}
                          <span className="text-[10px] text-slate-400">TND</span>
                          <div className="text-[10px] text-slate-400">
                            {stats.count} {stats.count === 1 ? 'expense' : 'expenses'}
                          </div>
                        </div>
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
                          title="View Profile & Spend History"
                          onClick={() => setViewingVendor(vendor)}
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-slate-500 hover:text-emerald-600 hover:bg-emerald-50"
                          title="Record Expense for this vendor"
                          onClick={() => handleCreateExpenseForVendor(vendor)}
                        >
                          <PlusCircle className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50"
                          title="Edit vendor details"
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
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Add / Edit Vendor Dialog */}
      <VendorDialog
        isOpen={isAddEditDialogOpen}
        onOpenChange={setIsAddEditDialogOpen}
        vendor={selectedVendorForEdit}
      />

      {/* Delete Confirmation Dialog */}
      <Dialog open={!!deletingVendor} onOpenChange={(open) => !open && setDeletingVendor(null)}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Delete Vendor</DialogTitle>
            <DialogDescription>
              Are you sure you want to remove <span className="font-semibold text-slate-900">{deletingVendor?.name}</span>?
              Existing expense records will keep their historical vendor name, but this vendor will be removed from your autocomplete directory.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-4">
            <Button variant="outline" onClick={() => setDeletingVendor(null)} disabled={isDeleting}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDeleteConfirm} disabled={isDeleting}>
              {isDeleting ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Trash2 className="h-4 w-4 mr-1" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Vendor Profile & Expense History Modal */}
      <Dialog open={!!viewingVendor} onOpenChange={(open) => !open && setViewingVendor(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col p-0 overflow-hidden">
          {viewingVendor && (
            <>
              <DialogHeader className="p-6 pb-4 border-b bg-slate-50 flex flex-row items-start justify-between">
                <div>
                  <DialogTitle className="flex items-center gap-2 text-xl font-bold">
                    <Store className="h-5 w-5 text-indigo-600" />
                    {viewingVendor.name}
                  </DialogTitle>
                  <DialogDescription className="mt-1">
                    Vendor profile, contact info, and complete expense history.
                  </DialogDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      handleEdit(viewingVendor);
                    }}
                    className="text-xs"
                  >
                    <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => {
                      const v = viewingVendor;
                      setViewingVendor(null);
                      handleCreateExpenseForVendor(v);
                    }}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
                  >
                    <PlusCircle className="h-3.5 w-3.5 mr-1" /> Add Expense
                  </Button>
                </div>
              </DialogHeader>

              {/* Vendor Metadata Details */}
              <div className="p-6 border-b bg-white grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-semibold">Contact Person</span>
                  <span className="font-medium text-slate-800">{viewingVendor.contactPerson || '—'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-semibold">Phone</span>
                  {viewingVendor.phone ? (
                    <a href={`tel:${viewingVendor.phone}`} className="font-medium text-indigo-600 hover:underline">
                      {viewingVendor.phone}
                    </a>
                  ) : (
                    <span className="text-slate-400">—</span>
                  )}
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-semibold">Email</span>
                  {viewingVendor.email ? (
                    <a href={`mailto:${viewingVendor.email}`} className="font-medium text-indigo-600 hover:underline truncate block">
                      {viewingVendor.email}
                    </a>
                  ) : (
                    <span className="text-slate-400">—</span>
                  )}
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-semibold">Tax ID / MF</span>
                  <span className="font-mono font-medium text-slate-800">{viewingVendor.taxId || '—'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-semibold">Default Category</span>
                  {viewingVendor.defaultCategory ? (
                    <Badge variant="outline" className="text-[10px] mt-0.5">
                      {viewingVendor.defaultCategory}
                    </Badge>
                  ) : (
                    <span className="text-slate-400">—</span>
                  )}
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-semibold">Website</span>
                  {viewingVendor.website ? (
                    <a
                      href={viewingVendor.website.startsWith('http') ? viewingVendor.website : `https://${viewingVendor.website}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-indigo-600 hover:underline truncate block flex items-center gap-1"
                    >
                      {viewingVendor.website} <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  ) : (
                    <span className="text-slate-400">—</span>
                  )}
                </div>
                {viewingVendor.address && (
                  <div className="col-span-2 sm:col-span-3">
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">Address</span>
                    <span className="text-slate-700">{viewingVendor.address}</span>
                  </div>
                )}
                {viewingVendor.notes && (
                  <div className="col-span-2 sm:col-span-3">
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">Notes / Account Info</span>
                    <p className="text-slate-700 bg-slate-50 p-2 rounded text-xs mt-0.5">{viewingVendor.notes}</p>
                  </div>
                )}
              </div>

              {/* Expense History Header */}
              <div className="px-6 py-3 bg-slate-100 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                  <Receipt className="h-4 w-4 text-slate-500" />
                  Expenses History ({viewedVendorExpenses.length})
                </span>
                <span className="text-xs font-mono font-black text-indigo-700">
                  Total: {viewedVendorExpenses.reduce((sum, e) => sum + (e.amount || 0), 0).toFixed(2)} TND
                </span>
              </div>

              {/* Expense History List */}
              <div className="flex-1 overflow-y-auto">
                {viewedVendorExpenses.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400">
                    No expenses have been recorded for {viewingVendor.name} yet.
                  </div>
                ) : (
                  <Table>
                    <TableHeader className="bg-slate-50">
                      <TableRow>
                        <TableHead className="text-xs font-bold">Date</TableHead>
                        <TableHead className="text-xs font-bold">Description</TableHead>
                        <TableHead className="text-xs font-bold">Category</TableHead>
                        <TableHead className="text-xs font-bold">Account / Method</TableHead>
                        <TableHead className="text-xs font-bold text-right">Amount (TTC)</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {viewedVendorExpenses.map((exp) => (
                        <TableRow key={exp.id} className="text-xs hover:bg-slate-50/70">
                          <TableCell className="font-medium text-slate-600">
                            {format(parseISO(exp.date), 'MMM d, yyyy')}
                          </TableCell>
                          <TableCell>
                            <div className="font-semibold text-slate-800">{exp.description}</div>
                            {exp.receiptUrl && (
                              <a
                                href={exp.receiptUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[10px] text-indigo-600 hover:underline flex items-center gap-1 mt-0.5"
                              >
                                <ExternalLink className="h-2.5 w-2.5" /> View Receipt
                              </a>
                            )}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="text-[9px]">
                              {exp.category}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-slate-500 text-[11px]">
                            {exp.paymentAccount} ({exp.paymentMethod})
                          </TableCell>
                          <TableCell className="text-right font-mono font-bold text-slate-800">
                            {exp.amount.toFixed(2)} TND
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </div>

              <DialogFooter className="p-4 border-t bg-slate-50">
                <Button variant="outline" size="sm" onClick={() => setViewingVendor(null)}>
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Expense Modal */}
      <ExpenseModal
        assets={undefined}
        isOpen={isExpenseModalOpen}
        onOpenChange={setIsExpenseModalOpen}
        expense={prefilledExpense as Expense}
        mode="create"
      />
    </div>
  );
}
