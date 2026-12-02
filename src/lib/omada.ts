import https from 'https';
import http from 'http';
import { getAdminDb } from '@/firebase/admin';
import type { OmadaConfig, OmadaSecureConfig, OmadaAuthMode, OmadaTimeUnit } from './types';
import { formatMacHyphen, normalizeMacAddress } from './wifi-codes';

export interface ResolvedOmadaConfig extends OmadaConfig, OmadaSecureConfig {}

interface OmadaHttpResponse<T = any> {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  cookies: Record<string, string>;
  data: T;
  rawText: string;
}

export const DEFAULT_OMADA_CONFIG: ResolvedOmadaConfig = {
  isEnabled: false,
  authMode: 'openapi',
  controllerUrl: process.env.OMADA_CONTROLLER_URL || '',
  omadacId: process.env.OMADA_OMADAC_ID || '',
  siteId: process.env.OMADA_SITE_ID || 'Default',
  ssidName: process.env.OMADA_SSID_NAME || 'Guest Wi-Fi',
  defaultDeviceLimit: 2,
  speedLimitKbps: 0,
  proSpeedLimitKbps: 0,
  requireCheckedIn: false,
  revokeOnCheckout: true,
  allowSelfSignedSsl: false,
  v2TimeUnit: 'seconds',
  fallbackRedirectUrl: 'https://www.google.com',
  welcomeTitle: 'Welcome to Workspace Wi-Fi',
  supportPhone: '',
  clientId: process.env.OMADA_CLIENT_ID || '',
  clientSecret: process.env.OMADA_CLIENT_SECRET || '',
  operatorUsername: process.env.OMADA_OPERATOR_USERNAME || '',
  operatorPassword: process.env.OMADA_OPERATOR_PASSWORD || '',
};

/**
 * Loads Omada configuration from Firestore (`settings/omada` + `settings_secure/omada`),
 * falling back to environment variables and optional runtime overrides (for Test Connection).
 */
export async function loadOmadaConfig(
  overrides?: Partial<ResolvedOmadaConfig>
): Promise<ResolvedOmadaConfig> {
  let merged: ResolvedOmadaConfig = { ...DEFAULT_OMADA_CONFIG };

  try {
    const adminDb = getAdminDb();
    if (adminDb) {
      const [pubSnap, secSnap] = await Promise.all([
        adminDb.collection('settings').doc('omada').get(),
        adminDb.collection('settings_secure').doc('omada').get(),
      ]);

      if (pubSnap.exists) {
        const d = pubSnap.data() as Partial<OmadaConfig>;
        merged = {
          ...merged,
          ...d,
          controllerUrl: d.controllerUrl || merged.controllerUrl,
          omadacId: d.omadacId || merged.omadacId,
          siteId: d.siteId || merged.siteId,
          ssidName: d.ssidName || merged.ssidName,
        };
      }

      if (secSnap.exists) {
        const s = secSnap.data() as Partial<OmadaSecureConfig>;
        merged = {
          ...merged,
          clientId: s.clientId || merged.clientId,
          clientSecret: s.clientSecret || merged.clientSecret,
          operatorUsername: s.operatorUsername || merged.operatorUsername,
          operatorPassword: s.operatorPassword || merged.operatorPassword,
        };
      }
    }
  } catch (err) {
    console.warn('Could not load Omada settings from Firestore, using env/defaults:', err);
  }

  if (overrides) {
    Object.entries(overrides).forEach(([k, v]) => {
      if (v !== undefined && v !== '') {
        (merged as any)[k] = v;
      } else if (typeof v === 'boolean' || typeof v === 'number') {
        (merged as any)[k] = v;
      }
    });
  }

  // Clean trailing slashes on controllerUrl
  if (merged.controllerUrl) {
    merged.controllerUrl = merged.controllerUrl.trim().replace(/\/+$/, '');
  }

  return merged;
}

/**
 * Low-level HTTP/HTTPS JSON helper supporting scoped self-signed certificates
 * without mutating global Node TLS behavior.
 */
