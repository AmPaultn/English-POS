'use client';

import { useState } from 'react';
import QRCode from 'react-qr-code';
import { Button } from '@/components/ui/button';
import { Loader2, Wallet } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

interface WalletPassButtonProps {
  memberId: string;
  memberName: string;
  memberTier?: string;
  loyaltyPoints?: number;
}

export default function WalletPassButton({ 
  memberId, 
  memberName, 
  memberTier = 'Standard', 
  loyaltyPoints = 0 
}: WalletPassButtonProps) {
  const [url, setUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const { toast } = useToast();

  const handleGeneratePass = async () => {
    setIsLoading(true);
    try {
      const response = await fetch('/api/create-wallet-pass', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          memberId,
          memberName,
          memberTier,
          loyaltyPoints,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        console.error("Backend Error Details:", data.details);
        throw new Error(data.details || data.error || 'Failed to generate wallet pass.');
      }
      
      if (!data.url) throw new Error("No URL returned from server");

      setUrl(data.url);
      
      window.open(data.url, '_blank');
      
      toast({
        title: "Pass Generated",
        description: "Google Wallet pass created successfully.",
      });

    } catch (error: any) {
      console.error("Error in handleGeneratePass:", error);
      toast({
        variant: "destructive",
        title: "Generation Failed",
        description: error.message || "An unexpected error occurred.",
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" className="gap-2">
          <Wallet className="h-4 w-4" />
          Add to Wallet
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Google Wallet Membership</DialogTitle>
          <DialogDescription>
            Scan the code below or click the button to add this membership to Google Wallet.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col items-center justify-center space-y-6 py-4">
          {!url ? (
            <div className="text-center space-y-4">
               <p className="text-sm text-muted-foreground">
                 Click to generate your unique secure pass.
               </p>
               <Button onClick={handleGeneratePass} disabled={isLoading}>
                 {isLoading ? (
                   <>
                     <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                     Generating Secure Pass...
                   </>
                 ) : (
                   'Generate Pass'
                 )}
               </Button>
            </div>
          ) : (
            <>
              <div className="bg-white p-4 rounded-lg shadow-sm border">
                <QRCode value={url} size={200} level="H" />
              </div>
              
              <div className="flex flex-col gap-2 w-full">
                <Button className="w-full" onClick={() => window.open(url, '_blank')}>
                  <Wallet className="mr-2 h-4 w-4" />
                  Add to Google Wallet App
                </Button>
                <p className="text-xs text-center text-muted-foreground mt-2">
                  Use your phone camera to scan the code above.
                </p>
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}