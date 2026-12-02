'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useFirestore, useUser } from '@/firebase';
import { doc, updateDoc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { fetchOmadaStatus } from '@/lib/use-omada-settings';
import { Loader2, LogOut } from 'lucide-react';

interface CheckOutButtonProps {
  memberId: string;
}

export function CheckOutButton({ memberId }: CheckOutButtonProps) {
  const [isLoading, setIsLoading] = useState(false);
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  const handleCheckOut = async () => {
    if (!firestore || !memberId) return;

    setIsLoading(true);
    try {
      const memberRef = doc(firestore, 'members', memberId);
      await updateDoc(memberRef, { isCheckedIn: false, roomAssignment: null });

      if (user) {
        fetchOmadaStatus(firestore)
          .then((omada) => {
            if (!omada.isEnabled || !omada.revokeOnCheckout) return;
            return user.getIdToken().then((token) =>
              fetch('/api/admin/wifi/unauth', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({ memberId, onlyIfAutoRevoke: true }),
              })
            );
          })
          .catch(() => {});
      }

      toast({
        title: 'Checked Out',
        description: 'The member has been successfully checked out.',
      });
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error',
        description: `Failed to check out: ${error.message}`,
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={handleCheckOut}
      disabled={isLoading}
    >
      {isLoading ? (
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
      ) : (
        <LogOut className="mr-2 h-4 w-4" />
      )}
      Check Out
    </Button>
  );
}
