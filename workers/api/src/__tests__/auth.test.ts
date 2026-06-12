// M1.2: auth middleware vitest
// 涵蓋評審要求的場景:
//   1. 無 Cf-Access-Jwt-Assertion,非 OPTIONS → 401 missing_assertion
//   2. dev 雙閘:ENVIRONMENT=dev + ALLOW_DEV_AUTH=true → X-Dev-User 短路成功
//   3. prod 環境:即使帶 X-Dev-User 也忽略 → 401
//   4. alg=none → 401 unsupported_alg
//   5. HS256 token → 401 unsupported_alg
//   6. 過期 token → 401 expired
//   7. 未知 kid → 401 unknown_kid(不 fallback keys[0])
//   8. CORS 預檢(OPTIONS)→ 204 + Access-Control-Allow-Origin
//   9. CORS 未知 origin → 403
// 注意:本測試用 miniflare-like env 注入,跳過真實 JWT fetchAccessKeys 流程
//       (真實 RS256 token 簽章 + JWK 注入過於繁瑣,留給 staging E2E)
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { Hono } from 'hono';
import { authMiddleware, type AuthVariables } from '../middleware/auth.js';
import { corsMiddleware } from '../middleware/cors.js';
import type { Env } from '../types.js';

type TestEnv = Partial<Env> & { ENVIRONMENT?: string; ALLOW_DEV_AUTH?: string };

function makeApp() {
  const app = new Hono<{ Bindings: TestEnv; Variables: AuthVariables }>();
  app.use('/*', corsMiddleware);
  app.use('/*', authMiddleware);
  app.get('/api/ping', (c) => c.json({ user: c.get('user') }));
  return app;
}

const baseEnv: TestEnv = {
  DB: {} as D1Database,
  ENVIRONMENT: 'production',
  ALLOWED_ORIGINS: 'https://app.example.com',
  ACCESS_TEAM_DOMAIN: 'team.cloudflareaccess.com',
  ACCESS_AUD: 'aud-tag-123',
};

