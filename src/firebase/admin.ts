import { initializeApp, getApps, getApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { getStorage } from 'firebase-admin/storage';

function resolveProjectId() {
  return process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID || 'default-project-id';
}

function resolveStorageBucket(projectId = resolveProjectId()) {
  const configured =
    process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || process.env.FIREBASE_STORAGE_BUCKET || '';
  const cleaned = configured.trim().replace(/^['"]|['"]$/g, '').replace(/^gs:\/\//, '').replace(/\/+$/, '');
  return cleaned || `${projectId}.firebasestorage.app`;
}

export function initFirebaseAdmin() {
  const apps = getApps();
  if (apps.length > 0) {
    return apps[0];
  }

  try {
    const projectId = resolveProjectId();
    const storageBucket = resolveStorageBucket(projectId);
    const clientEmail = process.env.FB_ADMIN_CLIENT_EMAIL || process.env.GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL;
    let privateKey = process.env.FB_ADMIN_PRIVATE_KEY || process.env.GOOGLE_WALLET_SERVICE_ACCOUNT_KEY;

    // Use default credentials if explicitly running in a production environment without keys
    if (!clientEmail || !privateKey) {
        console.log("➡️ Using Default Firebase Credentials...");
        return initializeApp({ projectId, storageBucket });
    }

    console.log("➡️ Booting new Firebase Admin Instance...");

    if (clientEmail && privateKey) {
        // Clean up potential quotes if key is passed as a string in .env
        if (typeof privateKey === 'string') {
            privateKey = privateKey.trim();
            if ((privateKey.startsWith("'") && privateKey.endsWith("'")) || 
                (privateKey.startsWith('"') && privateKey.endsWith('"'))) {
                privateKey = privateKey.slice(1, -1);
            }
        }

        // Detect if the privateKey is a full JSON object string (common for service account keys)
        let resolvedKey = '';
        try {
            const keyObj = typeof privateKey === 'string' ? JSON.parse(privateKey) : privateKey;
            resolvedKey = keyObj.private_key || (typeof privateKey === 'string' ? privateKey : '');
        } catch (e) {
            resolvedKey = String(privateKey);
        }

        // Final cleanup for the PEM format
        const finalKey = resolvedKey
            .replace(/\\n/g, '\n') // Handle literal \n
            .trim();

        return initializeApp({
          credential: cert({ 
              projectId, 
              clientEmail, 
              privateKey: finalKey
          }),
          projectId,
          storageBucket,
        });
    }

    // Fallback to default credentials (works in Firebase/GCP native environments)
    return initializeApp({ projectId, storageBucket });
  } catch (error: any) {
    if (error.code === 'app/duplicate-app') {
        return getApp();
    }
    console.error('FATAL: Firebase admin initialization failed:', error);
    throw error;
  }
}

// Lazy getters to ensure initialization only happens when a service is actually used
export const getAdminDb = () => {
  const app = initFirebaseAdmin();
  return getFirestore(app);
};

export const getAdminAuth = () => {
  const app = initFirebaseAdmin();
  return getAuth(app);
};

export const getAdminStorage = () => {
  const app = initFirebaseAdmin();
  return getStorage(app);
};

export const getAdminBucket = (bucketName?: string) => {
  const storage = getAdminStorage();
  const target = bucketName?.trim() || resolveStorageBucket();
  return storage.bucket(target);
};