// Sync failure tracking
import type { Env } from '../types.js';
import type { SyncFailure } from './types.js';

export async function recordFailure(
  env: Env,
  op: string,
  entryId: number | null,
  direction: string,
  payload: any,
  error: string
): Promise<void> {
  await env.DB.prepare(`
    INSERT INTO sync_failures (op, entry_id, direction, payload, error, attempts, next_retry)
    VALUES (?, ?, ?, ?, ?, 0, ?)
  `).bind(
    op,
    entryId,
    direction,
    JSON.stringify(payload),
    error,
    new Date(Date.now() + 60_000).toISOString() // 1 minute from now
  ).run();
}

export async function getPendingFailures(env: Env, limit = 20): Promise<SyncFailure[]> {
  const now = new Date().toISOString();
  const { results } = await env.DB.prepare(
    "SELECT * FROM sync_failures WHERE next_retry IS NULL OR next_retry <= ? LIMIT ?"
  ).bind(now, limit).all<SyncFailure>();
  return results ?? [];
}

export async function deleteFailure(env: Env, id: number): Promise<void> {
  await env.DB.prepare('DELETE FROM sync_failures WHERE id = ?').bind(id).run();
}

export async function updateFailureRetry(
  env: Env,
  id: number,
  attempts: number,
  error: string
): Promise<void> {
  const next = new Date(Date.now() + Math.min(60_000 * 2 ** attempts, 3_600_000)).toISOString();
  await env.DB.prepare(
    'UPDATE sync_failures SET attempts = attempts + 1, next_retry = ?, error = ? WHERE id = ?'
  ).bind(next, error, id).run();
}

export async function getFailureStats(env: Env): Promise<{ byDirection: Record<string, number>; total: number }> {
  const { results } = await env.DB.prepare(
    'SELECT direction, COUNT(*) as count FROM sync_failures GROUP BY direction'
  ).all<{ direction: string; count: number }>();
  
  const byDirection: Record<string, number> = {};
  let total = 0;
  for (const row of results ?? []) {
    byDirection[row.direction] = row.count;
    total += row.count;
  }
  
  return { byDirection, total };
}
