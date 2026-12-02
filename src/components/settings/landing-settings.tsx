'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { useFirestore } from '@/firebase';
import { firebaseConfig } from '@/firebase/config';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import {
  DEFAULT_LANDING_CONTENT,
  DEFAULT_SPACES,
  DEFAULT_HERO_STATS,
  DEFAULT_JOURNEY_STEPS,
  DEFAULT_FEATURES,
  LANDING_PREVIEW_STORAGE_KEY,
  LANDING_PREVIEW_EVENT,
  readLandingPreviewDraft,
  type LandingPageContent,
  type SpaceOffering,
  type LandingHeroStat,
  type LandingJourneyStep,
  type LandingFeatureItem,
  type FeatureIconName,
} from '@/lib/use-landing-settings';
import {
  LayoutTemplate,
  Sparkles,
  Share2,
  Loader2,
  Palette,
  Plus,
  Trash2,
  RotateCcw,
  Image as ImageIcon,
  GraduationCap,
  Search,
  BookOpen,
  Megaphone,
  Save,
  ExternalLink,
} from 'lucide-react';

const PRESET_COLORS = [
  { name: 'Royal Blue', hex: '#2563eb' },
  { name: 'Emerald', hex: '#059669' },
  { name: 'Violet', hex: '#7c3aed' },
  { name: 'Orange', hex: '#ea580c' },
  { name: 'Rose', hex: '#e11d48' },
  { name: 'Midnight', hex: '#0f172a' },
];

const AVAILABLE_PROGRAM_ICONS: { value: NonNullable<SpaceOffering['icon']>; label: string }[] = [
  { value: 'users', label: 'Small Group Classes' },
  { value: 'briefcase', label: '1-on-1 Coaching' },
  { value: 'monitor', label: 'Exam & Speaking Labs' },
  { value: 'presentation', label: 'Workshop / Seminar' },
  { value: 'coffee', label: 'Conversation Club' },
  { value: 'phone', label: 'Online Tutoring' },
  { value: 'building', label: 'Immersion Program' },
  { value: 'sparkles', label: 'Custom English Track' },
];

const AVAILABLE_FEATURE_ICONS: { value: FeatureIconName; label: string }[] = [
  { value: 'graduation', label: 'Graduation Cap (Levels)' },
  { value: 'clock', label: 'Clock (Flexible Durations)' },
  { value: 'check', label: 'Checkmark (Attendance)' },
  { value: 'message', label: 'Speech Bubble (Conversation)' },
  { value: 'book', label: 'Open Book (Curriculum)' },
  { value: 'award', label: 'Award (Milestones)' },
  { value: 'globe', label: 'Globe (International)' },
  { value: 'users', label: 'Learners (Small Groups)' },
  { value: 'sparkles', label: 'Sparkles (Personalization)' },
  { value: 'target', label: 'Target (Exam Goals)' },
];

function hydrateDraft(raw: Partial<LandingPageContent>): LandingPageContent {
  const legacySpaces: SpaceOffering[] = [
    {
      id: 'space_1',
      title: raw.space1Title || DEFAULT_SPACES[0].title,
      description: raw.space1Desc || DEFAULT_SPACES[0].description,
      icon: 'users',
    },
    {
      id: 'space_2',
      title: raw.space2Title || DEFAULT_SPACES[1].title,
      description: raw.space2Desc || DEFAULT_SPACES[1].description,
      icon: 'briefcase',
    },
    {
      id: 'space_3',
      title: raw.space3Title || DEFAULT_SPACES[2].title,
      description: raw.space3Desc || DEFAULT_SPACES[2].description,
      icon: 'monitor',
    },
  ];

  return {
    ...DEFAULT_LANDING_CONTENT,
    ...raw,
    spaces: raw.spaces && raw.spaces.length > 0 ? raw.spaces : legacySpaces,
    heroStats:
      raw.heroStats && raw.heroStats.length > 0 ? raw.heroStats : DEFAULT_HERO_STATS,
    journeySteps:
      raw.journeySteps && raw.journeySteps.length > 0
        ? raw.journeySteps
        : DEFAULT_JOURNEY_STEPS,
    features:
      raw.features && raw.features.length > 0 ? raw.features : DEFAULT_FEATURES,
  };
}

