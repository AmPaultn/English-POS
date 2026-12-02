'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { useFirestore } from '@/firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { DEFAULT_LANDING_CONTENT, DEFAULT_SPACES, LandingPageContent, SpaceOffering } from '@/lib/use-landing-settings';
import { LayoutTemplate, Sparkles, Share2, Loader2, Palette, Plus, Trash2, ArrowUpDown } from 'lucide-react';

const PRESET_COLORS = [
  { name: 'Royal Blue', hex: '#2563eb' },
  { name: 'Emerald', hex: '#059669' },
  { name: 'Violet', hex: '#7c3aed' },
  { name: 'Orange', hex: '#ea580c' },
  { name: 'Rose', hex: '#e11d48' },
  { name: 'Midnight', hex: '#0f172a' },
];

const AVAILABLE_ICONS = [
  { value: 'users', label: '👥 Open Space / Hot Desks' },
  { value: 'briefcase', label: '💼 Private Office' },
  { value: 'monitor', label: '🖥️ Meeting / Conference Room' },
  { value: 'presentation', label: '📊 Event / Presentation Space' },
  { value: 'coffee', label: '☕ Cafe / Lounge Workstation' },
  { value: 'phone', label: '📞 Phone Booth / Call Pod' },
  { value: 'building', label: '🏢 Dedicated Suite' },
  { value: 'sparkles', label: '✨ Creative Studio / Workshop' },
];

