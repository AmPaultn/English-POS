'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { 
  Smartphone, 
  Download, 
  ExternalLink, 
  QrCode, 
  CheckCircle2, 
  ShieldCheck, 
  Sparkles,
  Info
} from 'lucide-react';
import QRCode from 'react-qr-code';

const CLOUD_APK_URL = (process.env.NEXT_PUBLIC_MOBILE_APK_URL || '').trim();
const APK_FILENAME = 'english-center-management.apk';

export function MobileAppDownloadSettings({ id }: { id?: string }) {
  const [downloadUrl, setDownloadUrl] = useState<string>(CLOUD_APK_URL || '/api/download/mobile-app');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      // Use the direct web app download route
      setDownloadUrl(`${window.location.origin}/api/download/mobile-app`);
    }
  }, []);

  return (
    <Card id={id} className="border-emerald-500/30 bg-gradient-to-br from-slate-900/90 via-slate-900/60 to-slate-950 shadow-xl overflow-hidden">
      <CardHeader className="border-b border-border/40 pb-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
              <Smartphone className="h-6 w-6" />
            </div>
            <div>
              <CardTitle className="text-xl flex items-center gap-2">
                Mobile Companion App
                <Badge variant="outline" className="bg-emerald-500/10 text-emerald-400 border-emerald-500/30 font-mono text-xs">
                  Android APK v1.0.0
                </Badge>
              </CardTitle>
              <CardDescription className="mt-1">
                Install the native companion app on Android devices for on-the-go cash register, expense logging, receipt scanning, and 1:1 invoice sharing.
              </CardDescription>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="gap-1 bg-slate-800 text-slate-300">
              <Sparkles className="h-3 w-3 text-amber-400" /> Multi-Site Ready
            </Badge>
            <Badge variant="secondary" className="bg-slate-800 text-slate-300 font-mono">
              ~64 MB
            </Badge>
          </div>
        </div>
      </CardHeader>

      <CardContent className="pt-6 space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* Main Action & Features Column */}
          <div className="lg:col-span-2 space-y-5">
            <div className="flex flex-wrap items-center gap-3">
              <Button asChild size="lg" className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold gap-2 shadow-lg shadow-emerald-900/20">
                <a href={downloadUrl} download={APK_FILENAME}>
                  <Download className="h-5 w-5" /> Download APK Installer
                </a>
              </Button>

              {CLOUD_APK_URL && (
                <Button asChild variant="outline" size="lg" className="border-slate-700 hover:bg-slate-800 text-slate-300 gap-2">
                  <a href={CLOUD_APK_URL} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="h-4 w-4" /> Cloud Mirror Link
                  </a>
                </Button>
              )}
            </div>

            {/* Feature Highlights */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-900/60 border border-slate-800">
                <CheckCircle2 className="h-4 w-4 text-emerald-400 mt-0.5 shrink-0" />
                <div className="text-xs">
                  <span className="font-semibold text-slate-200 block">Multi-Site Switcher</span>
                  <span className="text-muted-foreground">Switch between your configured site databases with a single tap.</span>
                </div>
              </div>

              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-900/60 border border-slate-800">
                <CheckCircle2 className="h-4 w-4 text-emerald-400 mt-0.5 shrink-0" />
                <div className="text-xs">
                  <span className="font-semibold text-slate-200 block">POS Cashbox Register</span>
                  <span className="text-muted-foreground">Product catalog with images, cart tally, and real-time cash drawer tracking.</span>
                </div>
              </div>

              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-900/60 border border-slate-800">
                <CheckCircle2 className="h-4 w-4 text-emerald-400 mt-0.5 shrink-0" />
                <div className="text-xs">
                  <span className="font-semibold text-slate-200 block">Adobe Scan Receipt Scanner</span>
                  <span className="text-muted-foreground">Snap multiple receipt pages and compile them into a single PDF document.</span>
                </div>
              </div>

              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-900/60 border border-slate-800">
                <CheckCircle2 className="h-4 w-4 text-emerald-400 mt-0.5 shrink-0" />
                <div className="text-xs">
                  <span className="font-semibold text-slate-200 block">Official 1:1 Invoices</span>
                  <span className="text-muted-foreground">Commercial invoice layout with tax breakdown and payment status stamps.</span>
                </div>
              </div>
            </div>

            {/* Step-by-Step Instructions */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-200 uppercase tracking-wider">
                <ShieldCheck className="h-4 w-4 text-emerald-400" /> How to Install on Android
              </div>
              <ol className="text-xs text-slate-300 space-y-2 list-decimal list-inside leading-relaxed">
                <li>
                  <span className="font-medium text-slate-100">Download the file:</span> Tap <strong>Download APK</strong> or scan the QR code.
                </li>
                <li>
                  <span className="font-medium text-slate-100">Allow installation:</span> When opening the APK, if Android displays <em>"For security, your phone is not allowed to install unknown apps"</em>, tap <strong>Settings</strong> and switch on <strong>Allow from this source</strong>.
                </li>
                <li>
                  <span className="font-medium text-slate-100">Install:</span> Tap <strong>Install</strong>, then tap <strong>Open</strong> once complete.
                </li>
                <li>
                  <span className="font-medium text-slate-100">Sign in:</span> Choose your configured location and log in using your admin email and password.
                </li>
              </ol>
            </div>
          </div>

          {/* QR Code Column */}
          <div className="flex flex-col items-center justify-center p-6 rounded-2xl bg-slate-950/70 border border-slate-800/80 text-center space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-300 uppercase tracking-wider">
              <QrCode className="h-4 w-4 text-emerald-400" /> Scan with Phone Camera
            </div>

            <div className="p-3 bg-white rounded-xl shadow-lg shadow-black/40">
              <QRCode
                value={downloadUrl}
                size={160}
                style={{ height: 'auto', maxWidth: '100%', width: '100%' }}
                viewBox="0 0 256 256"
              />
            </div>

            <p className="text-xs text-muted-foreground max-w-[200px] leading-relaxed">
              Scan with your Android phone's camera app to download directly without typing a link.
            </p>

            <div className="text-[11px] font-mono text-emerald-400/80 bg-emerald-950/40 px-2.5 py-1 rounded-md border border-emerald-800/30 truncate max-w-full">
              /api/download/mobile-app
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