async function omadaRequest<T = any>(
  urlStr: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    headers?: Record<string, string>;
    body?: any;
    allowSelfSignedSsl?: boolean;
    timeoutMs?: number;
  } = {}
): Promise<OmadaHttpResponse<T>> {
  const url = new URL(urlStr);
  const isHttps = url.protocol === 'https:';
  const transport = isHttps ? https : http;
  const payload = options.body !== undefined ? JSON.stringify(options.body) : undefined;

  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(options.headers || {}),
  };

  if (payload !== undefined && !headers['Content-Type'] && !headers['content-type']) {
    headers['Content-Type'] = 'application/json';
    headers['Content-Length'] = Buffer.byteLength(payload).toString();
  }

  return new Promise((resolve, reject) => {
    const req = transport.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || (isHttps ? 443 : 80),
        path: `${url.pathname}${url.search}`,
        method: options.method || 'GET',
        headers,
        timeout: options.timeoutMs ?? 12000,
        ...(isHttps ? { rejectUnauthorized: !options.allowSelfSignedSsl } : {}),
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const rawText = Buffer.concat(chunks).toString('utf8');
          const cookies: Record<string, string> = {};
          const setCookie = res.headers['set-cookie'];
          if (Array.isArray(setCookie)) {
            setCookie.forEach((cookieStr) => {
              const firstPart = cookieStr.split(';')[0];
              const eqIdx = firstPart.indexOf('=');
              if (eqIdx > 0) {
                const name = firstPart.slice(0, eqIdx).trim();
                const val = firstPart.slice(eqIdx + 1).trim();
                cookies[name] = val;
              }
            });
          }

          let parsed: any = null;
          try {
            parsed = rawText ? JSON.parse(rawText) : {};
          } catch {
            parsed = { rawText };
          }

          resolve({
            status: res.statusCode || 500,
            headers: res.headers as any,
            cookies,
            data: parsed,
            rawText,
          });
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('Connection to Omada OC300 timed out'));
    });
    req.on('error', (err) => reject(err));
    if (payload !== undefined) {
      req.write(payload);
    }
    req.end();
  });
}

// =========================================================================
// MODE 1: OMADA OPEN API (OAuth2 Client Credentials - Cloud or Local HTTPS)
// =========================================================================

async function getOmadaAccessToken(cfg: ResolvedOmadaConfig): Promise<string> {
  if (!cfg.controllerUrl || !cfg.omadacId || !cfg.clientId || !cfg.clientSecret) {
    throw new Error('Missing Omada OpenAPI credentials (Controller URL, Controller ID, Client ID, or Client Secret).');
  }

  const tokenUrl = `${cfg.controllerUrl}/openapi/authorize/token?grant_type=client_credentials`;
  const res = await omadaRequest<{ errorCode: number; msg: string; result?: { accessToken: string } }>(tokenUrl, {
    method: 'POST',
    allowSelfSignedSsl: cfg.allowSelfSignedSsl,
    body: {
      omadacId: cfg.omadacId.trim(),
      client_id: cfg.clientId.trim(),
      client_secret: cfg.clientSecret.trim(),
    },
  });

  if (res.data?.errorCode !== 0 || !res.data?.result?.accessToken) {
    throw new Error(`Omada OpenAPI auth failed: ${res.data?.msg || `HTTP ${res.status}`}`);
  }

  return res.data.result.accessToken;
}

export async function listOmadaSites(cfg: ResolvedOmadaConfig): Promise<{ id: string; name: string; type?: number }[]> {
  if (cfg.authMode === 'hotspot_operator') {
    const { cookieHeader, csrfToken } = await loginHotspotOperator(cfg);
    const url = `${cfg.controllerUrl}/${cfg.omadacId}/api/v2/sites?currentPage=1&currentPageSize=50`;
    const res = await omadaRequest<any>(url, {
      method: 'GET',
      allowSelfSignedSsl: cfg.allowSelfSignedSsl,
      headers: {
        Cookie: cookieHeader,
        ...(csrfToken ? { 'Csrf-Token': csrfToken } : {}),
      },
    });
    const list = res.data?.result?.data || [];
    return list.map((s: any) => ({ id: s.id || s.name, name: s.name || s.id }));
  }

  const accessToken = await getOmadaAccessToken(cfg);
  const url = `${cfg.controllerUrl}/openapi/v1/${cfg.omadacId.trim()}/sites?page=1&pageSize=100`;
  const res = await omadaRequest<any>(url, {
    method: 'GET',
    allowSelfSignedSsl: cfg.allowSelfSignedSsl,
    headers: {
      Authorization: `AccessToken=${accessToken}`,
    },
  });

  if (res.data?.errorCode !== 0) {
    throw new Error(`Failed to fetch sites: ${res.data?.msg || `HTTP ${res.status}`}`);
  }

  const rows = res.data?.result?.data || [];
  return rows.map((s: any) => ({
    id: s.siteId || s.id || s.name,
    name: s.name || s.siteId,
    type: s.type,
  }));
}

