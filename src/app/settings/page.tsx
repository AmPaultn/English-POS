'use client';

import { useState, useEffect, useMemo } from 'react';
import PageHeader from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  useCashboxCheckpoints,
  DEFAULT_CASHBOX_CHECKPOINTS,
} from '@/lib/use-cashbox-checkpoints';
import type { CashboxCheckpointConfig, CashboxCheckpointType } from '@/lib/types';
import {
  Building2,
  GraduationCap,
  Users,
  Plug,
  Smartphone,
  Search,
  X,
  Layers,
  Banknote,
  Plus,
  Trash2,
  RotateCcw,
  Loader2,
  Save,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { BusinessAndLocalizationSettings } from '@/components/settings/business-settings';
import { AcademicSettings } from '@/components/settings/academic-settings';
import { LandingPageEditorSettings } from '@/components/settings/landing-settings';
import { PayrollSettings } from '@/components/settings/payroll-settings';
import { EmailSettings } from '@/components/settings/email-settings';
import { OwnersSettings } from '@/components/settings/owners-settings';
import { MobileAppDownloadSettings } from '@/components/settings/mobile-app-download';
import { LinuxPosDownloadSettings } from '@/components/settings/linux-pos-download';

function CashboxScheduleSettings() {
  const { toast } = useToast();
  const { checkpoints, saveCheckpoints } = useCashboxCheckpoints();
  const [editableCheckpoints, setEditableCheckpoints] = useState<CashboxCheckpointConfig[]>(
    DEFAULT_CASHBOX_CHECKPOINTS
  );
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setEditableCheckpoints(checkpoints);
  }, [checkpoints]);

  const handleAddCheckpoint = () => {
    setEditableCheckpoints((prev) => [
      ...prev,
      {
        id: `cp_${Date.now()}`,
        name: `Cash Check #${prev.length + 1}`,
        time: '12:00',
        type: 'midday',
        isCloseout: false,
      },
    ]);
  };

  const handleUpdateCheckpoint = (
    id: string,
    field: keyof CashboxCheckpointConfig,
    value: any
  ) => {
    setEditableCheckpoints((prev) =>
      prev.map((cp) => {
        if (cp.id !== id) return cp;
        const updated = { ...cp, [field]: value };
        if (field === 'type') {
          updated.isCloseout = value === 'evening';
        }
        return updated;
      })
    );
  };

  const handleRemoveCheckpoint = (id: string) => {
    if (editableCheckpoints.length <= 1) {
      toast({
        variant: 'destructive',
        title: 'At least 1 count required',
        description: 'Please keep at least one scheduled cash count.',
      });
      return;
    }
    setEditableCheckpoints((prev) => prev.filter((cp) => cp.id !== id));
  };

  const handleSave = async () => {
    const cleaned = editableCheckpoints
      .map((cp) => ({
        ...cp,
        name: cp.name.trim() || 'Cash Check',
        time: cp.time || '12:00',
      }))
      .sort((a, b) => a.time.localeCompare(b.time));

    setIsSaving(true);
    try {
      await saveCheckpoints(cleaned);
      toast({
        title: 'Cash Count Schedule Saved',
        description: `Configured ${cleaned.length} daily cash count checkpoint${cleaned.length === 1 ? '' : 's'}.`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error saving schedule',
        description: err.message,
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Banknote className="h-5 w-5 text-emerald-600" />
            Cashbox Count Schedule ({editableCheckpoints.length}/Day)
          </CardTitle>
          <CardDescription>
            Customize the number of daily cash counts, their scheduled times, and their names for your front desk.
          </CardDescription>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={handleAddCheckpoint} className="shrink-0 gap-1.5">
          <Plus className="h-4 w-4" /> Add Cash Count Time
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2.5">
          {editableCheckpoints.map((cp, index) => (
            <div
              key={cp.id}
              className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center p-3 border rounded-xl bg-slate-50/50"
            >
              <div className="sm:col-span-1 text-xs font-bold text-slate-400">#{index + 1}</div>
              <div className="sm:col-span-4 space-y-1">
                <Label className="text-[10px] uppercase text-muted-foreground">Checkpoint Name</Label>
                <Input
                  value={cp.name}
                  onChange={(e) => handleUpdateCheckpoint(cp.id, 'name', e.target.value)}
                  placeholder="e.g. Morning Opening"
                  className="h-9 text-xs bg-white font-medium"
                />
              </div>
              <div className="sm:col-span-3 space-y-1">
                <Label className="text-[10px] uppercase text-muted-foreground">Scheduled Time</Label>
                <Input
                  type="time"
                  value={cp.time}
                  onChange={(e) => handleUpdateCheckpoint(cp.id, 'time', e.target.value)}
                  className="h-9 text-xs bg-white font-mono"
                />
              </div>
              <div className="sm:col-span-3 space-y-1">
                <Label className="text-[10px] uppercase text-muted-foreground">Report / Role</Label>
                <Select
                  value={cp.type}
                  onValueChange={(val: CashboxCheckpointType) =>
                    handleUpdateCheckpoint(cp.id, 'type', val)
                  }
                >
                  <SelectTrigger className="h-9 text-xs bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="opening">Opening Check</SelectItem>
                    <SelectItem value="midday">Shift Handover (X-Report)</SelectItem>
                    <SelectItem value="evening">Closeout (Z-Report)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="sm:col-span-1 flex justify-end pt-4 sm:pt-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                  onClick={() => handleRemoveCheckpoint(cp.id)}
                  title="Remove checkpoint"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-xs text-muted-foreground"
            onClick={() => setEditableCheckpoints(DEFAULT_CASHBOX_CHECKPOINTS)}
          >
            <RotateCcw className="h-3.5 w-3.5 mr-1" /> Reset Defaults
          </Button>
          <Button onClick={handleSave} disabled={isSaving} size="sm">
            {isSaving ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Save className="mr-2 h-4 w-4" />
            )}
            Save Cash Schedule
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

type SettingsCategoryId = 'business' | 'academic' | 'team' | 'integrations' | 'mobile' | 'all';

interface SettingsCategory {
  id: Exclude<SettingsCategoryId, 'all'>;
  label: string;
  description: string;
  icon: React.ElementType;
}

const SETTINGS_CATEGORIES: SettingsCategory[] = [
  {
    id: 'business',
    label: 'Center & White-Label',
    description: 'Brand, country, timezone, currency, tax & cashbox schedule',
    icon: Building2,
  },
  {
    id: 'academic',
    label: 'Academic & Levels',
    description: 'English proficiency levels, session durations & defaults',
    icon: GraduationCap,
  },
  {
    id: 'team',
    label: 'Payroll & Ownership',
    description: 'Payroll periods, teacher/staff rates & center partners',
    icon: Users,
  },
  {
    id: 'integrations',
    label: 'Communications & Portal',
    description: 'Email notifications & public landing page content',
    icon: Plug,
  },
  {
    id: 'mobile',
    label: 'Companion Apps',
    description: 'Mobile companion & front-desk desktop downloads',
    icon: Smartphone,
  },
];

interface SettingsSectionItem {
  id: string;
  category: Exclude<SettingsCategoryId, 'all'>;
  title: string;
  keywords: string;
  render: () => React.ReactNode;
}

export default function SettingsPage() {
  const [activeCategory, setActiveCategory] = useState<SettingsCategoryId>('business');
  const [searchQuery, setSearchQuery] = useState('');

  const sections: SettingsSectionItem[] = useMemo(
    () => [
      {
        id: 'business-localization',
        category: 'business',
        title: 'Center Identity, White-Label & Localization',
        keywords:
          'white label branding name legal address tax currency usd eur gbp timezone country locale color',
        render: () => <BusinessAndLocalizationSettings />,
      },
      {
        id: 'cashbox-schedule',
        category: 'business',
        title: 'Cashbox Count Schedule',
        keywords: 'cashbox cash register shift opening midday closing z-report x-report',
        render: () => <CashboxScheduleSettings />,
      },
      {
        id: 'academic-defaults',
        category: 'academic',
        title: 'Academic Tracks, Levels & Coaching Defaults',
        keywords:
          'english levels cefr a1 a2 b1 b2 c1 c2 ielts toefl coaching session duration group capacity',
        render: () => <AcademicSettings />,
      },
      {
        id: 'payroll-settings',
        category: 'team',
        title: 'Payroll Settings',
        keywords: 'payroll salary wages staff teacher schedule pay period',
        render: () => <PayrollSettings />,
      },
      {
        id: 'owners-settings',
        category: 'team',
        title: 'Owners & Partners',
        keywords: 'owners partners shares equity investment settlement',
        render: () => <OwnersSettings />,
      },
      {
        id: 'email-settings',
        category: 'integrations',
        title: 'Email Configuration',
        keywords: 'email smtp notifications receipts invoices',
        render: () => <EmailSettings />,
      },
      {
        id: 'landing-editor',
        category: 'integrations',
        title: 'Public Home Page Studio Editor',
        keywords:
          'landing website homepage hero programs coaching experience courses cta footer seo images photos branding copy',
        render: () => <LandingPageEditorSettings />,
      },
      {
        id: 'mobile-app-download',
        category: 'mobile',
        title: 'Mobile Companion App',
        keywords: 'mobile android apk download companion app',
        render: () => <MobileAppDownloadSettings />,
      },
      {
        id: 'linux-pos-download',
        category: 'mobile',
        title: 'Desktop POS App',
        keywords: 'linux desktop electron appimage download',
        render: () => <LinuxPosDownloadSettings />,
      },
    ],
    []
  );

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const visibleSections = useMemo(() => {
    if (normalizedSearch) {
      return sections.filter(
        (s) =>
          s.title.toLowerCase().includes(normalizedSearch) ||
          s.keywords.toLowerCase().includes(normalizedSearch)
      );
    }
    if (activeCategory === 'all') {
      return sections;
    }
    return sections.filter((s) => s.category === activeCategory);
  }, [sections, activeCategory, normalizedSearch]);

  const activeCategoryMeta = SETTINGS_CATEGORIES.find((c) => c.id === activeCategory);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <PageHeader title="Settings" />
        <search className="relative w-full sm:w-80">
          <form autoComplete="off" onSubmit={(e) => e.preventDefault()} className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              id="settings-filter"
              name="settings-filter"
              type="search"
              aria-label="Search settings"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              data-lpignore="true"
              data-1p-ignore="true"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search settings (e.g. currency, levels, tax)..."
              className="pl-9 pr-9 bg-white [&::-webkit-search-cancel-button]:appearance-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </form>
        </search>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside className="lg:col-span-3 lg:sticky lg:top-6">
          <Card className="p-2">
            <nav className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0">
              {SETTINGS_CATEGORIES.map((category) => {
                const Icon = category.icon;
                const count = sections.filter((s) => s.category === category.id).length;
                const isSelected = !normalizedSearch && activeCategory === category.id;
                return (
                  <button
                    key={category.id}
                    type="button"
                    onClick={() => {
                      setActiveCategory(category.id);
                      if (normalizedSearch) setSearchQuery('');
                    }}
                    className={cn(
                      'flex items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors shrink-0 lg:w-full',
                      isSelected
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'hover:bg-slate-100 text-slate-700'
                    )}
                  >
                    <Icon
                      className={cn(
                        'h-4 w-4 mt-0.5 shrink-0',
                        isSelected ? 'text-primary-foreground' : 'text-slate-500'
                      )}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold truncate">{category.label}</span>
                        <Badge
                          variant={isSelected ? 'secondary' : 'outline'}
                          className="text-[10px] px-1.5 py-0 h-4 shrink-0"
                        >
                          {count}
                        </Badge>
                      </div>
                      <p
                        className={cn(
                          'hidden lg:block text-xs mt-0.5 line-clamp-1',
                          isSelected ? 'text-primary-foreground/80' : 'text-muted-foreground'
                        )}
                      >
                        {category.description}
                      </p>
                    </div>
                  </button>
                );
              })}

              <div className="hidden lg:block border-t my-1" />

              <button
                type="button"
                onClick={() => {
                  setActiveCategory('all');
                  if (normalizedSearch) setSearchQuery('');
                }}
                className={cn(
                  'flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors shrink-0 lg:w-full',
                  !normalizedSearch && activeCategory === 'all'
                    ? 'bg-slate-900 text-white'
                    : 'hover:bg-slate-100 text-slate-600'
                )}
              >
                <span className="flex items-center gap-2">
                  <Layers className="h-3.5 w-3.5" />
                  Show All Settings
                </span>
                <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4">
                  {sections.length}
                </Badge>
              </button>
            </nav>
          </Card>
        </aside>

        <div className="lg:col-span-9 space-y-6">
          {normalizedSearch ? (
            <div className="flex items-center justify-between bg-slate-50 border rounded-lg px-4 py-2.5 text-sm">
              <span>
                Showing <strong>{visibleSections.length}</strong> matching setting section
                {visibleSections.length === 1 ? '' : 's'} for{' '}
                <span className="font-mono font-semibold">&ldquo;{searchQuery}&rdquo;</span>
              </span>
              <Button variant="ghost" size="sm" onClick={() => setSearchQuery('')}>
                Clear search
              </Button>
            </div>
          ) : activeCategoryMeta ? (
            <div className="border-b pb-3">
              <h2 className="text-lg font-bold text-slate-900">{activeCategoryMeta.label}</h2>
              <p className="text-sm text-muted-foreground">{activeCategoryMeta.description}</p>
            </div>
          ) : null}

          {visibleSections.length === 0 ? (
            <Card className="p-12 text-center">
              <p className="text-base font-semibold text-slate-700">
                No settings matched &ldquo;{searchQuery}&rdquo;
              </p>
              <p className="text-sm text-muted-foreground mt-1">
                Try searching for terms like &ldquo;currency&rdquo;, &ldquo;levels&rdquo;, &ldquo;tax&rdquo;, &ldquo;payroll&rdquo;, or &ldquo;email&rdquo;.
              </p>
              <Button variant="outline" size="sm" className="mt-4" onClick={() => setSearchQuery('')}>
                Reset Search
              </Button>
            </Card>
          ) : (
            <div className="space-y-8">
              {visibleSections.map((section) => (
                <div key={section.id} id={section.id}>
                  {section.render()}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
