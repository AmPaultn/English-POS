import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { initializeAuth, getAuth, Auth } from 'firebase/auth';
// @ts-ignore
import { getReactNativePersistence } from '@firebase/auth/dist/rn/index.js';
import { getFirestore, Firestore } from 'firebase/firestore';
import { getStorage, FirebaseStorage } from 'firebase/storage';
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface SiteConfig {
  id: string;
  name: string;
  shortName: string;
  location: string;
  firebaseConfig: {
    apiKey: string;
    authDomain: string;
    projectId: string;
    storageBucket: string;
    messagingSenderId: string;
    appId: string;
  };
}

export const PRESET_SITES: SiteConfig[] = [
  {
    id: 'primary',
    name: 'English Center Management',
    shortName: 'Primary',
    location: 'Main Center',
    firebaseConfig: {
      apiKey: "YOUR_FIREBASE_API_KEY",
      authDomain: "YOUR_FIREBASE_PROJECT_ID.firebaseapp.com",
      projectId: "YOUR_FIREBASE_PROJECT_ID",
      storageBucket: "YOUR_FIREBASE_PROJECT_ID.firebasestorage.app",
      messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
      appId: "YOUR_FIREBASE_APP_ID"
    }
  }
];

const STORAGE_KEY_ACTIVE_SITE = '@english_center_active_site_id';
const STORAGE_KEY_CUSTOM_SITES = '@english_center_custom_sites';

// In-memory app cache
const siteInstances: Record<string, { app: FirebaseApp; auth: Auth; db: Firestore; storage: FirebaseStorage }> = {};

export function getOrCreateSiteInstances(site: SiteConfig) {
  if (siteInstances[site.id]) {
    return siteInstances[site.id];
  }

  // Check if Firebase app with this name is already initialized
  const appName = site.id === 'primary' ? '[DEFAULT]' : site.id;
  let app: FirebaseApp;

  const existingApp = getApps().find(a => a.name === appName);
  if (existingApp) {
    app = existingApp;
  } else {
    app = initializeApp(site.firebaseConfig, appName);
  }

  let authInstance: Auth;
  try {
    authInstance = initializeAuth(app, {
      persistence: getReactNativePersistence(AsyncStorage),
    });
  } catch (e) {
    authInstance = getAuth(app);
  }

  const db = getFirestore(app);
  const storage = getStorage(app);

  siteInstances[site.id] = {
    app,
    auth: authInstance,
    db,
    storage
  };

  return siteInstances[site.id];
}

export async function loadSavedSiteId(): Promise<string> {
  try {
    const saved = await AsyncStorage.getItem(STORAGE_KEY_ACTIVE_SITE);
    return saved || 'primary';
  } catch {
    return 'primary';
  }
}

export async function saveActiveSiteId(siteId: string): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY_ACTIVE_SITE, siteId);
}

export async function loadCustomSites(): Promise<SiteConfig[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY_CUSTOM_SITES);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export async function saveCustomSite(newSite: SiteConfig): Promise<SiteConfig[]> {
  const current = await loadCustomSites();
  const filtered = current.filter(s => s.id !== newSite.id);
  filtered.push(newSite);
  await AsyncStorage.setItem(STORAGE_KEY_CUSTOM_SITES, JSON.stringify(filtered));
  return filtered;
}