export function LandingPageEditorSettings() {
  const firestore = useFirestore();
  const { toast } = useToast();
  const [isSaving, setIsSaving] = useState(false);
  const [draft, setDraft] = useState<LandingPageContent>(DEFAULT_LANDING_CONTENT);

  const isMockFirebase = firebaseConfig.projectId === 'mock-project-id-for-build';

  useEffect(() => {
    if (isMockFirebase || !firestore) {
      const localDraft = readLandingPreviewDraft();
      if (localDraft) {
        setDraft(hydrateDraft(localDraft));
      }
      return;
    }

    getDoc(doc(firestore, 'settings', 'landing-page')).then((snap) => {
      if (snap.exists()) {
        setDraft(hydrateDraft(snap.data() as Partial<LandingPageContent>));
      }
    });
  }, [firestore, isMockFirebase]);

  const updateField = <K extends keyof LandingPageContent>(
    key: K,
    value: LandingPageContent[K]
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  // --- Programs (spaces array) handlers ---
  const spaces = draft.spaces && draft.spaces.length > 0 ? draft.spaces : DEFAULT_SPACES;

  const handleAddProgram = () => {
    updateField('spaces', [
      ...spaces,
      {
        id: `program_${Date.now()}`,
        title: `English Program #${spaces.length + 1}`,
        description:
          'Describe cohort level, session count, class size, and practical outcomes for students.',
        icon: 'sparkles',
      },
    ]);
  };

  const handleUpdateProgram = (id: string, updates: Partial<SpaceOffering>) => {
    updateField(
      'spaces',
      spaces.map((item) => (item.id === id ? { ...item, ...updates } : item))
    );
  };

  const handleDeleteProgram = (id: string) => {
    if (spaces.length <= 1) {
      toast({
        variant: 'destructive',
        title: 'At least one program required',
        description: 'Keep at least one learning program, or hide the section above.',
      });
      return;
    }
    updateField(
      'spaces',
      spaces.filter((item) => item.id !== id)
    );
  };

  // --- Hero Stats handlers ---
  const heroStats = draft.heroStats || DEFAULT_HERO_STATS;

  const handleAddHeroStat = () => {
    updateField('heroStats', [
      ...heroStats,
      { id: `stat_${Date.now()}`, title: 'Flexible', subtitle: 'Start any week' },
    ]);
  };

  const handleUpdateHeroStat = (id: string, updates: Partial<LandingHeroStat>) => {
    updateField(
      'heroStats',
      heroStats.map((s) => (s.id === id ? { ...s, ...updates } : s))
    );
  };

  const handleDeleteHeroStat = (id: string) => {
    if (heroStats.length <= 1) {
      updateField('showHeroStats', false);
      return;
    }
    updateField(
      'heroStats',
      heroStats.filter((s) => s.id !== id)
    );
  };

  // --- Journey Steps handlers ---
  const journeySteps = draft.journeySteps || DEFAULT_JOURNEY_STEPS;

  const handleAddJourneyStep = () => {
    const nextNum = String(journeySteps.length + 1).padStart(2, '0');
    updateField('journeySteps', [
      ...journeySteps,
      {
        id: `step_${Date.now()}`,
        num: nextNum,
        title: `Step ${journeySteps.length + 1}`,
        desc: 'Describe what happens next for new learners joining your center.',
      },
    ]);
  };

  const handleUpdateJourneyStep = (id: string, updates: Partial<LandingJourneyStep>) => {
    updateField(
      'journeySteps',
      journeySteps.map((step) => (step.id === id ? { ...step, ...updates } : step))
    );
  };

  const handleDeleteJourneyStep = (id: string) => {
    updateField(
      'journeySteps',
      journeySteps.filter((step) => step.id !== id)
    );
  };

  // --- Features handlers ---
  const features = draft.features || DEFAULT_FEATURES;

  const handleAddFeature = () => {
    updateField('features', [
      ...features,
      {
        id: `feat_${Date.now()}`,
        icon: 'sparkles',
        title: 'New Student Benefit',
        desc: 'Short, welcoming explanation of how this supports learners.',
      },
    ]);
  };

  const handleUpdateFeature = (id: string, updates: Partial<LandingFeatureItem>) => {
    updateField(
      'features',
      features.map((feat) => (feat.id === id ? { ...feat, ...updates } : feat))
    );
  };

  const handleDeleteFeature = (id: string) => {
    if (features.length <= 1) {
      toast({
        variant: 'destructive',
        title: 'At least one highlight required',
        description: 'Keep at least one benefit item or toggle the Experience section off.',
      });
      return;
    }
    updateField(
      'features',
      features.filter((feat) => feat.id !== id)
    );
  };

  const buildSavePayload = (): LandingPageContent => ({
    ...draft,
    space1Title: spaces[0]?.title || '',
    space1Desc: spaces[0]?.description || '',
    space2Title: spaces[1]?.title || '',
    space2Desc: spaces[1]?.description || '',
    space3Title: spaces[2]?.title || '',
    space3Desc: spaces[2]?.description || '',
    spaces,
  });

  const handleResetDefaults = () => {
    setDraft(DEFAULT_LANDING_CONTENT);
    toast({
      title: 'Reset to Defaults',
      description: 'Click Save Home Page Changes to apply the default text and layout.',
    });
  };

  const handleSave = async () => {
    setIsSaving(true);
    const payload = buildSavePayload();
    try {
      if (isMockFirebase || !firestore) {
        if (typeof window !== 'undefined') {
          window.localStorage.setItem(LANDING_PREVIEW_STORAGE_KEY, JSON.stringify(payload));
          window.dispatchEvent(new Event(LANDING_PREVIEW_EVENT));
        }
        toast({
          title: 'Home Page Preview Updated',
          description: 'Changes saved locally for live preview on your public home page.',
        });
        return;
      }

      await setDoc(doc(firestore, 'settings', 'landing-page'), payload, { merge: true });
      toast({
        title: 'Home Page Content Saved',
        description: `Published ${spaces.length} learning programs and updated sections live.`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error Saving Home Page',
        description: err.message,
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2">
              <LayoutTemplate className="h-5 w-5 text-primary" />
              Public Home Page Studio Editor
            </CardTitle>
            <CardDescription>
              Customize nearly every section on your public home page — brand colors, hero headlines &amp; photography, learning programs, studio journey, open course labels, closing invitation, social links, and SEO metadata.
            </CardDescription>
          </div>
          <Button variant="outline" size="sm" asChild className="shrink-0">
            <a href="/" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5">
              <span>Preview Home Page</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-6">
        <Tabs defaultValue="brand-hero" className="space-y-6">
          <TabsList className="h-auto flex-wrap justify-start gap-1.5 p-1.5 w-full">
            <TabsTrigger value="brand-hero" className="gap-1.5">
              <Palette className="h-3.5 w-3.5" /> Brand &amp; Hero
            </TabsTrigger>
            <TabsTrigger value="programs" className="gap-1.5">
              <BookOpen className="h-3.5 w-3.5" /> Programs ({spaces.length})
            </TabsTrigger>
            <TabsTrigger value="experience" className="gap-1.5">
              <GraduationCap className="h-3.5 w-3.5" /> Experience &amp; Steps
            </TabsTrigger>
            <TabsTrigger value="courses-cta" className="gap-1.5">
              <Megaphone className="h-3.5 w-3.5" /> Courses &amp; CTA
            </TabsTrigger>
            <TabsTrigger value="footer-seo" className="gap-1.5">
              <Search className="h-3.5 w-3.5" /> Footer, Social &amp; SEO
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: BRAND & HERO */}
          <TabsContent value="brand-hero" className="space-y-6">
            {/* Brand Theme Accent */}
            <div className="space-y-3">
              <h4 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                <Palette className="h-4 w-4 text-primary" /> Brand Accent Color
              </h4>
              <div className="flex flex-wrap gap-2.5 items-center">
                {PRESET_COLORS.map((color) => (
                  <button
                    key={color.hex}
                    type="button"
                    onClick={() => updateField('brandColor', color.hex)}
                    className={`min-h-[2.25rem] px-3 py-1.5 rounded-lg flex items-center gap-2 text-xs font-semibold border transition-all ${
                      draft.brandColor === color.hex
                        ? 'border-slate-900 ring-2 ring-primary ring-offset-2'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <span className="w-3.5 h-3.5 rounded-full shrink-0" style={{ backgroundColor: color.hex }} />
                    {color.name}
                  </button>
                ))}
                <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
                  <Label className="text-xs">Custom:</Label>
                  <Input
                    type="color"
                    value={draft.brandColor || '#2563eb'}
                    onChange={(e) => updateField('brandColor', e.target.value)}
                    className="w-10 h-9 p-0.5 border cursor-pointer rounded-md"
                  />
                </div>
              </div>
            </div>

            {/* Header Logo & Button */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t">
              <div className="space-y-1.5">
                <Label>Custom Logo URL (optional)</Label>
                <Input
                  value={draft.logoUrl || ''}
                  onChange={(e) => updateField('logoUrl', e.target.value)}
                  placeholder="https://yourcenter.com/logo.png"
                />
                <p className="text-xs text-muted-foreground">
                  Leave blank to show the built-in open-book mark and your Business Settings center name.
                </p>
              </div>
              <div className="space-y-1.5">
                <Label>Navbar Enroll Button Text</Label>
                <Input
                  value={draft.navEnrollLabel ?? ''}
                  onChange={(e) => updateField('navEnrollLabel', e.target.value)}
                  placeholder="Enroll Now"
                />
              </div>
            </div>

            {/* Hero Copy & CTAs */}
            <div className="space-y-4 pt-4 border-t">
              <h4 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-amber-500" /> Hero Headline &amp; Actions
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label>Headline Part 1 (Ink Black)</Label>
                  <Input
                    value={draft.heroTitle1}
                    onChange={(e) => updateField('heroTitle1', e.target.value)}
                    placeholder="Master English at "
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Headline Part 2 (Italic Brand Accent)</Label>
                  <Input
                    value={draft.heroTitle2}
                    onChange={(e) => updateField('heroTitle2', e.target.value)}
                    placeholder="your own pace."
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Hero Subtitle</Label>
                <Textarea
                  value={draft.heroSub}
                  onChange={(e) => updateField('heroSub', e.target.value)}
                  placeholder="Small group courses, customized 1-on-1 coaching plans..."
                  className="min-h-[5rem]"
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label>Primary Hero Button Label</Label>
                  <Input
                    value={draft.heroPrimaryCta ?? ''}
                    onChange={(e) => updateField('heroPrimaryCta', e.target.value)}
                    placeholder="Start Your Placement"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Secondary Hero Button Label</Label>
                  <Input
                    value={draft.heroSecondaryCta ?? ''}
                    onChange={(e) => updateField('heroSecondaryCta', e.target.value)}
                    placeholder="Explore Courses"
                  />
                </div>
              </div>
            </div>

            {/* Hero Photo & Floating Overlay */}
            <div className="space-y-4 pt-4 border-t">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                  <ImageIcon className="h-4 w-4 text-primary" /> Hero Photo &amp; Overlay Caption
                </h4>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => updateField('heroImageUrl', '/images/hero-english-center.jpg')}
                  className="text-xs h-8"
                >
                  Use Default Photo
                </Button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                <div className="md:col-span-4 rounded-xl overflow-hidden border bg-stone-100">
                  <img
                    src={draft.heroImageUrl?.trim() || '/images/hero-english-center.jpg'}
                    alt="Hero preview"
                    className="w-full h-auto aspect-[4/3] object-cover block"
                  />
                </div>
                <div className="md:col-span-8 space-y-3">
                  <div className="space-y-1.5">
                    <Label>Hero Image URL or Public Path</Label>
                    <Input
                      value={draft.heroImageUrl ?? ''}
                      onChange={(e) => updateField('heroImageUrl', e.target.value)}
                      placeholder="/images/hero-english-center.jpg or https://..."
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label>Photo Overlay Title</Label>
                      <Input
                        value={draft.heroCardTitle ?? ''}
                        onChange={(e) => updateField('heroCardTitle', e.target.value)}
                        placeholder="Friendly placement & real conversation"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Photo Overlay Badge</Label>
                      <Input
                        value={draft.heroCardBadge ?? ''}
                        onChange={(e) => updateField('heroCardBadge', e.target.value)}
                        placeholder="Small Groups"
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Photo Overlay Subtitle</Label>
                    <Input
                      value={draft.heroCardSub ?? ''}
                      onChange={(e) => updateField('heroCardSub', e.target.value)}
                      placeholder="Leave overlay title & subtitle blank to hide this card"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Hero Trust Stats */}
            <div className="space-y-4 pt-4 border-t">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-slate-800">Hero Highlights Row</h4>
                  <p className="text-xs text-muted-foreground">
                    Short summary strip displayed right under the hero buttons.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-2">
                    <Switch
                      id="show-hero-stats"
                      checked={draft.showHeroStats !== false}
                      onCheckedChange={(checked) => updateField('showHeroStats', checked)}
                    />
                    <Label htmlFor="show-hero-stats" className="text-xs font-medium">
                      Visible
                    </Label>
                  </div>
                  <Button type="button" variant="outline" size="sm" onClick={handleAddHeroStat} className="gap-1">
                    <Plus className="h-3.5 w-3.5" /> Add Item
                  </Button>
                </div>
              </div>

              {draft.showHeroStats !== false && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {heroStats.map((stat) => (
                    <div key={stat.id} className="p-3.5 rounded-xl border bg-slate-50/70 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <Label className="text-[11px] font-semibold text-slate-500">Stat Card</Label>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => handleDeleteHeroStat(stat.id)}
                          className="h-6 w-6 text-rose-600 hover:bg-rose-50"
                          title="Remove stat"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                      <Input
                        value={stat.title}
                        onChange={(e) => handleUpdateHeroStat(stat.id, { title: e.target.value })}
                        placeholder="e.g. A1 – C2"
                        className="bg-white font-semibold"
                      />
                      <Input
                        value={stat.subtitle}
                        onChange={(e) => handleUpdateHeroStat(stat.id, { subtitle: e.target.value })}
                        placeholder="e.g. Guided levels"
                        className="bg-white text-xs"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </TabsContent>

          {/* TAB 2: LEARNING PROGRAMS */}
          <TabsContent value="programs" className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border bg-slate-50/70">
              <div>
                <Label htmlFor="show-programs" className="font-semibold">
                  Show Learning Programs Section
                </Label>
                <p className="text-xs text-muted-foreground">
                  Display your group classes, 1-on-1 coaching, and specialty labs near the top of the page.
                </p>
              </div>
              <Switch
                id="show-programs"
                checked={draft.showProgramsSection !== false}
                onCheckedChange={(checked) => updateField('showProgramsSection', checked)}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Section Eyebrow Badge (leave blank to hide)</Label>
                <Input
                  value={draft.programsEyebrow ?? ''}
                  onChange={(e) => updateField('programsEyebrow', e.target.value)}
                  placeholder="Thoughtful Pathways"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Card Action Link Label</Label>
                <Input
                  value={draft.programCtaLabel ?? ''}
                  onChange={(e) => updateField('programCtaLabel', e.target.value)}
                  placeholder="See schedules & plans"
                />
              </div>
              <div className="md:col-span-2 space-y-1.5">
                <Label>Programs Heading</Label>
                <Input
                  value={draft.programsTitle ?? ''}
                  onChange={(e) => updateField('programsTitle', e.target.value)}
                  placeholder="Learning programs shaped around your life"
                />
              </div>
              <div className="md:col-span-2 space-y-1.5">
                <Label>Programs Subtitle</Label>
                <Textarea
                  value={draft.programsSub ?? ''}
                  onChange={(e) => updateField('programsSub', e.target.value)}
                  className="min-h-[4.5rem]"
                />
              </div>
            </div>

            <div className="space-y-4 pt-4 border-t">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-slate-800">
                    Program Offerings ({spaces.length})
                  </h4>
                  <p className="text-xs text-muted-foreground">
                    Add, edit, or remove learning program cards showcased on the public home page.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAddProgram}
                  className="gap-1.5 font-semibold"
                >
                  <Plus className="h-4 w-4" /> Add Program
                </Button>
              </div>

              <div className="space-y-4">
                {spaces.map((program, idx) => (
                  <div
                    key={program.id}
                    className="p-5 border rounded-xl bg-slate-50/70 border-slate-200 space-y-4"
                  >
                    <div className="flex items-center justify-between gap-4 border-b pb-3">
                      <div className="flex items-center gap-2">
                        <span className="flex items-center justify-center w-6 h-6 rounded-full bg-primary/10 text-primary font-bold text-xs">
                          {idx + 1}
                        </span>
                        <span className="text-xs font-semibold text-slate-700">
                          Program Card #{idx + 1}
                        </span>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDeleteProgram(program.id)}
                        className="text-rose-600 hover:text-rose-700 hover:bg-rose-50 h-8 px-2 text-xs gap-1"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Remove
                      </Button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="md:col-span-2 space-y-1.5">
                        <Label className="text-xs">Program Title</Label>
                        <Input
                          value={program.title}
                          onChange={(e) => handleUpdateProgram(program.id, { title: e.target.value })}
                          placeholder="e.g. Small Group Classes, 1-on-1 Coaching, IELTS Prep"
                          className="bg-white"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs">Icon</Label>
                        <Select
                          value={program.icon || 'users'}
                          onValueChange={(val: NonNullable<SpaceOffering['icon']>) =>
                            handleUpdateProgram(program.id, { icon: val })
                          }
                        >
                          <SelectTrigger className="bg-white">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {AVAILABLE_PROGRAM_ICONS.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value}>
                                {opt.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs">Description</Label>
                      <Textarea
                        value={program.description}
                        onChange={(e) =>
                          handleUpdateProgram(program.id, { description: e.target.value })
                        }
                        placeholder="Describe group size, levels covered, flexible scheduling, and outcomes..."
                        className="min-h-[4.5rem] bg-white"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </TabsContent>

          {/* TAB 3: EXPERIENCE, COACHING PHOTO & ONBOARDING STEPS */}
          <TabsContent value="experience" className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border bg-slate-50/70">
              <div>
                <Label htmlFor="show-experience" className="font-semibold">
                  Show Studio Experience &amp; Onboarding Steps Section
                </Label>
                <p className="text-xs text-muted-foreground">
                  Displays your coaching photo, 3-step learner journey, and benefit cards.
                </p>
              </div>
              <Switch
                id="show-experience"
                checked={draft.showExperienceSection !== false}
                onCheckedChange={(checked) => updateField('showExperienceSection', checked)}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Section Eyebrow Badge (leave blank to hide)</Label>
                <Input
                  value={draft.featuresEyebrow ?? ''}
                  onChange={(e) => updateField('featuresEyebrow', e.target.value)}
                  placeholder="Inside the Studio"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Journey Box Heading</Label>
                <Input
                  value={draft.journeyTitle ?? ''}
                  onChange={(e) => updateField('journeyTitle', e.target.value)}
                  placeholder="How getting started works"
                />
              </div>
              <div className="md:col-span-2 space-y-1.5">
                <Label>Experience Heading</Label>
                <Input
                  value={draft.featuresTitle ?? ''}
                  onChange={(e) => updateField('featuresTitle', e.target.value)}
                />
              </div>
              <div className="md:col-span-2 space-y-1.5">
                <Label>Experience Subtitle</Label>
                <Textarea
                  value={draft.featuresSub ?? ''}
                  onChange={(e) => updateField('featuresSub', e.target.value)}
                  className="min-h-[4.5rem]"
                />
              </div>
            </div>

            {/* Coaching Photo */}
            <div className="space-y-3 pt-4 border-t">
              <div className="flex items-center justify-between gap-2">
                <Label className="font-bold text-slate-800">Coaching / Studio Photo</Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => updateField('coachingImageUrl', '/images/coaching-session.jpg')}
                  className="text-xs h-8"
                >
                  Use Default Photo
                </Button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                <div className="md:col-span-3 rounded-xl overflow-hidden border bg-stone-100">
                  <img
                    src={draft.coachingImageUrl?.trim() || '/images/coaching-session.jpg'}
                    alt="Coaching preview"
                    className="w-full h-auto aspect-[4/3] object-cover block"
                  />
                </div>
                <div className="md:col-span-9 space-y-1.5">
                  <Label className="text-xs">Image URL or Public Path</Label>
                  <Input
                    value={draft.coachingImageUrl ?? ''}
                    onChange={(e) => updateField('coachingImageUrl', e.target.value)}
                    placeholder="/images/coaching-session.jpg or https://..."
                  />
                </div>
              </div>
            </div>

            {/* Journey Steps */}
            <div className="space-y-3 pt-4 border-t">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-slate-800">
                  Onboarding Steps ({journeySteps.length})
                </h4>
                <Button type="button" variant="outline" size="sm" onClick={handleAddJourneyStep} className="gap-1">
                  <Plus className="h-3.5 w-3.5" /> Add Step
                </Button>
              </div>
              <div className="space-y-3">
                {journeySteps.map((step) => (
                  <div
                    key={step.id}
                    className="p-4 rounded-xl border bg-slate-50/70 grid grid-cols-1 md:grid-cols-12 gap-3 items-start"
                  >
                    <div className="md:col-span-2 space-y-1">
                      <Label className="text-[11px]">Badge</Label>
                      <Input
                        value={step.num}
                        onChange={(e) => handleUpdateJourneyStep(step.id, { num: e.target.value })}
                        className="bg-white font-semibold"
                      />
                    </div>
                    <div className="md:col-span-4 space-y-1">
                      <Label className="text-[11px]">Step Title</Label>
                      <Input
                        value={step.title}
                        onChange={(e) => handleUpdateJourneyStep(step.id, { title: e.target.value })}
                        className="bg-white"
                      />
                    </div>
                    <div className="md:col-span-5 space-y-1">
                      <Label className="text-[11px]">Short Description</Label>
                      <Input
                        value={step.desc}
                        onChange={(e) => handleUpdateJourneyStep(step.id, { desc: e.target.value })}
                        className="bg-white"
                      />
                    </div>
                    <div className="md:col-span-1 flex justify-end md:pt-5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDeleteJourneyStep(step.id)}
                        className="h-8 w-8 text-rose-600 hover:bg-rose-50"
                        title="Remove step"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Benefit Cards */}
            <div className="space-y-3 pt-4 border-t">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-slate-800">
                  Studio Benefit Highlights ({features.length})
                </h4>
                <Button type="button" variant="outline" size="sm" onClick={handleAddFeature} className="gap-1">
                  <Plus className="h-3.5 w-3.5" /> Add Benefit
                </Button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {features.map((feat) => (
                  <div key={feat.id} className="p-4 rounded-xl border bg-slate-50/70 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <Select
                        value={feat.icon}
                        onValueChange={(val: FeatureIconName) =>
                          handleUpdateFeature(feat.id, { icon: val })
                        }
                      >
                        <SelectTrigger className="bg-white h-8 text-xs w-[210px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {AVAILABLE_FEATURE_ICONS.map((opt) => (
                            <SelectItem key={opt.value} value={opt.value}>
                              {opt.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDeleteFeature(feat.id)}
                        className="h-8 w-8 text-rose-600 hover:bg-rose-50"
                        title="Remove highlight"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <Input
                      value={feat.title}
                      onChange={(e) => handleUpdateFeature(feat.id, { title: e.target.value })}
                      placeholder="Benefit title"
                      className="bg-white font-semibold text-sm"
                    />
                    <Textarea
                      value={feat.desc}
                      onChange={(e) => handleUpdateFeature(feat.id, { desc: e.target.value })}
                      placeholder="Short benefit summary"
                      className="bg-white text-xs min-h-[3.75rem]"
                    />
                  </div>
                ))}
              </div>
            </div>
          </TabsContent>

          {/* TAB 4: COURSES & CLOSING CTA */}
          <TabsContent value="courses-cta" className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border bg-slate-50/70">
              <div>
                <Label htmlFor="show-courses" className="font-semibold">
                  Show Open Classes &amp; Tuition Plans Section
                </Label>
                <p className="text-xs text-muted-foreground">
                  Displays active group courses and public coaching packages from your catalog.
                </p>
              </div>
              <Switch
                id="show-courses"
                checked={draft.showCoursesSection !== false}
                onCheckedChange={(checked) => updateField('showCoursesSection', checked)}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Section Eyebrow Badge (leave blank to hide)</Label>
                <Input
                  value={draft.coursesEyebrow ?? ''}
                  onChange={(e) => updateField('coursesEyebrow', e.target.value)}
                  placeholder="Enrollment & Tuition"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Course Card CTA Label</Label>
                <Input
                  value={draft.enrollCtaLabel ?? ''}
                  onChange={(e) => updateField('enrollCtaLabel', e.target.value)}
                  placeholder="Reserve Your Place"
                />
              </div>
              <div className="md:col-span-2 space-y-1.5">
                <Label>Courses Section Heading</Label>
                <Input
                  value={draft.coursesTitle ?? ''}
                  onChange={(e) => updateField('coursesTitle', e.target.value)}
                />
              </div>
              <div className="md:col-span-2 space-y-1.5">
                <Label>Courses Section Subtitle</Label>
                <Textarea
                  value={draft.coursesSub ?? ''}
                  onChange={(e) => updateField('coursesSub', e.target.value)}
                  className="min-h-[4.5rem]"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Group Tab Label</Label>
                <Input
                  value={draft.tabGroupLabel ?? ''}
                  onChange={(e) => updateField('tabGroupLabel', e.target.value)}
                  placeholder="Group Classes"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Coaching Tab Label</Label>
                <Input
                  value={draft.tabCoachingLabel ?? ''}
                  onChange={(e) => updateField('tabCoachingLabel', e.target.value)}
                  placeholder="1-on-1 Coaching & Packages"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border bg-slate-50/70">
              <div>
                <Label htmlFor="show-sample-courses" className="font-semibold">
                  Show Starter Curriculum Preview When No Live Courses Exist
                </Label>
                <p className="text-xs text-muted-foreground">
                  Turn off once you prefer an empty placement notice before publishing live classes.
                </p>
              </div>
              <Switch
                id="show-sample-courses"
                checked={draft.showSampleCoursesWhenEmpty !== false}
                onCheckedChange={(checked) => updateField('showSampleCoursesWhenEmpty', checked)}
              />
            </div>

            {/* Closing CTA Banner */}
            <div className="space-y-4 pt-4 border-t">
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border bg-slate-50/70">
                <div>
                  <Label htmlFor="show-cta-banner" className="font-semibold">
                    Show Bottom Closing Invitation Banner
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Dark studio invitation card placed directly above the footer.
                  </p>
                </div>
                <Switch
                  id="show-cta-banner"
                  checked={draft.showCtaBanner !== false}
                  onCheckedChange={(checked) => updateField('showCtaBanner', checked)}
                />
              </div>

              {draft.showCtaBanner !== false && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="md:col-span-2 space-y-1.5">
                    <Label>Banner Headline</Label>
                    <Input
                      value={draft.ctaTitle ?? ''}
                      onChange={(e) => updateField('ctaTitle', e.target.value)}
                    />
                  </div>
                  <div className="md:col-span-2 space-y-1.5">
                    <Label>Banner Description</Label>
                    <Textarea
                      value={draft.ctaSub ?? ''}
                      onChange={(e) => updateField('ctaSub', e.target.value)}
                      className="min-h-[4.5rem]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Primary Banner Button</Label>
                    <Input
                      value={draft.ctaPrimaryLabel ?? ''}
                      onChange={(e) => updateField('ctaPrimaryLabel', e.target.value)}
                      placeholder="Start Free Placement"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Secondary Banner Button</Label>
                    <Input
                      value={draft.ctaSecondaryLabel ?? ''}
                      onChange={(e) => updateField('ctaSecondaryLabel', e.target.value)}
                      placeholder="Student & Teacher Login"
                    />
                  </div>
                </div>
              )}
            </div>
          </TabsContent>

          {/* TAB 5: FOOTER, SOCIAL & SEO */}
          <TabsContent value="footer-seo" className="space-y-6">
            <div className="space-y-1.5">
              <Label>Custom Footer Tagline Override (optional)</Label>
              <Textarea
                value={draft.footerTagline ?? ''}
                onChange={(e) => updateField('footerTagline', e.target.value)}
                placeholder="Leave blank to automatically use the tagline configured in Business Settings."
                className="min-h-[4.5rem]"
              />
            </div>

            <div className="space-y-4 pt-4 border-t">
              <h4 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                <Share2 className="h-4 w-4 text-primary" /> Social Links &amp; Map Location
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <Label>Facebook URL</Label>
                  <Input
                    value={draft.socialFacebook ?? ''}
                    onChange={(e) => updateField('socialFacebook', e.target.value)}
                    placeholder="https://facebook.com/yourcenter"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Instagram URL</Label>
                  <Input
                    value={draft.socialInstagram ?? ''}
                    onChange={(e) => updateField('socialInstagram', e.target.value)}
                    placeholder="https://instagram.com/yourcenter"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>LinkedIn URL</Label>
                  <Input
                    value={draft.socialLinkedin ?? ''}
                    onChange={(e) => updateField('socialLinkedin', e.target.value)}
                    placeholder="https://linkedin.com/school/yourcenter"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Google Maps URL</Label>
                <Input
                  value={draft.googleMapsUrl ?? ''}
                  onChange={(e) => updateField('googleMapsUrl', e.target.value)}
                  placeholder="https://maps.google.com/?q=..."
                />
              </div>
            </div>

            <div className="space-y-4 pt-4 border-t">
              <h4 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                <Search className="h-4 w-4 text-primary" /> Browser Title, Favicon &amp; SEO Metadata
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label>Browser Tab / SEO Title</Label>
                  <Input
                    value={draft.seoTitle ?? ''}
                    onChange={(e) => updateField('seoTitle', e.target.value)}
                    placeholder="Your English Center | Courses & Coaching"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Favicon URL (optional)</Label>
                  <Input
                    value={draft.faviconUrl ?? ''}
                    onChange={(e) => updateField('faviconUrl', e.target.value)}
                    placeholder="https://yourcenter.com/favicon.svg"
                  />
                </div>
                <div className="md:col-span-2 space-y-1.5">
                  <Label>SEO Meta Description</Label>
                  <Textarea
                    value={draft.seoDescription ?? ''}
                    onChange={(e) => updateField('seoDescription', e.target.value)}
                    placeholder="Summary shown in search engines and link previews..."
                    className="min-h-[4.5rem]"
                  />
                </div>
                <div className="md:col-span-2 space-y-1.5">
                  <Label>Open Graph (OG) Share Image URL</Label>
                  <Input
                    value={draft.seoOgImage ?? ''}
                    onChange={(e) => updateField('seoOgImage', e.target.value)}
                    placeholder="https://yourcenter.com/share-banner.jpg"
                  />
                </div>
              </div>
            </div>
          </TabsContent>
        </Tabs>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t">
          <Button type="button" variant="ghost" onClick={handleResetDefaults} className="gap-1.5">
            <RotateCcw className="h-4 w-4" /> Reset to Defaults
          </Button>
          <Button
            onClick={handleSave}
            disabled={isSaving}
            className="min-h-[2.75rem] px-6 py-2.5 font-semibold shadow-sm gap-2"
          >
            {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save Home Page Changes
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
