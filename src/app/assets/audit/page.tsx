'use client';

import { useState, useMemo, useRef, useEffect } from 'react';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, orderBy, addDoc, doc, writeBatch, serverTimestamp } from 'firebase/firestore';
import { format, differenceInDays, parseISO, differenceInMonths, isAfter } from 'date-fns';
import { cn } from '@/lib/utils';
import { Asset, AssetCategory, AssetCategories, AssetCondition, AssetConditions } from '@/lib/types';
import PageHeader from '@/components/layout/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { useToast } from '@/hooks/use-toast';
import { ArrowLeft, Search, Check, ClipboardList, Plus, Trash2, Loader2, AlertCircle, RefreshCw, MapPin } from 'lucide-react';
import Link from 'next/link';

// Segmented colors for conditions
const CONDITION_COLORS: Record<AssetCondition, { bg: string; text: string; border: string }> = {
  Excellent: { bg: 'bg-emerald-50 hover:bg-emerald-100', text: 'text-emerald-700', border: 'border-emerald-200' },
  Good: { bg: 'bg-blue-50 hover:bg-blue-100', text: 'text-blue-700', border: 'border-blue-200' },
  Fair: { bg: 'bg-amber-50 hover:bg-amber-100', text: 'text-amber-700', border: 'border-amber-200' },
  Poor: { bg: 'bg-rose-50 hover:bg-rose-100', text: 'text-rose-700', border: 'border-rose-200' },
  Disposed: { bg: 'bg-slate-100 hover:bg-slate-200', text: 'text-slate-700', border: 'border-slate-300' },
};

const CONDITION_ACTIVE_COLORS: Record<AssetCondition, string> = {
  Excellent: 'bg-emerald-600 text-white border-emerald-600',
  Good: 'bg-blue-600 text-white border-blue-600',
  Fair: 'bg-amber-500 text-white border-amber-500',
  Poor: 'bg-rose-600 text-white border-rose-600',
  Disposed: 'bg-slate-700 text-white border-slate-700',
};

const calculateDepreciation = (asset: Asset, targetDate: Date = new Date()) => {
  if (!asset.purchaseDate) {
    return { accumulated: 0, bookValue: Number(asset.purchaseCost) || 0, annual: 0 };
  }
  const purchaseDate = parseISO(asset.purchaseDate);
  if (isNaN(purchaseDate.getTime())) {
    return { accumulated: 0, bookValue: Number(asset.purchaseCost) || 0, annual: 0 };
  }
  const cost = Number(asset.purchaseCost) || 0;
  const salvage = Number(asset.salvageValue) || 0;
  const life = Math.max(1, Number(asset.usefulLifeYears) || 5);
  const method = asset.depreciationMethod || 'straight_line';
  const impairment = Number(asset.impairmentLoss) || 0;

  if (isAfter(purchaseDate, targetDate)) {
    const annual = method === 'straight_line' ? (cost - salvage) / life : (cost * (2 / life));
    return { accumulated: 0, bookValue: cost - impairment, annual: Math.round(annual * 100) / 100 };
  }

  if (method === 'declining_balance') {
    // Double-declining balance
    const rate = 2 / life;
    let bookValue = cost;
    const elapsedYears = Math.min(differenceInMonths(targetDate, purchaseDate) / 12, life);
    const fullYears = Math.floor(elapsedYears);
    
    for (let i = 0; i < fullYears; i++) {
      const yearDep = bookValue * rate;
      bookValue = Math.max(salvage, bookValue - yearDep);
    }
    // Partial year
    const partialMonths = (elapsedYears - fullYears) * 12;
    if (partialMonths > 0 && bookValue > salvage) {
      const partialDep = (bookValue * rate / 12) * partialMonths;
      bookValue = Math.max(salvage, bookValue - partialDep);
    }
    
    const accumulated = cost - bookValue;
    const annual = bookValue > salvage ? bookValue * rate : 0;
    const finalBookValue = Math.max(salvage, bookValue - impairment);
    
    return {
      accumulated: Math.round(accumulated * 100) / 100,
      bookValue: Math.round(finalBookValue * 100) / 100,
      annual: Math.round(annual * 100) / 100
    };
  }

  // Straight-line (default)
  const annualDepreciation = (cost - salvage) / life;
  const totalMonths = life * 12;
  const elapsedMonths = Math.min(differenceInMonths(targetDate, purchaseDate), totalMonths);
  
  const accumulated = (annualDepreciation / 12) * elapsedMonths;
  const bookValue = Math.max(salvage, cost - accumulated - impairment);

  return { 
    accumulated: Math.round(accumulated * 100) / 100, 
    bookValue: Math.round(bookValue * 100) / 100, 
    annual: Math.round(annualDepreciation * 100) / 100 
  };
};

