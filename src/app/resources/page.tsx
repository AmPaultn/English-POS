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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import type { ClassroomType, Resource } from '@/lib/types';
import { useBusinessSettings } from '@/lib/use-business-settings';
import { formatMoney } from '@/lib/app-config';
import { DataTableRowActions } from '@/components/data-table-row-actions';
import { useToast } from '@/hooks/use-toast';
import { DoorOpen, Loader2, PlusCircle } from 'lucide-react';

const CLASSROOM_TYPES: { value: ClassroomType; label: string }[] = [
  { value: 'classroom', label: 'Group Classroom' },
  { value: 'coaching_room', label: '1-on-1 Coaching Room' },
  { value: 'lab', label: 'Speaking / Exam Lab' },
  { value: 'online', label: 'Online / Virtual Room' },
];

export default function ClassroomsPage() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();
  const { config: businessConfig } = useBusinessSettings();

  const resourcesQuery = useMemoFirebase(
    () => (firestore && user ? collection(firestore, 'resources') : null),
    [firestore, user]
  );
  const { data: classrooms, isLoading } = useCollection<Resource>(resourcesQuery);

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<Resource | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [name, setName] = useState('');
  const [type, setType] = useState<ClassroomType>('classroom');
  const [capacity, setCapacity] = useState(12);
  const [ratePerHour, setRatePerHour] = useState(0);
  const [equipment, setEquipment] = useState('');
  const [color, setColor] = useState('#2563eb');
  const [isPublic, setIsPublic] = useState(true);

  const openAdd = () => {
    setEditingRoom(null);
    setName('');
    setType('classroom');
    setCapacity(businessConfig.academic.defaultGroupCapacity || 12);
    setRatePerHour(0);
    setEquipment('');
    setColor('#2563eb');
    setIsPublic(true);
    setIsDialogOpen(true);
  };

  const openEdit = (room: Resource) => {
    setEditingRoom(room);
    setName(room.name);
    setType((room.type as ClassroomType) || 'classroom');
    setCapacity(room.capacity || 12);
    setRatePerHour(room.ratePerHour || 0);
    setEquipment((room.equipment || []).join(', '));
    setColor(room.color || '#2563eb');
    setIsPublic(room.isPublic !== false);
    setIsDialogOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firestore) return;
    if (!name.trim()) {
      toast({ variant: 'destructive', title: 'Classroom name is required' });
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        name: name.trim(),
        type,
        capacity: Math.max(1, Number(capacity) || 1),
        ratePerHour: Math.max(0, Number(ratePerHour) || 0),
        equipment: equipment
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
        color: color || '#2563eb',
        isPublic,
      };

      if (editingRoom) {
        await updateDoc(doc(firestore, 'resources', editingRoom.id), payload);
        toast({ title: 'Classroom Updated', description: `${payload.name} saved.` });
      } else {
        await addDoc(collection(firestore, 'resources'), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        toast({ title: 'Classroom Created', description: `${payload.name} added.` });
      }
      setIsDialogOpen(false);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Save Failed', description: err.message });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (roomId: string) => {
    if (!firestore) return;
    try {
      await deleteDoc(doc(firestore, 'resources', roomId));
      toast({ title: 'Classroom Deleted' });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Delete Failed', description: err.message });
    }
  };

  const getTypeLabel = (rawType: string) => {
    return CLASSROOM_TYPES.find((t) => t.value === rawType)?.label || rawType;
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <PageHeader title="Classrooms & Learning Rooms" />
          <p className="text-sm text-muted-foreground mt-1">
            Configure physical classrooms, 1-on-1 coaching booths, speaking labs, and virtual Zoom/Meet rooms.
          </p>
        </div>
        <Button onClick={openAdd}>
          <PlusCircle className="mr-2 h-4 w-4" /> Add Classroom
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Rooms Directory</CardTitle>
          <CardDescription>Assign these rooms when creating Group Classes or 1-on-1 Coaching Plans.</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {isLoading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : !classrooms || classrooms.length === 0 ? (
            <div className="text-center py-10 space-y-2 text-muted-foreground">
              <DoorOpen className="h-8 w-8 mx-auto" />
              <p className="text-sm font-medium text-slate-700">No classrooms configured yet</p>
              <Button size="sm" variant="outline" onClick={openAdd}>
                Add First Classroom
              </Button>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Classroom</TableHead>
                  <TableHead>Room Type</TableHead>
                  <TableHead>Seat Capacity</TableHead>
                  <TableHead>Equipment / Notes</TableHead>
                  <TableHead>Optional Rate/Hr</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {classrooms.map((room) => (
                  <TableRow key={room.id}>
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-full shrink-0 border"
                          style={{ backgroundColor: room.color || '#2563eb' }}
                        />
                        {room.name}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{getTypeLabel(room.type)}</Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{room.capacity} seats</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {room.equipment && room.equipment.length > 0
                        ? room.equipment.join(', ')
                        : '—'}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {room.ratePerHour > 0 ? formatMoney(room.ratePerHour, businessConfig) : 'Included'}
                    </TableCell>
                    <TableCell>
                      <Badge variant={room.isPublic !== false ? 'secondary' : 'outline'}>
                        {room.isPublic !== false ? 'Active' : 'Internal'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <DataTableRowActions
                        onEdit={() => openEdit(room)}
                        onDelete={() => handleDelete(room.id)}
                        deleteLabel="Delete Classroom"
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editingRoom ? 'Edit Classroom' : 'Add Classroom'}</DialogTitle>
            <DialogDescription>
              Set capacity, equipment, and optional rental rate for this teaching room.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="room-name">Room Name *</Label>
              <Input
                id="room-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Room 101 — Cambridge, Coaching Pod A"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Room Type</Label>
                <Select value={type} onValueChange={(v) => setType(v as ClassroomType)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CLASSROOM_TYPES.map((t) => (
                      <SelectItem key={t.value} value={t.value}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="room-cap">Capacity (Seats)</Label>
                <Input
                  id="room-cap"
                  type="number"
                  min={1}
                  value={capacity}
                  onChange={(e) => setCapacity(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="room-rate">
                  Optional Rate/Hr ({businessConfig.currency.symbol})
                </Label>
                <Input
                  id="room-rate"
                  type="number"
                  min={0}
                  step="0.5"
                  value={ratePerHour}
                  onChange={(e) => setRatePerHour(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="room-color">Calendar Color</Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="room-color"
                    type="color"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    className="w-12 h-9 p-1 cursor-pointer"
                  />
                  <Input
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    className="font-mono text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="room-equip">Equipment (comma-separated)</Label>
              <Input
                id="room-equip"
                value={equipment}
                onChange={(e) => setEquipment(e.target.value)}
                placeholder="Whiteboard, Projector, Audio Speakers"
              />
            </div>

            <div className="flex items-center justify-between border rounded-lg p-3">
              <Label htmlFor="room-public" className="text-sm">
                Active for Class Assignment
              </Label>
              <Switch id="room-public" checked={isPublic} onCheckedChange={setIsPublic} />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSaving}>
                {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {editingRoom ? 'Save Changes' : 'Create Room'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
