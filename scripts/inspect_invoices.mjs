import fs from 'fs';
import path from 'path';
import admin from 'firebase-admin';

// Parse .env directly
let clientEmail = process.env.FB_ADMIN_CLIENT_EMAIL || '';
let privateKey = process.env.FB_ADMIN_PRIVATE_KEY || '';
let projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID || '';

if (fs.existsSync('.env')) {
  const envContent = fs.readFileSync('.env', 'utf8');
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
}

if (projectId && clientEmail && privateKey) {
  const formattedKey = privateKey.replace(/\\n/g, '\n').trim();
  admin.initializeApp({
    credential: admin.credential.cert({
      projectId,
      clientEmail,
      privateKey: formattedKey
    }),
    projectId
  });
} else {
  console.error("Missing required Firebase Admin credentials or NEXT_PUBLIC_FIREBASE_PROJECT_ID in .env");
  process.exit(1);
}

const db = admin.firestore();

async function inspectInvoices() {
  console.log("Fetching all invoices from Firestore...");
  const snapshot = await db.collection('invoices').get();
  console.log(`Total invoices found in collection 'invoices': ${snapshot.size}`);

  const invInvoices = [];
  const allInvoicesSummary = [];

  snapshot.forEach(doc => {
    const data = doc.data();
    const id = doc.id;
    
    // Check if ID or any property contains 'INV' (case-insensitive)
    const hasInv = id.toUpperCase().includes('INV') || 
                   (data.invoiceNumber && String(data.invoiceNumber).toUpperCase().includes('INV')) ||
                   (data.number && String(data.number).toUpperCase().includes('INV'));

    const summary = {
      id,
      docId: doc.id,
      invoiceNumber: data.invoiceNumber,
      number: data.number,
      createdAt: data.createdAt,
      dueDate: data.dueDate,
      date: data.date,
      customerId: data.customerId,
      total: data.total,
      hasInv
    };

    allInvoicesSummary.push(summary);
    if (hasInv) {
      invInvoices.push(summary);
    }
  });

  console.log(`\n========================================`);
  console.log(`Invoices containing 'INV': ${invInvoices.length}`);
  console.log(`========================================`);
  invInvoices.forEach(inv => {
    let year = 'UNKNOWN';
    let rawDate = inv.createdAt || inv.date || inv.dueDate;
    if (rawDate) {
      const d = rawDate.toDate ? rawDate.toDate() : new Date(rawDate);
      if (!isNaN(d.getTime())) year = d.getFullYear();
    }
    console.log(`- ID: "${inv.id}" | Detected Year: ${year} | Raw Date: ${JSON.stringify(rawDate)} | Total: ${inv.total}`);
  });

  console.log("\nSample of other invoice IDs (without INV):");
  allInvoicesSummary.filter(i => !i.hasInv).slice(0, 10).forEach(inv => {
    console.log(`- ID: "${inv.id}" | CreatedAt: ${JSON.stringify(inv.createdAt)} | Total: ${inv.total}`);
  });
}

inspectInvoices().catch(console.error);
