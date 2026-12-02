'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { useFirestore } from '@/firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { APP_CONFIG, formatMoney, type AppConfig } from '@/lib/app-config';
import { Building2, Coins, Globe, Loader2, Percent, Save } from 'lucide-react';

const CURRENCY_PRESETS = [
  { code: 'USD', symbol: '$', position: 'prefix' as const, decimals: 2, label: 'USD ($) — US Dollar' },
  { code: 'EUR', symbol: '€', position: 'prefix' as const, decimals: 2, label: 'EUR (€) — Euro' },
  { code: 'GBP', symbol: '£', position: 'prefix' as const, decimals: 2, label: 'GBP (£) — British Pound' },
  { code: 'CAD', symbol: 'CA$', position: 'prefix' as const, decimals: 2, label: 'CAD (CA$) — Canadian Dollar' },
  { code: 'AUD', symbol: 'A$', position: 'prefix' as const, decimals: 2, label: 'AUD (A$) — Australian Dollar' },
  { code: 'JPY', symbol: '¥', position: 'prefix' as const, decimals: 0, label: 'JPY (¥) — Japanese Yen' },
  { code: 'KRW', symbol: '₩', position: 'prefix' as const, decimals: 0, label: 'KRW (₩) — South Korean Won' },
  { code: 'VND', symbol: '₫', position: 'suffix' as const, decimals: 0, label: 'VND (₫) — Vietnamese Dong' },
  { code: 'THB', symbol: '฿', position: 'prefix' as const, decimals: 2, label: 'THB (฿) — Thai Baht' },
  { code: 'MXN', symbol: 'MX$', position: 'prefix' as const, decimals: 2, label: 'MXN (MX$) — Mexican Peso' },
  { code: 'BRL', symbol: 'R$', position: 'prefix' as const, decimals: 2, label: 'BRL (R$) — Brazilian Real' },
  { code: 'AED', symbol: 'AED', position: 'prefix' as const, decimals: 2, label: 'AED — UAE Dirham' },
  { code: 'SAR', symbol: 'SAR', position: 'prefix' as const, decimals: 2, label: 'SAR — Saudi Riyal' },
  { code: 'MAD', symbol: 'MAD', position: 'suffix' as const, decimals: 2, label: 'MAD — Moroccan Dirham' },
  { code: 'TND', symbol: 'TND', position: 'suffix' as const, decimals: 3, label: 'TND — Tunisian Dinar' },
];

