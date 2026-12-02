import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

function cleanBucketName(raw) {
  return String(raw || '')
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .replace(/^gs:\/\//, '')
    .replace(/\/+$/, '');
}

function normalizePrivateKey(rawKey) {
  if (!rawKey) return '';
  let key = String(rawKey).trim();
  if (
    (key.startsWith("'") && key.endsWith("'")) ||
    (key.startsWith('"') && key.endsWith('"'))
  ) {
    key = key.slice(1, -1);
  }
  try {
    const parsed = JSON.parse(key);
    if (parsed && typeof parsed.private_key === 'string') {
      key = parsed.private_key;
    }
  } catch {
    // Raw PEM string
  }
  return key.replace(/\\n/g, '\n').trim();
}

function collectCredentials() {
  const candidates = [];

  const adminEmail = (process.env.FB_ADMIN_CLIENT_EMAIL || '').trim();
  const adminKey = normalizePrivateKey(process.env.FB_ADMIN_PRIVATE_KEY);
  if (adminEmail && adminKey) {
    candidates.push({
      label: 'FB_ADMIN_*',
      clientEmail: adminEmail,
      privateKey: adminKey,
    });
  }

  const saRaw = (process.env.FIREBASE_SERVICE_ACCOUNT || '').trim();
  if (saRaw) {
    try {
      const sa = JSON.parse(saRaw);
      if (sa.client_email && sa.private_key) {
        const key = normalizePrivateKey(sa.private_key);
        const alreadyIncluded = candidates.some((c) => c.clientEmail === sa.client_email);
        if (!alreadyIncluded && key) {
          candidates.push({
            label: 'FIREBASE_SERVICE_ACCOUNT',
            clientEmail: sa.client_email,
            privateKey: key,
          });
        }
      }
    } catch (err) {
      console.warn(`Ignoring malformed FIREBASE_SERVICE_ACCOUNT JSON: ${err.message}`);
    }
  }

  return candidates;
}

function base64Url(input) {
  return Buffer.from(input).toString('base64url');
}

async function fetchAccessToken(cred) {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claimSet = base64Url(
    JSON.stringify({
      iss: cred.clientEmail,
      scope: 'https://www.googleapis.com/auth/devstorage.read_write',
      aud: 'https://oauth2.googleapis.com/token',
      exp: nowSec + 3600,
      iat: nowSec,
    }),
  );

  const unsigned = `${header}.${claimSet}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  signer.end();
  const signature = signer.sign(cred.privateKey).toString('base64url');
  const assertion = `${unsigned}.${signature}`;

  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion,
  });

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) {
    const err = new Error(
      `OAuth2 token request failed (${res.status}): ${json.error_description || json.error || JSON.stringify(json)}`,
    );
    err.statusCode = res.status;
    throw err;
  }

  return json.access_token;
}

async function uploadMultipartObject({
  bucket,
  accessToken,
  objectName,
  contentType,
  contentDisposition,
  cacheControl,
  customMetadata,
  buffer,
}) {
  const boundary = `english_center_pos_${crypto.randomBytes(12).toString('hex')}`;
  const metadataPayload = {
    name: objectName,
    contentType,
    cacheControl,
    ...(contentDisposition ? { contentDisposition } : {}),
    metadata: {
      ...customMetadata,
    },
  };

  const part1 = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify(metadataPayload)}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: ${contentType}\r\n\r\n`,
    'utf8',
  );
  const part2 = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
  const body = Buffer.concat([part1, buffer, part2]);

  const url = `https://storage.googleapis.com/upload/storage/v1/b/${encodeURIComponent(bucket)}/o?uploadType=multipart`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  const text = await res.text();
  if (!res.ok) {
    const err = new Error(`GCS upload failed for ${objectName} (${res.status}): ${text}`);
    err.statusCode = res.status;
    throw err;
  }

  return JSON.parse(text);
}

function readCargoVersion(cargoPath) {
  if (!fs.existsSync(cargoPath)) return '0.1.0';
  const raw = fs.readFileSync(cargoPath, 'utf8');
  const match = raw.match(/^\s*version\s*=\s*"([^"]+)"/m);
  return match ? match[1] : '0.1.0';
}

async function main() {
  const archivePath = path.resolve(
    process.env.ARCHIVE_PATH || 'desktop-pos/english-center-pos-linux-x86_64.tar.gz',
  );
  if (!fs.existsSync(archivePath)) {
    throw new Error(`Archive not found at ${archivePath}`);
  }

  const cargoPath = path.resolve('desktop-pos/Cargo.toml');
  const version = readCargoVersion(cargoPath);
  const archiveBuffer = fs.readFileSync(archivePath);
  const sizeBytes = archiveBuffer.length;
  const sha256 = crypto.createHash('sha256').update(archiveBuffer).digest('hex');
  const fullSha = (process.env.GITHUB_SHA || '').trim();
  const commitSha = fullSha ? fullSha.slice(0, 7) : 'local';
  const builtAt = new Date().toISOString();
  const runUrl = (process.env.GITHUB_RUN_URL || '').trim();

  const bucket = cleanBucketName(
    process.env.FIREBASE_STORAGE_BUCKET || process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  );
  if (!bucket) {
    throw new Error(
      'Missing Firebase Storage bucket (FIREBASE_STORAGE_BUCKET or NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET).',
    );
  }
  const candidates = collectCredentials();
  if (candidates.length === 0) {
    throw new Error(
      'Missing Firebase service account credentials (FB_ADMIN_CLIENT_EMAIL + FB_ADMIN_PRIVATE_KEY or FIREBASE_SERVICE_ACCOUNT).',
    );
  }

  const manifest = {
    version,
    commitSha,
    fullSha,
    builtAt,
    fileName: 'english-center-pos-linux-x86_64.tar.gz',
    sizeBytes,
    sha256,
    runUrl,
  };
  const manifestBuffer = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  let lastError = null;
  for (const cred of candidates) {
    try {
      console.log(`Uploading Linux POS release v${version} (${commitSha}) to bucket '${bucket}' using ${cred.label}...`);
      const token = await fetchAccessToken(cred);

      await uploadMultipartObject({
        bucket,
        accessToken: token,
        objectName: 'downloads/english-center-pos-linux-x86_64.tar.gz',
        contentType: 'application/gzip',
        contentDisposition: 'attachment; filename="english-center-pos-linux-x86_64.tar.gz"',
        cacheControl: 'private, max-age=0, no-store',
        customMetadata: { version, commitSha, builtAt, sha256 },
        buffer: archiveBuffer,
      });

      await uploadMultipartObject({
        bucket,
        accessToken: token,
        objectName: 'downloads/linux-pos-manifest.json',
        contentType: 'application/json',
        cacheControl: 'private, max-age=0, no-store',
        customMetadata: { version, commitSha, builtAt },
        buffer: manifestBuffer,
      });

      console.log(
        `Successfully published downloads/english-center-pos-linux-x86_64.tar.gz (${(sizeBytes / (1024 * 1024)).toFixed(2)} MB, sha256=${sha256.slice(0, 12)}...).`,
      );
      return;
    } catch (err) {
      lastError = err;
      const errSummary = err && err.message ? err.message : String(err);
      if (cred !== candidates[candidates.length - 1]) {
        console.warn(`${cred.label} failed (${errSummary}); retrying with fallback credential...`);
        continue;
      }
      throw err;
    }
  }

  if (lastError) throw lastError;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
