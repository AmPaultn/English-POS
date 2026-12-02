import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

// Optional cloud CDN mirror for the compiled Android APK
const CLOUD_APK_URL = (process.env.MOBILE_APK_URL || process.env.NEXT_PUBLIC_MOBILE_APK_URL || '').trim();

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  if (searchParams.get('mirror') === 'true') {
    if (CLOUD_APK_URL) {
      return NextResponse.redirect(CLOUD_APK_URL, { status: 302 });
    }
    return NextResponse.json({ error: 'Mobile APK cloud mirror is not configured yet.' }, { status: 404 });
  }

  // If local static APK is present in public directory, direct user to it
  const localApkPath = path.join(process.cwd(), 'public', 'english-center-management.apk');
  if (fs.existsSync(localApkPath)) {
    return NextResponse.redirect(new URL('/english-center-management.apk', request.url), { status: 302 });
  }

  // Otherwise fallback to cloud storage CDN if configured
  if (CLOUD_APK_URL) {
    return NextResponse.redirect(CLOUD_APK_URL, { status: 302 });
  }

  return NextResponse.json({ error: 'Mobile APK is not configured yet.' }, { status: 404 });
}
