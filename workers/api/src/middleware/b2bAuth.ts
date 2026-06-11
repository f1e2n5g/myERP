// M5.2: B2B API key 驗證 middleware
// 與 userId-based auth 平行(不同路由用不同 middleware)
// 從 Authorization: Bearer erp_live_xxx 解析;dev mode 允許 X-B2B-Key header
import type { MiddlewareHandler } from 'hono';
import type { Env } from '../types.js';
import { verifyApiKey, type ApiKeyRecord } from '../b2bKeys.js';

export interface B2BVariables {
  b2bKey: ApiKeyRecord;
}

export const b2bAuthMiddleware: MiddlewareHandler<{
  Bindings: Env;
  Variables: B2BVariables;
}> = async (c, next) => {
  if (c.req.method === 'OPTIONS') return next();

  // 1. 取 header:Authorization: Bearer <key> 或 dev X-B2B-Key
  let rawKey: string | undefined;
  const auth = c.req.header('Authorization');
  if (auth && auth.startsWith('Bearer ')) {
    rawKey = auth.slice(7).trim();
  } else if (c.env.ENVIRONMENT === 'dev' && c.env.ALLOW_DEV_AUTH === 'true') {
    rawKey = c.req.header('X-B2B-Key');
  }
  if (!rawKey) {
    return c.json({ error: 'missing_api_key' }, 401);
  }

  // 2. 驗 key
  const record = await verifyApiKey(c.env.DB, rawKey);
  if (!record) {
    return c.json({ error: 'invalid_api_key' }, 401);
  }

  c.set('b2bKey', record);
  return next();
};

/** Scope 檢查 middleware(在 b2bAuthMiddleware 之後掛) */
export function requireScope(scope: ApiKeyRecord['scopes'][number]): MiddlewareHandler<{
  Bindings: Env;
  Variables: B2BVariables;
}> {
  return async (c, next) => {
    const key = c.get('b2bKey');
    if (!key) return c.json({ error: 'unauthorized' }, 401);
    if (!key.scopes.includes(scope)) {
      return c.json({ error: 'insufficient_scope', required: scope, granted: key.scopes }, 403);
    }
    return next();
  };
}
