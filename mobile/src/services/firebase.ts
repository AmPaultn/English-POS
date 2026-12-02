import { 
  SiteConfig, 
  PRESET_SITES, 
  getOrCreateSiteInstances 
} from './sites';

export const ADMIN_EMAILS = [
  'learn@lancercommunities.com'
];

// Default site
export const defaultSiteConfig = PRESET_SITES[0];
const defaultInstances = getOrCreateSiteInstances(defaultSiteConfig);

export const auth = defaultInstances.auth;
export const db = defaultInstances.db;
export const storage = defaultInstances.storage;
export const firebaseApp = defaultInstances.app;

export { getOrCreateSiteInstances };
