'use client';

import { useState, useEffect, useRef, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Wifi, Loader2, CheckCircle2, AlertCircle, Clock, ShieldCheck, ExternalLink, Laptop, ArrowLeft, UserCheck } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

interface PublicPortalConfig {
  businessName: string;
  isEnabled: boolean;
  ssidName: string;
  welcomeTitle: string;
  supportPhone: string;
  fallbackRedirectUrl: string;
}

function WifiPortalContent() {
  const searchParams = useSearchParams();

  // Captured Omada OC300 External Portal query parameters
  const [clientMac, setClientMac] = useState('');
  const [apMac, setApMac] = useState('');
  const [gatewayMac, setGatewayMac] = useState('');
  const [ssid, setSsid] = useState('');
  const [radioId, setRadioId] = useState('');
  const [vid, setVid] = useState('');
  const [clientIp, setClientIp] = useState('');
  const [site, setSite] = useState('');
  const [omadacId, setOmadacId] = useState('');
  const [redirectUrl, setRedirectUrl] = useState('https://www.google.com');

  // Public business/branding config
  const [portalConfig, setPortalConfig] = useState<PublicPortalConfig | null>(null);

  // Guest credential & multi-step profile capture state
  const [step, setStep] = useState<'identify' | 'profile'>('identify');
  const [missingFields, setMissingFields] = useState<{
    name: boolean;
    phone: boolean;
    email: boolean;
  } | null>(null);
  const [verifiedPassType, setVerifiedPassType] = useState('');
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const profileFirstInputRef = useRef<HTMLInputElement | null>(null);

  const [identifier, setIdentifier] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [connectedInfo, setConnectedInfo] = useState<{
    memberName?: string;
    passType?: string;
    expiresInHrs?: number;
    deviceCount?: number;
    deviceLimit?: number;
  } | null>(null);

  useEffect(() => {
    if (step === 'profile') {
      profileFirstInputRef.current?.focus();
    }
  }, [step]);

  useEffect(() => {
    fetch('/api/omada/config')
      .then((r) => r.json())
      .then((cfg: PublicPortalConfig) => {
        setPortalConfig(cfg);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    // Support all Omada SDN v4/v5/v6 and Cloud redirect parameter aliases
    const cMac =
      searchParams.get('clientMac') ||
      searchParams.get('cid') ||
      searchParams.get('client_mac') ||
      '';
    const aMac =
      searchParams.get('apMac') ||
      searchParams.get('ap') ||
      searchParams.get('ap_mac') ||
      '';
    const gMac =
      searchParams.get('gatewayMac') ||
      searchParams.get('gateway_mac') ||
      searchParams.get('gwMac') ||
      '';
    const netSsid =
      searchParams.get('ssidName') ||
      searchParams.get('ssid') ||
      '';
    const rId =
      searchParams.get('radioId') ||
      searchParams.get('rid') ||
      '';
    const cIp =
      searchParams.get('clientIp') ||
      searchParams.get('ip') ||
      '';
    const vId = searchParams.get('vid') || '';
    const omadaSite = searchParams.get('site') || searchParams.get('siteName') || '';
    const ctrlId = searchParams.get('omadacId') || searchParams.get('controllerId') || '';
    const origin =
      searchParams.get('redirectUrl') ||
      searchParams.get('originUrl') ||
      searchParams.get('redirect_url') ||
      searchParams.get('userurl') ||
      searchParams.get('target') ||
      '';
    const prefillCode = searchParams.get('code') || '';

    setClientMac(cMac);
    setApMac(aMac);
    setGatewayMac(gMac);
    setSsid(netSsid);
    setRadioId(rId);
    setVid(vId);
    setClientIp(cIp);
    setSite(omadaSite);
    setOmadacId(ctrlId);
    if (origin && origin.startsWith('http')) {
      setRedirectUrl(origin);
    }
    if (prefillCode) {
      setIdentifier(prefillCode);
    }
  }, [searchParams]);

  const effectiveRedirectUrl =
    redirectUrl !== 'https://www.google.com'
      ? redirectUrl
      : portalConfig?.fallbackRedirectUrl || 'https://www.google.com';

  const displaySsid = ssid || portalConfig?.ssidName || 'Guest Wi-Fi';
  const businessName = portalConfig?.businessName || 'Workspace';

  const submitAuth = async (profilePayload?: {
    name?: string;
    phone?: string;
    email?: string;
  }) => {
    setStatus('loading');
    setMessage('');

    try {
      const res = await fetch('/api/omada/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: identifier.trim(),
          clientMac,
          apMac,
          gatewayMac,
          ssid: displaySsid,
          radioId,
          vid,
          clientIp,
          site,
          omadacId,
          ...(profilePayload ? { profile: profilePayload } : {}),
        }),
      });

      const data = await res.json();

      if (data.requiresProfile) {
        setMissingFields(
          data.missingFields || { name: true, phone: false, email: true }
        );
        setVerifiedPassType(data.passType || 'Coworking Pass');
        setStep('profile');
        if (!profilePayload) {
          setStatus('idle');
          setMessage('');
        } else {
          setStatus('error');
          setMessage(data.message || 'Please check your details and try again.');
        }
        return;
      }

      if (res.ok && data.success) {
        setStatus('success');
        setMessage(data.message || 'You are now connected to the internet!');
        setConnectedInfo({
          memberName: data.memberName,
          passType: data.passType,
          expiresInHrs: data.expiresInHrs,
          deviceCount: data.deviceCount,
          deviceLimit: data.deviceLimit,
        });

        setTimeout(() => {
          window.location.href = effectiveRedirectUrl;
        }, 3000);
      } else {
        setStatus('error');
        setMessage(data.message || 'Authentication failed. Please verify your pass details.');
      }
    } catch (err) {
      console.error('Portal auth request failed:', err);
      setStatus('error');
      setMessage('Could not reach the Wi-Fi portal server. Please try again or contact reception.');
    }
  };

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim()) {
      setStatus('error');
      setMessage('Please enter your phone number, email, or receipt / Wi-Fi code.');
      return;
    }
    await submitAuth();
  };

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = guestName.trim();
    const cleanPhone = guestPhone.trim();
    const cleanEmail = guestEmail.trim();

    if (missingFields?.name && cleanName.length < 2) {
      setStatus('error');
      setMessage('Please enter your full name to continue.');
      return;
    }
    if (missingFields?.phone && cleanPhone.replace(/\D/g, '').length < 6) {
      setStatus('error');
      setMessage('Please enter a valid phone number to continue.');
      return;
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setStatus('error');
      setMessage('Please enter a valid email address, or leave it blank.');
      return;
    }

    await submitAuth({
      ...(missingFields?.name ? { name: cleanName } : {}),
      ...(missingFields?.phone ? { phone: cleanPhone } : {}),
      ...(cleanEmail ? { email: cleanEmail } : {}),
    });
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-indigo-50/40 to-slate-100 flex items-center justify-center p-4">
      <Card className="w-full max-w-md shadow-2xl border-slate-200/80 bg-white overflow-hidden">
        <CardHeader className="text-center space-y-3 bg-slate-900 text-white pb-6 pt-8">
          <div className="mx-auto bg-indigo-500/20 border border-indigo-400/30 w-16 h-16 rounded-2xl flex items-center justify-center shadow-inner">
            <Wifi className="w-8 h-8 text-indigo-300" />
          </div>
          <div className="space-y-1">
            <Badge variant="outline" className="border-indigo-400/40 text-indigo-200 bg-indigo-500/10 text-[11px] font-semibold">
              {displaySsid}
            </Badge>
            <CardTitle className="text-2xl font-extrabold tracking-tight pt-1">
              {portalConfig?.welcomeTitle || `${businessName} Wi-Fi`}
            </CardTitle>
            <CardDescription className="text-slate-300 text-xs">
              Temporary & member network access powered by {businessName}
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent className="p-6">
          {status === 'success' ? (
            <div className="text-center space-y-5 py-4 animate-in fade-in zoom-in-95 duration-300">
              <div className="mx-auto w-16 h-16 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center">
                <CheckCircle2 className="w-10 h-10 text-emerald-600" />
              </div>

              <div>
                <h3 className="text-xl font-extrabold text-slate-900">You&apos;re Online!</h3>
                <p className="text-sm text-slate-600 mt-1">{message}</p>
              </div>

              {connectedInfo && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-left space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Pass Type</span>
                    <span className="font-bold text-slate-800">{connectedInfo.passType}</span>
                  </div>
                  {connectedInfo.expiresInHrs !== undefined && (
                    <div className="flex justify-between items-center">
                      <span className="text-slate-500 flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" /> Access Granted
                      </span>
                      <span className="font-bold text-emerald-700">
                        {connectedInfo.expiresInHrs >= 1
                          ? `${connectedInfo.expiresInHrs} hours`
                          : `${Math.round(connectedInfo.expiresInHrs * 60)} minutes`}
                      </span>
                    </div>
                  )}
                  {connectedInfo.deviceLimit !== undefined && (
                    <div className="flex justify-between items-center">
                      <span className="text-slate-500 flex items-center gap-1">
                        <Laptop className="w-3.5 h-3.5" /> Connected Devices
                      </span>
                      <span className="font-semibold text-slate-700">
                        {connectedInfo.deviceCount} / {connectedInfo.deviceLimit}
                      </span>
                    </div>
                  )}
                </div>
              )}

              <Button
                className="w-full h-11 bg-indigo-600 hover:bg-indigo-700 text-white font-bold gap-2"
                onClick={() => {
                  window.location.href = effectiveRedirectUrl;
                }}
              >
                Continue to Internet <ExternalLink className="w-4 h-4" />
              </Button>
              <p className="text-[11px] text-slate-400">Redirecting automatically in a moment...</p>
            </div>
          ) : step === 'profile' ? (
            <form onSubmit={handleProfileSubmit} className="space-y-4">
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-2.5">
                <UserCheck className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div className="text-xs">
                  <p className="font-bold text-emerald-900">
                    Pass Verified{verifiedPassType ? ` · ${verifiedPassType}` : ''}
                  </p>
                  <p className="text-emerald-800 mt-0.5">
                    Please enter your details below to finish connecting your device to Wi-Fi.
                  </p>
                </div>
              </div>

              {missingFields?.name && (
                <div className="space-y-1.5">
                  <Label htmlFor="wifi-guest-name" className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Full Name <span aria-hidden="true" className="text-rose-500">*</span>
                  </Label>
                  <Input
                    ref={profileFirstInputRef}
                    id="wifi-guest-name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    placeholder="e.g. Amine Ben Ali"
                    value={guestName}
                    onChange={(e) => {
                      setGuestName(e.target.value);
                      if (status === 'error') {
                        setStatus('idle');
                        setMessage('');
                      }
                    }}
                    disabled={status === 'loading'}
                    className="h-11 text-base bg-slate-50 border-slate-300 focus-visible:ring-indigo-600"
                    required
                  />
                </div>
              )}

              {missingFields?.phone && (
                <div className="space-y-1.5">
                  <Label htmlFor="wifi-guest-phone" className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Phone Number <span aria-hidden="true" className="text-rose-500">*</span>
                  </Label>
                  <Input
                    ref={!missingFields.name ? profileFirstInputRef : undefined}
                    id="wifi-guest-phone"
                    name="tel"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    autoCorrect="off"
                    spellCheck={false}
                    placeholder="e.g. 55 123 456"
                    value={guestPhone}
                    onChange={(e) => {
                      setGuestPhone(e.target.value);
                      if (status === 'error') {
                        setStatus('idle');
                        setMessage('');
                      }
                    }}
                    disabled={status === 'loading'}
                    className="h-11 text-base bg-slate-50 border-slate-300 focus-visible:ring-indigo-600"
                    required
                  />
                </div>
              )}

              {missingFields?.email && (
                <div className="space-y-1.5">
                  <Label htmlFor="wifi-guest-email" className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Email Address <span className="text-slate-400 font-normal normal-case">(Optional)</span>
                  </Label>
                  <Input
                    id="wifi-guest-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="you@email.com"
                    value={guestEmail}
                    onChange={(e) => {
                      setGuestEmail(e.target.value);
                      if (status === 'error') {
                        setStatus('idle');
                        setMessage('');
                      }
                    }}
                    disabled={status === 'loading'}
                    className="h-11 text-base bg-slate-50 border-slate-300 focus-visible:ring-indigo-600"
                  />
                </div>
              )}

              {status === 'error' && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>{message}</span>
                </div>
              )}

              <div className="space-y-2 pt-1">
                <Button
                  type="submit"
                  className="w-full h-12 text-base font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-lg shadow-indigo-200"
                  disabled={status === 'loading' || !clientMac || portalConfig?.isEnabled === false}
                >
                  {status === 'loading' ? (
                    <>
                      <Loader2 className="animate-spin w-5 h-5 mr-2" />
                      Saving &amp; Connecting...
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-5 h-5 mr-2" />
                      Save &amp; Connect to Wi-Fi
                    </>
                  )}
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="w-full text-xs text-slate-500 hover:text-slate-800 gap-1.5"
                  disabled={status === 'loading'}
                  onClick={() => {
                    setStep('identify');
                    setStatus('idle');
                    setMessage('');
                  }}
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Use a different code or phone
                </Button>
              </div>

              {clientMac && (
                <div className="text-center text-[10px] font-mono text-slate-400 pt-1">
                  Device MAC: {clientMac} {site ? `· Site: ${site}` : ''}
                </div>
              )}
            </form>
          ) : (
            <form onSubmit={handleConnect} className="space-y-4">
              {portalConfig && portalConfig.isEnabled === false && (
                <Alert className="bg-slate-100 border-slate-300 text-slate-800">
                  <AlertCircle className="h-4 w-4 text-slate-600" />
                  <AlertTitle className="text-xs font-bold">Guest Wi-Fi Portal Disabled</AlertTitle>
                  <AlertDescription className="text-xs text-slate-600 mt-0.5">
                    The Omada captive portal integration is currently turned off for this coworking space.
                  </AlertDescription>
                </Alert>
              )}

              {!clientMac && portalConfig?.isEnabled !== false && (
                <Alert className="bg-amber-50 border-amber-200 text-amber-900">
                  <AlertCircle className="h-4 w-4 text-amber-600" />
                  <AlertTitle className="text-xs font-bold">Portal Redirect Not Detected</AlertTitle>
                  <AlertDescription className="text-xs text-amber-800 mt-0.5">
                    To sign in to Wi-Fi, connect your device to <strong>{displaySsid}</strong> and open the pop-up prompt (your device MAC address is sent automatically).
                  </AlertDescription>
                </Alert>
              )}

              <div className="space-y-2">
                <Label htmlFor="wifi-identifier" className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Phone Number, Email, or Wi-Fi Code
                </Label>
                <Input
                  id="wifi-identifier"
                  name="wifi-identifier"
                  type="text"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="e.g. 55 123 456, you@email.com, or X9K4P2"
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    if (status === 'error') {
                      setStatus('idle');
                      setMessage('');
                    }
                  }}
                  disabled={status === 'loading'}
                  className="h-12 text-base bg-slate-50 border-slate-300 focus-visible:ring-indigo-600"
                  autoFocus
                />
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  • <strong>Day Pass guests:</strong> Enter the <strong>Wi-Fi Code</strong> (or Receipt No.) printed on your receipt, or your registered phone/email.
                </p>
              </div>

              {status === 'error' && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>{message}</span>
                </div>
              )}

              <Button
                type="submit"
                className="w-full h-12 text-base font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-lg shadow-indigo-200"
                disabled={
                  status === 'loading' ||
                  !identifier.trim() ||
                  !clientMac ||
                  portalConfig?.isEnabled === false
                }
              >
                {status === 'loading' ? (
                  <>
                    <Loader2 className="animate-spin w-5 h-5 mr-2" />
                    Authorizing Device...
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-5 h-5 mr-2" />
                    Connect to Wi-Fi
                  </>
                )}
              </Button>

              {clientMac && (
                <div className="text-center text-[10px] font-mono text-slate-400 pt-1">
                  Device MAC: {clientMac} {site ? `· Site: ${site}` : ''}
                </div>
              )}
            </form>
          )}
        </CardContent>

        <CardFooter className="bg-slate-50 border-t px-6 py-4 flex flex-col items-center gap-1 text-center">
          <p className="text-[11px] text-slate-500">
            Wi-Fi access is granted for the exact duration of your active coworking pass.
          </p>
          {portalConfig?.supportPhone && (
            <p className="text-[11px] font-semibold text-slate-600">
              Need help? Reception: {portalConfig.supportPhone}
            </p>
          )}
        </CardFooter>
      </Card>
    </div>
  );
}

export default function WifiPortalPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center">
          <Loader2 className="animate-spin w-8 h-8 text-indigo-600" />
        </div>
      }
    >
      <WifiPortalContent />
    </Suspense>
  );
}
