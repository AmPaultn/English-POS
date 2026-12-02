'use client';

import { useState } from 'react';
import PageHeader from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useCollection, useFirestore, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy, writeBatch, doc } from 'firebase/firestore';
import type { Product } from '@/lib/types';
import { useBusinessSettings } from '@/lib/use-business-settings';
import { Loader2, Save, ArrowLeft } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import Link from 'next/link';

export default function BulkEditProductsPage() {
  const firestore = useFirestore();
  const { toast } = useToast();
  const { config: businessConfig } = useBusinessSettings();

  const [edits, setEdits] = useState<Record<string, Partial<Product>>>({});
  const [isSaving, setIsSaving] = useState(false);

  const q = useMemoFirebase(
    () => (firestore ? query(collection(firestore, 'saleableItems'), orderBy('name', 'asc')) : null),
    [firestore]
  );
  const { data: products, isLoading } = useCollection<Product>(q);

  const handleChange = (id: string, field: keyof Product, value: any) => {
    setEdits((prev) => ({ ...prev, [id]: { ...prev[id], [field]: value } }));
  };

  const handleSave = async () => {
    if (!firestore) return;
    setIsSaving(true);
    try {
      const batch = writeBatch(firestore);
      Object.entries(edits).forEach(([id, changes]) => {
        batch.update(doc(firestore, 'saleableItems', id), changes);
      });
      await batch.commit();
      toast({ title: 'Success', description: 'Catalog rules updated.' });
      setEdits({});
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e.message });
    } finally {
      setIsSaving(false);
    }
  };

  const hasEdits = Object.keys(edits).length > 0;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Bulk Edit Catalog & Pricing">
        <div className="flex gap-2">
          <Link href="/products">
            <Button variant="outline">
              <ArrowLeft className="mr-2 h-4 w-4" /> Back
            </Button>
          </Link>
          <Button onClick={handleSave} disabled={!hasEdits || isSaving}>
            {isSaving ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Save className="mr-2 h-4 w-4" />
            )}
            Save Changes
          </Button>
        </div>
      </PageHeader>

      <Card>
        <CardContent className="p-0 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50">
                <TableHead className="text-center w-20">Active</TableHead>
                <TableHead className="min-w-[200px]">Name</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Level</TableHead>
                <TableHead>Price ({businessConfig.currency.symbol})</TableHead>
                <TableHead className="text-center">Sessions</TableHead>
                <TableHead className="text-center">Min / Session</TableHead>
                <TableHead className="text-center">Public</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-8">
                    Loading...
                  </TableCell>
                </TableRow>
              )}
              {(products || []).map((product) => {
                const current = { ...product, ...edits[product.id] };
                return (
                  <TableRow
                    key={product.id}
                    className={current.isActive === false ? 'opacity-50' : ''}
                  >
                    <TableCell className="text-center">
                      <Switch
                        checked={current.isActive !== false}
                        onCheckedChange={(v) => handleChange(product.id, 'isActive', v)}
                      />
                    </TableCell>
                    <TableCell className="font-medium">{product.name}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {current.category || current.type || 'Other'}
                    </TableCell>
                    <TableCell>
                      <Select
                        value={current.level || 'none'}
                        onValueChange={(v) =>
                          handleChange(product.id, 'level', v === 'none' ? '' : v)
                        }
                      >
                        <SelectTrigger className="h-8 text-xs w-[140px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Any</SelectItem>
                          {businessConfig.academic.levels.map((lvl) => (
                            <SelectItem key={lvl} value={lvl}>
                              {lvl}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        step="0.5"
                        value={current.price}
                        onChange={(e) =>
                          handleChange(product.id, 'price', parseFloat(e.target.value) || 0)
                        }
                        className="w-24 h-8"
                      />
                    </TableCell>
                    <TableCell className="text-center">
                      <Input
                        type="number"
                        value={current.defaultSessions || 0}
                        onChange={(e) =>
                          handleChange(
                            product.id,
                            'defaultSessions',
                            parseInt(e.target.value, 10) || 0
                          )
                        }
                        className="w-20 mx-auto text-center h-8"
                      />
                    </TableCell>
                    <TableCell className="text-center">
                      <Input
                        type="number"
                        step="15"
                        value={current.sessionDurationMinutes || 0}
                        onChange={(e) =>
                          handleChange(
                            product.id,
                            'sessionDurationMinutes',
                            parseInt(e.target.value, 10) || 0
                          )
                        }
                        className="w-20 mx-auto text-center h-8"
                      />
                    </TableCell>
                    <TableCell className="text-center">
                      <Switch
                        checked={current.isPublic !== false}
                        onCheckedChange={(v) => handleChange(product.id, 'isPublic', v)}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
