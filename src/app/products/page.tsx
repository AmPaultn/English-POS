'use client';
import { useState } from 'react';
import PageHeader from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { PlusCircle, TableProperties, Copy, Trash2, AlertTriangle, PowerOff, Loader2 } from 'lucide-react';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, orderBy, doc, deleteDoc, updateDoc } from 'firebase/firestore';
import type { Product } from '@/lib/types';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { NewProductForm } from '@/components/products/new-product-form';
import { EditProductForm } from '@/components/products/edit-product-form';
import { DataTableRowActions } from '@/components/data-table-row-actions';
import { useToast } from '@/hooks/use-toast';
import Link from 'next/link';
import { useDeskAreas } from '@/lib/use-desk-areas';

export default function ProductsPage() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();
  const { getDeskAreaName } = useDeskAreas();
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
        title: nextActive ? 'Product Activated' : 'Product Deactivated',
        description: `"${product.name}" is now ${nextActive ? 'active and available for sale' : 'inactive and hidden from POS/booking'}.`,
      });
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error updating status',
        description: error.message || 'Could not update product status.',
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
        title: 'Product Deleted',
        description: `${product.name} has been permanently removed from inventory.`,
      });
      setDeletingProduct(null);
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error deleting product',
        description: error.message || 'Could not delete product.',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <>
    <div className="flex flex-col gap-4">
      <PageHeader title="Products">
         <div className="flex gap-2">
            <Link href="/products/bulk">
                <Button variant="outline"><TableProperties className="mr-2 h-4 w-4" /> Bulk Edit Rules</Button>
            </Link>
            <Dialog open={isAddProductOpen} onOpenChange={setIsAddProductOpen}>
            <DialogTrigger asChild><Button><PlusCircle className="mr-2" /> Add Product</Button></DialogTrigger>
            <DialogContent>
                <DialogHeader>
                <DialogTitle>Add a New Product</DialogTitle>
                <DialogDescription>Fill out the form below to add a new product or service.</DialogDescription>
                </DialogHeader>
                <NewProductForm onProductCreated={() => setIsAddProductOpen(false)} />
            </DialogContent>
            </Dialog>
         </div>
      </PageHeader>
      <Card>
        <CardHeader>
          <CardTitle>Inventory</CardTitle>
          <CardDescription>Manage the products and services available for sale.</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Status</TableHead>
                <TableHead>Product Name</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Linked Space</TableHead>
                <TableHead>Level</TableHead>
                <TableHead>Stock</TableHead>
                <TableHead>Price</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && Array.from({length: 5}).map((_, i) => (
                  <TableRow key={i}><TableCell colSpan={8} className="text-center">Loading...</TableCell></TableRow>
              ))}
              {products?.map((product) => {
                const isActive = product.isActive !== false; // Defaults to true
                return (
                  <TableRow key={product.id} className={!isActive ? "opacity-60 bg-slate-50/40" : ""}>
                    <TableCell>
                        <div className="flex items-center gap-2.5">
                          <Switch
                            checked={isActive}
                            disabled={togglingId === product.id}
                            onCheckedChange={(checked) => handleToggleActive(product, checked)}
                            aria-label={`Toggle ${product.name} active status`}
                          />
                          <Badge variant={isActive ? "default" : "destructive"} className={isActive ? "bg-green-600 hover:bg-green-700" : ""}>
                              {isActive ? 'Active' : 'Inactive'}
                          </Badge>
                        </div>
                    </TableCell>
                    <TableCell className="font-medium">{product.name}</TableCell>
                    <TableCell>{product.type}</TableCell>
                    <TableCell>
                      {product.defaultDeskAreaId ? (
                        <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200 font-medium">
                          {getDeskAreaName(product.defaultDeskAreaId)}
                        </Badge>
                      ) : (
                        <span className="text-xs text-muted-foreground">Ask on Check-in</span>
                      )}
                    </TableCell>
                    <TableCell><Badge variant={product.level === 'Pro' ? 'default' : 'secondary'}>{product.level}</Badge></TableCell>
                    <TableCell>
                        {product.trackStock ? (
                            <span className={product.stockCount && product.stockCount <= 5 ? 'text-destructive font-bold' : ''}>
                                {product.stockCount}
                            </span>
                        ) : (
                            <span className="text-muted-foreground">-</span>
                        )}
                    </TableCell>
                    <TableCell>{product.price.toFixed(2)} TND</TableCell>
                    <TableCell className="text-right">
                       <DataTableRowActions
                         onEdit={() => setEditingProduct(product)}
                         onDelete={null}
                         extraActions={
                           <>
                             <DropdownMenuItem onClick={() => setCloningProduct(product)}>
                               <Copy className="mr-2 h-4 w-4" />
                               Clone Product
                             </DropdownMenuItem>
                             <DropdownMenuSeparator />
                             <DropdownMenuItem
                               className="text-red-600 focus:text-red-600 focus:bg-red-50"
                               onClick={() => setDeletingProduct(product)}
                             >
                               <Trash2 className="mr-2 h-4 w-4" />
                               Delete Product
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
        <DialogContent>
            <DialogHeader><DialogTitle>Edit Product</DialogTitle></DialogHeader>
            {editingProduct && <EditProductForm product={editingProduct} onProductUpdated={() => setEditingProduct(null)} />}
        </DialogContent>
    </Dialog>
    <Dialog open={!!cloningProduct} onOpenChange={(isOpen) => !isOpen && setCloningProduct(null)}>
        <DialogContent>
            <DialogHeader>
              <DialogTitle>Clone Product</DialogTitle>
              <DialogDescription>Review or adjust the duplicated product details before saving.</DialogDescription>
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
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-red-600">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            Delete &ldquo;{deletingProduct?.name}&rdquo;?
          </DialogTitle>
          <DialogDescription>
            Please review the ramifications of permanently deleting a product before proceeding.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2 text-sm">
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950 space-y-2">
            <p className="font-semibold text-amber-900">
              What happens if you permanently delete this product:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs text-amber-900/90">
              <li>
                <strong>Active Member Quotas & Check-In Rules:</strong> Any member whose current pass is set to{' '}
                <span className="font-semibold">&ldquo;{deletingProduct?.name}&rdquo;</span> will lose their linked Call Box, Meeting Room, Conference Room, and hourly duration rules.
              </li>
              <li>
                <strong>Pending Online Reservations:</strong> Unpaid/pending online bookings for this item will no longer be able to automatically calculate pass expiry dates when completed.
              </li>
              <li>
                <strong>Invoicing, Quotes & Gallery Links:</strong> This item will be removed from invoice/quote product selectors and unlinked from any associated gallery images.
              </li>
            </ul>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
            <p className="font-semibold text-slate-900 mb-1">💡 Recommended Alternative: Deactivate Instead</p>
            <p>
              Turning the product <strong>Inactive</strong> using the status switch hides it from the POS Cashbox and public website while preserving all active member quotas and historical references.
            </p>
          </div>
        </div>

        <DialogFooter className="flex flex-col sm:flex-row gap-2 sm:justify-between">
          <Button variant="ghost" onClick={() => setDeletingProduct(null)} disabled={isDeleting}>
            Cancel
          </Button>
          <div className="flex flex-col sm:flex-row gap-2">
            {deletingProduct && deletingProduct.isActive !== false && (
              <Button
                type="button"
                variant="outline"
                className="border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900"
                disabled={isDeleting}
                onClick={async () => {
                  const target = deletingProduct;
                  setDeletingProduct(null);
                  await handleToggleActive(target, false);
                }}
              >
                <PowerOff className="mr-2 h-4 w-4" />
                Set Inactive Instead
              </Button>
            )}
            <Button
              type="button"
              variant="destructive"
              disabled={isDeleting}
              onClick={() => deletingProduct && handleDeleteProduct(deletingProduct)}
            >
              {isDeleting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
              Permanently Delete
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}