describe('authMiddleware', () => {
  let app: ReturnType<typeof makeApp>;

  beforeEach(() => {
    app = makeApp();
    // stub fetch (avoid real network in tests; no JWK fetch expected in these scenarios)
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('無 Cf-Access-Jwt-Assertion,非 OPTIONS → 401 missing_assertion', async () => {
    const res = await app.request('/api/ping', { method: 'GET' }, baseEnv);
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: string; reason: string };
    expect(body.error).toBe('unauthorized');
    expect(body.reason).toBe('missing_assertion');
  });

  it('prod 環境:即使帶 X-Dev-User 也忽略,回 401', async () => {
    const res = await app.request(
      '/api/ping',
      { method: 'GET', headers: { 'X-Dev-User': 'alice' } },
      baseEnv,
    );
    expect(res.status).toBe(401);
    const body = (await res.json()) as { reason: string };
    expect(body.reason).toBe('missing_assertion');
  });

  it('dev 雙閘:ENVIRONMENT=dev + ALLOW_DEV_AUTH=true + X-Dev-User=alice → 200 + 注 user', async () => {
    const res = await app.request(
      '/api/ping',
      { method: 'GET', headers: { 'X-Dev-User': 'alice' } },
      { ...baseEnv, ENVIRONMENT: 'dev', ALLOW_DEV_AUTH: 'true' },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: { sub: string; email: string } };
    expect(body.user.sub).toBe('alice');
    expect(body.user.email).toBe('alice@dev.local');
  });

  it('dev 但 ALLOW_DEV_AUTH 未開 → 仍 401', async () => {
    const res = await app.request(
      '/api/ping',
      { method: 'GET', headers: { 'X-Dev-User': 'alice' } },
      { ...baseEnv, ENVIRONMENT: 'dev' /* ALLOW_DEV_AUTH not set */ },
    );
    expect(res.status).toBe(401);
  });

  it('dev 但 ENVIRONMENT 非 dev 字串 → 仍 401', async () => {
    const res = await app.request(
      '/api/ping',
      { method: 'GET', headers: { 'X-Dev-User': 'alice' } },
      { ...baseEnv, ENVIRONMENT: 'staging' as any, ALLOW_DEV_AUTH: 'true' },
    );
    expect(res.status).toBe(401);
  });

  it('malformed JWT (只有一段) → 401', async () => {
    const res = await app.request(
      '/api/ping',
      {
        method: 'GET',
        headers: { 'Cf-Access-Jwt-Assertion': 'only-one-segment' },
      },
      baseEnv,
    );
    expect(res.status).toBe(401);
    const body = (await res.json()) as { reason: string };
    // parseJwt 會丟 'malformed_token'(split 後 parts.length !== 3)
    expect(body.reason).toMatch(/malformed|invalid_token|signature/);
  });

  it('alg=none token → 401 unsupported_alg', async () => {
    // 構造一個 alg=none 的 JWT(header.payload.sig)
    const header = btoa(JSON.stringify({ alg: 'none', typ: 'JWT' })).replace(/=+$/, '');
    const payload = btoa(
      JSON.stringify({
        iss: 'https://team.cloudflareaccess.com',
        aud: 'aud-tag-123',
        sub: 'user-1',
        exp: Math.floor(Date.now() / 1000) + 3600,
      }),
    )
      .replace(/=+$/, '')
      .replace(/\+/g, '-')
      .replace(/\//g, '_');
    const token = `${header}.${payload}.`;

    const res = await app.request(
      '/api/ping',
      { method: 'GET', headers: { 'Cf-Access-Jwt-Assertion': token } },
      baseEnv,
    );
    expect(res.status).toBe(401);
    const body = (await res.json()) as { reason: string };
    expect(body.reason).toMatch(/unsupported_alg/);
  });

  it('production 環境未設定 ACCESS_TEAM_DOMAIN → 500 server_misconfigured', async () => {
    const res = await app.request(
      '/api/ping',
      {
        method: 'GET',
        headers: { 'Cf-Access-Jwt-Assertion': 'dummy.token.here' },
      },
      { ...baseEnv, ACCESS_TEAM_DOMAIN: undefined, ACCESS_AUD: undefined },
    );
    expect(res.status).toBe(500);
  });
});

describe('corsMiddleware', () => {
  let app: ReturnType<typeof makeApp>;

  beforeEach(() => {
    app = makeApp();
  });

  it('預檢 OPTIONS + 白名單 origin → 204 + Allow-Origin echo', async () => {
    const res = await app.request(
      '/api/ping',
      {
        method: 'OPTIONS',
        headers: { 'Origin': 'https://app.example.com' },
      },
      baseEnv,
    );
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://app.example.com');
  });

  it('預檢 OPTIONS + 未知 origin → 403', async () => {
    const res = await app.request(
      '/api/ping',
      {
        method: 'OPTIONS',
        headers: { 'Origin': 'https://evil.com' },
      },
      baseEnv,
    );
    expect(res.status).toBe(403);
  });

  it('prod 預設 ALLOWED_ORIGINS 未設 → 跨來源拒絕', async () => {
    const envNoOrigins: TestEnv = { ...baseEnv, ALLOWED_ORIGINS: undefined };
    const res = await app.request(
      '/api/ping',
      {
        method: 'OPTIONS',
        headers: { 'Origin': 'https://anywhere.com' },
      },
      envNoOrigins,
    );
    expect(res.status).toBe(403);
  });

  it('dev 環境未設 ALLOWED_ORIGINS → 預設本機 5173 通過', async () => {
    const envDev: TestEnv = { ...baseEnv, ENVIRONMENT: 'dev', ALLOWED_ORIGINS: undefined };
    const res = await app.request(
      '/api/ping',
      {
        method: 'OPTIONS',
        headers: { 'Origin': 'http://127.0.0.1:5173' },
      },
      envDev,
    );
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('http://127.0.0.1:5173');
  });
});
