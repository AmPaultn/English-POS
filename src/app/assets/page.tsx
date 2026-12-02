'use client';

import { useState, useMemo, Fragment } from 'react';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, orderBy, addDoc, updateDoc, deleteDoc, doc, serverTimestamp } from 'firebase/firestore';
import { format, differenceInMonths, parseISO, addYears, isAfter, startOfYear, endOfYear, eachYearOfInterval, differenceInDays } from 'date-fns';
import { cn } from '@/lib/utils';
import { Asset, AssetCategory, AssetCategories, AssetCondition, AssetConditions, DepreciationMethods } from '@/lib/types';
import PageHeader from '@/components/layout/page-header';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Checkbox } from '@/components/ui/checkbox';
import { useToast } from '@/hooks/use-toast';
import { PlusCircle, Building2, TrendingDown, History, Info, Trash2, Calendar, DollarSign, Pencil, Copy, Download, X, ShieldCheck, AlertTriangle, Archive, ArchiveRestore, ClipboardList } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

// --- HELPERS ---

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

// --- FORM SCHEMAS ---



const disposalSchema = z.object({
  disposedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  disposalValue: z.coerce.number().min(0, 'Value cannot be negative'),
});

// --- COMPONENTS ---

export default function AssetInventoryPage() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();
  const [isDisposeModalOpen, setIsDisposeModalOpen] = useState(false);
  const [selectedAsset, setSelectedAsset] = useState<Asset | null>(null);
  const [viewScheduleAsset, setViewScheduleAsset] = useState<Asset | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'location' | 'category'>('list');
  const [sortField, setSortField] = useState<keyof Asset | 'bookValue'>('purchaseDate');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showArchived, setShowArchived] = useState(false);

  const assetsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'assets'), orderBy('purchaseDate', 'desc'));
  }, [firestore, user]);

  const { data: assets, isLoading } = useCollection<Asset>(assetsQuery);



  const disposalForm = useForm<z.infer<typeof disposalSchema>>({
    resolver: zodResolver(disposalSchema),
    defaultValues: {
      disposedAt: format(new Date(), 'yyyy-MM-dd'),
      disposalValue: 0,
    },
  });

  // --- AUDIT TRAIL HELPER ---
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



  async function onDisposeSubmit(values: z.infer<typeof disposalSchema>) {
    if (!firestore || !selectedAsset) return;
    try {
      await updateDoc(doc(firestore, 'assets', selectedAsset.id), {
        ...values,
        condition: 'Disposed',
      });
      await logAssetHistory(selectedAsset.id, 'disposed', {
        condition: { from: selectedAsset.condition, to: 'Disposed' },
        disposedAt: { from: null, to: values.disposedAt },
        disposalValue: { from: null, to: values.disposalValue },
      });
      toast({ title: 'Success', description: 'Asset marked as disposed' });
      setIsDisposeModalOpen(false);
      setSelectedAsset(null);
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e.message });
    }
  }

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => 
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const selectAll = () => {
    if (!filteredAssets) return;
    if (selectedIds.length === filteredAssets.length) setSelectedIds([]);
    else setSelectedIds(filteredAssets.map(a => a.id));
  };

  const selectGroup = (groupItems: Asset[]) => {
    const groupIds = groupItems.map(a => a.id);
    const allSelected = groupIds.every(id => selectedIds.includes(id));
    
    if (allSelected) {
      setSelectedIds(prev => prev.filter(id => !groupIds.includes(id)));
    } else {
      setSelectedIds(prev => [...new Set([...prev, ...groupIds])]);
    }
  };

  const onBulkDelete = async () => {
    if (!firestore || selectedIds.length === 0) return;
    if (!window.confirm(`Are you sure you want to archive ${selectedIds.length} assets? They will be hidden but retained for audit purposes.`)) return;
    
    try {
      const chunks = [];
      const size = 50;
      for (let i = 0; i < selectedIds.length; i += size) {
        chunks.push(selectedIds.slice(i, i + size));
      }

      for (const chunk of chunks) {
        await Promise.all(chunk.map(async (id) => {
          await updateDoc(doc(firestore, 'assets', id), { isArchived: true });
          await logAssetHistory(id, 'archived');
        }));
      }

      toast({ title: 'Success', description: `${selectedIds.length} assets archived` });
      setSelectedIds([]);
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e.message });
    }
  };

  const onBulkRestore = async () => {
    if (!firestore || selectedIds.length === 0) return;
    try {
      await Promise.all(selectedIds.map(async (id) => {
        await updateDoc(doc(firestore, 'assets', id), { isArchived: false });
        await logAssetHistory(id, 'restored');
      }));
      toast({ title: 'Success', description: `${selectedIds.length} assets restored` });
      setSelectedIds([]);
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e.message });
    }
  };

  const onBulkDuplicate = async () => {
    if (!firestore || selectedIds.length === 0) return;
    try {
      const selectedAssets = assets?.filter(a => selectedIds.includes(a.id)) || [];
      const batch = [];
      for (const asset of selectedAssets) {
          const { id: _, createdAt: __, ...assetData } = asset;
          batch.push(addDoc(collection(firestore, 'assets'), {
              ...assetData,
              name: `${assetData.name} (Copy)`,
              createdAt: serverTimestamp()
          }));
      }
      await Promise.all(batch);
      toast({ title: 'Success', description: `${selectedIds.length} assets duplicated` });
      setSelectedIds([]);
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e.message });
    }
  };

  const exportToCSV = () => {
      if (!assets) return;
      const headers = [
        'Name', 'Asset Tag', 'Serial Number', 'Category', 'Location',
        'Supplier', 'Invoice Ref', 'Purchase Date', 'Purchase Cost (TND)',
        'Salvage Value (TND)', 'Depreciation Method', 'Useful Life (Years)',
        'Accumulated Depreciation', 'Book Value (TND)', 'Impairment Loss',
        'Annual Depreciation', 'Condition', 'Warranty Expiry',
        'Insurance Value', 'Last Verified', 'Status'
      ];
      const rows = assets.filter(a => !a.isArchived).map(asset => {
          const { bookValue, accumulated, annual } = calculateDepreciation(asset);
          return [
              asset.name,
              asset.assetTag || '',
              asset.serialNumber || '',
              asset.category,
              asset.location || '',
              asset.supplier || '',
              asset.purchaseInvoiceRef || '',
              asset.purchaseDate,
              asset.purchaseCost,
              asset.salvageValue,
              asset.depreciationMethod || 'straight_line',
              asset.usefulLifeYears,
              accumulated,
              bookValue,
              asset.impairmentLoss || 0,
              annual,
              asset.condition,
              asset.warrantyExpiry || '',
              asset.insuranceValue || '',
              asset.lastVerifiedDate || '',
              asset.condition === 'Disposed' ? 'Disposed' : 'Active'
          ];
      });

      const csvContent = [
          headers.join(','),
          ...rows.map(r => r.map(v => `"${v}"`).join(','))
      ].join('\n');

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `Asset_Register_${format(new Date(), 'yyyy-MM-dd')}.csv`);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
  };

  // Filter archived assets from view
  const filteredAssets = useMemo(() => {
    if (!assets) return [];
    return showArchived ? assets.filter(a => a.isArchived) : assets.filter(a => !a.isArchived);
  }, [assets, showArchived]);

  const summaries = useMemo(() => {
    if (!filteredAssets) return { totalCost: 0, totalBook: 0, totalAnnual: 0, assetCount: 0, expiringWarranties: 0 };
    const now = new Date();
    const in90Days = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);
    
    return filteredAssets.reduce((acc, asset) => {
      if (asset.condition === 'Disposed') return acc;
      const { bookValue, annual } = calculateDepreciation(asset);
      const warrantyExpiring = asset.warrantyExpiry && parseISO(asset.warrantyExpiry) <= in90Days && parseISO(asset.warrantyExpiry) >= now;
      return {
        totalCost: acc.totalCost + (Number(asset.purchaseCost) || 0),
        totalBook: acc.totalBook + bookValue,
        totalAnnual: acc.totalAnnual + annual,
        assetCount: acc.assetCount + 1,
        expiringWarranties: acc.expiringWarranties + (warrantyExpiring ? 1 : 0),
      };
    }, { totalCost: 0, totalBook: 0, totalAnnual: 0, assetCount: 0, expiringWarranties: 0 });
  }, [filteredAssets]);
  
  const sortedAssets = useMemo(() => {
    if (!filteredAssets) return [];
    return [...filteredAssets].sort((a, b) => {
      let aVal: any;
      let bVal: any;

      if (sortField === 'bookValue') {
        aVal = calculateDepreciation(a).bookValue;
        bVal = calculateDepreciation(b).bookValue;
      } else {
        aVal = a[sortField];
        bVal = b[sortField];
      }

      // Handle undefined/null values
      if (aVal === undefined || aVal === null) aVal = '';
      if (bVal === undefined || bVal === null) bVal = '';

      // Special handling for condition (sort by quality hierarchy index)
      if (sortField === 'condition') {
        const order = ['Excellent', 'Good', 'Fair', 'Poor', 'Disposed'];
        aVal = order.indexOf(aVal);
        bVal = order.indexOf(bVal);
        if (aVal === -1) aVal = 99;
        if (bVal === -1) bVal = 99;
      }

      // If comparing numbers
      if (typeof aVal === 'number' && typeof bVal === 'number') {
        return sortOrder === 'asc' ? aVal - bVal : bVal - aVal;
      }

      // Default string comparison
      const aStr = String(aVal);
      const bStr = String(bVal);
      return sortOrder === 'asc'
        ? aStr.localeCompare(bStr, undefined, { numeric: true, sensitivity: 'base' })
        : bStr.localeCompare(aStr, undefined, { numeric: true, sensitivity: 'base' });
    });
  }, [filteredAssets, sortField, sortOrder]);

  const groupedAssets = useMemo(() => {
    if (!sortedAssets) return {};
    if (viewMode === 'list') return { 'All Assets': sortedAssets };
    
    return sortedAssets.reduce((acc, asset) => {
      const key = viewMode === 'location' ? (asset.location || 'Unassigned') : asset.category;
      if (!acc[key]) acc[key] = [];
      acc[key].push(asset);
      return acc;
    }, {} as Record<string, Asset[]>);
  }, [sortedAssets, viewMode]);

  const schedule = useMemo(() => {
    if (!viewScheduleAsset) return [];
    const { purchaseDate, purchaseCost, salvageValue, usefulLifeYears } = viewScheduleAsset;
    const pDate = parseISO(purchaseDate);
    const years = eachYearOfInterval({
      start: pDate,
      end: addYears(pDate, usefulLifeYears),
    });

    return years.map((yearDate, index) => {
      const { bookValue, accumulated } = calculateDepreciation(viewScheduleAsset, endOfYear(yearDate));
      return {
        year: format(yearDate, 'yyyy'),
        accumulated,
        bookValue,
      };
    });
  }, [viewScheduleAsset]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Asset Inventory & Depreciation">
        <div className="flex gap-2">
            <Link href="/assets/audit">
              <Button variant="outline" className="bg-indigo-50 border-indigo-200 text-indigo-700 hover:bg-indigo-100 hover:text-indigo-800">
                <ClipboardList className="mr-2 h-4 w-4" /> Start Audit
              </Button>
            </Link>
            <Button variant="outline" className="border-slate-200" onClick={exportToCSV}>
                <Download className="mr-2 h-4 w-4" /> Export Report
            </Button>
            <Link href="/assets/form">
              <Button className="bg-indigo-600 hover:bg-indigo-700">
                <PlusCircle className="mr-2 h-4 w-4" /> Add New Asset
              </Button>
            </Link>
        </div>
      </PageHeader>


      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div className="grid gap-4 md:grid-cols-4 flex-1">
          <Card className="border-none shadow-md bg-white">
            <CardHeader className="pb-2"><CardTitle className="text-xs uppercase text-slate-400 font-bold">Total Assets</CardTitle></CardHeader>
            <CardContent><div className="text-3xl font-black text-slate-800">{summaries.assetCount}</div></CardContent>
          </Card>
          <Card className="border-none shadow-md bg-indigo-50">
            <CardHeader className="pb-2"><CardTitle className="text-xs uppercase text-indigo-400 font-bold">Purchase Value</CardTitle></CardHeader>
            <CardContent><div className="text-3xl font-black text-indigo-700">{summaries.totalCost.toLocaleString()} <small className="text-sm font-normal">TND</small></div></CardContent>
          </Card>
          <Card className="border-none shadow-md bg-emerald-50">
            <CardHeader className="pb-2"><CardTitle className="text-xs uppercase text-emerald-400 font-bold">Current Book Value</CardTitle></CardHeader>
            <CardContent><div className="text-3xl font-black text-emerald-700">{summaries.totalBook.toLocaleString()} <small className="text-sm font-normal">TND</small></div></CardContent>
          </Card>
          <Card className="border-none shadow-md bg-amber-50">
            <CardHeader className="pb-2"><CardTitle className="text-xs uppercase text-amber-500 font-bold">Annual Depreciation</CardTitle></CardHeader>
            <CardContent><div className="text-3xl font-black text-amber-600">{summaries.totalAnnual.toLocaleString()} <small className="text-sm font-normal">TND</small></div></CardContent>
          </Card>
        </div>
        
        <div className="flex flex-col gap-3">
            {summaries.expiringWarranties > 0 && (
                <div className="flex items-center gap-2 bg-orange-50 border border-orange-200 text-orange-700 px-3 py-2 rounded-lg text-xs font-medium">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {summaries.expiringWarranties} warranty(ies) expiring within 90 days
                </div>
            )}
            <div className="flex gap-2">
                <div className="flex flex-col gap-1">
                    <Label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-1">Group By</Label>
                    <div className="flex bg-slate-100 p-1 rounded-lg">
                        <Button 
                            variant={viewMode === 'list' ? 'default' : 'ghost'} 
                            size="sm" 
                            className="text-xs h-8 px-3"
                            onClick={() => setViewMode('list')}
                        >None</Button>
                        <Button 
                            variant={viewMode === 'location' ? 'default' : 'ghost'} 
                            size="sm" 
                            className="text-xs h-8 px-3"
                            onClick={() => setViewMode('location')}
                        >Location</Button>
                        <Button 
                            variant={viewMode === 'category' ? 'default' : 'ghost'} 
                            size="sm" 
                            className="text-xs h-8 px-3"
                            onClick={() => setViewMode('category')}
                        >Type</Button>
                    </div>
                </div>
                <div className="flex flex-col gap-1">
                    <Label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-1">View</Label>
                    <div className="flex bg-slate-100 p-1 rounded-lg">
                        <Button 
                            variant={!showArchived ? 'default' : 'ghost'} 
                            size="sm" 
                            className="text-xs h-8 px-3"
                            onClick={() => { setShowArchived(false); setSelectedIds([]); }}
                        >Active</Button>
                        <Button 
                            variant={showArchived ? 'default' : 'ghost'} 
                            size="sm" 
                            className="text-xs h-8 px-3"
                            onClick={() => { setShowArchived(true); setSelectedIds([]); }}
                        ><Archive className="mr-1 h-3 w-3" /> Archived</Button>
                    </div>
                </div>
            </div>
        </div>
      </div>


      <Card className="border-none shadow-md">
        <CardContent className="p-0">
          <Table>
            <TableHeader className="bg-slate-50">
              <TableRow>
                <TableHead className="w-12">
                    <Checkbox 
                        checked={filteredAssets && filteredAssets.length > 0 && selectedIds.length === filteredAssets.length} 
                        onCheckedChange={selectAll}
                    />
                </TableHead>
                <TableHead className="font-bold cursor-pointer hover:text-indigo-600" onClick={() => {
                    if (sortField === 'name') setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
                    else { setSortField('name'); setSortOrder('asc'); }
                }}>Asset {sortField === 'name' && (sortOrder === 'asc' ? '↑' : '↓')}</TableHead>
                <TableHead className="font-bold cursor-pointer hover:text-indigo-600" onClick={() => {
                    if (sortField === 'assetTag') setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
                    else { setSortField('assetTag'); setSortOrder('asc'); }
                }}>ID / Tag {sortField === 'assetTag' && (sortOrder === 'asc' ? '↑' : '↓')}</TableHead>
                <TableHead className="font-bold cursor-pointer hover:text-indigo-600" onClick={() => {
                    if (sortField === 'purchaseDate') setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
                    else { setSortField('purchaseDate'); setSortOrder('desc'); }
                }}>Purchase {sortField === 'purchaseDate' && (sortOrder === 'asc' ? '↑' : '↓')}</TableHead>
                <TableHead className="font-bold text-right cursor-pointer hover:text-indigo-600" onClick={() => {
                    if (sortField === 'purchaseCost') setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
                    else { setSortField('purchaseCost'); setSortOrder('desc'); }
                }}>Cost {sortField === 'purchaseCost' && (sortOrder === 'asc' ? '↑' : '↓')}</TableHead>
                <TableHead className="font-bold text-right cursor-pointer hover:text-indigo-600" onClick={() => {
                    if (sortField === 'bookValue') setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
                    else { setSortField('bookValue'); setSortOrder('desc'); }
                }}>Book Value {sortField === 'bookValue' && (sortOrder === 'asc' ? '↑' : '↓')}</TableHead>
                <TableHead className="font-bold cursor-pointer hover:text-indigo-600" onClick={() => {
                    if (sortField === 'usefulLifeYears') setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
                    else { setSortField('usefulLifeYears'); setSortOrder('asc'); }
                }}>Life {sortField === 'usefulLifeYears' && (sortOrder === 'asc' ? '↑' : '↓')}</TableHead>
                <TableHead className="font-bold cursor-pointer hover:text-indigo-600" onClick={() => {
                    if (sortField === 'condition') setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
                    else { setSortField('condition'); setSortOrder('asc'); }
                }}>Condition {sortField === 'condition' && (sortOrder === 'asc' ? '↑' : '↓')}</TableHead>
                <TableHead className="font-bold text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && <TableRow><TableCell colSpan={9} className="text-center py-10 text-slate-400 italic">Loading assets...</TableCell></TableRow>}
              {assets?.length === 0 && <TableRow><TableCell colSpan={9} className="text-center py-10 text-slate-400 italic">No assets registered.</TableCell></TableRow>}
              
              {Object.entries(groupedAssets).map(([groupName, groupItems]) => (
                <Fragment key={groupName}>
                  {viewMode !== 'list' && (
                    <TableRow className="bg-slate-50/50 hover:bg-slate-50/50">
                      <TableCell className="w-12">
                        <Checkbox 
                            checked={groupItems.every(id => selectedIds.includes(id.id))} 
                            onCheckedChange={() => selectGroup(groupItems)}
                        />
                      </TableCell>
                      <TableCell colSpan={8} className="py-2 px-4">
                        <div className="flex items-center gap-2">
                          <Badge variant="secondary" className="bg-indigo-100 text-indigo-700 hover:bg-indigo-100 border-none">
                            {groupName}
                          </Badge>
                          <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">{groupItems.length} items</span>
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                  {groupItems.map(asset => {
                    const { bookValue } = calculateDepreciation(asset);
                    const isDisposed = asset.condition === 'Disposed';
                    const progress = isDisposed ? 100 : Math.min(100, (differenceInMonths(new Date(), parseISO(asset.purchaseDate)) / (asset.usefulLifeYears * 12)) * 100);
                    const isSelected = selectedIds.includes(asset.id);
                    
                    return (
                      <TableRow key={asset.id} className={cn(isDisposed && 'opacity-50', isSelected && 'bg-indigo-50/50')}>
                        <TableCell className="w-12">
                            <Checkbox 
                                checked={isSelected} 
                                onCheckedChange={() => toggleSelect(asset.id)}
                            />
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <div>
                              <div className="font-bold text-slate-700">{asset.name}</div>
                              <div className="text-[10px] text-slate-400 uppercase font-bold">
                                {asset.category} • {asset.location || 'No Location'}
                                {asset.supplier && <span> • {asset.supplier}</span>}
                              </div>
                            </div>
                            {asset.warrantyExpiry && parseISO(asset.warrantyExpiry) <= new Date(Date.now() + 90 * 24 * 60 * 60 * 1000) && parseISO(asset.warrantyExpiry) >= new Date() && (
                              <Badge variant="outline" className="border-orange-200 text-orange-600 bg-orange-50 text-[9px] py-0 px-1 whitespace-nowrap">
                                <AlertTriangle className="h-2.5 w-2.5 mr-0.5" /> Warranty
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          {asset.assetTag ? (
                            <Badge variant="outline" className="font-mono text-[10px] py-0">{asset.assetTag}</Badge>
                          ) : (
                            <span className="text-slate-300 text-[10px] italic">No ID</span>
                          )}
                        </TableCell>
                        <TableCell className="text-sm">{format(parseISO(asset.purchaseDate), 'MMM d, yyyy')}</TableCell>
                        <TableCell className="text-right font-mono text-xs">{asset.purchaseCost.toFixed(2)}</TableCell>
                        <TableCell className="text-right font-bold text-indigo-600 font-mono text-sm">{bookValue.toFixed(2)}</TableCell>
                        <TableCell className="w-[120px]">
                          <div className="flex flex-col gap-1">
                            <Progress value={progress} className="h-1.5" />
                            <div className="text-[9px] text-slate-400 flex justify-between">
                              <span>{asset.usefulLifeYears}y Life</span>
                              <span>{Math.round(progress)}%</span>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className={
                            asset.condition === 'Excellent' ? 'border-emerald-200 text-emerald-600 bg-emerald-50' :
                            asset.condition === 'Good' ? 'border-blue-200 text-blue-600 bg-blue-50' :
                            asset.condition === 'Fair' ? 'border-amber-200 text-amber-600 bg-amber-50' :
                            'border-red-200 text-red-600 bg-red-50'
                          }>
                            {asset.condition}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1">
                            <Link href={`/assets/form?id=${asset.id}`}>
                              <Button variant="ghost" size="icon" className="h-8 w-8 text-slate-400 hover:text-indigo-600" title="Edit Asset">
                                <Pencil className="h-4 w-4"/>
                              </Button>
                            </Link>
                            <Link href={`/assets/form?duplicateId=${asset.id}`}>
                              <Button variant="ghost" size="icon" className="h-8 w-8 text-slate-400 hover:text-blue-600" title="Duplicate Asset">
                                <Copy className="h-4 w-4"/>
                              </Button>
                            </Link>
                            <Button variant="ghost" size="icon" className="h-8 w-8 text-slate-400 hover:text-amber-600" onClick={() => setViewScheduleAsset(asset)}><History className="h-4 w-4"/></Button>
                            {!isDisposed && (
                              <Button variant="ghost" size="icon" className="h-8 w-8 text-slate-400 hover:text-red-600" onClick={() => {
                                setSelectedAsset(asset);
                                setIsDisposeModalOpen(true);
                              }}><Trash2 className="h-4 w-4"/></Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </Fragment>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* FLOATING ACTION BAR */}
      {selectedIds.length > 0 && (
          <div className="fixed bottom-8 left-1/2 -translate-x-1/2 bg-slate-900 text-white px-6 py-4 rounded-2xl shadow-2xl flex items-center gap-6 z-50 animate-in fade-in slide-in-from-bottom-4 duration-300">
              <div className="flex items-center gap-3 pr-6 border-r border-slate-700">
                  <div className="bg-indigo-600 text-white w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm">
                      {selectedIds.length}
                  </div>
                  <span className="text-sm font-medium text-slate-300">Items Selected</span>
              </div>
              
              <div className="flex items-center gap-2">
                  {showArchived ? (
                    <Button 
                      variant="ghost" 
                      className="text-emerald-400 hover:bg-emerald-900/30 hover:text-emerald-400"
                      onClick={onBulkRestore}
                    >
                        <ArchiveRestore className="mr-2 h-4 w-4" /> Restore
                    </Button>
                  ) : (
                    <>
                      <Button 
                        variant="ghost" 
                        className="text-white hover:bg-slate-800 hover:text-white"
                        onClick={onBulkDuplicate}
                      >
                          <Copy className="mr-2 h-4 w-4" /> Duplicate
                      </Button>
                      <Button 
                        variant="ghost" 
                        className="text-red-400 hover:bg-red-900/30 hover:text-red-400"
                        onClick={onBulkDelete}
                      >
                          <Archive className="mr-2 h-4 w-4" /> Archive
                      </Button>
                    </>
                  )}
                  <Button 
                    variant="ghost" 
                    className="text-slate-400 hover:bg-slate-800"
                    onClick={() => setSelectedIds([])}
                  >
                      <X className="h-4 w-4" />
                  </Button>
              </div>
          </div>
      )}


      {/* DISPOSAL MODAL */}
      <Dialog open={isDisposeModalOpen} onOpenChange={setIsDisposeModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Dispose of Asset</DialogTitle>
            <DialogDescription>Record the final disposal of {selectedAsset?.name}. This will stop further depreciation.</DialogDescription>
          </DialogHeader>
          <Form {...disposalForm}>
            <form onSubmit={disposalForm.handleSubmit(onDisposeSubmit)} className="space-y-4">
              <FormField control={disposalForm.control} name="disposedAt" render={({ field }) => (
                <FormItem><FormLabel>Disposal Date</FormLabel><FormControl><Input type="date" {...field} /></FormControl></FormItem>
              )} />
              <FormField control={disposalForm.control} name="disposalValue" render={({ field }) => (
                <FormItem><FormLabel>Disposal / Resale Value (TND)</FormLabel><FormControl><Input type="number" step="0.01" {...field} /></FormControl></FormItem>
              )} />
              <DialogFooter><Button type="submit" variant="destructive">Confirm Disposal</Button></DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* SCHEDULE MODAL */}
      <Dialog open={!!viewScheduleAsset} onOpenChange={() => setViewScheduleAsset(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Depreciation Schedule</DialogTitle>
            <DialogDescription>Straight-line breakdown for {viewScheduleAsset?.name}</DialogDescription>
          </DialogHeader>
          <ScrollArea className="max-h-[60vh] pr-4">
            <Table>
              <TableHeader><TableRow><TableHead>Year</TableHead><TableHead className="text-right">Accumulated</TableHead><TableHead className="text-right">Book Value</TableHead></TableRow></TableHeader>
              <TableBody>
                {schedule.map((row) => (
                  <TableRow key={row.year}>
                    <TableCell className="font-bold">{row.year}</TableCell>
                    <TableCell className="text-right font-mono text-xs">{row.accumulated.toFixed(2)}</TableCell>
                    <TableCell className="text-right font-bold text-emerald-600 font-mono">{row.bookValue.toFixed(2)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </ScrollArea>
        </DialogContent>
      </Dialog>
    </div>
  );
}
