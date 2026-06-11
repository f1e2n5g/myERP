// M1.2: CORS 白名單 middleware
// 設計依 docs/M1_ADR.md 決策:prod 預設拒絕跨來源,dev 預設允許本機
import type { Context, MiddlewareHandler } from 'hono';
import type { Env } from '../types.js';

const DEFAULT_DEV_ORIGINS = ['http://127.0.0.1:5173', 'http://localhost:5173'];

function getAllowed(env: Env): string[] {
  if (env.ALLOWED_ORIGINS) {
    return env.ALLOWED_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean);
  }
  // 沒設定時,dev 環境 fallback 本機,prod 環境拒絕所有
  return env.ENVIRONMENT === 'dev' ? DEFAULT_DEV_ORIGINS : [];
}

export const corsMiddleware: MiddlewareHandler<{ Bindings: Env }> = async (c, next) => {
  const origin = c.req.header('Origin') ?? '';
  const allowed = getAllowed(c.env);
  const isAllowed = origin && allowed.includes(origin);

  // 預檢:即使是 dev,若 origin 不在白名單也直接拒
  if (c.req.method === 'OPTIONS') {
    if (!isAllowed) {
      return new Response(null, { status: 403 });
    }
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Cf-Access-Jwt-Assertion, X-Dev-User',
        'Access-Control-Max-Age': '86400',
        'Vary': 'Origin',
      },
    });
  }

  await next();

  // 為通過的 origin 補 CORS header
  if (isAllowed) {
    c.res.headers.set('Access-Control-Allow-Origin', origin);
    c.res.headers.set('Vary', 'Origin');
  }
};
