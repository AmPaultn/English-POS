'use client';

import { useState, useEffect } from 'react';
import { useFirestore } from '@/firebase';
import { firebaseConfig } from '@/firebase/config';
import { doc, onSnapshot } from 'firebase/firestore';

export const LANDING_PREVIEW_STORAGE_KEY = 'ecm_landing_settings_preview';
export const LANDING_PREVIEW_EVENT = 'ecm-landing-settings-updated';

export interface SpaceOffering {
  id: string;
  title: string;
  description: string;
  icon?:
    | 'users'
    | 'briefcase'
    | 'monitor'
    | 'coffee'
    | 'phone'
    | 'presentation'
    | 'sparkles'
    | 'building';
}

export interface LandingHeroStat {
  id: string;
  title: string;
  subtitle: string;
}

export interface LandingJourneyStep {
  id: string;
  num: string;
  title: string;
  desc: string;
}

export type FeatureIconName =
  | 'graduation'
  | 'clock'
  | 'check'
  | 'message'
  | 'book'
  | 'award'
  | 'globe'
  | 'users'
  | 'sparkles'
  | 'target';

export interface LandingFeatureItem {
  id: string;
  icon: FeatureIconName;
  title: string;
  desc: string;
}

export interface LandingPageContent {
  // Navigation & Global Branding
  navEnrollLabel?: string;
  brandColor?: string;
  logoUrl?: string;
  faviconUrl?: string;

  // Hero Section
  heroTitle1: string;
  heroTitle2: string;
  heroSub: string;
  heroPrimaryCta?: string;
  heroSecondaryCta?: string;
  heroImageUrl?: string;
  heroCardTitle?: string;
  heroCardSub?: string;
  heroCardBadge?: string;
  showHeroStats?: boolean;
  heroStats?: LandingHeroStat[];

  // Programs Section (#programs)
  showProgramsSection?: boolean;
  programsEyebrow?: string;
  programsTitle?: string;
  programsSub?: string;
  programCtaLabel?: string;
  space1Title: string;
  space1Desc: string;
  space2Title: string;
  space2Desc: string;
  space3Title: string;
  space3Desc: string;
  spaces?: SpaceOffering[];

  // Experience & Journey Section (#features)
  showExperienceSection?: boolean;
  featuresEyebrow?: string;
  featuresTitle?: string;
  featuresSub?: string;
  coachingImageUrl?: string;
  journeyTitle?: string;
  journeySteps?: LandingJourneyStep[];
  features?: LandingFeatureItem[];

  // Courses & Plans Section (#courses)
  showCoursesSection?: boolean;
  coursesEyebrow?: string;
  coursesTitle?: string;
  coursesSub?: string;
  tabGroupLabel?: string;
  tabCoachingLabel?: string;
  enrollCtaLabel?: string;
  showSampleCoursesWhenEmpty?: boolean;

  // Closing CTA Banner
  showCtaBanner?: boolean;
  ctaTitle?: string;
  ctaSub?: string;
  ctaPrimaryLabel?: string;
  ctaSecondaryLabel?: string;

  // Footer & Social / Maps
  footerTagline?: string;
  socialFacebook?: string;
  socialInstagram?: string;
  socialLinkedin?: string;
  googleMapsUrl?: string;

  // SEO Metadata
  seoTitle?: string;
  seoDescription?: string;
  seoOgImage?: string;
}

export const DEFAULT_SPACES: SpaceOffering[] = [
  {
    id: 'space_1',
    title: 'Small Group Classes',
    description:
      'Interactive level-based English classes (A1–C2) led by experienced teachers with structured syllabi and clear start/end dates.',
    icon: 'users',
  },
  {
    id: 'space_2',
    title: '1-on-1 Personalized Coaching',
    description:
      'Custom-length individual coaching programs tailored to your pace, goals, and schedule—from executive English to fluency sprints.',
    icon: 'briefcase',
  },
  {
    id: 'space_3',
    title: 'Exam & Speaking Labs',
    description:
      'Focused preparation for IELTS, TOEFL, and real-world conversation confidence with guided assignments and feedback.',
    icon: 'monitor',
  },
];

export const DEFAULT_HERO_STATS: LandingHeroStat[] = [
  { id: 'stat_1', title: 'A1 – C2', subtitle: 'Guided levels' },
  { id: 'stat_2', title: 'Group & 1-on-1', subtitle: 'Custom durations' },
  { id: 'stat_3', title: 'Live Portal', subtitle: 'Attendance & tasks' },
];

export const DEFAULT_JOURNEY_STEPS: LandingJourneyStep[] = [
  {
    id: 'step_1',
    num: '01',
    title: 'Quick level placement',
    desc: 'Share your current comfort with reading, listening, and speaking so we place you thoughtfully.',
  },
  {
    id: 'step_2',
    num: '02',
    title: 'Cohort or custom 1-on-1 track',
    desc: 'Pick upcoming cohort start dates or set flexible coaching hours and course duration.',
  },
  {
    id: 'step_3',
    num: '03',
    title: 'Track sessions, notes & milestones',
    desc: 'Follow your days attended, teacher assignments, and tuition receipts in one calm portal.',
  },
];

