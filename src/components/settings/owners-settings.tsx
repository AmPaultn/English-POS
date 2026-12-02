'use client';

import { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, doc, setDoc, deleteDoc, updateDoc, serverTimestamp, query, orderBy } from 'firebase/firestore';
import { Owner } from '@/lib/types';
import { Users, UserPlus, Loader2, Trash2, Pencil, Sparkles, Check, X } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';

export function OwnersSettings() {
  const firestore = useFirestore();
  const { toast } = useToast();

  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);

  // Edit state
  const [editingOwner, setEditingOwner] = useState<Owner | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const ownersQuery = useMemoFirebase(() => {
    if (!firestore) return null;
    return query(collection(firestore, 'owners'), orderBy('name', 'asc'));
  }, [firestore]);

  const { data: owners, isLoading } = useCollection<Owner>(ownersQuery);

  const handleAddOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firestore) return;
    const trimmed = newName.trim();
    if (!trimmed) {
      toast({ variant: 'destructive', title: 'Name required', description: 'Please enter a name for the owner.' });
      return;
    }

    setIsAdding(true);
    try {
      const newId = `owner_${Date.now()}`;
      await setDoc(doc(firestore, 'owners', newId), {
        id: newId,
        name: trimmed,
        email: newEmail.trim() || null,
        phone: newPhone.trim() || null,
        active: true,
        createdAt: serverTimestamp(),
      });
      toast({ title: 'Owner Added', description: `${trimmed} has been registered.` });
      setNewName('');
      setNewEmail('');
      setNewPhone('');
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error adding owner', description: err.message });
    } finally {
      setIsAdding(false);
    }
  };

  const handleSeedDefaults = async () => {
    if (!firestore) return;
    setIsSeeding(true);
    try {
      const defaults = [
        { id: 'owner_1', name: 'Owner 1' },
        { id: 'owner_2', name: 'Owner 2' },
      ];
      for (const def of defaults) {
        await setDoc(doc(firestore, 'owners', def.id), {
          id: def.id,
          name: def.name,
          email: null,
          phone: null,
          active: true,
          createdAt: serverTimestamp(),
        }, { merge: true });
      }
      toast({ title: 'Owners Initialized', description: 'Pre-seeded Owner 1 and Owner 2.' });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err.message });
    } finally {
      setIsSeeding(false);
    }
  };

  const handleToggleActive = async (owner: Owner) => {
    if (!firestore) return;
    try {
      await updateDoc(doc(firestore, 'owners', owner.id), {
        active: !owner.active,
      });
      toast({ title: 'Updated', description: `${owner.name} is now ${!owner.active ? 'active' : 'inactive'}.` });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err.message });
    }
  };

  const handleDelete = async (owner: Owner) => {
    if (!firestore) return;
    if (!confirm(`Are you sure you want to remove ${owner.name}?`)) return;
    try {
      await deleteDoc(doc(firestore, 'owners', owner.id));
      toast({ title: 'Removed', description: `${owner.name} was removed.` });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err.message });
    }
  };

  const openEdit = (owner: Owner) => {
    setEditingOwner(owner);
    setEditName(owner.name);
    setEditEmail(owner.email || '');
    setEditPhone(owner.phone || '');
  };

  const handleSaveEdit = async () => {
    if (!firestore || !editingOwner) return;
    const trimmed = editName.trim();
    if (!trimmed) return;

    setIsSavingEdit(true);
    try {
      await updateDoc(doc(firestore, 'owners', editingOwner.id), {
        name: trimmed,
        email: editEmail.trim() || null,
        phone: editPhone.trim() || null,
      });
      toast({ title: 'Updated', description: 'Owner details updated.' });
      setEditingOwner(null);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err.message });
    } finally {
      setIsSavingEdit(false);
    }
  };

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Users className="h-5 w-5 text-indigo-600" />
                Business Owners & Partners
              </CardTitle>
              <CardDescription>
                Manage registered owners and shareholders for expense tracking, equity contributions, and out-of-pocket reimbursements.
              </CardDescription>
            </div>
            {(!owners || owners.length === 0) && !isLoading && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleSeedDefaults}
                disabled={isSeeding}
                className="shrink-0 text-xs gap-1.5 border-indigo-200 text-indigo-700 hover:bg-indigo-50"
              >
                {isSeeding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                Seed Default Owners (Owner 1, Owner 2)
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Add Owner Form */}
          <form onSubmit={handleAddOwner} className="p-4 border rounded-xl bg-slate-50/60 space-y-4">
            <p className="text-xs font-semibold text-slate-700 uppercase tracking-wider">Add New Owner / Partner</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="owner-name" className="text-xs">Full Name *</Label>
                <Input
                  id="owner-name"
                  placeholder="e.g. Jane Doe"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="bg-white h-9 text-sm"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="owner-email" className="text-xs">Email (Optional)</Label>
                <Input
                  id="owner-email"
                  type="email"
                  placeholder="partner@business.com"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className="bg-white h-9 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="owner-phone" className="text-xs">Phone (Optional)</Label>
                <div className="flex gap-2">
                  <Input
                    id="owner-phone"
                    placeholder="+216 ..."
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    className="bg-white h-9 text-sm"
                  />
                  <Button type="submit" size="sm" disabled={isAdding} className="shrink-0 h-9 gap-1.5">
                    {isAdding ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
                    Add
                  </Button>
                </div>
              </div>
            </div>
          </form>

          {/* Owners Table */}
          <div className="border rounded-xl overflow-hidden">
            <Table>
              <TableHeader className="bg-slate-50">
                <TableRow>
                  <TableHead className="font-semibold text-xs">Name</TableHead>
                  <TableHead className="font-semibold text-xs">Contact</TableHead>
                  <TableHead className="font-semibold text-xs">Status</TableHead>
                  <TableHead className="font-semibold text-xs text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading && (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-6 text-slate-400 text-sm">
                      <Loader2 className="h-4 w-4 animate-spin inline mr-2" /> Loading owners...
                    </TableCell>
                  </TableRow>
                )}
                {!isLoading && (!owners || owners.length === 0) && (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-8 text-slate-400 text-sm">
                      No owners configured yet. Click &quot;Seed Default Owners&quot; or add one above.
                    </TableCell>
                  </TableRow>
                )}
                {owners?.map((owner) => (
                  <TableRow key={owner.id} className="hover:bg-slate-50/50">
                    <TableCell className="font-medium text-sm text-slate-900">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold text-xs">
                          {owner.name.substring(0, 2).toUpperCase()}
                        </div>
                        {owner.name}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-slate-500">
                      {owner.email || owner.phone ? (
                        <div className="space-y-0.5">
                          {owner.email && <div>{owner.email}</div>}
                          {owner.phone && <div>{owner.phone}</div>}
                        </div>
                      ) : (
                        <span className="text-slate-300 italic">None</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Switch
                          checked={owner.active}
                          onCheckedChange={() => handleToggleActive(owner)}
                        />
                        <Badge variant={owner.active ? 'default' : 'secondary'} className="text-[10px]">
                          {owner.active ? 'Active' : 'Inactive'}
                        </Badge>
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-slate-500 hover:text-indigo-600"
                          onClick={() => openEdit(owner)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-slate-400 hover:text-red-600"
                          onClick={() => handleDelete(owner)}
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
        </CardContent>
      </Card>

      {/* Edit Modal */}
      {editingOwner && (
        <Dialog open={!!editingOwner} onOpenChange={(open) => !open && setEditingOwner(null)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Edit Owner / Partner</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label htmlFor="edit-owner-name">Full Name</Label>
                <Input
                  id="edit-owner-name"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-owner-email">Email</Label>
                <Input
                  id="edit-owner-email"
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-owner-phone">Phone</Label>
                <Input
                  id="edit-owner-phone"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setEditingOwner(null)}>Cancel</Button>
              <Button onClick={handleSaveEdit} disabled={isSavingEdit}>
                {isSavingEdit ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null} Save Changes
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