export function BusinessAndLocalizationSettings() {
  const firestore = useFirestore();
  const { toast } = useToast();

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const [name, setName] = useState(APP_CONFIG.business.name);
  const [legalName, setLegalName] = useState(APP_CONFIG.business.legalName);
  const [tagline, setTagline] = useState(APP_CONFIG.business.tagline);
  const [address, setAddress] = useState(APP_CONFIG.business.address);
  const [phone, setPhone] = useState(APP_CONFIG.business.phone);
  const [email, setEmail] = useState(APP_CONFIG.business.email);
  const [website, setWebsite] = useState(APP_CONFIG.business.websiteUrl);
  const [taxId, setTaxId] = useState(APP_CONFIG.business.taxId);
  const [country, setCountry] = useState(APP_CONFIG.business.country);
  const [timezone, setTimezone] = useState(APP_CONFIG.business.timezone);
  const [locale, setLocale] = useState(APP_CONFIG.business.locale);
  const [brandColor, setBrandColor] = useState(APP_CONFIG.business.brandColor);

  const [currencyCode, setCurrencyCode] = useState(APP_CONFIG.currency.code);
  const [currencySymbol, setCurrencySymbol] = useState(APP_CONFIG.currency.symbol);
  const [currencyDecimals, setCurrencyDecimals] = useState(APP_CONFIG.currency.decimals);
  const [currencyPosition, setCurrencyPosition] = useState<'prefix' | 'suffix'>(
    APP_CONFIG.currency.position
  );

  const [taxLabel, setTaxLabel] = useState(APP_CONFIG.tax.label);
  const [taxRatePct, setTaxRatePct] = useState((APP_CONFIG.tax.defaultRate * 100).toFixed(2));
  const [fiscalStamp, setFiscalStamp] = useState(APP_CONFIG.tax.fiscalStamp.toString());
  const [rsRatePct, setRsRatePct] = useState((APP_CONFIG.tax.withholdingTaxRate * 100).toFixed(2));

  useEffect(() => {
    if (!firestore) return;
    getDoc(doc(firestore, 'settings', 'business'))
      .then((snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<AppConfig>;
          if (data.business) {
            setName(data.business.name ?? APP_CONFIG.business.name);
            setLegalName(data.business.legalName ?? APP_CONFIG.business.legalName);
            setTagline(data.business.tagline ?? APP_CONFIG.business.tagline);
            setAddress(data.business.address ?? APP_CONFIG.business.address);
            setPhone(data.business.phone ?? APP_CONFIG.business.phone);
            setEmail(data.business.email ?? APP_CONFIG.business.email);
            setWebsite(data.business.websiteUrl ?? APP_CONFIG.business.websiteUrl);
            setTaxId(data.business.taxId ?? APP_CONFIG.business.taxId);
            setCountry(data.business.country ?? APP_CONFIG.business.country);
            setTimezone(data.business.timezone ?? APP_CONFIG.business.timezone);
            setLocale(data.business.locale ?? APP_CONFIG.business.locale);
            setBrandColor(data.business.brandColor ?? APP_CONFIG.business.brandColor);
          }
          if (data.currency) {
            setCurrencyCode(data.currency.code ?? APP_CONFIG.currency.code);
            setCurrencySymbol(data.currency.symbol ?? APP_CONFIG.currency.symbol);
            setCurrencyDecimals(data.currency.decimals ?? APP_CONFIG.currency.decimals);
            setCurrencyPosition(data.currency.position ?? APP_CONFIG.currency.position);
          }
          if (data.tax) {
            setTaxLabel(data.tax.label ?? APP_CONFIG.tax.label);
            setTaxRatePct(((data.tax.defaultRate ?? APP_CONFIG.tax.defaultRate) * 100).toString());
            setFiscalStamp((data.tax.fiscalStamp ?? APP_CONFIG.tax.fiscalStamp).toString());
            setRsRatePct(
              ((data.tax.withholdingTaxRate ?? APP_CONFIG.tax.withholdingTaxRate) * 100).toString()
            );
          }
        }
      })
      .finally(() => setIsLoading(false));
  }, [firestore]);

  const handleApplyCurrencyPreset = (code: string) => {
    const preset = CURRENCY_PRESETS.find((p) => p.code === code);
    if (!preset) return;
    setCurrencyCode(preset.code);
    setCurrencySymbol(preset.symbol);
    setCurrencyPosition(preset.position);
    setCurrencyDecimals(preset.decimals);
  };

  const handleSave = async () => {
    if (!firestore) return;
    setIsSaving(true);
    try {
      const payload = {
        business: {
          name: name.trim() || APP_CONFIG.business.name,
          legalName: legalName.trim() || name.trim() || APP_CONFIG.business.legalName,
          tagline: tagline.trim(),
          address: address.trim(),
          phone: phone.trim(),
          email: email.trim(),
          websiteUrl: website.trim(),
          taxId: taxId.trim(),
          country: country.trim() || 'Global',
          timezone: timezone.trim() || 'UTC',
          locale: locale.trim() || 'en-US',
          brandColor: brandColor.trim() || '#2563eb',
        },
        currency: {
          code: currencyCode.trim().toUpperCase() || 'USD',
          symbol: currencySymbol.trim() || '$',
          decimals: Math.max(0, Math.min(4, Number(currencyDecimals) || 0)),
          position: currencyPosition,
        },
        tax: {
          label: taxLabel.trim() || 'Tax',
          defaultRate: Math.max(0, (parseFloat(taxRatePct) || 0) / 100),
          fiscalStamp: Math.max(0, parseFloat(fiscalStamp) || 0),
          withholdingTaxRate: Math.max(0, (parseFloat(rsRatePct) || 0) / 100),
        },
      };

      await setDoc(doc(firestore, 'settings', 'business'), payload, { merge: true });
      toast({
        title: 'White-Label Settings Saved',
        description: `${payload.business.name} updated for ${payload.business.country} (${payload.currency.code}).`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error Saving Settings',
        description: err.message,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const previewConfig: AppConfig = {
    ...APP_CONFIG,
    currency: {
      code: currencyCode || 'USD',
      symbol: currencySymbol || '$',
      decimals: Number(currencyDecimals) || 0,
      position: currencyPosition,
    },
  };

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center p-12 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin mr-2" /> Loading business configuration...
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Building2 className="h-5 w-5 text-blue-600" />
          Center Identity, White-Label &amp; Localization
        </CardTitle>
        <CardDescription>
          Customize this English Center platform for your brand, country, timezone, currency, and tax rules.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Branding & Contact */}
        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-slate-800 uppercase tracking-wider flex items-center gap-2">
            <Globe className="h-4 w-4 text-slate-500" />
            White-Label Branding &amp; Contact
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="biz-name">Center Brand Name</Label>
              <Input
                id="biz-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Horizon English Academy"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="biz-legal">Legal Entity Name</Label>
              <Input
                id="biz-legal"
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
                placeholder="Appears on official invoices & receipts"
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="biz-tagline">Center Tagline</Label>
              <Input
                id="biz-tagline"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="English classes, coaching & exam prep"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="biz-email">Admin / Support Email</Label>
              <Input
                id="biz-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="learn@lancercommunities.com"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="biz-phone">Phone Number</Label>
              <Input
                id="biz-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 (555) 123-4567"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="biz-website">Website</Label>
              <Input
                id="biz-website"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://your-english-center.com"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="biz-brand-color">Primary Brand Color</Label>
              <div className="flex items-center gap-2">
                <Input
                  id="biz-brand-color"
                  type="color"
                  value={brandColor}
                  onChange={(e) => setBrandColor(e.target.value)}
                  className="w-14 h-9 p-1 cursor-pointer"
                />
                <Input
                  value={brandColor}
                  onChange={(e) => setBrandColor(e.target.value)}
                  className="font-mono"
                  placeholder="#2563eb"
                />
              </div>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="biz-address">Center Address</Label>
              <Input
                id="biz-address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Street, City, Postal Code"
              />
            </div>
          </div>
        </div>

        {/* Country & Timezone */}
        <div className="border-t pt-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-800 uppercase tracking-wider">
            Country, Timezone &amp; Formatting
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="biz-country">Country / Region</Label>
              <Input
                id="biz-country"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="e.g., Vietnam, Spain, USA, Global"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="biz-timezone">Timezone (IANA)</Label>
              <Input
                id="biz-timezone"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                placeholder="e.g., America/New_York, Asia/Ho_Chi_Minh, UTC"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="biz-locale">Date &amp; Number Locale</Label>
              <Input
                id="biz-locale"
                value={locale}
                onChange={(e) => setLocale(e.target.value)}
                placeholder="en-US, en-GB, fr-FR, es-ES"
              />
            </div>
          </div>
        </div>

        {/* Multi-Currency */}
        <div className="border-t pt-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <Coins className="h-4 w-4 text-amber-600" />
              Currency Settings
            </h3>
            <div className="text-xs px-3 py-1 rounded-full bg-slate-100 border font-medium text-slate-700">
              Preview: <span className="font-mono font-bold">{formatMoney(1250.5, previewConfig)}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Quick Currency Preset</Label>
              <Select
                value={
                  CURRENCY_PRESETS.some((p) => p.code === currencyCode) ? currencyCode : 'custom'
                }
                onValueChange={(val) => {
                  if (val !== 'custom') handleApplyCurrencyPreset(val);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Choose currency preset..." />
                </SelectTrigger>
                <SelectContent>
                  {CURRENCY_PRESETS.map((p) => (
                    <SelectItem key={p.code} value={p.code}>
                      {p.label}
                    </SelectItem>
                  ))}
                  <SelectItem value="custom">Custom Currency</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cur-code">Code</Label>
              <Input
                id="cur-code"
                value={currencyCode}
                onChange={(e) => setCurrencyCode(e.target.value.toUpperCase())}
                placeholder="USD"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cur-symbol">Symbol</Label>
              <Input
                id="cur-symbol"
                value={currencySymbol}
                onChange={(e) => setCurrencySymbol(e.target.value)}
                placeholder="$"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Position / Decimals</Label>
              <div className="grid grid-cols-2 gap-1.5">
                <Select
                  value={currencyPosition}
                  onValueChange={(val: 'prefix' | 'suffix') => setCurrencyPosition(val)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="prefix">Prefix</SelectItem>
                    <SelectItem value="suffix">Suffix</SelectItem>
                  </SelectContent>
                </Select>
                <Input
                  type="number"
                  min={0}
                  max={4}
                  value={currencyDecimals}
                  onChange={(e) => setCurrencyDecimals(Number(e.target.value))}
                  aria-label="Currency decimals"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Tax Rules */}
        <div className="border-t pt-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-800 uppercase tracking-wider flex items-center gap-2">
            <Percent className="h-4 w-4 text-emerald-600" />
            Local Tax &amp; Withholding Defaults
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="tax-id">Registration / Tax ID</Label>
              <Input
                id="tax-id"
                value={taxId}
                onChange={(e) => setTaxId(e.target.value)}
                placeholder="Tax ID (optional)"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tax-label">Tax Label</Label>
              <Input
                id="tax-label"
                value={taxLabel}
                onChange={(e) => setTaxLabel(e.target.value)}
                placeholder="VAT / GST / Tax"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tax-rate">Tax Rate (%)</Label>
              <Input
                id="tax-rate"
                type="number"
                step="0.1"
                value={taxRatePct}
                onChange={(e) => setTaxRatePct(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tax-stamp">Fixed Fee / Stamp</Label>
              <Input
                id="tax-stamp"
                type="number"
                step="0.01"
                value={fiscalStamp}
                onChange={(e) => setFiscalStamp(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tax-rs">Withholding (%)</Label>
              <Input
                id="tax-rs"
                type="number"
                step="0.1"
                value={rsRatePct}
                onChange={(e) => setRsRatePct(e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end border-t pt-4">
          <Button onClick={handleSave} disabled={isSaving}>
            {isSaving ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Save className="mr-2 h-4 w-4" />
            )}
            Save White-Label Settings
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
