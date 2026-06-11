import { drizzle } from 'drizzle-orm/d1';
import type { D1Database } from '@cloudflare/workers-types';
import * as schema from './schema.js';

export type { D1Database } from '@cloudflare/workers-types';

export function getDb(d1: D1Database) {
  return drizzle(d1, { schema });
}

export { schema };
export type { UsageMetric, SubscriptionPlan, SubscriptionStatus, B2BKeyStatus, B2BScope } from './schema.js';
export { assertUserId, scopedWhere } from './scoped.js';
