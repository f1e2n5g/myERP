// Cron: repush dirty entries + retry failures
import type { Env } from '../types.js';
import * as mirror from '../diary/mirror.js';
import * as failures from '../diary/failures.js';
import * as log from '../diary/log.js';

export async function runRepush(env: Env): Promise<void> {
  console.log('[repush] Starting repush cycle');
  
  // 1. Process dirty mirror entries
  const dirty = await mirror.listDirtyMirrors(env, 50);
  console.log(`[repush] Found ${dirty.length} dirty entries`);
  
  for (const row of dirty) {
    const start = Date.now();
    try {
      // Write to diary D1
      if (!env.DIARY_DB) throw new Error('DIARY_DB not configured');
      await env.DIARY_DB.prepare(`
        UPDATE entries SET
          entry_date=?, raw_content=?, mood=?, title=?, tags=?,
          ai_summary=?, energy_score=?, word_count=?, updated_at=?
        WHERE id=?
      `).bind(
        row.entry_date,
        row.raw_content,
        row.mood,
        row.title,
        row.tags,
        row.ai_summary,
        row.energy_score,
        row.word_count,
        row.source_updated_at,
        row.id
      ).run();
      
      // Clear dirty flag
      await mirror.clearMirrorDirty(env, row.id);
      
      // Log success
      await log.recordSyncLog(env, row.id, 'repush', 'to_diary', 'ok', Date.now() - start, null);
      
      console.log(`[repush] Successfully repushed entry ${row.id}`);
    } catch (e: any) {
      // Record failure
      await failures.recordFailure(env, 'repush', row.id, 'to_diary', row, e.message);
      await log.recordSyncLog(env, row.id, 'repush', 'to_diary', 'fail', Date.now() - start, e.message);
      
      console.error(`[repush] Failed to repush entry ${row.id}: ${e.message}`);
    }
  }
  
  // 2. Process pending failures
  const pending = await failures.getPendingFailures(env, 20);
  console.log(`[repush] Found ${pending.length} pending failures`);
  
  for (const f of pending) {
    const start = Date.now();
    try {
      // Retry based on operation type
      if (f.op === 'create' || f.op === 'update') {
        const payload = JSON.parse(f.payload);
        // Write to diary D1
        if (!env.DIARY_DB) throw new Error('DIARY_DB not configured');
        await env.DIARY_DB.prepare(`
          INSERT OR REPLACE INTO entries
            (id, entry_date, raw_content, mood, title, tags, photo_key,
             attachment_keys_json, ai_summary, energy_score, word_count,
             created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).bind(
          f.entry_id,
          payload.date,
          payload.body,
          payload.mood ?? '',
          payload.title ?? '',
          payload.tags ?? '',
          payload.photo_key ?? null,
          payload.attachment_keys_json ?? null,
          payload.ai_summary ?? null,
          payload.energy_score ?? null,
          payload.word_count ?? (payload.body?.length ?? 0),
          payload.created_at ?? new Date().toISOString(),
          payload.updated_at ?? new Date().toISOString()
        ).run();
      } else if (f.op === 'delete' && f.entry_id) {
        if (!env.DIARY_DB) throw new Error('DIARY_DB not configured');
        await env.DIARY_DB.prepare('DELETE FROM entries WHERE id = ?').bind(f.entry_id).run();
      } else if (f.op === 'repush' && f.entry_id) {
        // Already handled by dirty entry processing
        continue;
      }
      
      // Delete successful failure record
      await failures.deleteFailure(env, f.id);
      
      // Log success
      await log.recordSyncLog(env, f.entry_id, f.op, f.direction, 'ok', Date.now() - start, null);
      
      console.log(`[repush] Successfully retried failure ${f.id}`);
    } catch (e: any) {
      // Update failure with retry info
      await failures.updateFailureRetry(env, f.id, f.attempts, e.message);
      await log.recordSyncLog(env, f.entry_id, f.op, f.direction, 'fail', Date.now() - start, e.message);
      
      console.error(`[repush] Failed to retry failure ${f.id}: ${e.message}`);
    }
  }
  
  console.log('[repush] Repush cycle complete');
}
