import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

const SAFE_OC300_URL_RE = /^https?:\/\/[A-Za-z0-9.\-:]{1,120}$/;
const DEFAULT_SCRIPT_LINE = 'DEFAULT_OC300_URL="${OC300_URL:-https://192.168.0.1:443}"';

export async function GET(request: Request) {
  const scriptPath = path.join(process.cwd(), 'public', 'setup-omada-cloudflare-tunnel.sh');

  if (!fs.existsSync(scriptPath)) {
    return NextResponse.json(
      { error: 'Cloudflare tunnel setup script not found.' },
      { status: 404 }
    );
  }

  let script = fs.readFileSync(scriptPath, 'utf8');

  const rawOc300 = new URL(request.url).searchParams.get('oc300');
  if (rawOc300) {
    const safeOc300 = rawOc300.trim().replace(/\/+$/, '');
    if (SAFE_OC300_URL_RE.test(safeOc300)) {
      script = script.replace(
        DEFAULT_SCRIPT_LINE,
        `DEFAULT_OC300_URL="\${OC300_URL:-${safeOc300}}"`
      );
    }
  }

  return new NextResponse(script, {
    status: 200,
    headers: {
      'Content-Type': 'text/x-shellscript; charset=utf-8',
      'Content-Disposition': 'attachment; filename="setup-omada-cloudflare-tunnel.sh"',
      'Cache-Control': 'no-store',
    },
  });
}
