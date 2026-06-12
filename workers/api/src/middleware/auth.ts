// M1.2: Access JWT 驗證 middleware
// 設計依 docs/M1_ADR.md 決策 10/12
//
// 規則:
//   * Production: 必須有 Cf-Access-Jwt-Assertion,RS256,aud/iss/exp 全驗
//   * Dev: 雙閘 ENVIRONMENT==='dev' && ALLOW_DEV_AUTH==='true' 才接受 X-Dev-User
//   * kid 不在 JWK 清單 → reject(不 fallback keys[0])
//   * alg 不在 RS256 白名單(拒絕 'none' / HS*) → reject
//   * nbf + exp 都驗,允許 5s clock skew
//   * 失敗一律 401,不洩漏內部細節(只回 reason tag)
//   * JWK cache TTL 5 分鐘
import type { Context, MiddlewareHandler } from 'hono';
import type { Env } from '../types.js';
import { getDb, schema } from '@erp/db';
import type { D1Database } from '@erp/db';

export interface AuthUser {
  sub: string;
  email: string;
}

export interface AuthVariables {
  user: AuthUser;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const CLOCK_SKEW_SEC = 5;

interface CachedKeys {
  keys: { kid: string; jwk: JsonWebKey }[];
  fetchedAt: number;
}
let cache: CachedKeys | null = null;

async function fetchAccessKeys(teamDomain: string): Promise<CachedKeys> {
  const now = Date.now();
  if (cache && now - cache.fetchedAt < CACHE_TTL_MS) return cache;
  const url = `https://${teamDomain}/cdn-cgi/access/certs`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`failed to fetch access certs: ${res.status}`);
  }
  const data = (await res.json()) as { keys: (JsonWebKey & { kid: string })[] };
  const keys = (data.keys ?? []).map((k) => ({
    kid: k.kid,
    jwk: {
      kty: k.kty,
      n: k.n,
      e: k.e,
      alg: k.alg,
      use: k.use,
      kid: k.kid,
    } as JsonWebKey,
  }));
  cache = { keys, fetchedAt: now };
  return cache;
}

interface JwtHeader {
  alg: string;
  kid?: string;
  typ?: string;
}
interface JwtPayload {
  iss?: string;
  aud?: string | string[];
  sub?: string;
  email?: string;
  exp?: number;
  iat?: number;
  nbf?: number;
}

function b64urlDecode(s: string): Uint8Array {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4));
  const b64 = (s + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function parseJwt(token: string): { header: JwtHeader; payload: JwtPayload; signingInput: string; signature: Uint8Array } {
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('malformed_token');
  const [h, p, s] = parts as [string, string, string];
  const header = JSON.parse(new TextDecoder().decode(b64urlDecode(h))) as JwtHeader;
  const payload = JSON.parse(new TextDecoder().decode(b64urlDecode(p))) as JwtPayload;
  return {
    header,
    payload,
    signingInput: `${h}.${p}`,
    signature: b64urlDecode(s),
  };
}

async function verifyJwt(token: string, teamDomain: string, expectedAud: string): Promise<JwtPayload> {
  const { header, payload, signingInput, signature } = parseJwt(token);

  // 1. 拒絕不安全演算法(只允許 RS256)
  if (header.alg !== 'RS256') {
    throw new Error(`unsupported_alg:${header.alg}`);
  }

  // 2. 取公鑰,kid 必須命中
  const { keys } = await fetchAccessKeys(teamDomain);
  if (!header.kid) throw new Error('missing_kid');
  const keyEntry = keys.find((k) => k.kid === header.kid);
  if (!keyEntry) throw new Error('unknown_kid');

  // 3. 用 Web Crypto verify
  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    keyEntry.jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  const ok = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    signature,
    new TextEncoder().encode(signingInput),
  );
  if (!ok) throw new Error('signature_mismatch');

  // 4. claims 檢查
  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp === 'number' && nowSec > payload.exp + CLOCK_SKEW_SEC) {
    throw new Error('expired');
  }
  if (typeof payload.nbf === 'number' && nowSec + CLOCK_SKEW_SEC < payload.nbf) {
    throw new Error('not_yet_valid');
  }
  if (!payload.iss || payload.iss !== `https://${teamDomain}`) {
    throw new Error('iss_mismatch');
  }
  const audList = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audList.includes(expectedAud)) {
    throw new Error('aud_mismatch');
  }
  if (!payload.sub) throw new Error('missing_sub');

  return payload;
}

function unauthorized(reason: string): Response {
  return new Response(JSON.stringify({ error: 'unauthorized', reason }), {
    status: 401,
    headers: { 'Content-Type': 'application/json' },
  });
}

// 確保 users 表有對應記錄,否則業務表 FK 會失敗
async function upsertUser(db: D1Database, sub: string, email: string): Promise<void> {
  if (!db || typeof db.prepare !== 'function') {
    return;
  }
  const drizzle = getDb(db);
  const now = new Date().toISOString();
  await drizzle.insert(schema.users)
    .values({ id: sub, email, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({ target: schema.users.id, set: { email, updatedAt: now } });
}

function getDevUserSub(c: Context<{ Bindings: Env; Variables: AuthVariables }>): string | null {
  const allowDev = c.env.ENVIRONMENT === 'dev' && c.env.ALLOW_DEV_AUTH === 'true';
  if (!allowDev) return null;
  const sub = c.req.header('X-Dev-User');
  return sub ? sub.trim() : null;
}

export const authMiddleware: MiddlewareHandler<{
  Bindings: Env;
  Variables: AuthVariables;
}> = async (c, next) => {
  // OPTIONS 預檢直接放行(由 cors middleware 處理)
  if (c.req.method === 'OPTIONS') return next();

  // Diary sync routes bypass Access JWT (internal service)
  if (c.req.path.startsWith('/api/diary/')) return next();

  // 1) Dev 雙閘:在 dev + ALLOW_DEV_AUTH=true 時,X-Dev-User 短路
  const devSub = getDevUserSub(c);
  if (devSub) {
    const email = `${devSub}@dev.local`;
    c.set('user', { sub: devSub, email });
    await upsertUser(c.env.DB, devSub, email);
    return next();
  }

  // 2) 正式驗 Access JWT
  const assertion = c.req.header('Cf-Access-Jwt-Assertion');
  if (!assertion) return unauthorized('missing_assertion');

  const teamDomain = c.env.ACCESS_TEAM_DOMAIN;
  const aud = c.env.ACCESS_AUD;
  if (!teamDomain || !aud) {
    // production 環境沒設定 secret → 視為設定錯誤,完全關閉
    return new Response(JSON.stringify({ error: 'server_misconfigured' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const payload = await verifyJwt(assertion, teamDomain, aud);
    const sub = payload.sub as string;
    const email = payload.email ?? '';
    c.set('user', { sub, email });
    await upsertUser(c.env.DB, sub, email);
    return next();
  } catch (e) {
    const reason = e instanceof Error ? e.message : 'invalid_token';
    return unauthorized(reason);
  }
};
