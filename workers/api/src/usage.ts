// M3.1: usage_counters helper
// 注意:counter 內存於 (user, metric, period),period 為 YYYY-MM
// 用 INSERT OR IGNORE + UPDATE 模式做 atomic increment
import { getDb, schema, assertUserId } from '@erp/db';
import { and, eq, sql } from 'drizzle-orm';
import type { UsageMetric } from '@erp/db';

function currentPeriod(): string {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export async function incrementUsage(
  d1: D1Database,
  userId: string,
  metric: UsageMetric,
  delta = 1,
): Promise<number> {
  const uid = assertUserId(userId);
  const db = getDb(d1);
  const period = currentPeriod();
  const id = `${uid}:${metric}:${period}`;
  // upsert 模式:先試插入(ON CONFLICT 不做事),然後 increment
  await db
    .insert(schema.usageCounters)
    .values({ id, userId: uid, metric, period, value: delta, updatedAt: new Date().toISOString() })
    .onConflictDoNothing();
  await db
    .update(schema.usageCounters)
    .set({
      value: sql`${schema.usageCounters.value} + ${delta}`,
      updatedAt: new Date().toISOString(),
    })
    .where(
      and(
        eq(schema.usageCounters.userId, uid),
        eq(schema.usageCounters.metric, metric),
        eq(schema.usageCounters.period, period),
      ),
    );
  // 讀回 value
  const row = await db
    .select({ value: schema.usageCounters.value })
    .from(schema.usageCounters)
    .where(eq(schema.usageCounters.id, id))
    .get();
  return row?.value ?? 0;
}

export async function getUsage(
  d1: D1Database,
  userId: string,
  metric: UsageMetric,
): Promise<number> {
  const uid = assertUserId(userId);
  const db = getDb(d1);
  const period = currentPeriod();
  const row = await db
    .select({ value: schema.usageCounters.value })
    .from(schema.usageCounters)
    .where(
      and(
        eq(schema.usageCounters.userId, uid),
        eq(schema.usageCounters.metric, metric),
        eq(schema.usageCounters.period, period),
      ),
    )
    .get();
  return row?.value ?? 0;
}

export async function getAllUsage(d1: D1Database, userId: string) {
  const uid = assertUserId(userId);
  const db = getDb(d1);
  const period = currentPeriod();
  const rows = await db
    .select({ metric: schema.usageCounters.metric, value: schema.usageCounters.value })
    .from(schema.usageCounters)
    .where(
      and(eq(schema.usageCounters.userId, uid), eq(schema.usageCounters.period, period)),
    )
    .all();
  const out: Record<string, number> = { ai_call: 0, cron_run: 0, quote_api: 0, rag_query: 0 };
  for (const r of rows) out[r.metric] = r.value;
  return out;
}
