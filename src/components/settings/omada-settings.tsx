'use client';

import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import { useFirestore, useUser } from '@/firebase';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import {
  Wifi,
  CheckCircle2,
  XCircle,
  Loader2,
  Copy,
  RefreshCw,
  Shield,
  PlugZap,
  Globe,
  ExternalLink,
  Unplug,
  Terminal,
  Download,
} from 'lucide-react';
import type { OmadaAuthMode, OmadaTimeUnit, WifiPortalLog } from '@/lib/types';

export function OmadaWifiSettings() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  // Config form state
  const [isEnabled, setIsEnabled] = useState(false);
  const [authMode, setAuthMode] = useState<OmadaAuthMode>('openapi');
  const [controllerUrl, setControllerUrl] = useState('');
  const [omadacId, setOmadacId] = useState('');
  const [siteId, setSiteId] = useState('Default');
  const [ssidName, setSsidName] = useState('Guest Wi-Fi');
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [operatorUsername, setOperatorUsername] = useState('');
  const [operatorPassword, setOperatorPassword] = useState('');
  const [allowSelfSignedSsl, setAllowSelfSignedSsl] = useState(true);
  const [v2TimeUnit, setV2TimeUnit] = useState<OmadaTimeUnit>('seconds');
  const [defaultDeviceLimit, setDefaultDeviceLimit] = useState(2);
  const [speedLimitKbps, setSpeedLimitKbps] = useState(0);
  const [proSpeedLimitKbps, setProSpeedLimitKbps] = useState(0);
  const [requireCheckedIn, setRequireCheckedIn] = useState(false);
  const [revokeOnCheckout, setRevokeOnCheckout] = useState(true);
  const [welcomeTitle, setWelcomeTitle] = useState('');
  const [supportPhone, setSupportPhone] = useState('');
  const [fallbackRedirectUrl, setFallbackRedirectUrl] = useState('https://www.google.com');

  // UI & diagnostic state
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [discoveredSites, setDiscoveredSites] = useState<{ id: string; name: string }[]>([]);
  const [testResult, setTestResult] = useState<{
    success: boolean;
    message: string;
    responseTimeMs?: number;
  } | null>(null);

  // Recent portal logs
  const [logs, setLogs] = useState<WifiPortalLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [revokingMac, setRevokingMac] = useState<string | null>(null);
  const [localOc300Url, setLocalOc300Url] = useState('https://192.168.0.1:443');

  const portalUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/portal/wifi` : '/portal/wifi';
  const normalizedLocalOc300 =
    localOc300Url.trim().replace(/\/+$/, '') || 'https://192.168.0.1:443';
  const tunnelDownloadPath = `/api/download/omada-tunnel?oc300=${encodeURIComponent(
    normalizedLocalOc300
  )}`;
  const tunnelOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const mintOneLiner = `curl -fsSL "${tunnelOrigin}${tunnelDownloadPath}" -o setup-omada-cloudflare-tunnel.sh && chmod +x setup-omada-cloudflare-tunnel.sh && ./setup-omada-cloudflare-tunnel.sh`;

  const fetchLogs = useCallback(async () => {
    if (!user) return;
    setLoadingLogs(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/wifi/logs', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.logs)) {
        setLogs(data.logs);
      }
    } catch {
      // Silent fail on initial load if no logs exist
    } finally {
      setLoadingLogs(false);
    }
  }, [user]);

  useEffect(() => {
    if (!firestore) return;

    getDoc(doc(firestore, 'settings', 'omada'))
      .then((snap) => {
        if (snap.exists()) {
          const d = snap.data();
          if (d.isEnabled !== undefined) setIsEnabled(!!d.isEnabled);
          if (d.authMode) setAuthMode(d.authMode);
          if (d.controllerUrl) setControllerUrl(d.controllerUrl);
          if (d.omadacId) setOmadacId(d.omadacId);
          if (d.siteId) setSiteId(d.siteId);
          if (d.ssidName) setSsidName(d.ssidName);
          if (d.allowSelfSignedSsl !== undefined) setAllowSelfSignedSsl(!!d.allowSelfSignedSsl);
          if (d.v2TimeUnit) setV2TimeUnit(d.v2TimeUnit);
          if (d.defaultDeviceLimit !== undefined) setDefaultDeviceLimit(Number(d.defaultDeviceLimit));
          if (d.speedLimitKbps !== undefined) setSpeedLimitKbps(Number(d.speedLimitKbps));
          if (d.proSpeedLimitKbps !== undefined) setProSpeedLimitKbps(Number(d.proSpeedLimitKbps));
          if (d.requireCheckedIn !== undefined) setRequireCheckedIn(!!d.requireCheckedIn);
          if (d.revokeOnCheckout !== undefined) setRevokeOnCheckout(!!d.revokeOnCheckout);
          if (d.welcomeTitle) setWelcomeTitle(d.welcomeTitle);
          if (d.supportPhone) setSupportPhone(d.supportPhone);
          if (d.fallbackRedirectUrl) setFallbackRedirectUrl(d.fallbackRedirectUrl);
        }
      })
      .catch((err) => console.warn('Could not load settings/omada:', err));

    getDoc(doc(firestore, 'settings_secure', 'omada'))
      .then((snap) => {
        if (snap.exists()) {
          const s = snap.data();
          if (s.clientId) setClientId(s.clientId);
          if (s.clientSecret) setClientSecret(s.clientSecret);
          if (s.operatorUsername) setOperatorUsername(s.operatorUsername);
          if (s.operatorPassword) setOperatorPassword(s.operatorPassword);
        }
      })
      .catch((err) => console.warn('Could not load settings_secure/omada:', err));

    fetchLogs();
  }, [firestore, fetchLogs]);

  const handleSave = async () => {
    if (!firestore) return;
    setIsSaving(true);
    try {
      await setDoc(
        doc(firestore, 'settings', 'omada'),
        {
          isEnabled,
          authMode,
          controllerUrl: controllerUrl.trim().replace(/\/+$/, ''),
          omadacId: omadacId.trim(),
          siteId: siteId.trim() || 'Default',
          ssidName: ssidName.trim() || 'Guest Wi-Fi',
          allowSelfSignedSsl,
          v2TimeUnit,
          defaultDeviceLimit: Math.max(1, Number(defaultDeviceLimit) || 2),
          speedLimitKbps: Math.max(0, Number(speedLimitKbps) || 0),
          proSpeedLimitKbps: Math.max(0, Number(proSpeedLimitKbps) || 0),
          requireCheckedIn,
          revokeOnCheckout,
          welcomeTitle: welcomeTitle.trim(),
          supportPhone: supportPhone.trim(),
          fallbackRedirectUrl: fallbackRedirectUrl.trim() || 'https://www.google.com',
          hasCredentials: Boolean(
            (clientId.trim() && clientSecret.trim()) ||
              (operatorUsername.trim() && operatorPassword.trim())
          ),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      await setDoc(
        doc(firestore, 'settings_secure', 'omada'),
        {
          clientId: clientId.trim(),
          clientSecret: clientSecret.trim(),
          operatorUsername: operatorUsername.trim(),
          operatorPassword: operatorPassword.trim(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      toast({ title: 'Saved', description: 'Omada OC300 Wi-Fi portal settings saved.' });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error Saving', description: err.message });
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleEnabled = async (nextEnabled: boolean) => {
    setIsEnabled(nextEnabled);
    if (!firestore) return;
    try {
      await setDoc(
        doc(firestore, 'settings', 'omada'),
        {
          isEnabled: nextEnabled,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      toast({
        title: nextEnabled ? 'Omada Wi-Fi Enabled' : 'Omada Wi-Fi Disabled',
        description: nextEnabled
          ? 'This space will now issue Wi-Fi codes and process captive portal & checkout hooks.'
          : 'All Omada Wi-Fi portal, receipt code, and checkout hooks are paused for this space.',
      });
    } catch (err: any) {
      setIsEnabled(!nextEnabled);
      toast({ variant: 'destructive', title: 'Toggle Failed', description: err.message });
    }
  };

  const handleTestConnection = async () => {
    if (!user) return;
    setIsTesting(true);
    setTestResult(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/wifi/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          authMode,
          controllerUrl: controllerUrl.trim().replace(/\/+$/, ''),
          omadacId: omadacId.trim(),
          siteId: siteId.trim() || 'Default',
          clientId: clientId.trim(),
          clientSecret: clientSecret.trim(),
          operatorUsername: operatorUsername.trim(),
          operatorPassword: operatorPassword.trim(),
          allowSelfSignedSsl,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        if (Array.isArray(data.sites)) {
          setDiscoveredSites(data.sites);
        }
        setTestResult({
          success: true,
          responseTimeMs: data.responseTimeMs,
          message: `Connected in ${data.responseTimeMs}ms (${data.sites?.length || 0} site(s) found).`,
        });
        toast({ title: 'OC300 Connected', description: 'Controller API reachable and authenticated!' });
      } else {
        setTestResult({
          success: false,
          message: data.error || 'Could not authenticate with OC300 controller.',
        });
        toast({
          variant: 'destructive',
          title: 'Connection Failed',
          description: data.error || 'Verify URL, omadacId, and API credentials.',
        });
      }
    } catch (err: any) {
      setTestResult({
        success: false,
        message: err.message || 'Network error calling test endpoint.',
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleDisconnectMac = async (clientMac: string, memberId?: string) => {
    if (!user || !clientMac) return;
    setRevokingMac(clientMac);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/wifi/unauth', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ clientMac, memberId }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast({ title: 'Disconnected', description: `Revoked Wi-Fi access for ${clientMac}.` });
        fetchLogs();
      } else {
        toast({ variant: 'destructive', title: 'Revoke Failed', description: data.error });
      }
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err.message });
    } finally {
      setRevokingMac(null);
    }
  };

  const copyPortalUrl = () => {
    navigator.clipboard.writeText(portalUrl);
    toast({ title: 'Copied', description: 'External Portal URL copied to clipboard.' });
  };

  const copyMintCommand = () => {
    navigator.clipboard.writeText(mintOneLiner);
    toast({ title: 'Copied', description: 'Linux Mint installer command copied to clipboard.' });
  };

  return (
    <Card className="border-indigo-200/60">
      <CardHeader className="border-b bg-slate-50/60 pb-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-600">
              <Wifi className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="flex items-center gap-2 text-lg">
                Guest Wi-Fi Captive Portal (Omada OC300)
                <Badge variant={isEnabled ? 'default' : 'outline'} className="text-[10px]">
                  {isEnabled ? 'Active' : 'Disabled'}
                </Badge>
              </CardTitle>
              <CardDescription className="mt-0.5">
                Workflow B (Per-Space Toggle): Enable to generate receipt Wi-Fi codes, host <code>/portal/wifi</code>, and auto-revoke Wi-Fi on checkout. Turn off to disable all Omada Wi-Fi hooks for this space.
              </CardDescription>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-medium text-muted-foreground">Portal Enabled</span>
            <Switch checked={isEnabled} onCheckedChange={handleToggleEnabled} />
          </div>
        </div>
      </CardHeader>

      <CardContent className="pt-6 space-y-6">
        <form
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault();
            handleSave();
          }}
          className="space-y-6"
        >
        {/* External Portal URL Box to paste into OC300 */}
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <Label className="text-xs font-bold uppercase tracking-wider text-indigo-900 flex items-center gap-1.5">
              <Globe className="h-3.5 w-3.5 text-indigo-600" /> OC300 External Portal Server URL
            </Label>
            <a
              href="/portal/wifi"
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-indigo-600 hover:underline flex items-center gap-1 font-semibold"
            >
              Preview Page <ExternalLink className="h-3 w-3" />
            </a>
          </div>
          <p className="text-xs text-indigo-800/80">
            In Omada OC300 (<strong>Site Settings → Authentication → Portal → External Portal Server</strong>), paste this URL as your Portal Landing URL:
          </p>
          <div className="flex items-center gap-2">
            <Input readOnly value={portalUrl} className="bg-white font-mono text-xs h-9" />
            <Button type="button" variant="outline" size="sm" onClick={copyPortalUrl} className="shrink-0 bg-white">
              <Copy className="h-3.5 w-3.5 mr-1.5" /> Copy
            </Button>
          </div>
        </div>

        {/* Connection Mode & Controller Endpoint */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>Integration Protocol</Label>
            <Select value={authMode} onValueChange={(v) => setAuthMode(v as OmadaAuthMode)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="openapi">Omada Open API (OAuth Client Credentials)</SelectItem>
                <SelectItem value="hotspot_operator">Hotspot Operator API v2 (Local / Cloudflare Tunnel)</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-[11px] text-muted-foreground">
              {authMode === 'openapi'
                ? 'Uses Settings → Platform Integration → Open API (recommended for Cloud OpenAPI & v5.14+).'
                : 'Uses Settings → Hotspot → Operator account (/api/v2/hotspot/login + extPortal/auth).'}
            </p>
          </div>

          <div className="space-y-2">
            <Label>OC300 Controller URL (HTTPS reachable from Cloud)</Label>
            <Input
              value={controllerUrl}
              onChange={(e) => setControllerUrl(e.target.value)}
              placeholder="https://euw1-omada-northbound.tplinkcloud.com or https://wifi.domain.com"
            />
            <p className="text-[11px] text-muted-foreground">
              Use Omada Cloud Northbound URL or your OC300&apos;s Cloudflare Tunnel / public HTTPS URL.
            </p>
          </div>
        </div>

        {/* Controller ID & Site */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>Omada Controller ID (`omadacId`)</Label>
            <Input
              value={omadacId}
              onChange={(e) => setOmadacId(e.target.value)}
              placeholder="e.g. 66c7c8f681781b95d2acc543b8ca5332"
              className="font-mono text-xs"
            />
          </div>

          <div className="space-y-2">
            <Label>Omada Site ID / Name</Label>
            {discoveredSites.length > 0 ? (
              <Select value={siteId} onValueChange={setSiteId}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose discovered site" />
                </SelectTrigger>
                <SelectContent>
                  {discoveredSites.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name} ({s.id})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Input
                value={siteId}
                onChange={(e) => setSiteId(e.target.value)}
                placeholder="Default"
              />
            )}
          </div>
        </div>

        {/* Mode-specific credentials */}
        {authMode === 'openapi' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 border rounded-lg bg-slate-50/70">
            <div className="space-y-2">
              <Label>Open API Client ID</Label>
              <Input
                name="omada-client-id"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                placeholder="Client ID from Global View → Open API"
                className="font-mono text-xs bg-white"
              />
            </div>
            <div className="space-y-2">
              <Label>Open API Client Secret</Label>
              <Input
                name="omada-client-secret"
                type="password"
                autoComplete="new-password"
                data-lpignore="true"
                data-1p-ignore="true"
                value={clientSecret}
                onChange={(e) => setClientSecret(e.target.value)}
                placeholder="••••••••••••••••"
                className="font-mono text-xs bg-white"
              />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 border rounded-lg bg-slate-50/70">
            <div className="space-y-2">
              <Label>Hotspot Operator Username</Label>
              <Input
                name="omada-operator-username"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={operatorUsername}
                onChange={(e) => setOperatorUsername(e.target.value)}
                placeholder="operator"
                className="bg-white"
              />
            </div>
            <div className="space-y-2">
              <Label>Hotspot Operator Password</Label>
              <Input
                name="omada-operator-password"
                type="password"
                autoComplete="new-password"
                data-lpignore="true"
                data-1p-ignore="true"
                value={operatorPassword}
                onChange={(e) => setOperatorPassword(e.target.value)}
                placeholder="••••••••"
                className="bg-white"
              />
            </div>
            <div className="space-y-2">
              <Label>Hotspot v2 Duration Unit</Label>
              <Select value={v2TimeUnit} onValueChange={(v) => setV2TimeUnit(v as OmadaTimeUnit)}>
                <SelectTrigger className="bg-white">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="seconds">Seconds</SelectItem>
                  <SelectItem value="milliseconds">Milliseconds</SelectItem>
                  <SelectItem value="microseconds">Microseconds</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        )}

        {/* Test Connection Strip */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3 rounded-lg border bg-white">
          <div className="flex items-center gap-2">
            <Switch
              id="allow-self-signed"
              checked={allowSelfSignedSsl}
              onCheckedChange={setAllowSelfSignedSsl}
            />
            <Label htmlFor="allow-self-signed" className="text-xs cursor-pointer">
              Allow self-signed HTTPS certificate (standard for local/OC300 certs)
            </Label>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleTestConnection}
            disabled={isTesting}
            className="gap-1.5 shrink-0"
          >
            {isTesting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlugZap className="h-3.5 w-3.5 text-indigo-600" />}
            Test &amp; Discover Sites
          </Button>
        </div>

        {testResult && (
          <div
            className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
              testResult.success
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {testResult.success ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            ) : (
              <XCircle className="h-4 w-4 text-rose-600 shrink-0" />
            )}
            <span>{testResult.message}</span>
          </div>
        )}

        {/* Linux Mint Cloudflare Tunnel Setup Kit */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-slate-700" />
              <span className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Linux Mint Cloudflare Tunnel Setup Kit
              </span>
              <Badge variant="outline" className="text-[10px] bg-white">
                Linux Mint / Ubuntu
              </Badge>
            </div>
          </div>

          <p className="text-xs text-slate-600">
            Bridge a local OC300 behind an ISP modem without port forwarding or DDNS. Run this interactive wizard on a Linux Mint PC connected to your Staff/Main LAN.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
            <div className="md:col-span-2 space-y-1.5">
              <Label className="text-xs">Local OC300 LAN URL</Label>
              <Input
                value={localOc300Url}
                onChange={(e) => setLocalOc300Url(e.target.value)}
                placeholder="https://192.168.0.1:443"
                className="bg-white font-mono text-xs h-9"
              />
            </div>
            <Button asChild type="button" variant="outline" size="sm" className="bg-white h-9 gap-1.5">
              <a href={tunnelDownloadPath} download="setup-omada-cloudflare-tunnel.sh">
                <Download className="h-3.5 w-3.5 text-indigo-600" />
                Download Installer (.sh)
              </a>
            </Button>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">1-Line Linux Mint Terminal Command</Label>
            <div className="flex items-center gap-2">
              <Input
                readOnly
                value={mintOneLiner}
                className="bg-white font-mono text-xs h-9"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={copyMintCommand}
                className="shrink-0 bg-white h-9"
              >
                <Copy className="h-3.5 w-3.5 mr-1.5" /> Copy
              </Button>
            </div>
          </div>

          <ul className="text-[11px] text-slate-600 space-y-1 list-disc list-inside">
            <li>Run the Linux Mint machine on your <strong>Staff/Main LAN</strong> (not Guest Wi-Fi) so it can reach the OC300.</li>
            <li>In Cloudflare Zero Trust Public Hostname settings, turn <strong>No TLS Verify ON</strong> for the local OC300 target.</li>
            <li>Paste the resulting <code>https://...</code> tunnel URL into <strong>OC300 Controller URL</strong> above and switch <strong>Allow self-signed HTTPS certificate</strong> OFF.</li>
          </ul>
        </div>

        {/* Day Pass Access Policy */}
        <div className="border-t pt-5 space-y-4">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
            <Shield className="h-3.5 w-3.5 text-indigo-600" /> Day Pass Wi-Fi Rules &amp; Branding
          </h4>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Guest SSID Name</Label>
              <Input
                value={ssidName}
                onChange={(e) => setSsidName(e.target.value)}
                placeholder="Guest Wi-Fi"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Device Limit per Pass</Label>
              <Input
                type="number"
                min={1}
                max={10}
                value={defaultDeviceLimit}
                onChange={(e) => setDefaultDeviceLimit(parseInt(e.target.value, 10) || 1)}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Day Pass Speed Cap (Kbps, 0=Max)</Label>
              <Input
                type="number"
                min={0}
                step={1024}
                value={speedLimitKbps}
                onChange={(e) => setSpeedLimitKbps(parseInt(e.target.value, 10) || 0)}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Pro Speed Cap (Kbps, 0=Max)</Label>
              <Input
                type="number"
                min={0}
                step={1024}
                value={proSpeedLimitKbps}
                onChange={(e) => setProSpeedLimitKbps(parseInt(e.target.value, 10) || 0)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Portal Headline</Label>
              <Input
                value={welcomeTitle}
                onChange={(e) => setWelcomeTitle(e.target.value)}
                placeholder="English Center Wi-Fi"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Reception Support Phone</Label>
              <Input
                value={supportPhone}
                onChange={(e) => setSupportPhone(e.target.value)}
                placeholder="+1 000 000 0000"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Fallback Redirect URL</Label>
              <Input
                value={fallbackRedirectUrl}
                onChange={(e) => setFallbackRedirectUrl(e.target.value)}
                placeholder="https://www.google.com"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div className="flex items-center justify-between p-3 rounded-lg border bg-slate-50/50">
              <div>
                <p className="text-xs font-semibold">Require Front-Desk Check-In</p>
                <p className="text-[11px] text-muted-foreground">
                  Only allow Wi-Fi login when member is checked in
                </p>
              </div>
              <Switch checked={requireCheckedIn} onCheckedChange={setRequireCheckedIn} />
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg border bg-slate-50/50">
              <div>
                <p className="text-xs font-semibold">Auto-Disconnect on Check-Out</p>
                <p className="text-[11px] text-muted-foreground">
                  Revoke temporary Wi-Fi immediately on early checkout
                </p>
              </div>
              <Switch checked={revokeOnCheckout} onCheckedChange={setRevokeOnCheckout} />
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <Button type="submit" disabled={isSaving} className="bg-indigo-600 hover:bg-indigo-700 text-white">
            {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save Wi-Fi Portal Settings
          </Button>
        </div>
        </form>

        {/* Live Captive Portal Activity Log */}
        <div className="border-t pt-6 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-sm font-bold text-slate-900">Recent Guest Wi-Fi Activity</h4>
              <p className="text-xs text-muted-foreground">
                Live authorization log from <code>/portal/wifi</code>
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={fetchLogs} disabled={loadingLogs} className="gap-1.5 text-xs">
              <RefreshCw className={`h-3.5 w-3.5 ${loadingLogs ? 'animate-spin' : ''}`} />
              Refresh Logs
            </Button>
          </div>

          <div className="border rounded-lg overflow-hidden">
            <Table>
              <TableHeader className="bg-slate-50">
                <TableRow>
                  <TableHead className="text-xs font-bold">Time</TableHead>
                  <TableHead className="text-xs font-bold">Member / Input</TableHead>
                  <TableHead className="text-xs font-bold">Device MAC</TableHead>
                  <TableHead className="text-xs font-bold">Status</TableHead>
                  <TableHead className="text-xs font-bold text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logs.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-6 text-xs text-muted-foreground">
                      No captive portal connections recorded yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  logs.slice(0, 15).map((log) => (
                    <TableRow key={log.id} className="text-xs">
                      <TableCell className="text-slate-500 whitespace-nowrap">
                        {log.timestamp ? new Date(log.timestamp).toLocaleString() : '—'}
                      </TableCell>
                      <TableCell>
                        <div className="font-semibold text-slate-800">{log.memberName || log.identifier || '—'}</div>
                        {log.passType && <div className="text-[10px] text-slate-400">{log.passType}</div>}
                        {log.message && log.status === 'failure' && (
                          <div className="text-[10px] text-rose-600">{log.message}</div>
                        )}
                      </TableCell>
                      <TableCell className="font-mono text-[11px]">{log.clientMac || '—'}</TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={
                            log.status === 'success'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px]'
                              : log.status === 'revoked'
                              ? 'bg-slate-100 text-slate-700 border-slate-200 text-[10px]'
                              : 'bg-rose-50 text-rose-700 border-rose-200 text-[10px]'
                          }
                        >
                          {log.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {log.status === 'success' && log.clientMac && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                            disabled={revokingMac === log.clientMac}
                            onClick={() => handleDisconnectMac(log.clientMac!, log.memberId)}
                          >
                            {revokingMac === log.clientMac ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <>
                                <Unplug className="h-3 w-3 mr-1" /> Kick
                              </>
                            )}
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
