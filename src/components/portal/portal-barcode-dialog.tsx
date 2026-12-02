'use client';

import Barcode from 'react-barcode';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Member } from '@/lib/types';
import { QrCode, Ticket, MapPin } from 'lucide-react';

interface CheckInPassDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  member: Member;
  isPassActive: boolean;
  deskAreaName?: string;
}

export function CheckInPassDialog({
  open,
  onOpenChange,
  member,
  isPassActive,
  deskAreaName,
}: CheckInPassDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-primary" />
            Digital Check-In ID
          </DialogTitle>
          <DialogDescription>
            Show this barcode at reception to check in or verify your membership.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-xl border bg-slate-50 p-5 flex flex-col items-center text-center gap-3">
          <div className="space-y-1">
            <div className="text-lg font-black text-slate-900">{member.name}</div>
            <div className="text-xs font-semibold text-slate-500">
              {member.passType || 'Member'}
            </div>
          </div>

          <div className="flex flex-wrap justify-center gap-1.5">
            <Badge
              variant={isPassActive ? 'default' : 'destructive'}
              className={isPassActive ? 'bg-green-600 hover:bg-green-600' : ''}
            >
              {isPassActive ? 'ACTIVE PASS' : 'EXPIRED'}
            </Badge>
            {member.isCheckedIn && (
              <Badge variant="secondary" className="gap-1">
                <MapPin className="h-3 w-3" />
                {deskAreaName || 'Checked In'}
              </Badge>
            )}
            {member.passType?.toLowerCase().includes('flex') &&
              typeof member.remainingPasses === 'number' && (
                <Badge variant="outline" className="gap-1 bg-white">
                  <Ticket className="h-3 w-3" />
                  {member.remainingPasses} Visits Left
                </Badge>
              )}
          </div>

          <div className="bg-white rounded-lg border px-3 py-4 w-full flex justify-center overflow-x-auto">
            <Barcode value={member.id} height={64} width={1.6} fontSize={12} />
          </div>
        </div>

        <DialogFooter>
          <Button type="button" className="w-full" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
