import React, { createContext, useContext, useState, useEffect } from 'react';
import { Firestore } from 'firebase/firestore';
import { Auth } from 'firebase/auth';
import { FirebaseStorage } from 'firebase/storage';
import { 
  SiteConfig, 
  PRESET_SITES, 
  loadSavedSiteId, 
  saveActiveSiteId, 
  loadCustomSites, 
  saveCustomSite, 
  getOrCreateSiteInstances 
} from '../services/sites';

interface SiteContextType {
  currentSite: SiteConfig;
  availableSites: SiteConfig[];
  switchSite: (siteId: string) => Promise<void>;
  addCustomSite: (site: SiteConfig) => Promise<void>;
  db: Firestore;
  auth: Auth;
  storage: FirebaseStorage;
  isLoadingSite: boolean;
}

const defaultSite = PRESET_SITES[0];
const defaultInstances = getOrCreateSiteInstances(defaultSite);

const SiteContext = createContext<SiteContextType>({
  currentSite: defaultSite,
  availableSites: PRESET_SITES,
  switchSite: async () => {},
  addCustomSite: async () => {},
  db: defaultInstances.db,
  auth: defaultInstances.auth,
  storage: defaultInstances.storage,
  isLoadingSite: true,
});

export const useSite = () => useContext(SiteContext);

export function SiteProvider({ children }: { children: React.ReactNode }) {
  const [currentSite, setCurrentSite] = useState<SiteConfig>(defaultSite);
  const [availableSites, setAvailableSites] = useState<SiteConfig[]>(PRESET_SITES);
  const [isLoadingSite, setIsLoadingSite] = useState(true);

  // Initialize active site
  useEffect(() => {
    async function initSites() {
      try {
        const custom = await loadCustomSites();
        const merged = [...PRESET_SITES, ...custom];
        setAvailableSites(merged);

        const savedId = await loadSavedSiteId();
        const matched = merged.find(s => s.id === savedId) || PRESET_SITES[0];
        setCurrentSite(matched);
      } catch (err) {
        console.error('Failed to initialize sites:', err);
      } finally {
        setIsLoadingSite(false);
      }
    }
    initSites();
  }, []);

  const switchSite = async (siteId: string) => {
    const target = availableSites.find(s => s.id === siteId);
    if (!target) return;
    await saveActiveSiteId(siteId);
    setCurrentSite(target);
  };

  const addCustomSite = async (newSite: SiteConfig) => {
    const updated = await saveCustomSite(newSite);
    const merged = [...PRESET_SITES, ...updated];
    setAvailableSites(merged);
    await switchSite(newSite.id);
  };

  const instances = getOrCreateSiteInstances(currentSite);

  return (
    <SiteContext.Provider
      value={{
        currentSite,
        availableSites,
        switchSite,
        addCustomSite,
        db: instances.db,
        auth: instances.auth,
        storage: instances.storage,
        isLoadingSite,
      }}
    >
      {children}
    </SiteContext.Provider>
  );
}
