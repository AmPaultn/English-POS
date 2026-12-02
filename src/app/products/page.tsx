'use client';

import { useState } from 'react';
import PageHeader from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { PlusCircle, TableProperties, Copy, Trash2, AlertTriangle, PowerOff, Loader2 } from 'lucide-react';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, orderBy, doc, deleteDoc, updateDoc } from 'firebase/firestore';
import type { Product } from '@/lib/types';
import { NewProductForm } from '@/components/products/new-product-form';
import { EditProductForm } from '@/components/products/edit-product-form';
import { DataTableRowActions } from '@/components/data-table-row-actions';
import { useBusinessSettings } from '@/lib/use-business-settings';
import { formatMoney } from '@/lib/app-config';
import { useToast } from '@/hooks/use-toast';
import Link from 'next/link';

export default function ProductsPage() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();
  const { config: businessConfig } = useBusinessSettings();

  const [isAddProductOpen, setIsAddProductOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [cloningProduct, setCloningProduct] = useState<Product | null>(null);
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const productsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'saleableItems'), orderBy('name', 'asc'));
  }, [firestore, user]);

  const { data: products, isLoading } = useCollection<Product>(productsQuery);

  const handleToggleActive = async (product: Product, nextActive: boolean) => {
    if (!firestore || !product.id) return;
    setTogglingId(product.id);
    try {
      await updateDoc(doc(firestore, 'saleableItems', product.id), {
        isActive: nextActive,
      });
      toast({
        title: nextActive ? 'Catalog Item Activated' : 'Catalog Item Deactivated',
        description: `"${product.name}" is now ${nextActive ? 'active in POS and public catalog' : 'inactive and hidden'}.`,
      });
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error updating status',
        description: error.message || 'Could not update item status.',
      });
    } finally {
      setTogglingId(null);
    }
  };

  const handleDeleteProduct = async (product: Product) => {
    if (!firestore || !product.id) return;
    setIsDeleting(true);
    try {
      await deleteDoc(doc(firestore, 'saleableItems', product.id));
      toast({
        title: 'Catalog Item Deleted',
        description: `${product.name} has been removed from the catalog.`,
      });
      setDeletingProduct(null);
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error deleting item',
        description: error.message || 'Could not delete catalog item.',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <>
      <div className="flex flex-col gap-4">
        <PageHeader title="Catalog & Fees">
          <div className="flex gap-2">
            <Link href="/products/bulk">
              <Button variant="outline">
                <TableProperties className="mr-2 h-4 w-4" /> Bulk Edit Pricing
              </Button>
            </Link>
            <Dialog open={isAddProductOpen} onOpenChange={setIsAddProductOpen}>
              <DialogTrigger asChild>
                <Button>
                  <PlusCircle className="mr-2 h-4 w-4" /> Add Catalog Item
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>Add Catalog Item or Fee</DialogTitle>
                  <DialogDescription>
                    Add course packages, 1-on-1 coaching bundles, textbooks, or exam/registration fees.
                  </DialogDescription>
                </DialogHeader>
                <NewProductForm onProductCreated={() => setIsAddProductOpen(false)} />
              </DialogContent>
            </Dialog>
          </div>
        </PageHeader>

        <Card>
          <CardHeader>
            <CardTitle>Center Catalog</CardTitle>
            <CardDescription>
              Tuition packages, materials, and fees available at the POS / Tuition Desk and public landing page.
            </CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Status</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Level / Format</TableHead>
                  <TableHead>Stock</TableHead>
                  <TableHead>Price</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading && (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-8">
                      Loading catalog...
                    </TableCell>
                  </TableRow>
                )}
                {!isLoading && (!products || products.length === 0) && (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                      No catalog items yet. Add tuition packages, coaching bundles, or textbooks.
                    </TableCell>
                  </TableRow>
                )}
                {products?.map((product) => {
                  const isActive = product.isActive !== false;
                  const categoryLabel = product.category || product.type || 'Other';

                  return (
                    <TableRow
                      key={product.id}
                      className={!isActive ? 'opacity-60 bg-slate-50/40' : ''}
                    >
                      <TableCell>
                        <div className="flex items-center gap-2.5">
                          <Switch
                            checked={isActive}
                            disabled={togglingId === product.id}
                            onCheckedChange={(checked) => handleToggleActive(product, checked)}
                            aria-label={`Toggle ${product.name} active status`}
                          />
                          <Badge
                            variant={isActive ? 'default' : 'destructive'}
                            className={isActive ? 'bg-green-600 hover:bg-green-700' : ''}
                          >
                            {isActive ? 'Active' : 'Inactive'}
                          </Badge>
                        </div>
                      </TableCell>
                      <TableCell className="font-medium">{product.name}</TableCell>
                      <TableCell>
                        <Badge variant="outline">{categoryLabel}</Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        <div className="flex flex-wrap gap-1.5 items-center">
                          {product.level && <Badge variant="secondary">{product.level}</Badge>}
                          {product.defaultSessions ? (
                            <span>
                              {product.defaultSessions} sessions ({product.sessionDurationMinutes || 60}m)
                            </span>
                          ) : !product.level ? (
                            <span>—</span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell>
                        {product.trackStock ? (
                          <span
                            className={
                              product.stockCount && product.stockCount <= 5
                                ? 'text-destructive font-bold'
                                : ''
                            }
                          >
                            {product.stockCount}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="font-mono font-semibold">
                        {formatMoney(product.price, businessConfig)}
                      </TableCell>
                      <TableCell className="text-right">
                        <DataTableRowActions
                          onEdit={() => setEditingProduct(product)}
                          onDelete={null}
                          extraActions={
                            <>
                              <DropdownMenuItem onClick={() => setCloningProduct(product)}>
                                <Copy className="mr-2 h-4 w-4" />
                                Clone Item
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                className="text-red-600 focus:text-red-600 focus:bg-red-50"
                                onClick={() => setDeletingProduct(product)}
                              >
                                <Trash2 className="mr-2 h-4 w-4" />
                                Delete Item
                              </DropdownMenuItem>
                            </>
                          }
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

      <Dialog open={!!editingProduct} onOpenChange={(isOpen) => !isOpen && setEditingProduct(null)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Catalog Item</DialogTitle>
          </DialogHeader>
          {editingProduct && (
            <EditProductForm
              product={editingProduct}
              onProductUpdated={() => setEditingProduct(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!cloningProduct} onOpenChange={(isOpen) => !isOpen && setCloningProduct(null)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Clone Catalog Item</DialogTitle>
            <DialogDescription>
              Adjust pricing, category, or session details before saving.
            </DialogDescription>
          </DialogHeader>
          {cloningProduct && (
            <NewProductForm
              key={cloningProduct.id}
              initialProduct={cloningProduct}
              onProductCreated={() => setCloningProduct(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!deletingProduct} onOpenChange={(isOpen) => !isOpen && setDeletingProduct(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              Delete &ldquo;{deletingProduct?.name}&rdquo;?
            </DialogTitle>
            <DialogDescription>
              Removing a catalog item hides it from future invoices, quotes, and POS checkout while keeping existing historical receipts intact.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex flex-col sm:flex-row gap-2 sm:justify-between">
            <Button variant="ghost" onClick={() => setDeletingProduct(null)} disabled={isDeleting}>
              Cancel
            </Button>
            <div className="flex gap-2">
              {deletingProduct && deletingProduct.isActive !== false && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={isDeleting}
                  onClick={async () => {
                    const target = deletingProduct;
                    setDeletingProduct(null);
                    await handleToggleActive(target, false);
                  }}
                >
                  <PowerOff className="mr-2 h-4 w-4" /> Deactivate Instead
                </Button>
              )}
              <Button
                type="button"
                variant="destructive"
                disabled={isDeleting}
                onClick={() => deletingProduct && handleDeleteProduct(deletingProduct)}
              >
                {isDeleting ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Trash2 className="mr-2 h-4 w-4" />
                )}
                Delete Permanently
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
