// Sync observation log
import type { Env } from '../types.js';

export interface SyncLogEntry {
  id: number;
  entry_id: number | null;
  op: string;
  direction: string;
  status: string;
  latency_ms: number | null;
  message: string | null;
  created_at: string;
}

export async function recordSyncLog(
  env: Env,
  entryId: number | null,
  op: string,
  direction: string,
  status: string,
  latencyMs: number | null,
  message: string | null
): Promise<void> {
  await env.DB.prepare(`
    INSERT INTO sync_log (entry_id, op, direction, status, latency_ms, message)
    VALUES (?, ?, ?, ?, ?, ?)
  `).bind(entryId, op, direction, status, latencyMs, message).run();
}

export async function getSyncStats(env: Env): Promise<{
  avgLatencyMs: number | null;
  recentFailures: number;
  mirrorLagSeconds: number | null;
  dirtyCount: number;
}> {
  // Average latency (last 100 entries)
  const { results: latencyRows } = await env.DB.prepare(
    'SELECT AVG(latency_ms) as avg_ms FROM sync_log WHERE status = ? ORDER BY created_at DESC LIMIT 100'
  ).bind('ok').all<{ avg_ms: number | null }>();
  
  // Recent failures (last hour)
  const oneHourAgo = new Date(Date.now() - 3600_000).toISOString();
  const { results: failRows } = await env.DB.prepare(
    'SELECT COUNT(*) as count FROM sync_log WHERE status = ? AND created_at > ?'
  ).bind('fail', oneHourAgo).all<{ count: number }>();
  
  // Mirror lag
  const { results: lagRows } = await env.DB.prepare(
    'SELECT MAX(mirrored_at) as latest FROM diary_entries_mirror'
  ).all<{ latest: string | null }>();
  
  // Dirty count
  const { results: dirtyRows } = await env.DB.prepare(
    'SELECT COUNT(*) as count FROM diary_entries_mirror WHERE is_dirty = 1'
  ).all<{ count: number }>();
  
  return {
    avgLatencyMs: latencyRows?.[0]?.avg_ms ?? null,
    recentFailures: failRows?.[0]?.count ?? 0,
    mirrorLagSeconds: lagRows?.[0]?.latest
      ? Math.floor((Date.now() - new Date(lagRows[0].latest).getTime()) / 1000)
      : null,
    dirtyCount: dirtyRows?.[0]?.count ?? 0,
  };
}