async function authorizeViaOpenApi(
  cfg: ResolvedOmadaConfig,
  params: AuthorizeClientParams
): Promise<{ method: string }> {
  const accessToken = await getOmadaAccessToken(cfg);
  const omadacId = (params.omadacId || cfg.omadacId).trim();
  const siteId = cfg.siteId.trim() || 'Default';
  const macHyphen = formatMacHyphen(params.clientMac);
  const macColon = normalizeMacAddress(params.clientMac);

  const expireSeconds = Math.max(60, Math.round(params.expireHours * 3600));

  // Primary OpenAPI v1 Hotspot Client Authorization endpoint
  const clientAuthUrl = `${cfg.controllerUrl}/openapi/v1/${omadacId}/sites/${encodeURIComponent(
    siteId
  )}/hotspot/clients/${encodeURIComponent(macHyphen)}/auth`;

  const clientAuthBody: Record<string, any> = {
    time: expireSeconds,
  };
  if (params.speedLimitKbps && params.speedLimitKbps > 0) {
    clientAuthBody.rateLimit = {
      downRate: params.speedLimitKbps,
      upRate: params.speedLimitKbps,
    };
  }

  const primaryRes = await omadaRequest<any>(clientAuthUrl, {
    method: 'POST',
    allowSelfSignedSsl: cfg.allowSelfSignedSsl,
    headers: {
      Authorization: `AccessToken=${accessToken}`,
    },
    body: clientAuthBody,
  });

  if (primaryRes.data?.errorCode === 0) {
    return { method: 'openapi_hotspot_client_auth' };
  }

  // Fallback for OpenAPI Portal Auth variants on earlier OC300 OpenAPI builds
  const fallbackUrls = [
    `${cfg.controllerUrl}/openapi/v1/${omadacId}/sites/${encodeURIComponent(siteId)}/hotspot/extPortal/auth`,
    `${cfg.controllerUrl}/openapi/v1/${omadacId}/sites/${encodeURIComponent(siteId)}/portal/auth`,
  ];

  const fallbackBody: Record<string, any> = {
    clientMac: macColon,
    apMac: params.apMac ? normalizeMacAddress(params.apMac) : undefined,
    gatewayMac: params.gatewayMac ? normalizeMacAddress(params.gatewayMac) : undefined,
    ssid: params.ssidName || cfg.ssidName,
    ssidName: params.ssidName || cfg.ssidName,
    radioId: params.radioId !== undefined ? Number(params.radioId) : 1,
    authType: 8,
    time: expireSeconds,
  };
  if (params.speedLimitKbps && params.speedLimitKbps > 0) {
    fallbackBody.upRate = params.speedLimitKbps;
    fallbackBody.downRate = params.speedLimitKbps;
  }

  for (const url of fallbackUrls) {
    const res = await omadaRequest<any>(url, {
      method: 'POST',
      allowSelfSignedSsl: cfg.allowSelfSignedSsl,
      headers: {
        Authorization: `AccessToken=${accessToken}`,
      },
      body: fallbackBody,
    });
    if (res.data?.errorCode === 0) {
      return { method: url.includes('extPortal') ? 'openapi_extportal' : 'openapi_portal_auth' };
    }
  }

  throw new Error(
    `Omada OpenAPI authorization failed: ${primaryRes.data?.msg || `errorCode=${primaryRes.data?.errorCode ?? primaryRes.status}`}`
  );
}