interface DraftEdit {
  condition?: AssetCondition;
  location?: string;
  notes?: string;
  verified: boolean;
}

interface NewUnregisteredAsset {
  tempId: string;
  name: string;
  category: AssetCategory;
  assetTag?: string;
  serialNumber?: string;
  location?: string;
  condition: AssetCondition;
  notes?: string;
  purchaseCost: number;
}

export default function AssetAuditPage() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  // Load active assets
  const assetsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'assets'), orderBy('purchaseDate', 'desc'));
  }, [firestore, user]);

  const { data: allAssets, isLoading } = useCollection<Asset>(assetsQuery);

  // States
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unverified' | 'poor-condition'>('all');
  const [edits, setEdits] = useState<Record<string, DraftEdit>>({});
  const [newAssets, setNewAssets] = useState<NewUnregisteredAsset[]>([]);
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [isSubmitConfirmOpen, setIsSubmitConfirmOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // For the Quick-Add Asset Form
  const [newAssetName, setNewAssetName] = useState('');
  const [newAssetCategory, setNewAssetCategory] = useState<AssetCategory>('Furniture');
  const [newAssetTag, setNewAssetTag] = useState('');
  const [newAssetSerial, setNewAssetSerial] = useState('');
  const [newAssetLocation, setNewAssetLocation] = useState('');
  const [newAssetCondition, setNewAssetCondition] = useState<AssetCondition>('Good');
  const [newAssetNotes, setNewAssetNotes] = useState('');
  const [newAssetCost, setNewAssetCost] = useState('0');

  // Filter out archived/disposed assets by default unless explicitly searching/viewing
  const activeAssets = useMemo(() => {
    if (!allAssets) return [];
    return allAssets.filter(a => !a.isArchived && a.condition !== 'Disposed');
  }, [allAssets]);

  // Extract unique locations for suggestions datalist
  const uniqueLocations = useMemo(() => {
    const locSet = new Set<string>();
    activeAssets.forEach(a => {
      if (a.location && a.location.trim()) {
        locSet.add(a.location.trim());
      }
    });
    newAssets.forEach(a => {
      if (a.location && a.location.trim()) {
        locSet.add(a.location.trim());
      }
    });
    return Array.from(locSet).sort();
  }, [activeAssets, newAssets]);

  // Filter lists based on search, category, and status filter
  const filteredAssets = useMemo(() => {
    let list = [...activeAssets];

    // Search filter
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        a =>
          a.name.toLowerCase().includes(q) ||
          (a.assetTag || '').toLowerCase().includes(q) ||
          (a.serialNumber || '').toLowerCase().includes(q) ||
          (a.location || '').toLowerCase().includes(q)
      );
    }

    // Category filter
    if (selectedCategory !== 'All') {
      list = list.filter(a => a.category === selectedCategory);
    }

    // Status filter
    if (statusFilter === 'unverified') {
      // Unverified in 30 days or never verified
      const today = new Date();
      list = list.filter(a => {
        if (!a.lastVerifiedDate) return true;
        const days = differenceInDays(today, parseISO(a.lastVerifiedDate));
        return days >= 30;
      });
    } else if (statusFilter === 'poor-condition') {
      list = list.filter(a => ['Poor', 'Fair'].includes(a.condition));
    }

    return list;
  }, [activeAssets, search, selectedCategory, statusFilter]);

  // Filtered new assets list (shows at the top)
  const filteredNewAssets = useMemo(() => {
    let list = [...newAssets];
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        a =>
          a.name.toLowerCase().includes(q) ||
          (a.assetTag || '').toLowerCase().includes(q) ||
          (a.serialNumber || '').toLowerCase().includes(q) ||
          (a.location || '').toLowerCase().includes(q)
      );
    }
    if (selectedCategory !== 'All') {
      list = list.filter(a => a.category === selectedCategory);
    }
    return list;
  }, [newAssets, search, selectedCategory]);

  // Handle single field change for existing assets
  const handleEditChange = (assetId: string, field: keyof DraftEdit, value: any) => {
    setEdits(prev => {
      const current = prev[assetId] || { verified: false };
      const updated = { ...current, [field]: value };
      
      // Auto-verify if condition, location, or notes change
      if (field === 'condition' || field === 'location' || field === 'notes') {
        updated.verified = true;
      }
      return { ...prev, [assetId]: updated };
    });
  };

  // Toggle verification checkbox
  const handleToggleVerify = (assetId: string, checked: boolean) => {
    setEdits(prev => {
      const current = prev[assetId] || { verified: false };
      return {
        ...prev,
        [assetId]: {
          ...current,
          verified: checked,
        },
      };
    });
  };

  // Fast verify with current values
  const handleQuickVerify = (assetId: string) => {
    setEdits(prev => {
      const current = prev[assetId] || { verified: false };
      return {
        ...prev,
        [assetId]: {
          ...current,
          verified: true,
        },
      };
    });
  };

  // Bulk actions
  const handleVerifyAllVisible = () => {
    setEdits(prev => {
      const updated = { ...prev };
      filteredAssets.forEach(a => {
        updated[a.id] = {
          ...(updated[a.id] || {}),
          verified: true,
        };
      });
      return updated;
    });
    toast({
      title: 'Bulk Action',
      description: `Marked all ${filteredAssets.length} visible assets as verified.`,
    });
  };

  const handleClearDrafts = () => {
    if (Object.keys(edits).length === 0 && newAssets.length === 0) return;
    if (window.confirm('Are you sure you want to clear all your current draft audits and newly added assets?')) {
      setEdits({});
      setNewAssets([]);
      toast({
        title: 'Drafts Cleared',
        description: 'All local edits have been reset.',
      });
    }
  };

  // Handle Quick-Add submit (adds to local state array)
  const handleAddAssetLocal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAssetName.trim()) {
      toast({
        variant: 'destructive',
        title: 'Error',
        description: 'Asset Name is required.',
      });
      return;
    }

    const newLocal: NewUnregisteredAsset = {
      tempId: `temp-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
      name: newAssetName.trim(),
      category: newAssetCategory,
      assetTag: newAssetTag.trim() || undefined,
      serialNumber: newAssetSerial.trim() || undefined,
      location: newAssetLocation.trim() || undefined,
      condition: newAssetCondition,
      notes: newAssetNotes.trim() || undefined,
      purchaseCost: parseFloat(newAssetCost) || 0,
    };

    setNewAssets(prev => [newLocal, ...prev]);
    setIsAddDialogOpen(false);
    toast({
      title: 'Asset Added',
      description: `"${newAssetName}" added to draft list. Save changes to save permanently.`,
    });

    // Reset Form
    setNewAssetName('');
    setNewAssetCategory('Furniture');
    setNewAssetTag('');
    setNewAssetSerial('');
    setNewAssetLocation('');
    setNewAssetCondition('Good');
    setNewAssetNotes('');
    setNewAssetCost('0');
  };

  // Remove local unregistered asset
  const handleRemoveNewAsset = (tempId: string) => {
    setNewAssets(prev => prev.filter(a => a.tempId !== tempId));
  };

  // Calculate modifications summary
  const summary = useMemo(() => {
    const verifiedIds = Object.keys(edits).filter(id => edits[id].verified);
    
    // Total updates
    let updateCount = verifiedIds.length;
    let createCount = newAssets.length;

    return {
      updateCount,
      createCount,
      totalChanges: updateCount + createCount,
      verifiedIds,
    };
  }, [edits, newAssets]);

  // Submit verification batch to Firestore
  const handleSubmitAudit = async () => {
    if (!firestore || !user) return;
    setIsSubmitting(true);

    try {
      const batch = writeBatch(firestore);
      const todayString = format(new Date(), 'yyyy-MM-dd');

      // 1. Process Updates for existing verified assets
      for (const assetId of summary.verifiedIds) {
        const originalAsset = activeAssets.find(a => a.id === assetId);
        if (!originalAsset) continue;

        const draft = edits[assetId];
        const updatedFields: Partial<Asset> = {
          lastVerifiedDate: todayString,
        };

        const changes: Record<string, { from: any; to: any }> = {};

        // Track verified status change
        changes['lastVerifiedDate'] = { from: originalAsset.lastVerifiedDate || 'Never', to: todayString };

        if (draft.condition && draft.condition !== originalAsset.condition) {
          updatedFields.condition = draft.condition;
          changes['condition'] = { from: originalAsset.condition, to: draft.condition };
        }

        if (draft.location !== undefined && draft.location !== originalAsset.location) {
          updatedFields.location = draft.location;
          changes['location'] = { from: originalAsset.location || 'Unassigned', to: draft.location };
        }

        if (draft.notes !== undefined && draft.notes !== originalAsset.notes) {
          updatedFields.notes = draft.notes;
          changes['notes'] = { from: originalAsset.notes || '', to: draft.notes };
        }

        // Apply update to batch
        const assetRef = doc(firestore, 'assets', assetId);
        batch.update(assetRef, updatedFields);

        // Log history entry in subcollection
        const historyRef = doc(collection(firestore, 'assets', assetId, 'history'));
        batch.set(historyRef, {
          assetId,
          action: 'verified',
          timestamp: serverTimestamp(),
          userId: user.uid,
          userName: user.displayName || user.email || 'Unknown',
          changes,
          note: draft.notes || 'Asset physically verified.',
        });
      }

      // 2. Process Creations for new unregistered assets
      for (const newAsset of newAssets) {
        const newAssetRef = doc(collection(firestore, 'assets'));
        const assetData: Omit<Asset, 'id'> = {
          name: newAsset.name,
          category: newAsset.category,
          purchaseDate: todayString,
          purchaseCost: newAsset.purchaseCost,
          salvageValue: 0,
          usefulLifeYears: 5,
          depreciationMethod: 'straight_line',
          serialNumber: newAsset.serialNumber,
          location: newAsset.location,
          condition: newAsset.condition,
          notes: newAsset.notes,
          assetTag: newAsset.assetTag,
          lastVerifiedDate: todayString,
          createdAt: serverTimestamp(),
        };

        batch.set(newAssetRef, assetData);

        // Log history entry for creation in subcollection
        const historyRef = doc(collection(firestore, 'assets', newAssetRef.id, 'history'));
        batch.set(historyRef, {
          assetId: newAssetRef.id,
          action: 'created',
          timestamp: serverTimestamp(),
          userId: user.uid,
          userName: user.displayName || user.email || 'Unknown',
          changes: null,
          note: 'Asset discovered and logged during inventory audit.',
        });
      }

      // Commit transaction
      await batch.commit();

      toast({
        title: 'Audit Saved Successfully',
        description: `Updated ${summary.updateCount} assets and logged ${summary.createCount} new assets.`,
      });

      // Clear local states
      setEdits({});
      setNewAssets([]);
      setIsSubmitConfirmOpen(false);

    } catch (e: any) {
      console.error(e);
      toast({
        variant: 'destructive',
        title: 'Submission Error',
        description: e.message || 'An error occurred while submitting the audit.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Keyboard navigation helper: Pressing enter in inputs focuses next row's inputs
  const handleKeyDown = (e: React.KeyboardEvent, index: number, fieldName: 'location' | 'notes') => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const nextInput = document.querySelector(`[data-index="${index + 1}-${fieldName}"]`) as HTMLInputElement | HTMLTextAreaElement | null;
      if (nextInput) {
        nextInput.focus();
        nextInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  };

  return (
    <div className="flex flex-col gap-6 max-h-screen">
      {/* Autocomplete Datalist */}
      <datalist id="audit-locations">
        {uniqueLocations.map(loc => (
          <option key={loc} value={loc} />
        ))}
      </datalist>

      {/* Sticky Header Panel */}
      <div className="sticky top-0 z-30 bg-slate-900/90 backdrop-blur-md border border-slate-800 rounded-xl p-4 md:p-6 shadow-2xl text-slate-100 flex flex-col gap-4">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div className="flex items-center gap-3">
            <Link href="/assets">
              <Button variant="ghost" size="icon" className="h-10 w-10 text-slate-400 hover:text-slate-100 hover:bg-slate-800 rounded-full">
                <ArrowLeft className="h-5 w-5" />
              </Button>
            </Link>
            <div>
              <h1 className="text-xl md:text-2xl font-black tracking-tight flex items-center gap-2">
                <ClipboardList className="h-6 w-6 text-indigo-400" /> Physical Asset Audit
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">Speed audit mode for tablets. Tap verify or change values to queue updates.</p>
            </div>
          </div>

          <div className="flex gap-2 w-full md:w-auto">
            <Button
              variant="outline"
              onClick={handleClearDrafts}
              disabled={summary.totalChanges === 0}
              className="flex-1 md:flex-none border-slate-700 text-slate-300 hover:bg-slate-800 hover:text-white h-11"
            >
              Clear Local Logs
            </Button>
            <Dialog open={isSubmitConfirmOpen} onOpenChange={setIsSubmitConfirmOpen}>
              <Button
                disabled={summary.totalChanges === 0}
                onClick={() => setIsSubmitConfirmOpen(true)}
                className="flex-1 md:flex-none bg-indigo-600 hover:bg-indigo-700 text-white font-bold h-11 px-6 shadow-indigo-600/20 shadow-md relative"
              >
                Submit Audit
                {summary.totalChanges > 0 && (
                  <span className="absolute -top-2 -right-2 px-2 py-0.5 text-[10px] bg-emerald-500 text-white rounded-full font-black animate-pulse border-2 border-slate-900">
                    {summary.totalChanges}
                  </span>
                )}
              </Button>
              <DialogContent className="max-w-md bg-slate-900 border-slate-800 text-slate-100">
                <DialogHeader>
                  <DialogTitle className="text-lg font-bold">Confirm Audit Submission</DialogTitle>
                  <DialogDescription className="text-slate-400 text-sm mt-1">
                    You are submitting a partial audit. Only the specified changes will be committed.
                  </DialogDescription>
                </DialogHeader>
                <div className="py-4 space-y-3">
                  <div className="flex justify-between items-center bg-slate-800/50 p-3 rounded-lg border border-slate-800">
                    <span className="text-sm text-slate-300">Assets Verified/Updated:</span>
                    <Badge className="bg-indigo-600 font-bold">{summary.updateCount}</Badge>
                  </div>
                  <div className="flex justify-between items-center bg-slate-800/50 p-3 rounded-lg border border-slate-800">
                    <span className="text-sm text-slate-300">New Assets Discovered:</span>
                    <Badge className="bg-blue-600 font-bold">{summary.createCount}</Badge>
                  </div>
                  <div className="text-xs text-amber-500 bg-amber-500/10 border border-amber-500/20 p-3 rounded-lg flex gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>Any unmodified items will remain in their current state and will not have their verification timestamp updated.</span>
                  </div>
                </div>
                <DialogFooter className="gap-2">
                  <Button variant="outline" onClick={() => setIsSubmitConfirmOpen(false)} className="border-slate-700 text-slate-300 hover:bg-slate-800">
                    Cancel
                  </Button>
                  <Button
                    onClick={handleSubmitAudit}
                    disabled={isSubmitting}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
                  >
                    {isSubmitting ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Check className="h-4 w-4 mr-2" />}
                    Confirm & Save
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </div>

        {/* Filters & Add Row */}
        <div className="flex flex-col lg:flex-row gap-3 pt-2 border-t border-slate-800">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-3 h-5 w-5 text-slate-500" />
            <Input
              type="text"
              placeholder="Search Tag, Name, Location..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-10 bg-slate-800/60 border-slate-700 text-slate-100 placeholder-slate-500 h-11 text-base focus-visible:ring-indigo-500"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {/* Category selection scroll box */}
            <select
              value={selectedCategory}
              onChange={e => setSelectedCategory(e.target.value)}
              className="bg-slate-800 border border-slate-700 text-slate-200 h-11 px-3 rounded-md text-sm focus-visible:ring-indigo-500 focus-visible:outline-none"
            >
              <option value="All">All Categories</option>
              {AssetCategories.map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>

            {/* Quick Status Filters */}
            <div className="flex bg-slate-800 border border-slate-700 p-1 rounded-lg">
              <Button
                variant={statusFilter === 'all' ? 'default' : 'ghost'}
                size="sm"
                className={cn('text-xs h-8 px-3 rounded-md', statusFilter === 'all' ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:bg-slate-700')}
                onClick={() => setStatusFilter('all')}
              >
                All
              </Button>
              <Button
                variant={statusFilter === 'unverified' ? 'default' : 'ghost'}
                size="sm"
                className={cn('text-xs h-8 px-3 rounded-md', statusFilter === 'unverified' ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:bg-slate-700')}
                onClick={() => setStatusFilter('unverified')}
              >
                Unverified 30d+
              </Button>
              <Button
                variant={statusFilter === 'poor-condition' ? 'default' : 'ghost'}
                size="sm"
                className={cn('text-xs h-8 px-3 rounded-md', statusFilter === 'poor-condition' ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:bg-slate-700')}
                onClick={() => setStatusFilter('poor-condition')}
              >
                Poor/Fair
              </Button>
            </div>

            {/* Verify all visible */}
            <Button
              variant="outline"
              size="sm"
              onClick={handleVerifyAllVisible}
              disabled={filteredAssets.length === 0}
              className="border-slate-700 text-slate-300 hover:bg-slate-800 h-11"
            >
              <Check className="h-4 w-4 mr-1.5 text-emerald-400" /> Verify Visible ({filteredAssets.length})
            </Button>

            {/* Add unregistered asset */}
            <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
              <DialogTrigger asChild>
                <Button className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold h-11">
                  <Plus className="h-5 w-5 mr-1.5" /> Add Unregistered
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-lg bg-slate-900 border-slate-800 text-slate-100">
                <DialogHeader>
                  <DialogTitle className="text-lg font-bold">Register Discovered Asset</DialogTitle>
                  <DialogDescription className="text-slate-400 text-sm">
                    Enter basic details. Only Name and Category are required. This will be created on submit.
                  </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleAddAssetLocal} className="space-y-4 pt-2">
                  <div className="max-h-[60vh] overflow-y-auto pr-2 space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1.5 col-span-2">
                        <Label htmlFor="name" className="text-sm font-semibold">Asset Name *</Label>
                        <Input
                          id="name"
                          required
                          placeholder="e.g. Dell Monitor 24\"
                          value={newAssetName}
                          onChange={e => setNewAssetName(e.target.value)}
                          className="bg-slate-800 border-slate-700 text-white h-11"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="category" className="text-sm font-semibold">Category *</Label>
                        <select
                          id="category"
                          value={newAssetCategory}
                          onChange={e => setNewAssetCategory(e.target.value as AssetCategory)}
                          className="w-full bg-slate-800 border border-slate-700 text-white h-11 px-3 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        >
                          {AssetCategories.map(cat => (
                            <option key={cat} value={cat}>{cat}</option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="assetTag" className="text-sm font-semibold">Asset Tag / Sticker ID</Label>
                        <Input
                          id="assetTag"
                          placeholder="e.g. TAG-2093"
                          value={newAssetTag}
                          onChange={e => setNewAssetTag(e.target.value)}
                          className="bg-slate-800 border-slate-700 text-white h-11"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="serial" className="text-sm font-semibold">Serial Number</Label>
                        <Input
                          id="serial"
                          placeholder="Manufacturer S/N"
                          value={newAssetSerial}
                          onChange={e => setNewAssetSerial(e.target.value)}
                          className="bg-slate-800 border-slate-700 text-white h-11"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="location" className="text-sm font-semibold">Location</Label>
                        <Input
                          id="location"
                          list="audit-locations"
                          placeholder="e.g. Open Space A"
                          value={newAssetLocation}
                          onChange={e => setNewAssetLocation(e.target.value)}
                          className="bg-slate-800 border-slate-700 text-white h-11"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="cost" className="text-sm font-semibold">Purchase Cost (TND)</Label>
                        <Input
                          id="cost"
                          type="number"
                          step="0.01"
                          value={newAssetCost}
                          onChange={e => setNewAssetCost(e.target.value)}
                          className="bg-slate-800 border-slate-700 text-white h-11"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="condition" className="text-sm font-semibold">Condition</Label>
                        <select
                          id="condition"
                          value={newAssetCondition}
                          onChange={e => setNewAssetCondition(e.target.value as AssetCondition)}
                          className="w-full bg-slate-800 border border-slate-700 text-white h-11 px-3 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        >
                          {AssetConditions.map(cond => (
                            <option key={cond} value={cond}>{cond}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="notes" className="text-sm font-semibold">Notes</Label>
                      <Textarea
                        id="notes"
                        placeholder="Add any verification comments..."
                        value={newAssetNotes}
                        onChange={e => setNewAssetNotes(e.target.value)}
                        className="bg-slate-800 border-slate-700 text-white min-h-[80px]"
                      />
                    </div>
                  </div>
                  <DialogFooter className="pt-2 gap-2">
                    <Button type="button" variant="outline" onClick={() => setIsAddDialogOpen(false)} className="border-slate-700 text-slate-300 hover:bg-slate-800">
                      Cancel
                    </Button>
                    <Button type="submit" className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold">
                      Add to Audit
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </div>

      {/* Main Audit Scrollable Container */}
      <div className="flex-1 overflow-y-auto px-1 pb-20">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-20 text-slate-400 italic gap-3">
            <RefreshCw className="h-8 w-8 animate-spin text-indigo-500" />
            <span>Loading active business assets...</span>
          </div>
        ) : filteredAssets.length === 0 && filteredNewAssets.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 bg-slate-50 border border-slate-200 border-dashed rounded-xl text-slate-500 gap-3">
            <ClipboardList className="h-10 w-10 text-slate-300" />
            <p className="font-medium text-base">No assets match your search or filters.</p>
            <p className="text-xs text-slate-400">Try adjusting your filters or search query above.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* NEW/UNREGISTERED ASSETS SECTION */}
            {filteredNewAssets.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 px-1">
                  <Badge className="bg-blue-600 hover:bg-blue-600 font-bold uppercase tracking-wider text-[10px]">Unsaved Discovered Assets</Badge>
                  <span className="text-xs text-slate-500 font-bold">{filteredNewAssets.length} items</span>
                </div>

                {filteredNewAssets.map((asset, index) => (
                  <Card
                    key={asset.tempId}
                    className="border-2 border-blue-200 bg-blue-50/50 shadow-md relative overflow-hidden transition-all duration-200"
                  >
                    <CardContent className="p-4 md:p-5 flex flex-col md:flex-row md:items-center gap-4">
                      {/* Left: Info */}
                      <div className="flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-extrabold text-slate-800 text-lg leading-tight">{asset.name}</span>
                          <Badge variant="outline" className="border-blue-300 text-blue-800 bg-blue-100 font-bold text-[10px]">
                            {asset.category}
                          </Badge>
                          {asset.assetTag && (
                            <Badge variant="outline" className="font-mono text-slate-600 border-slate-300 bg-white text-[10px]">
                              TAG: {asset.assetTag}
                            </Badge>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-slate-600">
                          {asset.location && (
                            <span className="flex items-center gap-1">
                              <MapPin className="h-3.5 w-3.5 text-slate-400" /> {asset.location}
                            </span>
                          )}
                          <span>Condition: {asset.condition}</span>
                          {asset.purchaseCost > 0 && <span>Cost: {asset.purchaseCost.toFixed(2)} TND</span>}
                        </div>

                        {asset.notes && (
                          <div className="text-xs text-slate-500 bg-white/70 p-2 rounded border border-blue-100 italic leading-snug">
                            {asset.notes}
                          </div>
                        )}
                      </div>

                      {/* Right: Actions */}
                      <div className="flex items-center justify-end border-t md:border-t-0 pt-3 md:pt-0 border-blue-100">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleRemoveNewAsset(asset.tempId)}
                          className="h-11 w-11 text-rose-500 hover:text-rose-700 hover:bg-rose-100 rounded-full"
                        >
                          <Trash2 className="h-5 w-5" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}

            {/* EXISTING ACTIVE ASSETS SECTION */}
            <div className="space-y-3.5">
              {filteredNewAssets.length > 0 && <div className="border-t border-slate-200 my-4" />}
              <div className="flex items-center gap-2 px-1">
                <Badge variant="secondary" className="font-bold uppercase tracking-wider text-[10px]">Existing Register Assets</Badge>
                <span className="text-xs text-slate-500 font-bold">{filteredAssets.length} items</span>
              </div>

              {filteredAssets.map((asset, index) => {
                const draft = edits[asset.id];
                const isVerified = draft?.verified || false;
                const activeCondition = draft?.condition || asset.condition;
                const activeLocation = draft?.location !== undefined ? draft.location : (asset.location || '');
                const activeNotes = draft?.notes !== undefined ? draft.notes : (asset.notes || '');

                return (
                  <Card
                    key={asset.id}
                    className={cn(
                      'border bg-white shadow-sm transition-all duration-200 relative overflow-hidden',
                      isVerified ? 'border-emerald-300 shadow-md bg-emerald-50/20' : 'border-slate-200 hover:border-slate-300'
                    )}
                  >
                    {/* Status accent side bar */}
                    <div
                      className={cn(
                        'absolute left-0 top-0 bottom-0 w-1.5 transition-colors',
                        isVerified ? 'bg-emerald-500' : 'bg-slate-300'
                      )}
                    />

                    <CardContent className="p-4 md:p-5 pl-4 md:pl-6 space-y-4">
                      {/* Row Header: Label / Status */}
                      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-extrabold text-slate-800 text-lg leading-tight">{asset.name}</span>
                            <Badge variant="outline" className="font-bold border-slate-200 bg-slate-50 text-[10px]">
                              {asset.category}
                            </Badge>
                            {asset.assetTag ? (
                              <Badge variant="outline" className="font-mono text-indigo-700 border-indigo-100 bg-indigo-50 font-bold text-[10px]">
                                {asset.assetTag}
                              </Badge>
                            ) : (
                              <span className="text-slate-300 text-[10px] italic">No ID Tag</span>
                            )}
                          </div>
                          <div className="text-xs font-semibold text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5">
                            <span>S/N: {asset.serialNumber || 'N/A'}</span>
                            <span>•</span>
                            <span>Verified: {asset.lastVerifiedDate ? format(parseISO(asset.lastVerifiedDate), 'MMM d, yyyy') : 'Never'}</span>
                            <span>•</span>
                            <span>Book Value: {calculateDepreciation(asset).bookValue.toFixed(2)} TND</span>
                          </div>
                        </div>

                        {/* Top Right Quick Actions */}
                        <div className="flex items-center gap-2 self-stretch md:self-auto justify-between md:justify-end border-t md:border-t-0 pt-2.5 md:pt-0 border-slate-100">
                          <div className="flex items-center gap-2">
                            <Checkbox
                              id={`verify-${asset.id}`}
                              checked={isVerified}
                              onCheckedChange={checked => handleToggleVerify(asset.id, !!checked)}
                              className="h-6 w-6 border-slate-300 rounded focus:ring-indigo-500 data-[state=checked]:bg-emerald-600 data-[state=checked]:border-emerald-600"
                            />
                            <Label htmlFor={`verify-${asset.id}`} className="text-sm font-bold text-slate-700 cursor-pointer select-none">
                              Verified
                            </Label>
                          </div>

                          {!isVerified && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleQuickVerify(asset.id)}
                              className="h-10 px-4 font-bold border-indigo-200 text-indigo-700 hover:bg-indigo-50 bg-indigo-50/30"
                            >
                              <Check className="h-4 w-4 mr-1.5 text-indigo-600" /> Quick Verify
                            </Button>
                          )}
                        </div>
                      </div>

                      {/* Expandable/Configurable Section */}
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 border-t border-slate-100/80 pt-4">
                        {/* 1. Condition Buttons (6 Columns) */}
                        <div className="md:col-span-6 space-y-1.5">
                          <Label className="text-xs uppercase font-extrabold text-slate-400 tracking-wider">Physical Condition</Label>
                          <div className="grid grid-cols-5 gap-1.5">
                            {AssetConditions.map(cond => {
                              const isActive = activeCondition === cond;
                              const colors = CONDITION_COLORS[cond];
                              const activeColor = CONDITION_ACTIVE_COLORS[cond];

                              return (
                                <button
                                  key={cond}
                                  type="button"
                                  onClick={() => handleEditChange(asset.id, 'condition', cond)}
                                  className={cn(
                                    'h-12 text-xs font-bold border rounded-lg transition-all flex flex-col items-center justify-center shadow-sm active:scale-95',
                                    isActive ? activeColor : cn('bg-white text-slate-600 border-slate-200', colors.bg)
                                  )}
                                >
                                  {cond}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* 2. Location Autocomplete Input (3 Columns) */}
                        <div className="md:col-span-3 space-y-1.5">
                          <Label className="text-xs uppercase font-extrabold text-slate-400 tracking-wider">Location</Label>
                          <div className="relative">
                            <Input
                              type="text"
                              list="audit-locations"
                              value={activeLocation}
                              data-index={`${index}-location`}
                              onKeyDown={e => handleKeyDown(e, index, 'location')}
                              onChange={e => handleEditChange(asset.id, 'location', e.target.value)}
                              placeholder="Assign Location"
                              className="bg-white border-slate-200 text-slate-800 text-sm font-semibold h-12 focus-visible:ring-indigo-500"
                            />
                            <MapPin className="absolute right-3 top-3.5 h-5 w-5 text-slate-400 pointer-events-none" />
                          </div>
                        </div>

                        {/* 3. Notes (3 Columns) */}
                        <div className="md:col-span-3 space-y-1.5">
                          <Label className="text-xs uppercase font-extrabold text-slate-400 tracking-wider">Verification Notes</Label>
                          <Input
                            type="text"
                            value={activeNotes}
                            data-index={`${index}-notes`}
                            onKeyDown={e => handleKeyDown(e, index, 'notes')}
                            onChange={e => handleEditChange(asset.id, 'notes', e.target.value)}
                            placeholder="Add condition / audit comments..."
                            className="bg-white border-slate-200 text-slate-800 text-sm font-semibold h-12 focus-visible:ring-indigo-500"
                          />
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
