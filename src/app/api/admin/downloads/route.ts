import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { getAdminBucket, getAdminDb } from '@/firebase/admin';
import { verifyStrictAdminRequest } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

const FOLDER_PREFIX = 'downloads/';
const TOKEN_COLLECTION = 'admin_download_tokens';
const LINUX_ARCHIVE_NAME = 'english-center-pos-linux-x86_64.tar.gz';
const MANIFEST_NAME = 'linux-pos-manifest.json';
const MAX_UPLOAD_BYTES = 30 * 1024 * 1024; // 30 MB limit for direct multipart API upload

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, max-age=0',
};

function sanitizeFileName(raw: string): string | null {
  const cleaned = raw.trim().replace(/\s+/g, '-');
  if (
    !cleaned ||
    cleaned.length > 128 ||
    cleaned === '.' ||
    cleaned === '..' ||
    cleaned.includes('..') ||
    cleaned.includes('/') ||
    cleaned.includes('\\')
  ) {
    return null;
  }
  if (!/^[a-zA-Z0-9._-]+$/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

function getDownloadsBucket() {
  return getAdminBucket(process.env.ADMIN_DOWNLOADS_STORAGE_BUCKET || undefined);
}

function resolvePublicOrigin(req: Request): string {
  const fwdHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const fwdProto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'https';
  if (fwdHost) {
    return `${fwdProto}://${fwdHost}`;
  }
  return new URL(req.url).origin;
}

async function streamStorageFile(bucket: ReturnType<typeof getDownloadsBucket>, safeName: string) {
  const file = bucket.file(`${FOLDER_PREFIX}${safeName}`);
  const [exists] = await file.exists();
  if (!exists) {
    return NextResponse.json(
      { success: false, error: `File '${safeName}' not found in downloads/.` },
      { status: 404, headers: NO_STORE_HEADERS },
    );
  }

  const [metadata] = await file.getMetadata();
  const [buffer] = await file.download();
  const contentType =
    metadata.contentType ||
    (safeName.endsWith('.tar.gz') || safeName.endsWith('.tgz')
      ? 'application/gzip'
      : 'application/octet-stream');

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Disposition': `attachment; filename="${safeName}"`,
      'Content-Length': String(buffer.length),
      ...NO_STORE_HEADERS,
    },
  });
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const bucket = getDownloadsBucket();

  // Short-lived opaque token download path for terminal 1-liner when V4 GCS signing isn't available
  const rawToken = searchParams.get('token');
  if (rawToken) {
    if (!/^[a-f0-9]{64}$/.test(rawToken)) {
      return NextResponse.json(
        { success: false, error: 'Invalid download token format.' },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    try {
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const tokenRef = getAdminDb().collection(TOKEN_COLLECTION).doc(tokenHash);
      const tokenSnap = await tokenRef.get();
      if (!tokenSnap.exists) {
        return NextResponse.json(
          { success: false, error: 'Invalid or expired download link.' },
          { status: 404, headers: NO_STORE_HEADERS },
        );
      }

      const data = tokenSnap.data() || {};
      if (Date.now() > Number(data.expiresAtMs || 0)) {
        await tokenRef.delete().catch(() => {});
        return NextResponse.json(
          { success: false, error: 'Download link expired. Copy a fresh link from Settings.' },
          { status: 410, headers: NO_STORE_HEADERS },
        );
      }

      const safeName = sanitizeFileName(String(data.fileName || ''));
      if (!safeName) {
        return NextResponse.json(
          { success: false, error: 'Invalid download target.' },
          { status: 400, headers: NO_STORE_HEADERS },
        );
      }

      return await streamStorageFile(bucket, safeName);
    } catch (err: any) {
      return NextResponse.json(
        { success: false, error: err?.message || 'Failed fulfilling tokenized download.' },
        { status: 500, headers: NO_STORE_HEADERS },
      );
    }
  }

  const admin = await verifyStrictAdminRequest(req);
  if (!admin) {
    return NextResponse.json(
      { success: false, error: 'Admin access required.' },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  const requestedFile = searchParams.get('file');

  if (requestedFile) {
    const safeName = sanitizeFileName(requestedFile);
    if (!safeName) {
      return NextResponse.json(
        { success: false, error: 'Invalid file name.' },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const file = bucket.file(`${FOLDER_PREFIX}${safeName}`);
    try {
      const [exists] = await file.exists();
      if (!exists) {
        return NextResponse.json(
          { success: false, error: `File '${safeName}' not found in downloads/.` },
          { status: 404, headers: NO_STORE_HEADERS },
        );
      }

      if (searchParams.get('mode') === 'url') {
        const rawTtl = Number(searchParams.get('ttl') || '5');
        const ttlMinutes = Number.isFinite(rawTtl) ? Math.min(30, Math.max(1, Math.round(rawTtl))) : 5;
        const expiresAtMs = Date.now() + ttlMinutes * 60_000;
        const expiresAtIso = new Date(expiresAtMs).toISOString();
        try {
          const [url] = await file.getSignedUrl({
            version: 'v4',
            action: 'read',
            expires: expiresAtMs,
            responseDisposition: `attachment; filename="${safeName}"`,
          });
          return NextResponse.json(
            {
              success: true,
              fileName: safeName,
              url,
              expiresInMinutes: ttlMinutes,
              expiresAt: expiresAtIso,
            },
            { headers: NO_STORE_HEADERS },
          );
        } catch (signErr: any) {
          console.warn('V4 URL signing unavailable, creating short-lived Admin token link:', signErr?.message);
          try {
            const opaqueToken = crypto.randomBytes(32).toString('hex');
            const tokenHash = crypto.createHash('sha256').update(opaqueToken).digest('hex');
            await getAdminDb().collection(TOKEN_COLLECTION).doc(tokenHash).set({
              fileName: safeName,
              expiresAtMs,
              createdAt: new Date().toISOString(),
              createdBy: admin.email || admin.uid,
            });
            const tokenUrl = `${resolvePublicOrigin(req)}/api/admin/downloads?token=${opaqueToken}`;
            return NextResponse.json(
              {
                success: true,
                fileName: safeName,
                url: tokenUrl,
                expiresInMinutes: ttlMinutes,
                expiresAt: expiresAtIso,
              },
              { headers: NO_STORE_HEADERS },
            );
          } catch (tokenErr: any) {
            console.warn('Token fallback failed, falling back to stream:', tokenErr?.message);
            return NextResponse.json(
              {
                success: true,
                fileName: safeName,
                fallbackStream: true,
              },
              { headers: NO_STORE_HEADERS },
            );
          }
        }
      }

      return await streamStorageFile(bucket, safeName);
    } catch (err: any) {
      return NextResponse.json(
        { success: false, error: err?.message || 'Failed retrieving file from Firebase Storage.' },
        { status: 500, headers: NO_STORE_HEADERS },
      );
    }
  }

  try {
    const [rawFiles] = await bucket.getFiles({ prefix: FOLDER_PREFIX });

    let linuxManifest: Record<string, any> | null = null;
    const manifestObj = rawFiles.find((f) => f.name === `${FOLDER_PREFIX}${MANIFEST_NAME}`);
    if (manifestObj) {
      try {
        const [manifestBuf] = await manifestObj.download();
        linuxManifest = JSON.parse(manifestBuf.toString('utf8'));
      } catch {
        // Ignore corrupt/unreadable manifest
      }
    }

    const files = rawFiles
      .filter((f) => {
        if (f.name.endsWith('/')) return false;
        const baseName = f.name.slice(FOLDER_PREFIX.length);
        return Boolean(baseName) && baseName !== MANIFEST_NAME && !baseName.includes('/');
      })
      .map((f) => {
        const baseName = f.name.slice(FOLDER_PREFIX.length);
        const meta = f.metadata || {};
        return {
          name: baseName,
          path: f.name,
          sizeBytes: Number(meta.size || 0),
          contentType: meta.contentType || 'application/octet-stream',
          updatedAt: meta.updated || meta.timeCreated || null,
          metadata: (meta.metadata as Record<string, string>) || {},
        };
      })
      .sort((a, b) => {
        if (a.name === LINUX_ARCHIVE_NAME) return -1;
        if (b.name === LINUX_ARCHIVE_NAME) return 1;
        const ta = a.updatedAt ? Date.parse(a.updatedAt) : 0;
        const tb = b.updatedAt ? Date.parse(b.updatedAt) : 0;
        return tb - ta;
      });

    return NextResponse.json(
      {
        success: true,
        bucket: bucket.name,
        folder: FOLDER_PREFIX,
        files,
        linuxManifest,
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch (err: any) {
    return NextResponse.json(
      {
        success: false,
        error: err?.message || 'Failed listing Firebase Storage downloads folder.',
        files: [],
      },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}

export async function POST(req: Request) {
  const admin = await verifyStrictAdminRequest(req);
  if (!admin) {
    return NextResponse.json(
      { success: false, error: 'Admin access required.' },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const formData = await req.formData();
    const uploaded = formData.get('file');
    if (!(uploaded instanceof File)) {
      return NextResponse.json(
        { success: false, error: 'Missing file upload field.' },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    if (uploaded.size <= 0) {
      return NextResponse.json(
        { success: false, error: 'Uploaded file is empty.' },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    if (uploaded.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        {
          success: false,
          error: `File exceeds the 30 MB API upload limit (${(uploaded.size / (1024 * 1024)).toFixed(1)} MB).`,
        },
        { status: 413, headers: NO_STORE_HEADERS },
      );
    }

    const saveAsLinuxPos = formData.get('saveAsLinuxPos') === 'true';
    const customName = formData.get('customName');
    const desiredName = saveAsLinuxPos
      ? LINUX_ARCHIVE_NAME
      : typeof customName === 'string' && customName.trim()
        ? customName
        : uploaded.name;

    const safeName = sanitizeFileName(desiredName);
    if (!safeName || safeName === MANIFEST_NAME) {
      return NextResponse.json(
        {
          success: false,
          error: 'Invalid filename. Use letters, numbers, dots, underscores, or hyphens.',
        },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const arrayBuf = await uploaded.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);

    if (safeName === LINUX_ARCHIVE_NAME) {
      if (
        buffer.length >= 4 &&
        buffer[0] === 0x7f &&
        buffer[1] === 0x45 &&
        buffer[2] === 0x4c &&
        buffer[3] === 0x46
      ) {
        return NextResponse.json(
          {
            success: false,
            error:
              'Rejected: this file is an uncompressed Linux ELF executable, not a .tar.gz archive.',
          },
          { status: 400, headers: NO_STORE_HEADERS },
        );
      }
      if (buffer.length >= 2 && buffer[0] === 0x50 && buffer[1] === 0x4b) {
        return NextResponse.json(
          {
            success: false,
            error:
              'Rejected: this is a .zip archive. Unzip it first and upload the inner english-center-pos-linux-x86_64.tar.gz file.',
          },
          { status: 400, headers: NO_STORE_HEADERS },
        );
      }
      if (buffer.length < 2 || buffer[0] !== 0x1f || buffer[1] !== 0x8b) {
        return NextResponse.json(
          {
            success: false,
            error:
              'Rejected: english-center-pos-linux-x86_64.tar.gz must be a valid gzip-compressed .tar.gz archive.',
          },
          { status: 400, headers: NO_STORE_HEADERS },
        );
      }
    }

    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    const nowIso = new Date().toISOString();
    const contentType =
      safeName.endsWith('.tar.gz') || safeName.endsWith('.tgz')
        ? 'application/gzip'
        : uploaded.type || 'application/octet-stream';

    const bucket = getDownloadsBucket();
    const targetFile = bucket.file(`${FOLDER_PREFIX}${safeName}`);
    await targetFile.save(buffer, {
      resumable: false,
      contentType,
      metadata: {
        contentDisposition: `attachment; filename="${safeName}"`,
        cacheControl: 'private, max-age=0, no-store',
        metadata: {
          uploadedBy: admin.email || admin.uid,
          uploadedAt: nowIso,
          sha256,
        },
      },
    });

    if (safeName === LINUX_ARCHIVE_NAME) {
      const manifest = {
        version: 'manual',
        commitSha: 'uploaded',
        builtAt: nowIso,
        fileName: LINUX_ARCHIVE_NAME,
        sizeBytes: buffer.length,
        sha256,
        uploadedBy: admin.email || admin.uid,
      };
      await bucket.file(`${FOLDER_PREFIX}${MANIFEST_NAME}`).save(
        Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8'),
        {
          resumable: false,
          contentType: 'application/json',
          metadata: {
            cacheControl: 'private, max-age=0, no-store',
            metadata: {
              uploadedBy: admin.email || admin.uid,
              uploadedAt: nowIso,
            },
          },
        },
      );
    }

    return NextResponse.json(
      {
        success: true,
        file: {
          name: safeName,
          path: `${FOLDER_PREFIX}${safeName}`,
          sizeBytes: buffer.length,
          sha256,
          uploadedBy: admin.email || admin.uid,
          updatedAt: nowIso,
        },
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed uploading file to Firebase Storage.' },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}

export async function DELETE(req: Request) {
  const admin = await verifyStrictAdminRequest(req);
  if (!admin) {
    return NextResponse.json(
      { success: false, error: 'Admin access required.' },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  const { searchParams } = new URL(req.url);
  const target = searchParams.get('file');
  const safeName = target ? sanitizeFileName(target) : null;
  if (!safeName || safeName === MANIFEST_NAME) {
    return NextResponse.json(
      { success: false, error: 'Valid file name is required.' },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const bucket = getDownloadsBucket();
    await bucket.file(`${FOLDER_PREFIX}${safeName}`).delete({ ignoreNotFound: true });

    if (safeName === LINUX_ARCHIVE_NAME) {
      await bucket.file(`${FOLDER_PREFIX}${MANIFEST_NAME}`).delete({ ignoreNotFound: true });
    }

    return NextResponse.json(
      { success: true, deleted: safeName },
      { headers: NO_STORE_HEADERS },
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed deleting file from Firebase Storage.' },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