// =========================================================================
// MODE 2: HOTSPOT OPERATOR v2 (Direct / Tunneled OC300 External Portal API)
// =========================================================================

async function loginHotspotOperator(
  cfg: ResolvedOmadaConfig
): Promise<{ cookieHeader: string; csrfToken: string }> {
  if (!cfg.controllerUrl || !cfg.omadacId || !cfg.operatorUsername || !cfg.operatorPassword) {
    throw new Error('Missing Omada Hotspot Operator credentials (Controller URL, Controller ID, Username, or Password).');
  }

  const loginUrl = `${cfg.controllerUrl}/${cfg.omadacId.trim()}/api/v2/hotspot/login`;
  const res = await omadaRequest<any>(loginUrl, {
    method: 'POST',
    allowSelfSignedSsl: cfg.allowSelfSignedSsl,
    body: {
      name: cfg.operatorUsername.trim(),
      password: cfg.operatorPassword,
    },
  });

  if (res.data?.errorCode !== 0 || !res.data?.result?.token) {
    throw new Error(`Hotspot operator login failed: ${res.data?.msg || `HTTP ${res.status}`}`);
  }

  const sessionId = res.cookies['TPOMADA_SESSIONID'] || Object.values(res.cookies)[0] || '';
  const cookieHeader = sessionId ? `TPOMADA_SESSIONID=${sessionId}` : '';

  return {
    cookieHeader,
    csrfToken: res.data.result.token,
  };
}

function convertDurationForV2(expireSeconds: number, unit: OmadaTimeUnit = 'seconds'): number {
  if (unit === 'microseconds') return expireSeconds * 1000000;
  if (unit === 'milliseconds') return expireSeconds * 1000;
  return expireSeconds;
}

async function authorizeViaHotspotV2(
  cfg: ResolvedOmadaConfig,
  params: AuthorizeClientParams
): Promise<{ method: string }> {
  const { cookieHeader, csrfToken } = await loginHotspotOperator(cfg);
  const omadacId = (params.omadacId || cfg.omadacId).trim();
  const siteName = (params.site || cfg.siteId || 'Default').trim();
  const expireSeconds = Math.max(60, Math.round(params.expireHours * 3600));
  const durationVal = convertDurationForV2(expireSeconds, cfg.v2TimeUnit);

  const authUrl = `${cfg.controllerUrl}/${omadacId}/api/v2/hotspot/extPortal/auth?token=${encodeURIComponent(csrfToken)}`;
  const isGatewayClient = Boolean(params.gatewayMac && !params.apMac);

  const payload: Record<string, any> = isGatewayClient
    ? {
        clientMac: formatMacHyphen(params.clientMac),
        clientIp: params.clientIp || undefined,
        gatewayMac: formatMacHyphen(params.gatewayMac!),
        vid: params.vid || '1',
        site: siteName,
        time: durationVal,
        authType: 4,
      }
    : {
        clientMac: formatMacHyphen(params.clientMac),
        clientIp: params.clientIp || undefined,
        apMac: params.apMac ? formatMacHyphen(params.apMac) : undefined,
        ssidName: params.ssidName || cfg.ssidName,
        radioId: params.radioId !== undefined ? Number(params.radioId) : 1,
        site: siteName,
        time: durationVal,
        authType: 4,
      };

  const res = await omadaRequest<any>(authUrl, {
    method: 'POST',
    allowSelfSignedSsl: cfg.allowSelfSignedSsl,
    headers: {
      ...(cookieHeader ? { Cookie: cookieHeader } : {}),
      'Csrf-Token': csrfToken,
    },
    body: payload,
  });

  if (res.data?.errorCode !== 0) {
    throw new Error(
      `Hotspot v2 authorization failed: ${res.data?.msg || `errorCode=${res.data?.errorCode ?? res.status}`}`
    );
  }

  return { method: 'hotspot_v2_extportal_auth' };
}

// =========================================================================
// PUBLIC ENTRYPOINTS
// =========================================================================

export interface AuthorizeClientParams {
  clientMac: string;
  apMac?: string;
  gatewayMac?: string;
  ssidName?: string;
  radioId?: number | string;
  vid?: string;
  clientIp?: string;
  site?: string;
  omadacId?: string;
  expireHours: number;
  speedLimitKbps?: number;
}

