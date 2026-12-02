'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { useFirestore } from '@/firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { APP_CONFIG, AppConfig } from '@/lib/app-config';
import { Building2, Globe, DollarSign, Receipt, Loader2 } from 'lucide-react';

export function BusinessAndLocalizationSettings() {
  const firestore = useFirestore();
  const { toast } = useToast();
  const [isSaving, setIsSaving] = useState(false);

  // Form State
  const [name, setName] = useState(APP_CONFIG.business.name);
  const [legalName, setLegalName] = useState(APP_CONFIG.business.legalName);
  const [tagline, setTagline] = useState(APP_CONFIG.business.tagline);
  const [address, setAddress] = useState(APP_CONFIG.business.address);
  const [phone, setPhone] = useState(APP_CONFIG.business.phone);
  const [email, setEmail] = useState(APP_CONFIG.business.email);
  const [taxId, setTaxId] = useState(APP_CONFIG.business.taxId);
  const [websiteUrl, setWebsiteUrl] = useState(APP_CONFIG.business.websiteUrl);
  const [portalUrl, setPortalUrl] = useState(APP_CONFIG.business.portalUrl);
  const [logoUrl, setLogoUrl] = useState(APP_CONFIG.business.logoUrl);

  // Currency & Tax
  const [currencyCode, setCurrencyCode] = useState(APP_CONFIG.currency.code);
  const [currencySymbol, setCurrencySymbol] = useState(APP_CONFIG.currency.symbol);
  const [currencyDecimals, setCurrencyDecimals] = useState(APP_CONFIG.currency.decimals.toString());
  const [currencyPosition, setCurrencyPosition] = useState<'prefix' | 'suffix'>(APP_CONFIG.currency.position);
  const [defaultTaxRate, setDefaultTaxRate] = useState((APP_CONFIG.tax.defaultRate * 100).toString());
  const [fiscalStamp, setFiscalStamp] = useState(APP_CONFIG.tax.fiscalStamp.toString());

  useEffect(() => {
    if (!firestore) return;
    getDoc(doc(firestore, 'settings', 'business')).then((snap) => {
      if (snap.exists()) {
        const data = snap.data();
        if (data.business) {
          setName(data.business.name ?? APP_CONFIG.business.name);
          setLegalName(data.business.legalName ?? APP_CONFIG.business.legalName);
          setTagline(data.business.tagline ?? APP_CONFIG.business.tagline);
          setAddress(data.business.address ?? APP_CONFIG.business.address);
          setPhone(data.business.phone ?? APP_CONFIG.business.phone);
          setEmail(data.business.email ?? APP_CONFIG.business.email);
          setTaxId(data.business.taxId ?? APP_CONFIG.business.taxId);
          setWebsiteUrl(data.business.websiteUrl ?? APP_CONFIG.business.websiteUrl);
          setPortalUrl(data.business.portalUrl ?? APP_CONFIG.business.portalUrl);
          setLogoUrl(data.business.logoUrl ?? APP_CONFIG.business.logoUrl);
        }
        if (data.currency) {
          setCurrencyCode(data.currency.code ?? APP_CONFIG.currency.code);
          setCurrencySymbol(data.currency.symbol ?? APP_CONFIG.currency.symbol);
          setCurrencyDecimals((data.currency.decimals ?? APP_CONFIG.currency.decimals).toString());
          setCurrencyPosition(data.currency.position ?? APP_CONFIG.currency.position);
        }
        if (data.tax) {
          setDefaultTaxRate(((data.tax.defaultRate ?? APP_CONFIG.tax.defaultRate) * 100).toString());
          setFiscalStamp((data.tax.fiscalStamp ?? APP_CONFIG.tax.fiscalStamp).toString());
        }
      }
    });
  }, [firestore]);

  const handleSave = async () => {
    if (!firestore) return;
    setIsSaving(true);
    try {
      const payload = {
        business: {
          name,
          legalName,
          tagline,
          address,
          phone,
          email,
          taxId,
          websiteUrl,
          portalUrl,
          logoUrl,
        },
        currency: {
          code: currencyCode.toUpperCase(),
          symbol: currencySymbol,
          decimals: parseInt(currencyDecimals, 10) || 2,
          position: currencyPosition,
        },
        tax: {
          defaultRate: (parseFloat(defaultTaxRate) || 0) / 100,
          fiscalStamp: parseFloat(fiscalStamp) || 0,
        },
      };

      await setDoc(doc(firestore, 'settings', 'business'), payload, { merge: true });
      toast({
        title: 'Business Profile Saved',
        description: 'Business information and currency settings have been updated.',
      });
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error saving settings',
        description: error.message,
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Building2 className="h-5 w-5 text-primary" />
          Business Profile & Localization
        </CardTitle>
        <CardDescription>
          Configure your space's legal identity, contact information, currency, and invoice defaults.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Basic Business Details */}
        <div className="space-y-4">
          <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wider">General Information</h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Space / Brand Name</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Nexus Coworking" />
            </div>
            <div className="space-y-2">
              <Label>Legal Business Name</Label>
              <Input value={legalName} onChange={(e) => setLegalName(e.target.value)} placeholder="e.g. Nexus Operations LLC" />
            </div>
            <div className="space-y-2">
              <Label>Tagline / Slogan</Label>
              <Input value={tagline} onChange={(e) => setTagline(e.target.value)} placeholder="e.g. Focus and get the job done!" />
            </div>
            <div className="space-y-2">
              <Label>Tax ID / Matricule Fiscale (MF)</Label>
              <Input value={taxId} onChange={(e) => setTaxId(e.target.value)} placeholder="e.g. TAX-000000" />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>Contact Phone</Label>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+1 234 567 890" />
            </div>
            <div className="space-y-2">
              <Label>Support / Billing Email</Label>
              <Input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="contact@yourspace.com" />
            </div>
            <div className="space-y-2">
              <Label>Physical Address</Label>
              <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="123 Main St, City, Country" />
            </div>
          </div>
        </div>

        {/* Currency & Financials */}
        <div className="space-y-4 pt-4 border-t">
          <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
            <DollarSign className="h-4 w-4 text-emerald-600" /> Currency & Tax Formatting
          </h4>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="space-y-2">
              <Label>Currency Code</Label>
              <Input value={currencyCode} onChange={(e) => setCurrencyCode(e.target.value)} placeholder="USD, EUR, TND" />
            </div>
            <div className="space-y-2">
              <Label>Currency Symbol</Label>
              <Input value={currencySymbol} onChange={(e) => setCurrencySymbol(e.target.value)} placeholder="$, €, TND, £" />
            </div>
            <div className="space-y-2">
              <Label>Decimal Places</Label>
              <Select value={currencyDecimals} onValueChange={setCurrencyDecimals}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="2">2 Decimals (e.g. $10.00)</SelectItem>
                  <SelectItem value="3">3 Decimals (e.g. 10.000 TND)</SelectItem>
                  <SelectItem value="0">0 Decimals (e.g. 1000 JPY)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Symbol Placement</Label>
              <Select value={currencyPosition} onValueChange={(val: 'prefix' | 'suffix') => setCurrencyPosition(val)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="prefix">Prefix (e.g. $10.00)</SelectItem>
                  <SelectItem value="suffix">Suffix (e.g. 10.00 TND)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Default VAT / Sales Tax (%)</Label>
              <Input 
                type="number" 
                step="0.1" 
                value={defaultTaxRate} 
                onChange={(e) => setDefaultTaxRate(e.target.value)} 
                placeholder="19" 
              />
              <span className="text-xs text-muted-foreground">Default tax applied on new invoices (e.g. 19 for 19%)</span>
            </div>
            <div className="space-y-2">
              <Label>Fiscal Stamp Fee</Label>
              <Input 
                type="number" 
                step="0.1" 
                value={fiscalStamp} 
                onChange={(e) => setFiscalStamp(e.target.value)} 
                placeholder="1.000" 
              />
              <span className="text-xs text-muted-foreground">Fixed stamp charge added to cash invoices (0 if none)</span>
            </div>
          </div>
        </div>

        {/* Links & Branding */}
        <div className="space-y-4 pt-4 border-t">
          <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
            <Globe className="h-4 w-4 text-blue-600" /> Links & Branding
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>Public Website URL</Label>
              <Input value={websiteUrl} onChange={(e) => setWebsiteUrl(e.target.value)} placeholder="https://yourspace.com" />
            </div>
            <div className="space-y-2">
              <Label>Member Portal URL</Label>
              <Input value={portalUrl} onChange={(e) => setPortalUrl(e.target.value)} placeholder="https://yourspace.com/portal" />
            </div>
            <div className="space-y-2">
              <Label>Logo Image URL</Label>
              <Input value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} placeholder="https://yourspace.com/logo.png" />
            </div>
          </div>
        </div>

        <Button onClick={handleSave} disabled={isSaving} className="mt-4">
          {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Save Business Settings
        </Button>
      </CardContent>
    </Card>
  );
}