export function LandingPageEditorSettings() {
  const firestore = useFirestore();
  const { toast } = useToast();
  const [isSaving, setIsSaving] = useState(false);

  // Form State
  const [brandColor, setBrandColor] = useState(DEFAULT_LANDING_CONTENT.brandColor || '#2563eb');
  const [logoUrl, setLogoUrl] = useState(DEFAULT_LANDING_CONTENT.logoUrl || '');

  const [heroTitle1, setHeroTitle1] = useState(DEFAULT_LANDING_CONTENT.heroTitle1);
  const [heroTitle2, setHeroTitle2] = useState(DEFAULT_LANDING_CONTENT.heroTitle2);
  const [heroSub, setHeroSub] = useState(DEFAULT_LANDING_CONTENT.heroSub);

  // Dynamic Spaces List
  const [spaces, setSpaces] = useState<SpaceOffering[]>(DEFAULT_SPACES);

  const [socialFacebook, setSocialFacebook] = useState(DEFAULT_LANDING_CONTENT.socialFacebook || '');
  const [socialInstagram, setSocialInstagram] = useState(DEFAULT_LANDING_CONTENT.socialInstagram || '');
  const [socialLinkedin, setSocialLinkedin] = useState(DEFAULT_LANDING_CONTENT.socialLinkedin || '');
  const [googleMapsUrl, setGoogleMapsUrl] = useState(DEFAULT_LANDING_CONTENT.googleMapsUrl || '');

  useEffect(() => {
    if (!firestore) return;
    getDoc(doc(firestore, 'settings', 'landing-page')).then((snap) => {
      if (snap.exists()) {
        const data = snap.data() as Partial<LandingPageContent>;
        if (data.brandColor !== undefined) setBrandColor(data.brandColor);
        if (data.logoUrl !== undefined) setLogoUrl(data.logoUrl);

        if (data.heroTitle1 !== undefined) setHeroTitle1(data.heroTitle1);
        if (data.heroTitle2 !== undefined) setHeroTitle2(data.heroTitle2);
        if (data.heroSub !== undefined) setHeroSub(data.heroSub);

        // Load dynamic spaces or fallback to legacy 3-space structure
        if (data.spaces && Array.isArray(data.spaces) && data.spaces.length > 0) {
          setSpaces(data.spaces);
        } else {
          setSpaces([
            {
              id: 'space_1',
              title: data.space1Title || DEFAULT_LANDING_CONTENT.space1Title,
              description: data.space1Desc || DEFAULT_LANDING_CONTENT.space1Desc,
              icon: 'users',
            },
            {
              id: 'space_2',
              title: data.space2Title || DEFAULT_LANDING_CONTENT.space2Title,
              description: data.space2Desc || DEFAULT_LANDING_CONTENT.space2Desc,
              icon: 'briefcase',
            },
            {
              id: 'space_3',
              title: data.space3Title || DEFAULT_LANDING_CONTENT.space3Title,
              description: data.space3Desc || DEFAULT_LANDING_CONTENT.space3Desc,
              icon: 'monitor',
            },
          ]);
        }

        if (data.socialFacebook !== undefined) setSocialFacebook(data.socialFacebook);
        if (data.socialInstagram !== undefined) setSocialInstagram(data.socialInstagram);
        if (data.socialLinkedin !== undefined) setSocialLinkedin(data.socialLinkedin);
        if (data.googleMapsUrl !== undefined) setGoogleMapsUrl(data.googleMapsUrl);
      }
    });
  }, [firestore]);

  const handleAddSpace = () => {
    const newId = `space_${Date.now()}`;
    setSpaces((prev) => [
      ...prev,
      {
        id: newId,
        title: `New Space Type ${prev.length + 1}`,
        description: 'Describe this space solution, features, capacity, and benefits for prospective members.',
        icon: 'building',
      },
    ]);
  };

  const handleUpdateSpace = (id: string, updates: Partial<SpaceOffering>) => {
    setSpaces((prev) =>
      prev.map((s) => (s.id === id ? { ...s, ...updates } : s))
    );
  };

  const handleDeleteSpace = (id: string) => {
    if (spaces.length <= 1) {
      toast({
        variant: 'destructive',
        title: 'Cannot Remove',
        description: 'You need at least one space offering visible on your homepage.',
      });
      return;
    }
    setSpaces((prev) => prev.filter((s) => s.id !== id));
  };

  const handleSave = async () => {
    if (!firestore) return;
    setIsSaving(true);
    try {
      const payload: LandingPageContent = {
        brandColor,
        logoUrl,
        heroTitle1,
        heroTitle2,
        heroSub,
        // Legacy backward compatibility
        space1Title: spaces[0]?.title || '',
        space1Desc: spaces[0]?.description || '',
        space2Title: spaces[1]?.title || '',
        space2Desc: spaces[1]?.description || '',
        space3Title: spaces[2]?.title || '',
        space3Desc: spaces[2]?.description || '',
        // Dynamic array of spaces
        spaces,
        socialFacebook,
        socialInstagram,
        socialLinkedin,
        googleMapsUrl,
      };

      await setDoc(doc(firestore, 'settings', 'landing-page'), payload, { merge: true });
      toast({
        title: 'Landing Page Content Saved',
        description: `Your homepage spaces (${spaces.length} space types) and settings are now live.`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error saving settings',
        description: err.message,
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2">
              <LayoutTemplate className="h-5 w-5 text-primary" />
              Public Landing Page & Space Types
            </CardTitle>
            <CardDescription>
              Customize the logo, accent color, headlines, social links, and add or manage custom space types showcased on your public homepage.
            </CardDescription>
          </div>
          <Button variant="outline" size="sm" asChild>
            <a href="/" target="_blank" rel="noopener noreferrer">
              Preview Landing Page ↗
            </a>
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-8">
        {/* Brand Accent Color */}
        <div className="space-y-4">
          <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
            <Palette className="h-4 w-4 text-primary" /> Brand Theme Accent
          </h4>
          <div className="flex flex-wrap gap-3 items-center">
            {PRESET_COLORS.map((color) => (
              <button
                key={color.hex}
                type="button"
                onClick={() => setBrandColor(color.hex)}
                className={`h-9 px-3 rounded-lg flex items-center gap-2 text-xs font-semibold border transition-all ${
                  brandColor === color.hex
                    ? 'border-slate-900 ring-2 ring-primary ring-offset-2'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <span className="w-4 h-4 rounded-full" style={{ backgroundColor: color.hex }} />
                {color.name}
              </button>
            ))}
            <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
              <Label className="text-xs">Custom:</Label>
              <Input
                type="color"
                value={brandColor}
                onChange={(e) => setBrandColor(e.target.value)}
                className="w-10 h-9 p-0.5 border cursor-pointer rounded-md"
              />
            </div>
          </div>
        </div>

        {/* Brand Logo URL */}
        <div className="space-y-4 pt-4 border-t">
          <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
            <Sparkles className="h-4 w-4 text-amber-500" /> Brand Logo
          </h4>
          <div className="space-y-2">
            <Label>Logo Image URL</Label>
            <Input
              value={logoUrl}
              onChange={(e) => setLogoUrl(e.target.value)}
              placeholder="https://yourspace.com/logo.png"
            />
            <p className="text-xs text-muted-foreground">
              Direct HTTPS link to your logo. If left blank, your space name from Business Settings will be displayed.
            </p>
          </div>
        </div>

        {/* Hero Headlines */}
        <div className="space-y-4 pt-4 border-t">
          <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wider">Hero Section Headlines</h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Hero Title Line 1 (White)</Label>
              <Input value={heroTitle1} onChange={(e) => setHeroTitle1(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Hero Title Line 2 (Highlighted Accent)</Label>
              <Input value={heroTitle2} onChange={(e) => setHeroTitle2(e.target.value)} />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Hero Subtitle / Location & Value Proposition</Label>
            <Textarea
              value={heroSub}
              onChange={(e) => setHeroSub(e.target.value)}
              placeholder="Describe your location, accessibility, and community vibe..."
              className="h-20"
            />
          </div>
        </div>

        {/* Space Offerings (Dynamic List) */}
        <div className="space-y-4 pt-4 border-t">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wider">
                Space Solutions ({spaces.length} Types)
              </h4>
              <p className="text-xs text-muted-foreground mt-0.5">
                Add, edit, or remove the space types displayed to prospective members on your public homepage.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleAddSpace}
              className="border-primary text-primary hover:bg-primary/5 font-semibold gap-1.5"
            >
              <Plus className="h-4 w-4" /> Add Space Type
            </Button>
          </div>

          <div className="space-y-4">
            {spaces.map((space, idx) => (
              <div
                key={space.id}
                className="p-5 border rounded-xl bg-slate-50/70 border-slate-200 space-y-4 shadow-sm"
              >
                <div className="flex items-center justify-between gap-4 border-b pb-3">
                  <div className="flex items-center gap-2">
                    <span className="flex items-center justify-center w-6 h-6 rounded-full bg-primary/10 text-primary font-bold text-xs">
                      {idx + 1}
                    </span>
                    <span className="text-xs font-semibold text-slate-700 uppercase tracking-wide">
                      Space Offering #{idx + 1}
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleDeleteSpace(space.id)}
                    className="text-red-600 hover:text-red-700 hover:bg-red-50 h-8 px-2 text-xs gap-1"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove
                  </Button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="md:col-span-2 space-y-2">
                    <Label className="text-xs font-medium">Space Headline / Name</Label>
                    <Input
                      value={space.title}
                      onChange={(e) => handleUpdateSpace(space.id, { title: e.target.value })}
                      placeholder="e.g. Dedicated Workstation, Podcast Studio, Event Hall"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-medium">Category Icon</Label>
                    <Select
                      value={space.icon || 'users'}
                      onValueChange={(val: any) => handleUpdateSpace(space.id, { icon: val })}
                    >
                      <SelectTrigger className="bg-white">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {AVAILABLE_ICONS.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-medium">Space Description & Features</Label>
                  <Textarea
                    value={space.description}
                    onChange={(e) => handleUpdateSpace(space.id, { description: e.target.value })}
                    placeholder="Describe equipment, square footage, internet speed, coffee, amenities, and ideal use cases..."
                    className="h-20 bg-white"
                  />
                </div>
              </div>
            ))}
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={handleAddSpace}
            className="w-full border-dashed border-slate-300 py-6 text-slate-600 hover:text-primary hover:border-primary gap-2"
          >
            <Plus className="h-4 w-4" /> Add Another Space Type
          </Button>
        </div>

        {/* Social Media Links */}
        <div className="space-y-4 pt-4 border-t">
          <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
            <Share2 className="h-4 w-4 text-purple-600" /> Social Links & Map
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>Facebook URL</Label>
              <Input
                value={socialFacebook}
                onChange={(e) => setSocialFacebook(e.target.value)}
                placeholder="https://facebook.com/yourspace"
              />
            </div>
            <div className="space-y-2">
              <Label>Instagram URL</Label>
              <Input
                value={socialInstagram}
                onChange={(e) => setSocialInstagram(e.target.value)}
                placeholder="https://instagram.com/yourspace"
              />
            </div>
            <div className="space-y-2">
              <Label>LinkedIn URL</Label>
              <Input
                value={socialLinkedin}
                onChange={(e) => setSocialLinkedin(e.target.value)}
                placeholder="https://linkedin.com/company/yourspace"
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Google Maps Link / URL</Label>
            <Input
              value={googleMapsUrl}
              onChange={(e) => setGoogleMapsUrl(e.target.value)}
              placeholder="https://maps.google.com/?q=..."
            />
          </div>
        </div>

        <Button onClick={handleSave} disabled={isSaving} size="lg" className="mt-4 font-bold shadow-md">
          {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Save Landing Page & Space Types
        </Button>
      </CardContent>
    </Card>
  );
}
