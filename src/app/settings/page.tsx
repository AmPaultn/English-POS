'use client';

import { useState, useEffect, useMemo } from 'react';
import PageHeader from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { useFirestore } from '@/firebase';
import { collection, writeBatch, doc, getDocs, getDoc, setDoc, query, where } from 'firebase/firestore';
import Papa from 'papaparse';
import type { Sale, CashboxTransaction, Member, CashboxCheckpointConfig, CashboxCheckpointType, DeskAreaConfig, ResourceTypeConfig } from '@/lib/types';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  useCashboxCheckpoints,
  DEFAULT_CASHBOX_CHECKPOINTS,
} from '@/lib/use-cashbox-checkpoints';
import { useDeskAreas, DEFAULT_DESK_AREAS } from '@/lib/use-desk-areas';
import { useResourceTypes, DEFAULT_RESOURCE_TYPES } from '@/lib/use-resource-types';
import {
  FileUp,
  Loader2,
  TriangleAlert,
  DatabaseZap,
  Sparkles,
  Download,
  Ticket,
  ArrowRight,
  DoorOpen,
  Shield,
  Building2,
  LayoutGrid,
  Users,
  Plug,
  Smartphone,
  Database,
  Search,
  X,
  Layers,
  Banknote,
  Plus,
  Trash2,
  RotateCcw,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import Link from 'next/link';
import { BusinessAndLocalizationSettings } from '@/components/settings/business-settings';
import { LandingPageEditorSettings } from '@/components/settings/landing-settings';
import { PayrollSettings } from '@/components/settings/payroll-settings';
import { EmailSettings } from '@/components/settings/email-settings';
import { OwnersSettings } from '@/components/settings/owners-settings';
import { ElFatooraSettings } from '@/components/settings/fatoora-settings';
import { DigiGoSettings } from '@/components/settings/digigo-settings';
import { MobileAppDownloadSettings } from '@/components/settings/mobile-app-download';
import { LinuxPosDownloadSettings } from '@/components/settings/linux-pos-download';
import { OmadaWifiSettings } from '@/components/settings/omada-settings';

// CSV Headers: Date, Receipt number, Receipt type, Category, SKU, Item, Quantity, Gross sales, Discounts, Net sales, Taxes, Store, Cashier name
interface CsvRow {
  'Date': string;
  'Receipt number': string;
  'Receipt type': 'Sale' | 'Refund';
  'Item': string;
  'Net sales': string;
  'Category': string;
}

function CashboxScheduleSettings() {
  const { toast } = useToast();
  const { checkpoints, saveCheckpoints } = useCashboxCheckpoints();
  const [editableCheckpoints, setEditableCheckpoints] = useState<CashboxCheckpointConfig[]>(
    DEFAULT_CASHBOX_CHECKPOINTS
  );
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setEditableCheckpoints(checkpoints);
  }, [checkpoints]);

  const handleAddCheckpoint = () => {
    setEditableCheckpoints((prev) => [
      ...prev,
      {
        id: `cp_${Date.now()}`,
        name: `Cash Check #${prev.length + 1}`,
        time: '12:00',
        type: 'midday',
        isCloseout: false,
      },
    ]);
  };

  const handleUpdateCheckpoint = (
    id: string,
    field: keyof CashboxCheckpointConfig,
    value: any
  ) => {
    setEditableCheckpoints((prev) =>
      prev.map((cp) => {
        if (cp.id !== id) return cp;
        const updated = { ...cp, [field]: value };
        if (field === 'type') {
          updated.isCloseout = value === 'evening';
        }
        return updated;
      })
    );
  };

  const handleRemoveCheckpoint = (id: string) => {
    if (editableCheckpoints.length <= 1) {
      toast({
        variant: 'destructive',
        title: 'At least 1 count required',
        description: 'Please keep at least one scheduled cash count.',
      });
      return;
    }
    setEditableCheckpoints((prev) => prev.filter((cp) => cp.id !== id));
  };

  const handleSave = async () => {
    const cleaned = editableCheckpoints
      .map((cp) => ({
        ...cp,
        name: cp.name.trim() || 'Cash Check',
        time: cp.time || '12:00',
      }))
      .sort((a, b) => a.time.localeCompare(b.time));

    setIsSaving(true);
    try {
      await saveCheckpoints(cleaned);
      toast({
        title: 'Cash Count Schedule Saved',
        description: `Configured ${cleaned.length} daily cash count checkpoint${cleaned.length === 1 ? '' : 's'}.`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error saving schedule',
        description: err.message,
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Banknote className="h-5 w-5 text-emerald-600" />
            Cashbox Count Schedule ({editableCheckpoints.length}/Day)
          </CardTitle>
          <CardDescription>
            Customize the number of daily cash counts, their scheduled times, and their names for your space.
          </CardDescription>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={handleAddCheckpoint} className="shrink-0 gap-1.5">
          <Plus className="h-4 w-4" /> Add Cash Count Time
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2.5">
          {editableCheckpoints.map((cp, index) => (
            <div
              key={cp.id}
              className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center p-3 border rounded-xl bg-slate-50/50"
            >
              <div className="sm:col-span-1 text-xs font-bold text-slate-400">#{index + 1}</div>
              <div className="sm:col-span-4 space-y-1">
                <Label className="text-[10px] uppercase text-muted-foreground">Checkpoint Name</Label>
                <Input
                  value={cp.name}
                  onChange={(e) => handleUpdateCheckpoint(cp.id, 'name', e.target.value)}
                  placeholder="e.g. Morning Opening"
                  className="h-9 text-xs bg-white font-medium"
                />
              </div>
              <div className="sm:col-span-3 space-y-1">
                <Label className="text-[10px] uppercase text-muted-foreground">Scheduled Time</Label>
                <Input
                  type="time"
                  value={cp.time}
                  onChange={(e) => handleUpdateCheckpoint(cp.id, 'time', e.target.value)}
                  className="h-9 text-xs bg-white font-mono"
                />
              </div>
              <div className="sm:col-span-3 space-y-1">
                <Label className="text-[10px] uppercase text-muted-foreground">Report / Role</Label>
                <Select
                  value={cp.type}
                  onValueChange={(val: CashboxCheckpointType) =>
                    handleUpdateCheckpoint(cp.id, 'type', val)
                  }
                >
                  <SelectTrigger className="h-9 text-xs bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="opening">Opening Check</SelectItem>
                    <SelectItem value="midday">Shift Handover (X-Report)</SelectItem>
                    <SelectItem value="evening">Closeout (Z-Report)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="sm:col-span-1 flex justify-end pt-4 sm:pt-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                  onClick={() => handleRemoveCheckpoint(cp.id)}
                  title="Remove checkpoint"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-xs text-muted-foreground"
            onClick={() => setEditableCheckpoints(DEFAULT_CASHBOX_CHECKPOINTS)}
          >
            <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
            Reset to 3 Default Checkpoints
          </Button>
          <Button onClick={handleSave} disabled={isSaving}>
            {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Save Cash Count Schedule
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function SpaceCapacitySettings() {
  const { toast } = useToast();
  const { deskAreas, promptAfterCheckout, saveDeskAreas } = useDeskAreas();
  const [editableAreas, setEditableAreas] = useState<DeskAreaConfig[]>(DEFAULT_DESK_AREAS);
  const [editablePrompt, setEditablePrompt] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setEditableAreas(deskAreas);
    setEditablePrompt(promptAfterCheckout);
  }, [deskAreas, promptAfterCheckout]);

  const handleAddArea = () => {
    const idx = editableAreas.length + 1;
    setEditableAreas((prev) => [
      ...prev,
      {
        id: `area_${Date.now()}`,
        name: `Seating Area #${idx}`,
        subtitle: 'General Seating',
        capacity: 10,
        color: 'emerald',
      },
    ]);
  };

  const handleUpdateArea = (
    id: string,
    field: keyof DeskAreaConfig,
    value: any
  ) => {
    setEditableAreas((prev) =>
      prev.map((a) => (a.id === id ? { ...a, [field]: value } : a))
    );
  };

  const handleRemoveArea = (id: string) => {
    if (editableAreas.length <= 1) {
      toast({
        variant: 'destructive',
        title: 'At least 1 area required',
        description: 'Please keep at least one desk seating area.',
      });
      return;
    }
    setEditableAreas((prev) => prev.filter((a) => a.id !== id));
  };

  const handleSave = async () => {
    const cleaned = editableAreas.map((a) => {
      const name = a.name.trim() || 'Desk Area';
      const id =
        a.id.startsWith('area_')
          ? name
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '_')
              .replace(/^_|_$/g, '') || a.id
          : a.id;
      return {
        id,
        name,
        subtitle: a.subtitle?.trim() || 'Seating Zone',
        capacity: Math.max(0, Number(a.capacity) || 0),
        color: a.color || 'blue',
      };
    });

    setIsSaving(true);
    try {
      await saveDeskAreas(cleaned, editablePrompt);
      toast({
        title: 'Desk Areas & Capacities Saved',
        description: `Saved ${cleaned.length} seating area${cleaned.length === 1 ? '' : 's'} for POS checkout & check-in allocation.`,
      });
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error saving',
        description: error.message,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const totalDesks = editableAreas.reduce((sum, a) => sum + (Number(a.capacity) || 0), 0);

  return (
    <Card>
      <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2">
            <LayoutGrid className="h-5 w-5 text-blue-600" />
            Desk Allocation Areas & Workspace Capacity ({totalDesks} Desks)
          </CardTitle>
          <CardDescription>
            Configure the seating zones customers can be assigned to after POS checkout and member check-in (e.g. Open Space, Focus Room, Terrace), along with each zone&apos;s desk count.
          </CardDescription>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={handleAddArea} className="shrink-0 gap-1.5">
          <Plus className="h-4 w-4" /> Add Desk Area
        </Button>
      </CardHeader>
      <CardContent className="space-y-5">
        {/* Toggle Prompt After Checkout */}
        <div className="flex items-center justify-between p-3.5 border rounded-xl bg-slate-50/70">
          <div className="space-y-0.5 pr-4">
            <p className="text-sm font-semibold text-slate-900">
              Prompt for Desk Area After POS Checkout & Check-In
            </p>
            <p className="text-xs text-muted-foreground">
              When enabled (and 2+ areas exist), staff are prompted to choose which area the member sits in. If disabled (or if only 1 area exists), members are automatically assigned to the first area.
            </p>
          </div>
          <Switch checked={editablePrompt} onCheckedChange={setEditablePrompt} />
        </div>

        {/* Desk Areas List */}
        <div className="space-y-2.5">
          {editableAreas.map((area, index) => (
            <div
              key={area.id}
              className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center p-3 border rounded-xl bg-slate-50/40"
            >
              <div className="sm:col-span-1 text-xs font-bold text-slate-400">#{index + 1}</div>
              <div className="sm:col-span-4 space-y-1">
                <Label className="text-[10px] uppercase text-muted-foreground">Area Name</Label>
                <Input
                  value={area.name}
                  onChange={(e) => handleUpdateArea(area.id, 'name', e.target.value)}
                  placeholder="e.g. Open Space, Focus Room..."
                  className="h-9 text-xs bg-white font-semibold"
                />
              </div>
              <div className="sm:col-span-4 space-y-1">
                <Label className="text-[10px] uppercase text-muted-foreground">Subtitle / Description</Label>
                <Input
                  value={area.subtitle}
                  onChange={(e) => handleUpdateArea(area.id, 'subtitle', e.target.value)}
                  placeholder="e.g. General Area, Quiet Zone..."
                  className="h-9 text-xs bg-white"
                />
              </div>
              <div className="sm:col-span-2 space-y-1">
                <Label className="text-[10px] uppercase text-muted-foreground">Physical Desks</Label>
                <Input
                  type="number"
                  min="0"
                  value={area.capacity}
                  onChange={(e) =>
                    handleUpdateArea(area.id, 'capacity', parseInt(e.target.value, 10) || 0)
                  }
                  className="h-9 text-xs bg-white font-mono font-bold"
                />
              </div>
              <div className="sm:col-span-1 flex justify-end pt-4 sm:pt-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                  onClick={() => handleRemoveArea(area.id)}
                  title="Remove desk area"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-xs text-muted-foreground"
            onClick={() => {
              setEditableAreas(DEFAULT_DESK_AREAS);
              setEditablePrompt(true);
            }}
          >
            <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
            Reset to Default Areas
          </Button>
          <Button onClick={handleSave} disabled={isSaving}>
            {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Save Desk Areas & Capacities
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function ResourceTypesSettings() {
  const { toast } = useToast();
  const { resourceTypes, saveResourceTypes } = useResourceTypes();
  const [editableTypes, setEditableTypes] = useState<ResourceTypeConfig[]>(DEFAULT_RESOURCE_TYPES);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setEditableTypes(resourceTypes);
  }, [resourceTypes]);

  const handleAddType = () => {
    const idx = editableTypes.length + 1;
    setEditableTypes((prev) => [
      ...prev,
      {
        id: `custom_type_${Date.now()}`,
        label: `Custom Space Type #${idx}`,
        quotaCategory: 'none',
      },
    ]);
  };

  const handleUpdateType = (
    id: string,
    field: keyof ResourceTypeConfig,
    value: string
  ) => {
    setEditableTypes((prev) =>
      prev.map((t) => (t.id === id ? { ...t, [field]: value } : t))
    );
  };

  const handleRemoveType = (id: string) => {
    if (editableTypes.length <= 1) {
      toast({
        variant: 'destructive',
        title: 'At least 1 type required',
        description: 'Please keep at least one resource type.',
      });
      return;
    }
    setEditableTypes((prev) => prev.filter((t) => t.id !== id));
  };

  const handleSave = async () => {
    const cleaned = editableTypes.map((t) => {
      const label = t.label.trim() || 'Resource Type';
      const id =
        t.id.startsWith('custom_type_')
          ? label
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '_')
              .replace(/^_|_$/g, '') || t.id
          : t.id;
      return {
        id,
        label,
        quotaCategory: t.quotaCategory || 'none',
      };
    });

    setIsSaving(true);
    try {
      await saveResourceTypes(cleaned);
      toast({
        title: 'Resource Types Saved',
        description: `Updated ${cleaned.length} bookable resource categories.`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error saving resource types',
        description: err.message,
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-indigo-600" />
            Bookable Resource Types ({editableTypes.length})
          </CardTitle>
          <CardDescription>
            Customize the categories available when adding or editing a bookable room/resource on the Space Resources page (e.g. Private Office, Meeting Room, Podcast Studio, Event Hall).
          </CardDescription>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={handleAddType} className="shrink-0 gap-1.5">
          <Plus className="h-4 w-4" /> Add Resource Type
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2.5">
          {editableTypes.map((rt, index) => (
            <div
              key={rt.id}
              className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center p-3 border rounded-xl bg-slate-50/50"
            >
              <div className="sm:col-span-1 text-xs font-bold text-slate-400">#{index + 1}</div>
              <div className="sm:col-span-6 space-y-1">
                <Label className="text-[10px] uppercase text-muted-foreground">Resource Type Name</Label>
                <Input
                  value={rt.label}
                  onChange={(e) => handleUpdateType(rt.id, 'label', e.target.value)}
                  placeholder="e.g. Podcast Studio, Training Room..."
                  className="h-9 text-xs bg-white font-semibold"
                />
              </div>
              <div className="sm:col-span-4 space-y-1">
                <Label className="text-[10px] uppercase text-muted-foreground">Member Pass Quota Pool</Label>
                <Select
                  value={rt.quotaCategory || 'none'}
                  onValueChange={(val) => handleUpdateType(rt.id, 'quotaCategory', val)}
                >
                  <SelectTrigger className="h-9 text-xs bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No Free Pass Quota</SelectItem>
                    <SelectItem value="booth">Call Box / Booth Hours</SelectItem>
                    <SelectItem value="meeting">Meeting Room Hours</SelectItem>
                    <SelectItem value="conference">Conference Room Hours</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="sm:col-span-1 flex justify-end pt-4 sm:pt-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                  onClick={() => handleRemoveType(rt.id)}
                  title="Remove resource type"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-xs text-muted-foreground"
            onClick={() => setEditableTypes(DEFAULT_RESOURCE_TYPES)}
          >
            <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
            Reset to Defaults
          </Button>
          <Button onClick={handleSave} disabled={isSaving}>
            {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Save Resource Types
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function LegacyDataImporter() {
  const [file, setFile] = useState<File | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();
  const firestore = useFirestore();

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) {
      setFile(event.target.files[0]);
    }
  };

  const handleImport = async () => {
    if (!file) {
      toast({
        variant: 'destructive',
        title: 'No file selected',
        description: 'Please select a CSV file to import.',
      });
      return;
    }
    if (!firestore) {
        toast({
            variant: 'destructive',
            title: 'Error',
            description: 'Firestore is not initialized.',
          });
        return;
    }

    setIsImporting(true);
    setError(null);
    setProgress(0);

    Papa.parse<CsvRow>(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        const rows = results.data;
        if (results.errors.length > 0) {
            setError(`Error parsing CSV file: ${results.errors.map(e => e.message).join(', ')}`);
            setIsImporting(false);
            return;
        }

        const salesRef = collection(firestore, 'sales');
        const batchSize = 500; 
        let recordsProcessed = 0;

        try {
            for (let i = 0; i < rows.length; i += batchSize) {
                const batch = writeBatch(firestore);
                const chunk = rows.slice(i, i + batchSize);

                chunk.forEach(row => {
                    const netSales = parseFloat(row['Net sales'].replace(/[^0-9.-]+/g,""));
                    const saleData: Omit<Sale, 'id'> = {
                        amount: isNaN(netSales) ? 0 : netSales,
                        description: row['Item'],
                        memberName: 'Imported', 
                        paymentMethod: row['Category'] === 'Month Pass' || row['Category'] === 'Day Pass' ? 'Card' : 'Cash',
                        status: row['Receipt type'] === 'Refund' ? 'refunded' : 'active',
                        timestamp: new Date(row['Date']), 
                    };

                    const newSaleRef = doc(salesRef);
                    batch.set(newSaleRef, saleData);
                });

                await batch.commit();
                recordsProcessed += chunk.length;
                setProgress((recordsProcessed / rows.length) * 100);
            }

            toast({
                title: 'Import Successful',
                description: `Successfully imported ${rows.length} sale records.`,
            });

        } catch (e: any) {
            console.error(e);
            setError(`An error occurred during import: ${e.message}`);
            toast({
                variant: 'destructive',
                title: 'Import Failed',
                description: 'An error occurred while saving data to Firestore.',
            });
        } finally {
            setIsImporting(false);
        }
      },
       error: (err: Error) => {
            setError(`An error occurred parsing the file: ${err.message}`);
            setIsImporting(false);
       }
    });
  };
    return (
        <Card>
            <CardHeader>
            <CardTitle>Sales Data Importer</CardTitle>
            <CardDescription>
                Upload a CSV file with your historical sales data to add it to the database. The CSV must have the correct headers.
            </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
                <Alert>
                    <TriangleAlert className="h-4 w-4" />
                    <AlertTitle>Important Notes</AlertTitle>
                    <AlertDescription>
                        <ul className="list-disc pl-5 space-y-1">
                            <li>The importer expects specific CSV headers. Please ensure your file matches the required format.</li>
                            <li>This is a one-time operation. Re-uploading the same file will create duplicate records.</li>
                            <li>The process can take several minutes for large files. Please do not close this page during the import.</li>
                        </ul>
                    </AlertDescription>
                </Alert>
            <div className="space-y-2">
                <label htmlFor="csv-upload" className="font-medium">CSV File</label>
                <div className="flex gap-2">
                    <Input id="csv-upload" type="file" accept=".csv" onChange={handleFileChange} className="flex-grow" />
                    <Button onClick={handleImport} disabled={!file || isImporting}>
                    {isImporting ? <Loader2 className="mr-2 animate-spin"/> : <FileUp className="mr-2"/>}
                    {isImporting ? 'Importing...' : 'Import Data'}
                    </Button>
                </div>
            </div>
            
            {isImporting && (
                <div className="space-y-2">
                    <p>Importing data, please wait...</p>
                    <Progress value={progress} />
                    <p className="text-sm text-muted-foreground text-center">{Math.round(progress)}%</p>
                </div>
            )}

            {error && (
                <Alert variant="destructive">
                    <TriangleAlert className="h-4 w-4" />
                    <AlertTitle>Import Error</AlertTitle>
                    <AlertDescription>{error}</AlertDescription>
                </Alert>
            )}

            <div>
                <h3 className="font-semibold mb-2">Expected CSV Format</h3>
                <div className="border rounded-lg overflow-hidden">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Date</TableHead>
                                <TableHead>Receipt number</TableHead>
                                <TableHead>Receipt type</TableHead>
                                <TableHead>Category</TableHead>
                                <TableHead>Item</TableHead>
                                <TableHead>Net sales</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            <TableRow>
                                <TableCell>2024-05-20 10:00:00</TableCell>
                                <TableCell>R001</TableCell>
                                <TableCell>Sale</TableCell>
                                <TableCell>Day Pass</TableCell>
                                <TableCell>Standard Day Pass</TableCell>
                                <TableCell>15.00</TableCell>
                            </TableRow>
                            <TableRow>
                                <TableCell>2024-05-20 10:05:00</TableCell>
                                <TableCell>R002</TableCell>
                                <TableCell>Sale</TableCell>
                                <TableCell>Extras</TableCell>
                                <TableCell>Espresso</TableCell>
                                <TableCell>2.50</TableCell>
                            </TableRow>
                        </TableBody>
                    </Table>
                </div>
                <p className="text-xs text-muted-foreground mt-2">Your CSV must contain at least these headers. Other headers will be ignored.</p>
            </div>
            </CardContent>
        </Card>
    )
}

function CashboxMigration() {
    const [isMigrating, setIsMigrating] = useState(false);
    const firestore = useFirestore();
    const { toast } = useToast();
  
    const handleMigration = async () => {
      if (!firestore) return;
      setIsMigrating(true);
      
      try {
        const cashboxQuery = query(collection(firestore, 'cashboxSessions'));
        const querySnapshot = await getDocs(cashboxQuery);
        
        if (querySnapshot.empty) {
          toast({ title: 'No Data to Migrate', description: 'The cashboxSessions collection is empty.' });
          setIsMigrating(false);
          return;
        }
  
        const batch = writeBatch(firestore);
        let count = 0;
  
        querySnapshot.forEach((docSnap) => {
            const oldData = docSnap.data() as CashboxTransaction;
            if (oldData.migrated === true) {
                return; 
            }

            const transactionsRef = doc(collection(firestore, 'transactions'));
    
            const newData = {
                amount: oldData.amount,
                date: oldData.timestamp,
                description: oldData.description,
                type: oldData.type === 'income' ? 'credit' : 'debit',
                paymentAccount: 'Cash Box',
                reconciled: false,
                referenceId: `migrated_${docSnap.id}`,
                category: oldData.type === 'expense' ? 'Other Expense' : 'Sales',
            };
            
            batch.set(transactionsRef, newData);
            
            const oldDocRef = doc(firestore, 'cashboxSessions', docSnap.id);
            batch.update(oldDocRef, { migrated: true });
            count++;
        });

        if (count === 0) {
            toast({ title: 'No New Data to Migrate', description: 'All historical cashbox data has already been migrated.' });
            setIsMigrating(false);
            return;
        }
  
        await batch.commit();
        toast({ title: 'Migration Successful', description: `Successfully migrated ${count} cashbox records.` });
  
      } catch (error: any) {
        toast({ variant: 'destructive', title: 'Migration Failed', description: error.message });
      } finally {
        setIsMigrating(false);
      }
    };
  
    return (
      <Card>
        <CardHeader>
          <CardTitle>Data Migration</CardTitle>
          <CardDescription>
            Tools to migrate data from old structures to new ones.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Alert>
            <TriangleAlert className="h-4 w-4" />
            <AlertTitle>Migrate Legacy Cashbox Data</AlertTitle>
            <AlertDescription>
              This action will move old records from `cashboxSessions` into the unified `transactions` ledger. It is safe to run multiple times, as it will not create duplicates.
            </AlertDescription>
          </Alert>
          <Button onClick={handleMigration} disabled={isMigrating} className="mt-4">
            {isMigrating ? <Loader2 className="mr-2 animate-spin" /> : <DatabaseZap className="mr-2" />}
            {isMigrating ? 'Migrating...' : 'Migrate Cashbox Data'}
          </Button>
        </CardContent>
      </Card>
    );
}

function LoyaltyPointCalculator() {
    const [isCalculating, setIsCalculating] = useState(false);
    const firestore = useFirestore();
    const { toast } = useToast();
  
    const handleCalculate = async () => {
      if (!firestore) return;
      setIsCalculating(true);
      
      try {
        const salesQuery = query(collection(firestore, 'sales'));
        const salesSnapshot = await getDocs(salesQuery);
  
        const membersQuery = query(collection(firestore, 'members'));
        const membersSnapshot = await getDocs(membersQuery);
        
        const memberPoints: { [key: string]: number } = {};
  
        membersSnapshot.forEach(doc => {
            memberPoints[doc.id] = 0;
        });

        salesSnapshot.forEach(docSnap => {
          const sale = docSnap.data() as Sale;
          if (sale.memberId && sale.status !== 'refunded') {
            const pointsEarned = (sale.pointsEarned || (sale.amount * 0.05));
            const pointsRedeemed = sale.pointsRedeemed || 0;
            memberPoints[sale.memberId] = (memberPoints[sale.memberId] || 0) + pointsEarned - pointsRedeemed;
          }
        });
  
        const batch = writeBatch(firestore);
        let updatedCount = 0;

        for (const memberId in memberPoints) {
            const memberRef = doc(firestore, 'members', memberId);
            batch.update(memberRef, { loyaltyPoints: memberPoints[memberId] });
            updatedCount++;
        }
  
        await batch.commit();
        toast({ title: 'Calculation Complete', description: `Updated loyalty points for ${updatedCount} members.` });
  
      } catch (error: any) {
        toast({ variant: 'destructive', title: 'Calculation Failed', description: error.message });
      } finally {
        setIsCalculating(false);
      }
    };
  
    return (
      <Card>
        <CardHeader>
          <CardTitle>Recalculate Loyalty Points</CardTitle>
          <CardDescription>
            Run a one-time calculation to update all customer loyalty points based on their entire purchase history.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Alert>
            <TriangleAlert className="h-4 w-4" />
            <AlertTitle>Recalculate All Points</AlertTitle>
            <AlertDescription>
                This action will overwrite existing loyalty balances. It iterates through all sales to build an accurate, up-to-date point balance for every customer.
            </AlertDescription>
          </Alert>
          <Button onClick={handleCalculate} disabled={isCalculating} className="mt-4">
            {isCalculating ? <Loader2 className="mr-2 animate-spin" /> : <Sparkles className="mr-2" />}
            {isCalculating ? 'Calculating...' : 'Recalculate All Loyalty Points'}
          </Button>
        </CardContent>
      </Card>
    );
}

function MembershipSettings() {
    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2">
                    <Ticket className="h-5 w-5 text-primary" />
                    Membership Pass Types
                </CardTitle>
                <CardDescription>
                    Configure the names, prices, and usage rules for your membership passes and daily products.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <div className="flex items-center justify-between p-4 border rounded-lg bg-slate-50/50">
                    <div className="space-y-1">
                        <p className="font-medium">Global Pass Catalog</p>
                        <p className="text-sm text-muted-foreground">Manage your Day Passes, Flexible Packs, and Monthly Memberships.</p>
                    </div>
                    <Link href="/products">
                        <Button variant="outline" className="gap-2">
                            Manage Pass Types <ArrowRight className="h-4 w-4" />
                        </Button>
                    </Link>
                </div>
            </CardContent>
        </Card>
    );
}

function AccessControlSettings() {
    const firestore = useFirestore();
    const { toast } = useToast();
    const [isSaving, setIsSaving] = useState(false);
    const [bridgeUrl, setBridgeUrl] = useState('http://localhost:3000');
    const [doorStationIp, setDoorStationIp] = useState('192.168.1.100');
    const [doorStationPort, setDoorStationPort] = useState('80');
    const [doorId, setDoorId] = useState('1');
    const [username, setUsername] = useState('admin');
    const [password, setPassword] = useState('');
    const [isEnabled, setIsEnabled] = useState(false);
    const [bridgeStatus, setBridgeStatus] = useState<'unknown' | 'online' | 'offline'>('unknown');

    useEffect(() => {
        if (!firestore) return;
        getDoc(doc(firestore, 'settings', 'access-control')).then(snap => {
            if (snap.exists()) {
                const d = snap.data();
                setBridgeUrl(d.bridgeUrl ?? 'http://localhost:3000');
                setDoorStationIp(d.doorStationIp ?? '192.168.1.100');
                setDoorStationPort(d.doorStationPort ?? '80');
                setDoorId(d.doorId ?? '1');
                setUsername(d.username ?? 'admin');
                setPassword(d.password ?? '');
                setIsEnabled(d.isEnabled ?? false);
            }
        });
    }, [firestore]);

    const handleTestBridge = async () => {
        try {
            const res = await fetch(`${bridgeUrl}/health`, { signal: AbortSignal.timeout(3000) });
            if (res.ok) {
                setBridgeStatus('online');
                toast({ title: 'Bridge Online', description: 'Successfully connected to the local bridge server.' });
            } else {
                setBridgeStatus('offline');
                toast({ variant: 'destructive', title: 'Bridge Error', description: `Server responded with status ${res.status}.` });
            }
        } catch {
            setBridgeStatus('offline');
            toast({ variant: 'destructive', title: 'Bridge Offline', description: 'Could not connect. Make sure the bridge server is running.' });
        }
    };

    const handleSave = async () => {
        if (!firestore) return;
        setIsSaving(true);
        try {
            await setDoc(doc(firestore, 'settings', 'access-control'), {
                bridgeUrl,
                doorStationIp,
                doorStationPort,
                doorId,
                username,
                password,
                isEnabled,
            }, { merge: true });
            toast({ title: 'Saved', description: 'Access control settings updated.' });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2">
                    <DoorOpen className="h-5 w-5 text-cyan-600" />
                    Access Control — HikVision Bridge
                </CardTitle>
                <CardDescription>
                    Connect to your DS-KV6113-WPE1(C) door station via the local bridge proxy for remote unlock, card-based access, and event monitoring.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <form
                    autoComplete="off"
                    onSubmit={(e) => {
                        e.preventDefault();
                        handleSave();
                    }}
                    className="space-y-6"
                >
                {/* Enable Toggle */}
                <div className="flex items-center justify-between p-4 border rounded-lg bg-slate-50/50">
                    <div className="space-y-1">
                        <p className="font-medium flex items-center gap-2">
                            <Shield className="h-4 w-4 text-emerald-600" /> Enable Door Control
                        </p>
                        <p className="text-sm text-muted-foreground">Show the door control card on the dashboard.</p>
                    </div>
                    <Button
                        type="button"
                        variant={isEnabled ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => setIsEnabled(!isEnabled)}
                        className="font-bold"
                    >
                        {isEnabled ? 'Enabled' : 'Disabled'}
                    </Button>
                </div>

                {/* Bridge URL */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                        <Label>Bridge Server URL</Label>
                        <div className="flex gap-2">
                            <Input
                                value={bridgeUrl}
                                onChange={(e) => setBridgeUrl(e.target.value)}
                                placeholder="http://localhost:3000"
                            />
                            <Button type="button" variant="outline" size="sm" onClick={handleTestBridge} className="shrink-0">
                                Test
                            </Button>
                        </div>
                        {bridgeStatus !== 'unknown' && (
                            <p className={`text-xs font-bold ${bridgeStatus === 'online' ? 'text-emerald-600' : 'text-red-600'}`}>
                                ● {bridgeStatus === 'online' ? 'Bridge is reachable' : 'Bridge is offline'}
                            </p>
                        )}
                    </div>
                    <div className="space-y-2">
                        <Label>Door Station IP Address</Label>
                        <Input
                            value={doorStationIp}
                            onChange={(e) => setDoorStationIp(e.target.value)}
                            placeholder="192.168.1.100"
                        />
                    </div>
                </div>

                {/* Credentials */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div className="space-y-2">
                        <Label>ISAPI Username</Label>
                        <Input
                            name="hikvision-isapi-username"
                            autoComplete="off"
                            autoCorrect="off"
                            autoCapitalize="none"
                            spellCheck={false}
                            value={username}
                            onChange={(e) => setUsername(e.target.value)}
                            placeholder="admin"
                        />
                    </div>
                    <div className="space-y-2">
                        <Label>ISAPI Password</Label>
                        <Input
                            name="hikvision-isapi-password"
                            type="password"
                            autoComplete="new-password"
                            data-lpignore="true"
                            data-1p-ignore="true"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="••••••••"
                        />
                    </div>
                    <div className="space-y-2">
                        <Label>Door / Relay Channel ID</Label>
                        <Input
                            value={doorId}
                            onChange={(e) => setDoorId(e.target.value)}
                            placeholder="1"
                        />
                    </div>
                </div>

                <Button type="submit" disabled={isSaving}>
                    {isSaving ? <Loader2 className="mr-2 animate-spin" /> : null} Save Access Control Settings
                </Button>
                </form>
            </CardContent>
        </Card>
    );
}

type SettingsCategoryId = 'business' | 'workspace' | 'team' | 'integrations' | 'mobile' | 'data' | 'all';

interface SettingsCategoryMeta {
  id: SettingsCategoryId;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}

const SETTINGS_CATEGORIES: SettingsCategoryMeta[] = [
  {
    id: 'business',
    label: 'Business & Billing',
    description: 'Address, currency, tax rates, El Fatoora & DigiGo',
    icon: Building2,
  },
  {
    id: 'workspace',
    label: 'Workspace & Website',
    description: 'Landing page, space types, desk capacity & passes',
    icon: LayoutGrid,
  },
  {
    id: 'team',
    label: 'Team & Owners',
    description: 'Business owners/partners & Tunisian payroll rules',
    icon: Users,
  },
  {
    id: 'integrations',
    label: 'Integrations & Hardware',
    description: 'Email notifications & HikVision door access control',
    icon: Plug,
  },
  {
    id: 'mobile',
    label: 'Mobile & Desktop Apps',
    description: 'Android APK & Linux Mint offline cashbox POS installers',
    icon: Smartphone,
  },
  {
    id: 'data',
    label: 'Data & Maintenance',
    description: 'Loyalty recalculation, ledger migration & CSV import',
    icon: Database,
  },
];

interface SettingsSectionItem {
  id: string;
  title: string;
  category: Exclude<SettingsCategoryId, 'all'>;
  keywords: string;
  render: () => React.ReactNode;
}

export default function SettingsPage() {
  const [activeCategory, setActiveCategory] = useState<SettingsCategoryId>('business');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const h = window.location.hash;
      if (h === '#mobile-app' || h === '#linux-pos') {
        setActiveCategory('mobile');
      } else if (
        h === '#space-capacity' ||
        h === '#resource-types' ||
        h === '#landing-page' ||
        h === '#cashbox-schedule'
      ) {
        setActiveCategory('workspace');
      }
    }
  }, []);

  const sections: SettingsSectionItem[] = useMemo(
    () => [
      {
        id: 'business-profile',
        title: 'Business Profile & Localization',
        category: 'business',
        keywords: 'business profile address receipt invoice header legal name tax id matricule fiscale mf currency tnd usd eur vat tva fiscal stamp timbre phone email logo',
        render: () => <BusinessAndLocalizationSettings />,
      },
      {
        id: 'el-fatoora',
        title: 'El Fatoora (TTN e-Invoicing)',
        category: 'business',
        keywords: 'el fatoora ttn teif xml electronic invoice tunisie trade net fiscal compliance',
        render: () => <ElFatooraSettings />,
      },
      {
        id: 'digigo',
        title: 'TunTrust DigiGo Electronic Signature',
        category: 'business',
        keywords: 'digigo tuntrust electronic signature pades certificate pin otp',
        render: () => <DigiGoSettings />,
      },
      {
        id: 'landing-page',
        title: 'Landing Page & Space Types Editor',
        category: 'workspace',
        keywords: 'landing page website hero space types coworking focus room meeting room call box conference pricing public',
        render: () => <LandingPageEditorSettings />,
      },
      {
        id: 'space-capacity',
        title: 'Desk Allocation Areas & Workspace Capacity',
        category: 'workspace',
        keywords: 'workspace capacity desks allocation after checkout check-in seating areas open space focus room occupancy zones',
        render: () => <SpaceCapacitySettings />,
      },
      {
        id: 'resource-types',
        title: 'Bookable Resource Types (Rooms & Spaces)',
        category: 'workspace',
        keywords: 'resource types bookable rooms spaces office meeting conference phone booth podcast studio classroom training',
        render: () => <ResourceTypesSettings />,
      },
      {
        id: 'cashbox-schedule',
        title: 'Cashbox Count Schedule (Times & Names)',
        category: 'workspace',
        keywords: 'cashbox cash count schedule times names checkpoints shift handover opening evening closeout z-report x-report drawer',
        render: () => <CashboxScheduleSettings />,
      },
      {
        id: 'membership-passes',
        title: 'Membership Pass Types',
        category: 'workspace',
        keywords: 'membership pass types day pass flex pass month pass products catalog',
        render: () => <MembershipSettings />,
      },
      {
        id: 'owners',
        title: 'Owners & Partners',
        category: 'team',
        keywords: 'owners partners equity reimbursement capital ledger share',
        render: () => <OwnersSettings />,
      },
      {
        id: 'payroll',
        title: 'Payroll & CNSS Rules',
        category: 'team',
        keywords: 'payroll cnss social security irpp css tax brackets salary staff',
        render: () => <PayrollSettings />,
      },
      {
        id: 'email-settings',
        title: 'Email & SMTP Configuration',
        category: 'integrations',
        keywords: 'email smtp notifications receipts invoices sender',
        render: () => <EmailSettings />,
      },
      {
        id: 'access-control',
        title: 'Access Control — HikVision Bridge',
        category: 'integrations',
        keywords: 'access control hikvision door station bridge ip unlock card relay',
        render: () => <AccessControlSettings />,
      },
      {
        id: 'omada-wifi',
        title: 'Guest Wi-Fi Captive Portal (Omada OC300)',
        category: 'integrations',
        keywords: 'wifi omada oc300 captive portal guest hotspot mac voucher cloudflare tunnel linux mint cloudflared',
        render: () => <OmadaWifiSettings />,
      },
      {
        id: 'mobile-app',
        title: 'English Center Admin Mobile App (APK)',
        category: 'mobile',
        keywords: 'mobile app android apk download qr code scanner',
        render: () => <MobileAppDownloadSettings id="mobile-app" />,
      },
      {
        id: 'linux-pos',
        title: 'Linux Offline Desktop POS (Rust)',
        category: 'mobile',
        keywords: 'linux mint ubuntu rust offline desktop pos cashbox receipt printer cups tar.gz download installer',
        render: () => <LinuxPosDownloadSettings id="linux-pos" />,
      },
      {
        id: 'loyalty-calculator',
        title: 'Recalculate Loyalty Points',
        category: 'data',
        keywords: 'loyalty points recalculate customer rewards',
        render: () => <LoyaltyPointCalculator />,
      },
      {
        id: 'cashbox-migration',
        title: 'Legacy Cashbox Data Migration',
        category: 'data',
        keywords: 'data migration cashbox sessions transactions ledger',
        render: () => <CashboxMigration />,
      },
      {
        id: 'csv-importer',
        title: 'Historical Sales CSV Importer',
        category: 'data',
        keywords: 'sales data importer csv upload legacy import',
        render: () => <LegacyDataImporter />,
      },
    ],
    []
  );

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const visibleSections = useMemo(() => {
    if (normalizedSearch) {
      return sections.filter(
        (s) =>
          s.title.toLowerCase().includes(normalizedSearch) ||
          s.keywords.toLowerCase().includes(normalizedSearch)
      );
    }
    if (activeCategory === 'all') {
      return sections;
    }
    return sections.filter((s) => s.category === activeCategory);
  }, [sections, activeCategory, normalizedSearch]);

  const activeCategoryMeta = SETTINGS_CATEGORIES.find((c) => c.id === activeCategory);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <PageHeader title="Settings" />
        <search className="relative w-full sm:w-80">
          <form autoComplete="off" onSubmit={(e) => e.preventDefault()} className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              id="settings-filter"
              name="settings-filter"
              type="search"
              aria-label="Search settings"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              data-lpignore="true"
              data-1p-ignore="true"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search settings (e.g. Wi-Fi, billing, tax)..."
              className="pl-9 pr-9 bg-white [&::-webkit-search-cancel-button]:appearance-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </form>
        </search>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Navigation Sidebar */}
        <aside className="lg:col-span-3 lg:sticky lg:top-6">
          <Card className="p-2">
            <nav className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0">
              {SETTINGS_CATEGORIES.map((category) => {
                const Icon = category.icon;
                const count = sections.filter((s) => s.category === category.id).length;
                const isSelected = !normalizedSearch && activeCategory === category.id;
                return (
                  <button
                    key={category.id}
                    type="button"
                    onClick={() => {
                      setActiveCategory(category.id);
                      if (normalizedSearch) setSearchQuery('');
                    }}
                    className={cn(
                      'flex items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors shrink-0 lg:w-full',
                      isSelected
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'hover:bg-slate-100 text-slate-700'
                    )}
                  >
                    <Icon
                      className={cn(
                        'h-4 w-4 mt-0.5 shrink-0',
                        isSelected ? 'text-primary-foreground' : 'text-slate-500'
                      )}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold truncate">{category.label}</span>
                        <Badge
                          variant={isSelected ? 'secondary' : 'outline'}
                          className="text-[10px] px-1.5 py-0 h-4 shrink-0"
                        >
                          {count}
                        </Badge>
                      </div>
                      <p
                        className={cn(
                          'hidden lg:block text-xs mt-0.5 line-clamp-1',
                          isSelected ? 'text-primary-foreground/80' : 'text-muted-foreground'
                        )}
                      >
                        {category.description}
                      </p>
                    </div>
                  </button>
                );
              })}

              <div className="hidden lg:block border-t my-1" />

              <button
                type="button"
                onClick={() => {
                  setActiveCategory('all');
                  if (normalizedSearch) setSearchQuery('');
                }}
                className={cn(
                  'flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors shrink-0 lg:w-full',
                  !normalizedSearch && activeCategory === 'all'
                    ? 'bg-slate-900 text-white'
                    : 'hover:bg-slate-100 text-slate-600'
                )}
              >
                <span className="flex items-center gap-2">
                  <Layers className="h-3.5 w-3.5" />
                  Show All Settings
                </span>
                <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4">
                  {sections.length}
                </Badge>
              </button>
            </nav>
          </Card>
        </aside>

        {/* Active Settings Content Area */}
        <div className="lg:col-span-9 space-y-6">
          {normalizedSearch ? (
            <div className="flex items-center justify-between bg-slate-50 border rounded-lg px-4 py-2.5 text-sm">
              <span>
                Showing <strong>{visibleSections.length}</strong> matching setting section
                {visibleSections.length === 1 ? '' : 's'} for{' '}
                <span className="font-mono font-semibold">&ldquo;{searchQuery}&rdquo;</span>
              </span>
              <Button variant="ghost" size="sm" onClick={() => setSearchQuery('')}>
                Clear search
              </Button>
            </div>
          ) : activeCategoryMeta ? (
            <div className="border-b pb-3">
              <h2 className="text-lg font-bold text-slate-900">{activeCategoryMeta.label}</h2>
              <p className="text-sm text-muted-foreground">{activeCategoryMeta.description}</p>
            </div>
          ) : null}

          {visibleSections.length === 0 ? (
            <Card className="p-12 text-center">
              <p className="text-base font-semibold text-slate-700">No settings matched &ldquo;{searchQuery}&rdquo;</p>
              <p className="text-sm text-muted-foreground mt-1">
                Try searching for terms like &ldquo;address&rdquo;, &ldquo;space types&rdquo;, &ldquo;tax&rdquo;, &ldquo;payroll&rdquo;, or &ldquo;mobile&rdquo;.
              </p>
              <Button variant="outline" size="sm" className="mt-4" onClick={() => setSearchQuery('')}>
                Reset Search
              </Button>
            </Card>
          ) : (
            <div className="space-y-8">
              {visibleSections.map((section) => (
                <div key={section.id} id={section.id}>
                  {section.render()}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}