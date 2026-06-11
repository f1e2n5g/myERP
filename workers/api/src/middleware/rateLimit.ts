// M1.5: rate limit middleware
// 設計:per-user per-route per-minute sliding window via KV
//  - plan limits: free=60/min, pro=600/min, trader=2000/min
//  - KV 故障 fail-open(log warn 但放行)
//  - 在 auth 之後執行(從 c.get('user') 拿 sub)
import type { MiddlewareHandler } from 'hono';
import { getDb, schema, type D1Database } from '@erp/db';
import { eq } from 'drizzle-orm';
import type { Env } from '../types.js';
import type { AuthVariables } from './auth.js';

const PLAN_LIMITS: Record<string, number> = {
  free: 60,
  pro: 600,
  trader: 2000,
};
const DEFAULT_LIMIT = 60;
const WINDOW_SEC = 60;

async function getPlanLimit(d1: D1Database, userId: string): Promise<number> {
  try {
    const db = getDb(d1);
    const row = await db
      .select({ plan: schema.users.plan })
      .from(schema.users)
      .where(eq(schema.users.id, userId))
      .get();
    if (!row) return DEFAULT_LIMIT;
    return PLAN_LIMITS[row.plan] ?? DEFAULT_LIMIT;
  } catch (e) {
    console.warn(`[rateLimit] plan lookup failed for ${userId}: ${String(e)}`);
    return DEFAULT_LIMIT;
  }
}

export const rateLimitMiddleware: MiddlewareHandler<{
  Bindings: Env;
  Variables: AuthVariables;
}> = async (c, next) => {
  if (c.req.method === 'OPTIONS') return next();
  if (!c.env.CACHE) return next();

  const user = c.get('user');
  if (!user) return next();

  const limit = await getPlanLimit(c.env.DB, user.sub);

  const now = Math.floor(Date.now() / 1000);
  const windowStart = now - (now % WINDOW_SEC);
  const key = `rl:${user.sub}:${c.req.method}:${c.req.path}:${windowStart}`;

  try {
    const current = await c.env.CACHE.get(key);
    const count = current ? Number(current) : 0;
    if (count >= limit) {
      const retryAfter = WINDOW_SEC - (now - windowStart);
      return new Response(
        JSON.stringify({ error: 'rate_limited', limit, retryAfter }),
        {
          status: 429,
          headers: {
            'Content-Type': 'application/json',
            'Retry-After': String(retryAfter),
            'X-RateLimit-Limit': String(limit),
            'X-RateLimit-Remaining': '0',
          },
        },
      );
    }
    await c.env.CACHE.put(key, String(count + 1), {
      expirationTtl: WINDOW_SEC + 5,
    });
  } catch (e) {
    console.warn(`[rateLimit] KV failed, fail-open: ${String(e)}`);
  }

  return next();
};