export const DEFAULT_FEATURES: LandingFeatureItem[] = [
  {
    id: 'feat_1',
    icon: 'graduation',
    title: 'CEFR & Custom Proficiency Tracks',
    desc: 'Clear progression from beginner foundations (A1) to fluent executive proficiency (C2).',
  },
  {
    id: 'feat_2',
    icon: 'clock',
    title: 'Flexible Course & Coaching Lengths',
    desc: 'Run 4-week sprints, full-term cohorts, or bespoke individual coaching packages.',
  },
  {
    id: 'feat_3',
    icon: 'check',
    title: 'Session-by-Session Attendance',
    desc: 'Live class registers track every session attended and remaining course days.',
  },
  {
    id: 'feat_4',
    icon: 'message',
    title: 'Attentive Speaking Practice',
    desc: 'Small classes give every learner space to speak naturally and receive warm guidance.',
  },
  {
    id: 'feat_5',
    icon: 'book',
    title: 'Curated Study Assignments',
    desc: 'Teachers share readings, prompts, and timely feedback directly to student portals.',
  },
  {
    id: 'feat_6',
    icon: 'award',
    title: 'Milestones & Completion Records',
    desc: 'Verified hours completed and level readiness summaries ready whenever needed.',
  },
];

export const DEFAULT_LANDING_CONTENT: LandingPageContent = {
  navEnrollLabel: 'Enroll Now',
  brandColor: '#2563eb',
  logoUrl: '',
  faviconUrl: '',

  heroTitle1: 'Master English at ',
  heroTitle2: 'your own pace.',
  heroSub:
    'Small group courses, customized 1-on-1 coaching plans, and goal-oriented English programs for adults, teens, and professionals.',
  heroPrimaryCta: 'Start Your Placement',
  heroSecondaryCta: 'Explore Courses',
  heroImageUrl: '/images/hero-english-center.jpg',
  heroCardTitle: 'Friendly placement & real conversation',
  heroCardSub: 'Find the right cohort or coaching pace in minutes',
  heroCardBadge: 'Small Groups',
  showHeroStats: true,
  heroStats: DEFAULT_HERO_STATS,

  showProgramsSection: true,
  programsEyebrow: 'Thoughtful Pathways',
  programsTitle: 'Learning programs shaped around your life',
  programsSub:
    'Choose an energized small-group cohort with fixed dates, or tailor individual coaching sessions to your career, study, or travel goals.',
  programCtaLabel: 'See schedules & plans',
  space1Title: DEFAULT_SPACES[0].title,
  space1Desc: DEFAULT_SPACES[0].description,
  space2Title: DEFAULT_SPACES[1].title,
  space2Desc: DEFAULT_SPACES[1].description,
  space3Title: DEFAULT_SPACES[2].title,
  space3Desc: DEFAULT_SPACES[2].description,
  spaces: DEFAULT_SPACES,

  showExperienceSection: true,
  featuresEyebrow: 'Inside the Studio',
  featuresTitle: 'Warm teaching paired with clear progress tracking',
  featuresSub:
    'Every enrollment includes transparent attendance logs, dedicated teacher feedback, and organized study notes inside your portal.',
  coachingImageUrl: '/images/coaching-session.jpg',
  journeyTitle: 'How getting started works',
  journeySteps: DEFAULT_JOURNEY_STEPS,
  features: DEFAULT_FEATURES,

  showCoursesSection: true,
  coursesEyebrow: 'Enrollment & Tuition',
  coursesTitle: 'Open classes & tuition plans',
  coursesSub:
    'Step into an upcoming group class with defined start dates, or reserve a personalized 1-on-1 coaching bundle.',
  tabGroupLabel: 'Group Classes',
  tabCoachingLabel: '1-on-1 Coaching & Packages',
  enrollCtaLabel: 'Reserve Your Place',
  showSampleCoursesWhenEmpty: true,

  showCtaBanner: true,
  ctaTitle: 'Not sure which English level fits best?',
  ctaSub:
    'Create your student profile in a couple of minutes for a warm placement conversation, or sign in to check your class schedule.',
  ctaPrimaryLabel: 'Start Free Placement',
  ctaSecondaryLabel: 'Student & Teacher Login',

  footerTagline: '',
  socialFacebook: 'https://facebook.com',
  socialInstagram: 'https://instagram.com',
  socialLinkedin: 'https://linkedin.com',
  googleMapsUrl: '',

  seoTitle: '',
  seoDescription: '',
  seoOgImage: '',
};

export function readLandingPreviewDraft(): Partial<LandingPageContent> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LANDING_PREVIEW_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Partial<LandingPageContent>) : null;
  } catch {
    return null;
  }
}

export function useLandingSettings(): { content: LandingPageContent; isLoading: boolean } {
  const firestore = useFirestore();
  const [content, setContent] = useState<LandingPageContent>(DEFAULT_LANDING_CONTENT);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const isMockFirebase = firebaseConfig.projectId === 'mock-project-id-for-build';

  useEffect(() => {
    const loadPreview = () => {
      const draft = readLandingPreviewDraft();
      setContent(draft ? { ...DEFAULT_LANDING_CONTENT, ...draft } : DEFAULT_LANDING_CONTENT);
      setIsLoading(false);
    };

    if (isMockFirebase || !firestore) {
      loadPreview();
      window.addEventListener('storage', loadPreview);
      window.addEventListener(LANDING_PREVIEW_EVENT, loadPreview);
      return () => {
        window.removeEventListener('storage', loadPreview);
        window.removeEventListener(LANDING_PREVIEW_EVENT, loadPreview);
      };
    }

    const unsub = onSnapshot(
      doc(firestore, 'settings', 'landing-page'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<LandingPageContent>;
          setContent({
            ...DEFAULT_LANDING_CONTENT,
            ...data,
          });
        } else {
          setContent(DEFAULT_LANDING_CONTENT);
        }
        setIsLoading(false);
      },
      (err) => {
        console.warn('Could not subscribe to settings/landing-page:', err);
        setIsLoading(false);
      }
    );

    return () => unsub();
  }, [firestore, isMockFirebase]);

  return { content, isLoading };
}
