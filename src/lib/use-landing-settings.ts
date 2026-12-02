'use client';

import { useState, useEffect } from 'react';
import { useFirestore } from '@/firebase';
import { doc, onSnapshot } from 'firebase/firestore';

export interface SpaceOffering {
  id: string;
  title: string;
  description: string;
  icon?: 'users' | 'briefcase' | 'monitor' | 'coffee' | 'phone' | 'presentation' | 'sparkles' | 'building';
}

export interface LandingPageContent {
  heroTitle1: string;
  heroTitle2: string;
  heroSub: string;
  space1Title: string;
  space1Desc: string;
  space2Title: string;
  space2Desc: string;
  space3Title: string;
  space3Desc: string;
  spaces?: SpaceOffering[]; // Dynamic list of custom spaces
  socialFacebook?: string;
  socialInstagram?: string;
  socialLinkedin?: string;
  googleMapsUrl?: string;
  brandColor?: string;
  logoUrl?: string;
  faviconUrl?: string;
  seoTitle?: string;
  seoDescription?: string;
  seoOgImage?: string;
}

export const DEFAULT_SPACES: SpaceOffering[] = [
  {
    id: 'space_1',
    title: 'Open Space',
    description: 'Ample open workspace for you to focus and collaborate. Benefit from individual desks, high-speed internet, and free coffee.',
    icon: 'users',
  },
  {
    id: 'space_2',
    title: 'Private Offices',
    description: "It's time for your team to have its own dedicated space with zero administrative hassle for rent, utilities, and internet.",
    icon: 'briefcase',
  },
  {
    id: 'space_3',
    title: 'Meeting Rooms',
    description: 'Perfect for trainings, team meetings, presentations, and client calls with screens, whiteboards, and high-speed Wi-Fi.',
    icon: 'monitor',
  },
];

export const DEFAULT_LANDING_CONTENT: LandingPageContent = {
  heroTitle1: 'Welcome to your ',
  heroTitle2: 'local office.',
  heroSub: 'Conveniently located with flexible spaces that stimulate productivity and collaboration. Open spaces, private offices, and meeting rooms.',
  space1Title: 'Open Space',
  space1Desc: 'Ample open workspace for you to focus and collaborate. Benefit from individual desks, high-speed internet, and free coffee.',
  space2Title: 'Private Offices',
  space2Desc: "It's time for your team to have its own dedicated space with zero administrative hassle for rent, utilities, and internet.",
  space3Title: 'Meeting Rooms',
  space3Desc: 'Perfect for trainings, team meetings, presentations, and client calls with screens, whiteboards, and high-speed Wi-Fi.',
  spaces: DEFAULT_SPACES,
  socialFacebook: 'https://facebook.com',
  socialInstagram: 'https://instagram.com',
  socialLinkedin: 'https://linkedin.com',
  googleMapsUrl: '',
  brandColor: '#2563eb',
  logoUrl: '',
  faviconUrl: '',
  seoTitle: '',
  seoDescription: '',
  seoOgImage: '',
};

export function useLandingSettings(): { content: LandingPageContent; isLoading: boolean } {
  const firestore = useFirestore();
  const [content, setContent] = useState<LandingPageContent>(DEFAULT_LANDING_CONTENT);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    if (!firestore) {
      setIsLoading(false);
      return;
    }

    const unsub = onSnapshot(
      doc(firestore, 'settings', 'landing-page'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<LandingPageContent>;
          setContent((prev) => ({
            ...prev,
            ...data,
          }));
        }
        setIsLoading(false);
      },
      (err) => {
        console.warn('Could not subscribe to settings/landing-page:', err);
        setIsLoading(false);
      }
    );

    return () => unsub();
  }, [firestore]);

  return { content, isLoading };
}