export async function authorizeOmadaClient(
  params: AuthorizeClientParams,
  overrides?: Partial<ResolvedOmadaConfig>
): Promise<{ method: string; controllerMode: OmadaAuthMode }> {
  const cfg = await loadOmadaConfig(overrides);

  if (!cfg.controllerUrl) {
    throw new Error('Omada controller URL is not configured.');
  }

  if (cfg.authMode === 'hotspot_operator') {
    const res = await authorizeViaHotspotV2(cfg, params);
    return { ...res, controllerMode: 'hotspot_operator' };
  }

  const res = await authorizeViaOpenApi(cfg, params);
  return { ...res, controllerMode: 'openapi' };
}

export async function unauthorizeOmadaClient(
  clientMac: string,
  overrides?: Partial<ResolvedOmadaConfig>
): Promise<void> {
  const cfg = await loadOmadaConfig(overrides);
  if (!cfg.controllerUrl || !cfg.omadacId) {
    throw new Error('Omada controller settings incomplete.');
  }

  const macHyphen = formatMacHyphen(clientMac);
  const omadacId = cfg.omadacId.trim();
  const siteId = cfg.siteId.trim() || 'Default';

  if (cfg.authMode === 'hotspot_operator') {
    const { cookieHeader, csrfToken } = await loginHotspotOperator(cfg);
    const unauthUrl = `${cfg.controllerUrl}/${omadacId}/api/v2/hotspot/clients/${encodeURIComponent(
      macHyphen
    )}/unauth?token=${encodeURIComponent(csrfToken)}`;
    const res = await omadaRequest<any>(unauthUrl, {
      method: 'POST',
      allowSelfSignedSsl: cfg.allowSelfSignedSsl,
      headers: {
        ...(cookieHeader ? { Cookie: cookieHeader } : {}),
        'Csrf-Token': csrfToken,
      },
      body: { site: siteId },
    });
    if (res.data?.errorCode !== 0 && res.data?.errorCode !== -41006) {
      throw new Error(`Hotspot unauth failed: ${res.data?.msg || `HTTP ${res.status}`}`);
    }
    return;
  }

  const accessToken = await getOmadaAccessToken(cfg);
  const unauthUrl = `${cfg.controllerUrl}/openapi/v1/${omadacId}/sites/${encodeURIComponent(
    siteId
  )}/hotspot/clients/${encodeURIComponent(macHyphen)}/unauth`;
  const res = await omadaRequest<any>(unauthUrl, {
    method: 'POST',
    allowSelfSignedSsl: cfg.allowSelfSignedSsl,
    headers: {
      Authorization: `AccessToken=${accessToken}`,
    },
  });

  if (res.data?.errorCode !== 0 && res.data?.errorCode !== -41006) {
    throw new Error(`Omada unauth failed: ${res.data?.msg || `HTTP ${res.status}`}`);
  }
}

export async function testOmadaConnectivity(overrides?: Partial<ResolvedOmadaConfig>) {
  const startTime = Date.now();
  const cfg = await loadOmadaConfig(overrides);

  try {
    if (!cfg.controllerUrl) {
      throw new Error('Controller URL is required.');
    }

    const sites = await listOmadaSites(cfg);
    const totalTime = Date.now() - startTime;
    const matchedSite = sites.find(
      (s) => s.id === cfg.siteId || s.name.toLowerCase() === cfg.siteId.toLowerCase()
    );

    return {
      success: true,
      authMode: cfg.authMode,
      responseTimeMs: totalTime,
      sites,
      siteMatched: Boolean(matchedSite) || sites.length > 0,
      configuredSiteId: cfg.siteId,
      error: null,
    };
  } catch (error: any) {
    return {
      success: false,
      authMode: cfg.authMode,
      responseTimeMs: Date.now() - startTime,
      sites: [] as { id: string; name: string }[],
      siteMatched: false,
      configuredSiteId: cfg.siteId,
      error: error.message || 'Unknown error connecting to Omada controller.',
    };
  }
}
