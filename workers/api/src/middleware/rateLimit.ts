// M1.5 + M3.2: rate limit middleware
// 設計:per-user per-route per-minute sliding window via KV
//  - plan limits 從 PLANS table 取得(free=60, pro=600, trader=2000/min)
//  - KV 故障 fail-open
//  - 在 auth 之後執行
import type { MiddlewareHandler } from 'hono';
import { getDb, schema, type D1Database } from '@erp/db';
import { eq } from 'drizzle-orm';
import type { Env } from '../types.js';
import type { AuthVariables } from './auth.js';
import { PLANS, type Plan } from '../plans.js';

const WINDOW_SEC = 60;

async function getPlan(d1: D1Database, userId: string): Promise<Plan> {
  try {
    const db = getDb(d1);
    const row = await db
      .select({ plan: schema.users.plan })
      .from(schema.users)
      .where(eq(schema.users.id, userId))
      .get();
    const p = (row?.plan ?? 'free') as string;
    return p === 'pro' || p === 'trader' ? p : 'free';
  } catch (e) {
    console.warn(`[rateLimit] plan lookup failed for ${userId}: ${String(e)}`);
    return 'free';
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

  const plan = await getPlan(c.env.DB, user.sub);
  const limit = PLANS[plan].ratePerMin;

  const now = Math.floor(Date.now() / 1000);
  const windowStart = now - (now % WINDOW_SEC);
  const key = `rl:${user.sub}:${c.req.method}:${c.req.path}:${windowStart}`;

  try {
    const current = await c.env.CACHE.get(key);
    const count = current ? Number(current) : 0;
    if (count >= limit) {
      const retryAfter = WINDOW_SEC - (now - windowStart);
      return new Response(
        JSON.stringify({ error: 'rate_limited', limit, retryAfter, plan }),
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
