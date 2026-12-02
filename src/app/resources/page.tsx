'use client';
import { useState, useEffect } from 'react';
import PageHeader from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useCollection, useFirestore, useMemoFirebase } from '@/firebase';
import { collection, addDoc, doc, updateDoc, deleteDoc } from 'firebase/firestore';
import { PlusCircle, Loader2, Settings2, Plus, Trash2, RotateCcw } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormDescription } from '@/components/ui/form';
import { Switch } from '@/components/ui/switch';
import { Resource, ResourceTypeConfig } from '@/lib/types';
import { DataTableRowActions } from '@/components/data-table-row-actions';
import { Badge } from '@/components/ui/badge';
import { useResourceTypes, DEFAULT_RESOURCE_TYPES } from '@/lib/use-resource-types';

const resourceSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  type: z.string().min(1, 'Please select a resource type'),
  ratePerHour: z.coerce.number().min(0),
  capacity: z.coerce.number().min(1),
  color: z.string().optional(),
  isPublic: z.boolean().default(true),
});

function ResourceTypesManagerDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { resourceTypes, saveResourceTypes } = useResourceTypes();
  const { toast } = useToast();
  const [editableTypes, setEditableTypes] = useState<ResourceTypeConfig[]>(DEFAULT_RESOURCE_TYPES);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setEditableTypes(resourceTypes);
  }, [resourceTypes, open]);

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
        title: 'Cannot remove last type',
        description: 'At least one resource type must remain configured.',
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
        title: 'Resource Types Updated',
        description: `Saved ${cleaned.length} resource type${cleaned.length === 1 ? '' : 's'}.`,
      });
      onOpenChange(false);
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
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[88vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Manage Resource Types</DialogTitle>
          <DialogDescription>
            Add, rename, or remove bookable resource categories for your location (e.g. Private Office, Meeting Room, Podcast Studio, Training Room).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2">
          <div className="flex justify-end">
            <Button type="button" variant="outline" size="sm" onClick={handleAddType} className="gap-1.5">
              <Plus className="h-4 w-4" /> Add Resource Type
            </Button>
          </div>

          <div className="space-y-2.5">
            {editableTypes.map((rt, index) => (
              <div
                key={rt.id}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center p-3 border rounded-xl bg-slate-50/60"
              >
                <div className="sm:col-span-1 text-xs font-bold text-slate-400">#{index + 1}</div>
                <div className="sm:col-span-6 space-y-1">
                  <Label className="text-[10px] uppercase text-muted-foreground">
                    Display Name
                  </Label>
                  <Input
                    value={rt.label}
                    onChange={(e) => handleUpdateType(rt.id, 'label', e.target.value)}
                    placeholder="e.g. Podcast Studio, Training Room..."
                    className="h-8 text-xs bg-white font-medium"
                  />
                </div>
                <div className="sm:col-span-4 space-y-1">
                  <Label className="text-[10px] uppercase text-muted-foreground">
                    Member Pass Quota Pool
                  </Label>
                  <Select
                    value={rt.quotaCategory || 'none'}
                    onValueChange={(val) => handleUpdateType(rt.id, 'quotaCategory', val)}
                  >
                    <SelectTrigger className="h-8 text-xs bg-white">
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
                    title="Delete Resource Type"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <DialogFooter className="flex flex-col sm:flex-row sm:justify-between gap-2">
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
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={handleSave} disabled={isSaving}>
              {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save Resource Types
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ResourceForm({
  resourceToEdit,
  onSuccess,
  onOpenManageTypes,
}: {
  resourceToEdit?: Resource | null;
  onSuccess: () => void;
  onOpenManageTypes: () => void;
}) {
  const [isLoading, setIsLoading] = useState(false);
  const firestore = useFirestore();
  const { toast } = useToast();
  const { resourceTypes } = useResourceTypes();

  const form = useForm<z.infer<typeof resourceSchema>>({
    resolver: zodResolver(resourceSchema),
    defaultValues: resourceToEdit
      ? {
          name: resourceToEdit.name ?? '',
          type: resourceToEdit.type ?? (resourceTypes[0]?.id || 'meeting'),
          ratePerHour: resourceToEdit.ratePerHour ?? 0,
          capacity: resourceToEdit.capacity ?? 1,
          color: resourceToEdit.color ?? '#3b82f6',
          isPublic: resourceToEdit.isPublic ?? true,
        }
      : {
          name: '',
          type: resourceTypes[0]?.id || 'meeting',
          ratePerHour: 0,
          capacity: 1,
          color: '#3b82f6',
          isPublic: true,
        },
  });

  // Ensure the current resource's type appears in the dropdown even if custom/legacy
  const selectableTypes = [...resourceTypes];
  const currentTypeVal = form.watch('type');
  if (currentTypeVal && !selectableTypes.some((t) => t.id === currentTypeVal)) {
    selectableTypes.push({
      id: currentTypeVal,
      label: currentTypeVal,
      quotaCategory: 'none',
    });
  }

  const onSubmit = async (values: z.infer<typeof resourceSchema>) => {
    if (!firestore) return;
    setIsLoading(true);
    try {
      if (resourceToEdit) {
        await updateDoc(doc(firestore, 'resources', resourceToEdit.id), values);
        toast({ title: 'Success', description: 'Resource updated.' });
      } else {
        await addDoc(collection(firestore, 'resources'), values);
        toast({ title: 'Success', description: 'Resource created.' });
      }
      onSuccess();
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e.message });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <div className="grid grid-cols-4 gap-4">
          <FormField
            control={form.control}
            name="name"
            render={({ field }) => (
              <FormItem className="col-span-3">
                <FormLabel>Name</FormLabel>
                <FormControl>
                  <Input {...field} value={field.value ?? ''} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="color"
            render={({ field }) => (
              <FormItem className="col-span-1">
                <FormLabel>Color</FormLabel>
                <FormControl>
                  <Input
                    type="color"
                    className="h-10 w-full p-1 cursor-pointer"
                    {...field}
                    value={field.value ?? '#3b82f6'}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        <FormField
          control={form.control}
          name="type"
          render={({ field }) => (
            <FormItem>
              <div className="flex items-center justify-between">
                <FormLabel>Type</FormLabel>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2 text-xs text-primary"
                  onClick={onOpenManageTypes}
                >
                  <Settings2 className="h-3 w-3 mr-1" />
                  Edit / Add Resource Types
                </Button>
              </div>
              <Select onValueChange={field.onChange} value={field.value}>
                <FormControl>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  {selectableTypes.map((rt) => (
                    <SelectItem key={rt.id} value={rt.id}>
                      {rt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />
        <div className="grid grid-cols-2 gap-4">
          <FormField
            control={form.control}
            name="ratePerHour"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Hourly Rate (TND)</FormLabel>
                <FormControl>
                  <Input type="number" {...field} value={field.value ?? 0} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="capacity"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Capacity</FormLabel>
                <FormControl>
                  <Input type="number" {...field} value={field.value ?? 1} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <FormField
          control={form.control}
          name="isPublic"
          render={({ field }) => (
            <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm bg-slate-50">
              <div className="space-y-0.5">
                <FormLabel>Publicly Bookable</FormLabel>
                <FormDescription>
                  Allow customers to see and book this space themselves.
                </FormDescription>
              </div>
              <FormControl>
                <Switch checked={field.value} onCheckedChange={field.onChange} />
              </FormControl>
            </FormItem>
          )}
        />

        <Button type="submit" disabled={isLoading} className="w-full">
          {isLoading ? (
            <Loader2 className="animate-spin" />
          ) : resourceToEdit ? (
            'Save Changes'
          ) : (
            'Create Resource'
          )}
        </Button>
      </form>
    </Form>
  );
}

export default function ResourcesPage() {
  const firestore = useFirestore();
  const { toast } = useToast();
  const { getResourceTypeLabel } = useResourceTypes();
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingResource, setEditingResource] = useState<Resource | null>(null);
  const [isManageTypesOpen, setIsManageTypesOpen] = useState(false);

  const resourcesQuery = useMemoFirebase(
    () => (firestore ? collection(firestore, 'resources') : null),
    [firestore]
  );
  const { data: resources } = useCollection<Resource>(resourcesQuery);

  const handleDelete = async (id: string) => {
    if (!firestore) return;
    try {
      await deleteDoc(doc(firestore, 'resources', id));
      toast({ title: 'Deleted', description: 'Resource has been removed.' });
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Error', description: error.message });
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Space Resources">
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => setIsManageTypesOpen(true)}>
            <Settings2 className="mr-2 h-4 w-4" />
            Manage Resource Types
          </Button>
          <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
            <DialogTrigger asChild>
              <Button>
                <PlusCircle className="mr-2" /> Add Space
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Add New Resource</DialogTitle>
              </DialogHeader>
              <ResourceForm
                onSuccess={() => setIsAddOpen(false)}
                onOpenManageTypes={() => setIsManageTypesOpen(true)}
              />
            </DialogContent>
          </Dialog>
        </div>
      </PageHeader>
      <Card>
        <CardHeader>
          <CardTitle>Available Spaces</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Rate/Hr</TableHead>
                <TableHead>Capacity</TableHead>
                <TableHead>Visibility</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {resources?.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-medium flex items-center gap-2">
                    <div
                      className="w-3 h-3 rounded-full shrink-0 border"
                      style={{ backgroundColor: r.color || '#cccccc' }}
                    />
                    {r.name}
                  </TableCell>
                  <TableCell>{getResourceTypeLabel(r.type)}</TableCell>
                  <TableCell>{r.ratePerHour} TND</TableCell>
                  <TableCell>{r.capacity} ppl</TableCell>
                  <TableCell>
                    {r.isPublic !== false ? (
                      <Badge
                        variant="secondary"
                        className="bg-green-100 text-green-700 hover:bg-green-100"
                      >
                        Public
                      </Badge>
                    ) : (
                      <Badge
                        variant="secondary"
                        className="bg-slate-200 text-slate-700 hover:bg-slate-200"
                      >
                        Internal
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <DataTableRowActions
                      onEdit={() => setEditingResource(r)}
                      onDelete={() => handleDelete(r.id)}
                      deleteLabel="Delete Space"
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog
        open={!!editingResource}
        onOpenChange={(open) => !open && setEditingResource(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Resource</DialogTitle>
          </DialogHeader>
          {editingResource && (
            <ResourceForm
              resourceToEdit={editingResource}
              onSuccess={() => setEditingResource(null)}
              onOpenManageTypes={() => setIsManageTypesOpen(true)}
            />
          )}
        </DialogContent>
      </Dialog>

      <ResourceTypesManagerDialog
        open={isManageTypesOpen}
        onOpenChange={setIsManageTypesOpen}
      />
    </div>
  );
}
