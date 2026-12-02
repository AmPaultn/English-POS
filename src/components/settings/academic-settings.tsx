'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { useFirestore } from '@/firebase';
import { doc, setDoc } from 'firebase/firestore';
import { useBusinessSettings } from '@/lib/use-business-settings';
import { DEFAULT_ACADEMIC_LEVELS } from '@/lib/app-config';
import { GraduationCap, Plus, RotateCcw, Save, X, Loader2 } from 'lucide-react';

export function AcademicSettings() {
  const firestore = useFirestore();
  const { toast } = useToast();
  const { config, isLoading } = useBusinessSettings();

  const [levels, setLevels] = useState<string[]>(DEFAULT_ACADEMIC_LEVELS);
  const [newLevel, setNewLevel] = useState('');
  const [defaultSessionMinutes, setDefaultSessionMinutes] = useState(90);
  const [defaultGroupCapacity, setDefaultGroupCapacity] = useState(12);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (config.academic) {
      setLevels(
        config.academic.levels && config.academic.levels.length > 0
          ? config.academic.levels
          : DEFAULT_ACADEMIC_LEVELS
      );
      setDefaultSessionMinutes(config.academic.defaultSessionMinutes || 90);
      setDefaultGroupCapacity(config.academic.defaultGroupCapacity || 12);
    }
  }, [config.academic]);

  const handleAddLevel = () => {
    const trimmed = newLevel.trim();
    if (!trimmed) return;
    if (levels.some((l) => l.toLowerCase() === trimmed.toLowerCase())) {
      toast({
        variant: 'destructive',
        title: 'Duplicate Level',
        description: `"${trimmed}" is already in your proficiency level list.`,
      });
      return;
    }
    setLevels((prev) => [...prev, trimmed]);
    setNewLevel('');
  };

  const handleRemoveLevel = (target: string) => {
    if (levels.length <= 1) {
      toast({
        variant: 'destructive',
        title: 'At Least One Level Required',
        description: 'Keep at least one proficiency level for courses and placement.',
      });
      return;
    }
    setLevels((prev) => prev.filter((l) => l !== target));
  };

  const handleSave = async () => {
    if (!firestore) return;
    setIsSaving(true);
    try {
      await setDoc(
        doc(firestore, 'settings', 'business'),
        {
          academic: {
            levels: levels.length > 0 ? levels : DEFAULT_ACADEMIC_LEVELS,
            defaultSessionMinutes: Math.max(15, Number(defaultSessionMinutes) || 90),
            defaultGroupCapacity: Math.max(1, Number(defaultGroupCapacity) || 12),
          },
        },
        { merge: true }
      );
      toast({
        title: 'Academic Defaults Saved',
        description: `Saved ${levels.length} proficiency levels and default class settings.`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error Saving Academic Settings',
        description: err.message,
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center p-10 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin mr-2" /> Loading academic defaults...
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <GraduationCap className="h-5 w-5 text-indigo-600" />
          Academic Tracks, Levels &amp; Coaching Defaults
        </CardTitle>
        <CardDescription>
          Define the English proficiency levels, tracks, and default session parameters used across courses, student placement, and catalog items.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="default-session-mins">Default Session Length (minutes)</Label>
            <div className="flex items-center gap-2">
              <Input
                id="default-session-mins"
                type="number"
                min={15}
                max={360}
                step={15}
                value={defaultSessionMinutes}
                onChange={(e) => setDefaultSessionMinutes(Number(e.target.value))}
                className="max-w-[140px]"
              />
              <div className="flex gap-1.5">
                {[45, 60, 90, 120].map((mins) => (
                  <Button
                    key={mins}
                    type="button"
                    size="sm"
                    variant={defaultSessionMinutes === mins ? 'default' : 'outline'}
                    onClick={() => setDefaultSessionMinutes(mins)}
                    className="h-8 px-2.5 text-xs"
                  >
                    {mins}m
                  </Button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="default-group-cap">Default Group Class Max Students</Label>
            <Input
              id="default-group-cap"
              type="number"
              min={1}
              max={200}
              value={defaultGroupCapacity}
              onChange={(e) => setDefaultGroupCapacity(Number(e.target.value))}
              className="max-w-[160px]"
            />
          </div>
        </div>

        <div className="space-y-3 border-t pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <Label className="text-sm font-semibold">Proficiency Levels &amp; Programs</Label>
              <p className="text-xs text-muted-foreground">
                Add CEFR levels, exam prep tracks (IELTS, TOEFL, Cambridge), or custom kid/adult tiers.
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-xs text-muted-foreground"
              onClick={() => setLevels(DEFAULT_ACADEMIC_LEVELS)}
            >
              <RotateCcw className="h-3.5 w-3.5 mr-1" /> Reset Defaults
            </Button>
          </div>

          <div className="flex flex-wrap gap-2 p-3 rounded-lg border bg-slate-50/60 min-h-[56px]">
            {levels.map((lvl) => (
              <Badge
                key={lvl}
                variant="secondary"
                className="pl-2.5 pr-1.5 py-1 text-xs font-medium bg-white border shadow-2xs flex items-center gap-1.5"
              >
                {lvl}
                <button
                  type="button"
                  onClick={() => handleRemoveLevel(lvl)}
                  className="text-slate-400 hover:text-rose-600 rounded-full p-0.5 transition-colors"
                  aria-label={`Remove ${lvl}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            ))}
          </div>

          <div className="flex gap-2 max-w-md">
            <Input
              value={newLevel}
              onChange={(e) => setNewLevel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddLevel();
                }
              }}
              placeholder="Add custom level or track (e.g., IELTS 7.0+)"
            />
            <Button type="button" variant="outline" onClick={handleAddLevel}>
              <Plus className="h-4 w-4 mr-1" /> Add
            </Button>
          </div>
        </div>

        <div className="flex justify-end border-t pt-4">
          <Button onClick={handleSave} disabled={isSaving}>
            {isSaving ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Save className="mr-2 h-4 w-4" />
            )}
            Save Academic Settings
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
