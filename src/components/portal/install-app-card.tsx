'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { CheckCircle2, Download, MoreVertical, Share, Smartphone } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function InstallAppButton({
  variant = 'outline',
  size = 'sm',
  className,
}: {
  variant?: 'default' | 'outline' | 'secondary' | 'ghost';
  size?: 'default' | 'sm' | 'lg';
  className?: string;
}) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [platform, setPlatform] = useState<'ios' | 'android' | 'desktop'>('desktop');
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Register the PWA service worker so the portal meets installability requirements
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
    }

    const checkStandalone = () => {
      const standalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true;
      setIsInstalled(standalone);
    };
    checkStandalone();

    const ua = window.navigator.userAgent.toLowerCase();
    if (/iphone|ipad|ipod/.test(ua)) {
      setPlatform('ios');
    } else if (/android/.test(ua)) {
      setPlatform('android');
    } else {
      setPlatform('desktop');
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      toast({
        title: 'App Installed',
        description: 'You can now launch the Client Portal directly from your home screen.',
      });
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, [toast]);

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setDeferredPrompt(null);
      }
      return;
    }
    setIsHelpOpen(true);
  };

  if (isInstalled) {
    return (
      <Badge variant="secondary" className="gap-1.5 py-1 px-2.5 text-emerald-700 dark:text-emerald-300">
        <CheckCircle2 className="h-3.5 w-3.5" />
        App Installed
      </Badge>
    );
  }

  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={size}
        onClick={handleInstallClick}
        className={className}
      >
        <Download className="mr-2 h-4 w-4" />
        Get App
      </Button>

      <Dialog open={isHelpOpen} onOpenChange={setIsHelpOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Smartphone className="h-5 w-5 text-primary" />
              Install Student Portal App
            </DialogTitle>
            <DialogDescription>
              Add the Student Portal to your device for instant 1-tap access to class schedules, attendance tracking, and assignments.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-sm">
            {platform === 'ios' ? (
              <div className="rounded-lg border bg-muted/40 p-4 space-y-2.5">
                <p className="font-semibold">iPhone &amp; iPad (Safari)</p>
                <ol className="list-decimal list-inside space-y-1.5 text-muted-foreground">
                  <li>
                    Tap the <span className="inline-flex items-center gap-1 font-medium text-foreground"><Share className="h-3.5 w-3.5" /> Share</span> button in Safari&apos;s toolbar.
                  </li>
                  <li>
                    Scroll down and tap <span className="font-medium text-foreground">Add to Home Screen</span>.
                  </li>
                  <li>
                    Tap <span className="font-medium text-foreground">Add</span> in the top-right corner.
                  </li>
                </ol>
              </div>
            ) : platform === 'android' ? (
              <div className="rounded-lg border bg-muted/40 p-4 space-y-2.5">
                <p className="font-semibold">Android (Chrome / Edge)</p>
                <ol className="list-decimal list-inside space-y-1.5 text-muted-foreground">
                  <li>
                    Tap the browser menu <span className="inline-flex items-center font-medium text-foreground"><MoreVertical className="h-3.5 w-3.5" /></span> in the top-right corner.
                  </li>
                  <li>
                    Tap <span className="font-medium text-foreground">Install app</span> or <span className="font-medium text-foreground">Add to Home screen</span>.
                  </li>
                  <li>
                    Confirm by tapping <span className="font-medium text-foreground">Install</span>.
                  </li>
                </ol>
              </div>
            ) : (
              <div className="rounded-lg border bg-muted/40 p-4 space-y-2.5">
                <p className="font-semibold">Desktop (Chrome / Edge / Safari)</p>
                <ul className="list-disc list-inside space-y-1.5 text-muted-foreground">
                  <li>
                    <strong>Chrome / Edge:</strong> Click the install icon in the right side of the address bar, or open menu &rarr; <em>Cast, save, and share</em> &rarr; <em>Install page as app</em>.
                  </li>
                  <li>
                    <strong>Mac Safari:</strong> Click <em>File</em> &rarr; <em>Add to Dock</em>.
                  </li>
                </ul>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button type="button" onClick={() => setIsHelpOpen(false)}>Got it</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
