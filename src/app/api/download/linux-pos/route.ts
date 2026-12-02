import { NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import { getAdminBucket } from '@/firebase/admin';
import { verifyStrictAdminRequest } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

const FOLDER_PREFIX = 'downloads/';
const ARCHIVE_FILENAME = 'english-center-pos-linux-x86_64.tar.gz';
const MANIFEST_FILENAME = 'linux-pos-manifest.json';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, max-age=0',
};

function getDownloadsBucket() {
  const bucketOverride =
    process.env.ADMIN_DOWNLOADS_STORAGE_BUCKET || process.env.LINUX_POS_STORAGE_BUCKET || undefined;
  return getAdminBucket(bucketOverride);
}

export async function GET(request: Request) {
  const admin = await verifyStrictAdminRequest(request);
  if (!admin) {
    return NextResponse.json(
      { error: 'Admin authentication required.' },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  const { searchParams } = new URL(request.url);
  const localArchivePath = path.join(process.cwd(), 'public', ARCHIVE_FILENAME);
  const hasLocalArchive = fs.existsSync(localArchivePath);
  const bucket = getDownloadsBucket();
  const archiveFile = bucket.file(`${FOLDER_PREFIX}${ARCHIVE_FILENAME}`);
  const manifestFile = bucket.file(`${FOLDER_PREFIX}${MANIFEST_FILENAME}`);

  if (searchParams.get('meta') === '1') {
    if (hasLocalArchive) {
      const stat = fs.statSync(localArchivePath);
      return NextResponse.json(
        {
          available: true,
          source: 'local',
          fileName: ARCHIVE_FILENAME,
          sizeBytes: stat.size,
          builtAt: stat.mtime.toISOString(),
        },
        { headers: NO_STORE_HEADERS },
      );
    }

    try {
      const [manifestExists] = await manifestFile.exists();
      if (manifestExists) {
        const [buf] = await manifestFile.download();
        const manifest = JSON.parse(buf.toString('utf8'));
        return NextResponse.json(
          {
            available: true,
            source: 'cloud',
            bucket: bucket.name,
            ...manifest,
          },
          { headers: NO_STORE_HEADERS },
        );
      }

      const [archiveExists] = await archiveFile.exists();
      if (archiveExists) {
        const [meta] = await archiveFile.getMetadata();
        return NextResponse.json(
          {
            available: true,
            source: 'cloud',
            bucket: bucket.name,
            fileName: ARCHIVE_FILENAME,
            sizeBytes: Number(meta.size || 0) || undefined,
            builtAt: meta.updated || meta.timeCreated || undefined,
          },
          { headers: NO_STORE_HEADERS },
        );
      }
    } catch {
      // Fall through to unavailable response
    }

    return NextResponse.json(
      {
        available: false,
        bucket: bucket.name,
        reason:
          'No Linux build found in Firebase Storage downloads/. Upload the archive below or run the CI workflow.',
      },
      { headers: NO_STORE_HEADERS },
    );
  }

  if (hasLocalArchive) {
    const fileBuf = fs.readFileSync(localArchivePath);
    return new NextResponse(new Uint8Array(fileBuf), {
      status: 200,
      headers: {
        'Content-Type': 'application/gzip',
        'Content-Disposition': `attachment; filename="${ARCHIVE_FILENAME}"`,
        'Content-Length': String(fileBuf.length),
        ...NO_STORE_HEADERS,
      },
    });
  }

  try {
    const [exists] = await archiveFile.exists();
    if (!exists) {
      return NextResponse.json(
        {
          error:
            'Linux POS archive not found in admin Firebase Storage downloads/ folder.',
        },
        { status: 404, headers: NO_STORE_HEADERS },
      );
    }

    if (searchParams.get('mode') === 'url') {
      const [url] = await archiveFile.getSignedUrl({
        version: 'v4',
        action: 'read',
        expires: Date.now() + 5 * 60_000,
        responseDisposition: `attachment; filename="${ARCHIVE_FILENAME}"`,
      });
      return NextResponse.redirect(url, { status: 302, headers: NO_STORE_HEADERS });
    }

    const [buffer] = await archiveFile.download();
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/gzip',
        'Content-Disposition': `attachment; filename="${ARCHIVE_FILENAME}"`,
        'Content-Length': String(buffer.length),
        ...NO_STORE_HEADERS,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed reading Linux POS archive from Firebase Storage.' },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
