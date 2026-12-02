import fs from 'fs';
import path from 'path';
import admin from 'firebase-admin';

// 1. Initialize Firebase Admin
let credentialConfig = null;

if (fs.existsSync('.env')) {
  const envContent = fs.readFileSync('.env', 'utf8');
  let clientEmail = '';
  let privateKey = '';
  let projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID || '';

  envContent.split('\n').forEach(line => {
    const m = line.match(/^\s*([^#=]+)\s*=\s*(.*)$/);
    if (m) {
      const k = m[1].trim();
      let v = m[2].trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      if (k === 'FB_ADMIN_CLIENT_EMAIL') clientEmail = v;
      if (k === 'FB_ADMIN_PRIVATE_KEY') privateKey = v;
      if (k === 'NEXT_PUBLIC_FIREBASE_PROJECT_ID') projectId = v;
    }
  });

  if (projectId && clientEmail && privateKey) {
    credentialConfig = admin.credential.cert({
      projectId,
      clientEmail,
      privateKey: privateKey.replace(/\\n/g, '\n'),
    });
  } else if (clientEmail && privateKey && !projectId) {
    console.error('ERROR: Missing NEXT_PUBLIC_FIREBASE_PROJECT_ID (or FIREBASE_PROJECT_ID) in .env');
    process.exit(1);
  }
}

if (!credentialConfig && fs.existsSync('service_account_key.json')) {
  try {
    const key = JSON.parse(fs.readFileSync('service_account_key.json', 'utf8'));
    credentialConfig = admin.credential.cert(key);
  } catch (err) {
    console.warn('Could not parse service_account_key.json:', err.message);
  }
}

if (!credentialConfig) {
  console.error('ERROR: No valid Firebase Admin credentials found in service_account_key.json or .env');
  process.exit(1);
}

admin.initializeApp({
  credential: credentialConfig
});

const db = admin.firestore();

// 2. Known collections to back up
const COLLECTIONS = [
  'members',
  'transactions',
  'expenses',
  'invoices',
  'invoiceCounters',
  'saleableItems',
  'settings',
  'settings_secure',
  'staff',
  'time_logs',
  'schedules',
  'reservations',
  'resources',
  'assets',
  'accessCards',
  'taxObligations',
  'cashboxSessions',
  'gallery'
];

async function runBackup() {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.join(process.cwd(), 'backups', `backup_${timestamp}`);

  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }

  console.log(`\n📦 Starting Firestore Backup...`);
  console.log(`📁 Destination: ${backupDir}\n`);

  const summary = {};

  for (const collectionName of COLLECTIONS) {
    process.stdout.write(`Fetching '${collectionName}'... `);
    try {
      const snapshot = await db.collection(collectionName).get();
      const docs = [];

      snapshot.forEach(doc => {
        docs.push({
          _id: doc.id,
          ...doc.data()
        });
      });

      const filePath = path.join(backupDir, `${collectionName}.json`);
      fs.writeFileSync(filePath, JSON.stringify(docs, null, 2), 'utf8');

      summary[collectionName] = docs.length;
      console.log(`✓ (${docs.length} records)`);
    } catch (err) {
      console.log(`✗ Error: ${err.message}`);
      summary[collectionName] = `Error: ${err.message}`;
    }
  }

  // Write summary metadata
  const metaPath = path.join(backupDir, 'backup_summary.json');
  fs.writeFileSync(metaPath, JSON.stringify({
    timestamp: new Date().toISOString(),
    totalCollections: COLLECTIONS.length,
    counts: summary
  }, null, 2), 'utf8');

  console.log(`\n✅ Backup successfully completed!`);
  console.log(`Saved ${COLLECTIONS.length} collections to: ${backupDir}\n`);
}

runBackup().catch(err => {
  console.error('Fatal backup failure:', err);
  process.exit(1);
});
