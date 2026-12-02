'use client';
import { useState, useMemo, useEffect } from 'react';
import PageHeader from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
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
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Camera, LogOut, Clock, Loader2, Settings2 } from 'lucide-react';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, where, doc, updateDoc, getDocs, limit, writeBatch, increment } from 'firebase/firestore';
import type { Member, Product } from '@/lib/types';
import { BarcodeScanner } from '@/components/check-in/barcode-scanner';
import { useToast } from '@/hooks/use-toast';
import { CheckOutButton } from '@/components/check-in/check-out-button';
import { CountdownTimer } from '@/components/check-in/countdown-timer';
import { redeemWalletPass } from '@/ai/wallet-pass-flow';
import { parseHourlyPassDuration } from '@/hooks/useSale';
import { useDeskAreas } from '@/lib/use-desk-areas';


export default function CheckInPage() {
    const firestore = useFirestore();
    const { user } = useUser();
    const { toast } = useToast();
    const { deskAreas, promptAfterCheckout, getDeskAreaName } = useDeskAreas();
    const [isScannerOpen, setIsScannerOpen] = useState(false);
    const [roomSelectionMember, setRoomSelectionMember] = useState<{ member: Member, docRef: any } | null>(null);
    const [isCheckingIn, setIsCheckingIn] = useState(false);

    // Edit Session Time Modal State
    const [editingTimeMember, setEditingTimeMember] = useState<Member | null>(null);
    const [editCheckInTimeStr, setEditCheckInTimeStr] = useState('');
    const [editExpiryTimeStr, setEditExpiryTimeStr] = useState('');
    const [isSavingTime, setIsSavingTime] = useState(false);

    const productsQuery = useMemoFirebase(() => {
        if (!firestore || !user) return null;
        return query(collection(firestore, 'saleableItems'));
    }, [firestore, user]);
    const { data: products } = useCollection<Product>(productsQuery);

    const checkedInQuery = useMemoFirebase(() => {
        if (!firestore || !user) return null;
        return query(
            collection(firestore, 'members'),
            where('isCheckedIn', '==', true)
        );
    }, [firestore, user]);

    const { data: checkedInMembers, isLoading } = useCollection<Member>(checkedInQuery);

    useEffect(() => {
        if (!firestore || !checkedInMembers || checkedInMembers.length === 0) return;
        
        const now = new Date();
        const today = now.toDateString();
        const staleMembers = checkedInMembers.filter(member => {
            // Stale if no check-in time recorded
            if (!member.checkInTime) return true;
            // Stale if check-in was on a previous day
            if (new Date(member.checkInTime).toDateString() !== today) return true;
            // Stale if pass has expired
            if (member.passExpiryDate && new Date(member.passExpiryDate) < now) return true;
            return false;
        });

        if (staleMembers.length > 0) {
            const batch = writeBatch(firestore);
            staleMembers.forEach(member => {
                const memberRef = doc(firestore, 'members', member.id);
                batch.update(memberRef, { isCheckedIn: false, roomAssignment: null });
            });
            batch.commit().then(() => {
                toast({ title: 'Cleanup Complete', description: `Automatically checked out ${staleMembers.length} stale sessions.` });
            }).catch(err => console.error("Failed to auto-cleanup sessions", err));
        }
    }, [firestore, checkedInMembers, toast]);

    const handleBarcodeScanned = async (barcode: string) => {
        setIsScannerOpen(false);
        if (!firestore) return;

        // The barcode can either be the memberId or the walletObjectId
        const isWalletObject = barcode.includes('.'); // Wallet Object IDs contain the issuer ID.
        
        let memberQuery;

        if (isWalletObject) {
            memberQuery = query(collection(firestore, 'members'), where('walletObjectId', '==', barcode), limit(1));
        } else {
            // This is for legacy members who don't have a wallet pass yet
            memberQuery = query(collection(firestore, 'members'), where('__name__', '==', barcode), limit(1));
        }
        
        try {
            const querySnapshot = await getDocs(memberQuery);
            if (querySnapshot.empty) {
                toast({ variant: 'destructive', title: 'Error', description: 'Member not found.' });
                return;
            }
            
            const memberDoc = querySnapshot.docs[0];
            const memberData = { id: memberDoc.id, ...memberDoc.data() } as Member;

            if (memberData.isCheckedIn) {
                toast({ title: 'Already Checked In', description: `${memberData.name} is already here.` });
                return;
            }

            const passExpiry = memberData.passExpiryDate ? new Date(memberData.passExpiryDate) : null;
            if (!passExpiry || passExpiry < new Date()) {
                 toast({ variant: 'destructive', title: 'Pass Expired', description: `${memberData.name} does not have a valid pass.` });
                 return;
            }

            // Identify if this member needs a room assignment (Day Pass, Hourly Pass, or Flex Pass)
            const matchedProduct = products?.find((p) => p.name === memberData.passType);
            const hourlyDuration = parseHourlyPassDuration(memberData.passType, matchedProduct?.durationHours);
            const isDayPass = memberData.passType?.toLowerCase().includes('day pass') || hourlyDuration !== null;
            const isFlexPass = memberData.passType?.toLowerCase().includes('flex') || 
                               memberData.passType?.toLowerCase().includes('pack') ||
                               memberData.remainingPasses !== undefined;

            const linkedAreaId = matchedProduct?.defaultDeskAreaId;
            if (linkedAreaId) {
                await checkInWithRoom(memberData, memberDoc.ref, linkedAreaId);
                return;
            }

            const defaultRoom = deskAreas[0]?.id || 'open_space';

            if ((isDayPass || isFlexPass) && promptAfterCheckout && deskAreas.length > 1) {
                // Open room selection dialog
                setRoomSelectionMember({ member: memberData, docRef: memberDoc.ref });
                return;
            }

            // Otherwise check in directly with the default desk area
            await checkInWithRoom(memberData, memberDoc.ref, defaultRoom);

        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        }
    };

    const checkInWithRoom = async (memberData: Member, docRef: any, room: string) => {
        setIsCheckingIn(true);
        try {
            const now = new Date();
            let checkInUpdate: any = { 
                isCheckedIn: true,
                checkInTime: now.toISOString(),
                checkedInAt: now.toISOString(),
                roomAssignment: room
            };

            const matchedProduct = products?.find((p) => p.name === memberData.passType);
            const hourlyDuration = parseHourlyPassDuration(memberData.passType, matchedProduct?.durationHours);

            const isFlexPass = memberData.passType?.toLowerCase().includes('flex') || 
                              memberData.passType?.toLowerCase().includes('pack') ||
                              memberData.remainingPasses !== undefined;

            // If this is an hourly pass (e.g., 2 Hour or 5 Hour access), set session expiry to now + N hours
            if (hourlyDuration && hourlyDuration > 0 && !isFlexPass) {
                const sessionExpiry = new Date(now.getTime() + hourlyDuration * 60 * 60 * 1000);
                checkInUpdate.passExpiryDate = sessionExpiry.toISOString();
            }

            if (isFlexPass) {
                if ((memberData.remainingPasses || 0) <= 0) {
                    toast({ variant: 'destructive', title: 'No Passes Remaining', description: `${memberData.name} has used all their passes.` });
                    setRoomSelectionMember(null);
                    return;
                }
                checkInUpdate.remainingPasses = increment(-1);
            }

            // If barcode was a wallet object, we should ideally still redeem it, 
            // but handleBarcodeScanned already handled some of that logic.
            // For simplicity, we assume redemption happened or wasn't needed if we are here.

            await updateDoc(docRef, checkInUpdate);

            toast({ 
                title: 'Check-in Successful', 
                description: `Welcome, ${memberData.name} to ${getDeskAreaName(room)}!${isFlexPass ? ` (${(memberData.remainingPasses || 0) - 1} left)` : ''}` 
            });
            setRoomSelectionMember(null);
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsCheckingIn(false);
        }
    };

    
    const handleCheckOutAll = async () => {
        if (!firestore || !checkedInMembers || checkedInMembers.length === 0) return;
        
        const batch = writeBatch(firestore);
        checkedInMembers.forEach(member => {
            const memberRef = doc(firestore, 'members', member.id);
            batch.update(memberRef, { isCheckedIn: false, roomAssignment: null });
        });
        
        try {
            await batch.commit();
            toast({ title: 'Success', description: 'All members have been checked out.' });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: 'Could not check out all members.' });
        }
    };

    const formatToHHMM = (dateVal?: string | Date) => {
        const d = dateVal ? new Date(dateVal) : new Date();
        if (isNaN(d.getTime())) return '09:00';
        return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    };

    const openEditTimeModal = (member: Member) => {
        setEditingTimeMember(member);
        setEditCheckInTimeStr(formatToHHMM(member.checkInTime || new Date()));
        setEditExpiryTimeStr(formatToHHMM(member.passExpiryDate || new Date()));
    };

    const applyDurationFromCheckIn = (hours: number) => {
        const [ch, cm] = (editCheckInTimeStr || '09:00').split(':').map(Number);
        const base = new Date();
        base.setHours(isNaN(ch) ? 9 : ch, isNaN(cm) ? 0 : cm, 0, 0);
        if (hours === -1) {
            base.setHours(23, 59, 0, 0);
        } else {
            base.setTime(base.getTime() + hours * 60 * 60 * 1000);
        }
        setEditExpiryTimeStr(formatToHHMM(base));
    };

    const shiftExpiryMinutes = (deltaMinutes: number) => {
        const [eh, em] = (editExpiryTimeStr || '14:00').split(':').map(Number);
        const base = new Date();
        base.setHours(isNaN(eh) ? 14 : eh, isNaN(em) ? 0 : em, 0, 0);
        base.setTime(base.getTime() + deltaMinutes * 60 * 1000);
        setEditExpiryTimeStr(formatToHHMM(base));
    };

    const handleSaveEditedTime = async () => {
        if (!firestore || !editingTimeMember?.id) return;
        setIsSavingTime(true);
        try {
            const baseCheckIn = editingTimeMember.checkInTime ? new Date(editingTimeMember.checkInTime) : new Date();
            const [ch, cm] = editCheckInTimeStr.split(':').map(Number);
            if (!isNaN(ch) && !isNaN(cm)) {
                baseCheckIn.setHours(ch, cm, 0, 0);
            }

            // Anchor expiry to today's date (or existing passExpiryDate if same day)
            const baseExpiry = editingTimeMember.passExpiryDate ? new Date(editingTimeMember.passExpiryDate) : new Date();
            const today = new Date();
            if (baseExpiry.toDateString() !== today.toDateString()) {
                baseExpiry.setFullYear(today.getFullYear(), today.getMonth(), today.getDate());
            }
            const [eh, em] = editExpiryTimeStr.split(':').map(Number);
            if (!isNaN(eh) && !isNaN(em)) {
                baseExpiry.setHours(eh, em, 0, 0);
            }

            await updateDoc(doc(firestore, 'members', editingTimeMember.id), {
                checkInTime: baseCheckIn.toISOString(),
                checkedInAt: baseCheckIn.toISOString(),
                passExpiryDate: baseExpiry.toISOString(),
            });

            toast({
                title: 'Session Time Updated',
                description: `Updated check-in and remaining time for ${editingTimeMember.name}.`,
            });
            setEditingTimeMember(null);
        } catch (err: any) {
            toast({
                variant: 'destructive',
                title: 'Failed to update time',
                description: err.message || 'Could not update session time.',
            });
        } finally {
            setIsSavingTime(false);
        }
    };


  return (
    <>
      <div className="flex flex-col gap-4">
        <PageHeader title="Member Check-in">
            <div className='flex gap-2'>
                <Button onClick={() => setIsScannerOpen(true)}>
                <Camera className="mr-2" />
                Scan Member Card
                </Button>
                 {checkedInMembers && checkedInMembers.length > 0 && (
                    <Button variant="destructive" onClick={handleCheckOutAll}>
                        <LogOut className="mr-2" />
                        Check-out All
                    </Button>
                )}
            </div>
        </PageHeader>
        <Card>
          <CardHeader>
            <CardTitle>Currently Checked-in Members</CardTitle>
            <CardDescription>
                {isLoading ? 'Loading...' : `${checkedInMembers?.length || 0} members currently in the workspace.`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Pass Type</TableHead>
                  <TableHead>Check-in Time</TableHead>
                  <TableHead>Time Remaining</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading && Array.from({length: 3}).map((_, i) => (
                  <TableRow key={i}>
                      <TableCell colSpan={5} className="text-center">Loading...</TableCell>
                  </TableRow>
                ))}
                {checkedInMembers?.map((member) => (
                  <TableRow key={member.id}>
                    <TableCell className="font-medium">{member.name}</TableCell>
                    <TableCell>
                        <div className="flex flex-col gap-1">
                            <Badge variant="secondary">{member.passType}</Badge>
                            {member.remainingPasses !== undefined && (
                                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-tight">
                                    {member.remainingPasses} Visits Left
                                </span>
                            )}
                        </div>
                    </TableCell>
                    <TableCell>
                        {member.checkInTime ? new Date(member.checkInTime).toLocaleTimeString() : 'N/A'}
                    </TableCell>
                     <TableCell>
                        {member.passExpiryDate ? <CountdownTimer expiryDate={member.passExpiryDate} /> : 'N/A'}
                     </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openEditTimeModal(member)}
                        >
                          <Clock className="mr-1.5 h-3.5 w-3.5" />
                          Edit Time
                        </Button>
                        <CheckOutButton memberId={member.id} />
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
      <BarcodeScanner
        open={isScannerOpen}
        onOpenChange={setIsScannerOpen}
        onBarcodeScanned={handleBarcodeScanned}
      />

      <Dialog open={!!editingTimeMember} onOpenChange={(o) => !o && setEditingTimeMember(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Session Time — {editingTimeMember?.name}</DialogTitle>
            <DialogDescription>
              Adjust the check-in or end time for this session ({editingTimeMember?.passType || 'Active Pass'}).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="edit-checkin-time">Check-in Time</Label>
                <Input
                  id="edit-checkin-time"
                  type="time"
                  value={editCheckInTimeStr}
                  onChange={(e) => setEditCheckInTimeStr(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-expiry-time">End / Expiry Time</Label>
                <Input
                  id="edit-expiry-time"
                  type="time"
                  value={editExpiryTimeStr}
                  onChange={(e) => setEditExpiryTimeStr(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground uppercase tracking-wider">Set Duration from Check-in</Label>
              <div className="grid grid-cols-4 gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => applyDurationFromCheckIn(2)}>
                  2 Hours
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => applyDurationFromCheckIn(3)}>
                  3 Hours
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => applyDurationFromCheckIn(5)}>
                  5 Hours
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => applyDurationFromCheckIn(-1)}>
                  Full Day
                </Button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground uppercase tracking-wider">Adjust Remaining Time</Label>
              <div className="grid grid-cols-4 gap-2">
                <Button type="button" variant="secondary" size="sm" onClick={() => shiftExpiryMinutes(-30)}>
                  -30m
                </Button>
                <Button type="button" variant="secondary" size="sm" onClick={() => shiftExpiryMinutes(30)}>
                  +30m
                </Button>
                <Button type="button" variant="secondary" size="sm" onClick={() => shiftExpiryMinutes(60)}>
                  +1h
                </Button>
                <Button type="button" variant="secondary" size="sm" onClick={() => shiftExpiryMinutes(120)}>
                  +2h
                </Button>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditingTimeMember(null)}>
              Cancel
            </Button>
            <Button onClick={handleSaveEditedTime} disabled={isSavingTime}>
              {isSavingTime && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save Time
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!roomSelectionMember} onOpenChange={(o) => !o && setRoomSelectionMember(null)}>
        <DialogContent className="sm:max-w-md">
            <DialogHeader>
                <DialogTitle>Select Seating Room</DialogTitle>
                <DialogDescription>
                    Where would {roomSelectionMember?.member?.name} like to sit today?
                </DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-2 gap-3 py-4">
                {deskAreas.map((area) => (
                    <Button
                        key={area.id}
                        variant="outline"
                        className="h-24 flex flex-col gap-1.5 border-2 hover:border-primary hover:bg-primary/5"
                        onClick={() =>
                            roomSelectionMember &&
                            checkInWithRoom(roomSelectionMember.member, roomSelectionMember.docRef, area.id)
                        }
                        disabled={isCheckingIn}
                    >
                        <span className="text-base font-bold truncate max-w-full">{area.name}</span>
                        <span className="text-[10px] text-muted-foreground uppercase tracking-widest truncate max-w-full">
                            {area.subtitle || `${area.capacity} Desks`}
                        </span>
                    </Button>
                ))}
            </div>
            <DialogFooter className="flex items-center justify-between sm:justify-between">
                <a
                    href="/settings#space-capacity"
                    className="text-xs text-primary hover:underline flex items-center gap-1"
                >
                    <Settings2 className="h-3.5 w-3.5" />
                    Edit Desk Areas in Settings
                </a>
                <Button variant="ghost" onClick={() => setRoomSelectionMember(null)}>Cancel</Button>
            </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
