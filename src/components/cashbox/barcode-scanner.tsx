'use client';
import { useState, useRef, useEffect } from 'react';
import BarcodeScannerComponent from 'react-qr-barcode-scanner';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { Alert, AlertDescription, AlertTitle } from '../ui/alert';

interface BarcodeScannerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onBarcodeScanned: (barcode: string) => void;
}

export function BarcodeScanner({ open, onOpenChange, onBarcodeScanned }: BarcodeScannerProps) {
  const [hasCameraPermission, setHasCameraPermission] = useState<boolean | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const { toast } = useToast();

  useEffect(() => {
    if (open) {
      const getCameraPermission = async () => {
        try {
          // Only request the stream if we don't know the permission status yet
          if (hasCameraPermission === null) {
            const stream = await navigator.mediaDevices.getUserMedia({ video: true });
            setHasCameraPermission(true);
            // We don't need to do anything with the stream here, 
            // react-barcode-scanner will handle it. We just need to request permission.
            // But we should stop the track to turn off the camera light
            stream.getTracks().forEach(track => track.stop());
          }
        } catch (error) {
          console.error('Error accessing camera:', error);
          setHasCameraPermission(false);
          toast({
            variant: 'destructive',
            title: 'Camera Access Denied',
            description: 'Please enable camera permissions in your browser settings to use the scanner.',
          });
        }
      };
      getCameraPermission();
    }
  }, [open, toast, hasCameraPermission]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Scan Barcode</DialogTitle>
          <DialogDescription>
            Point the camera at the barcode on the member's receipt.
          </DialogDescription>
        </DialogHeader>
        <div className="py-4">
          {hasCameraPermission === false && (
            <Alert variant="destructive">
              <AlertTitle>Camera Access Required</AlertTitle>
              <AlertDescription>
                Please allow camera access in your browser to use this feature.
              </AlertDescription>
            </Alert>
          )}
          {hasCameraPermission && (
            <BarcodeScannerComponent
                width={500}
                height={300}
                onUpdate={(err: any, result: any) => {
                    if (result) {
                        onBarcodeScanned(result.getText());
                    }
                }}
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
