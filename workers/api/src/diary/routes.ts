// Diary ↔ ERP sync routes
import { Hono } from 'hono';
import type { Env } from '../types.js';
import type { DiaryBody, HttpError } from './types.js';
import { HttpError as HttpErrorClass } from './types.js';
import * as mirror from './mirror.js';
import * as writer from './writer.js';
import * as photos from './photos.js';
import * as failures from './failures.js';
import * as log from './log.js';

const app = new Hono<{ Bindings: Env }>();

// Helper: parse and validate request body
function parseDiaryBody(body: any): DiaryBody {
  if (!body.date) throw new HttpErrorClass(400, 'date is required');
  if (!body.client_updated_at) throw new HttpErrorClass(400, 'client_updated_at is required');
  
  return {
    date: body.date,
    body: body.body || '',
    mood: body.mood || '',
    title: body.title || '',
    tags: body.tags || '',
    ai_summary: body.ai_summary ?? null,
    energy_score: body.energy_score ?? null,
    word_count: body.word_count ?? (body.body?.length ?? 0),
    photo_key: body.photo_key ?? null,
    attachment_keys_json: body.attachment_keys_json ?? null,
    client_updated_at: body.client_updated_at,
  };
}

// POST /api/diary/entries — Create entry
app.post('/entries', async (c) => {
  const start = Date.now();
  const body = await c.req.json();
  const diaryBody = parseDiaryBody(body);
  
  try {
    // 1. Write to diary D1
    const entry = await writer.insertEntry(c.env, diaryBody);
    
    // 2. Mirror photos if any
    let photoKeysJson = '[]';
    if (diaryBody.photo_key || diaryBody.attachment_keys_json) {
      const mirroredKeys = await photos.mirrorAllPhotos(
        c.env,
        diaryBody.photo_key ?? null,
        diaryBody.attachment_keys_json ?? null
      );
      if (mirroredKeys.length > 0) {
        photoKeysJson = JSON.stringify(mirroredKeys);
      }
    }
    
    // 3. Upsert mirror entry
    await mirror.upsertMirrorEntry(c.env, {
      id: entry.id,
      entry_date: entry.entry_date,
      raw_content: entry.raw_content,
      mood: entry.mood,
      title: entry.title,
      tags: entry.tags,
      photo_keys_json: photoKeysJson,
      ai_summary: entry.ai_summary,
      energy_score: entry.energy_score,
      word_count: entry.word_count,
      created_at: entry.created_at,
      source_updated_at: entry.updated_at,
    });
    
    // 4. Log success
    await log.recordSyncLog(c.env, entry.id, 'create', 'to_diary', 'ok', Date.now() - start, null);
    
    return c.json({ data: entry }, 201);
  } catch (e: any) {
    // Record failure
    await failures.recordFailure(c.env, 'create', null, 'to_diary', diaryBody, e.message);
    await log.recordSyncLog(c.env, null, 'create', 'to_diary', 'fail', Date.now() - start, e.message);
    
    if (e instanceof HttpErrorClass) {
      return c.json({ error: e.message }, e.status as any);
    }
    throw e;
  }
});

// PUT /api/diary/entries/:id — Update entry
app.put('/entries/:id', async (c) => {
  const start = Date.now();
  const id = parseInt(c.req.param('id'), 10);
  const body = await c.req.json();
  const diaryBody = parseDiaryBody(body);
  
  try {
    // 1. Write to diary D1 (includes conflict check)
    const entry = await writer.updateEntry(c.env, id, diaryBody);
    
    // 2. Mirror photos if any
    let photoKeysJson = '[]';
    if (diaryBody.photo_key || diaryBody.attachment_keys_json) {
      const mirroredKeys = await photos.mirrorAllPhotos(
        c.env,
        diaryBody.photo_key ?? null,
        diaryBody.attachment_keys_json ?? null
      );
      if (mirroredKeys.length > 0) {
        photoKeysJson = JSON.stringify(mirroredKeys);
      }
    }
    
    // 3. Upsert mirror entry
    await mirror.upsertMirrorEntry(c.env, {
      id: entry.id,
      entry_date: entry.entry_date,
      raw_content: entry.raw_content,
      mood: entry.mood,
      title: entry.title,
      tags: entry.tags,
      photo_keys_json: photoKeysJson,
      ai_summary: entry.ai_summary,
      energy_score: entry.energy_score,
      word_count: entry.word_count,
      created_at: entry.created_at,
      source_updated_at: entry.updated_at,
    });
    
    // 4. Log success
    await log.recordSyncLog(c.env, entry.id, 'update', 'to_diary', 'ok', Date.now() - start, null);
    
    return c.json({ data: entry });
  } catch (e: any) {
    // Record failure
    await failures.recordFailure(c.env, 'update', id, 'to_diary', diaryBody, e.message);
    await log.recordSyncLog(c.env, id, 'update', 'to_diary', 'fail', Date.now() - start, e.message);
    
    if (e instanceof HttpErrorClass) {
      return c.json({ error: e.message }, e.status as any);
    }
    throw e;
  }
});

// DELETE /api/diary/entries/:id — Delete entry
app.delete('/entries/:id', async (c) => {
  const start = Date.now();
  const id = parseInt(c.req.param('id'), 10);
  
  try {
    // 1. Get mirror entry for photo cleanup
    const mirrorEntry = await mirror.getMirrorEntry(c.env, id);
    
    // 2. Delete from diary D1
    await writer.deleteEntry(c.env, id);
    
    // 3. Delete mirror photos
    if (mirrorEntry?.photo_keys_json) {
      await photos.deleteMirrorPhotos(c.env, mirrorEntry.photo_keys_json);
    }
    
    // 4. Delete mirror entry
    await mirror.deleteMirrorEntry(c.env, id);
    
    // 5. Log success
    await log.recordSyncLog(c.env, id, 'delete', 'to_diary', 'ok', Date.now() - start, null);
    
    return c.json({ ok: true });
  } catch (e: any) {
    // Record failure
    await failures.recordFailure(c.env, 'delete', id, 'to_diary', { id }, e.message);
    await log.recordSyncLog(c.env, id, 'delete', 'to_diary', 'fail', Date.now() - start, e.message);
    
    if (e instanceof HttpErrorClass) {
      return c.json({ error: e.message }, e.status as any);
    }
    throw e;
  }
});

// GET /api/diary/entries — List entries (from mirror)
app.get('/entries', async (c) => {
  const since = c.req.query('since');
  const limit = parseInt(c.req.query('limit') ?? '200', 10);
  
  const entries = await mirror.listMirrorEntries(c.env, since, limit);
  return c.json({ data: entries });
});

// POST /api/diary/entries/:id/repush — Repush dirty entry
app.post('/entries/:id/repush', async (c) => {
  const start = Date.now();
  const id = parseInt(c.req.param('id'), 10);
  
  try {
    // 1. Get mirror entry
    const mirrorEntry = await mirror.getMirrorEntry(c.env, id);
    if (!mirrorEntry) throw new HttpErrorClass(404, 'Mirror entry not found');
    
    // 2. Write to diary D1
    if (!c.env.DIARY_DB) throw new HttpErrorClass(500, 'DIARY_DB not configured');
    await c.env.DIARY_DB.prepare(`
      UPDATE entries SET
        entry_date=?, raw_content=?, mood=?, title=?, tags=?,
        ai_summary=?, energy_score=?, word_count=?, updated_at=?
      WHERE id=?
    `).bind(
      mirrorEntry.entry_date,
      mirrorEntry.raw_content,
      mirrorEntry.mood,
      mirrorEntry.title,
      mirrorEntry.tags,
      mirrorEntry.ai_summary,
      mirrorEntry.energy_score,
      mirrorEntry.word_count,
      mirrorEntry.source_updated_at,
      id
    ).run();
    
    // 3. Clear dirty flag
    await mirror.clearMirrorDirty(c.env, id);
    
    // 4. Log success
    await log.recordSyncLog(c.env, id, 'repush', 'to_diary', 'ok', Date.now() - start, null);
    
    return c.json({ ok: true });
  } catch (e: any) {
    // Record failure
    await failures.recordFailure(c.env, 'repush', id, 'to_diary', { id }, e.message);
    await log.recordSyncLog(c.env, id, 'repush', 'to_diary', 'fail', Date.now() - start, e.message);
    
    if (e instanceof HttpErrorClass) {
      return c.json({ error: e.message }, e.status as any);
    }
    throw e;
  }
});

// GET /api/diary/stats — Sync statistics
app.get('/stats', async (c) => {
  const failureStats = await failures.getFailureStats(c.env);
  const syncStats = await log.getSyncStats(c.env);
  
  return c.json({
    data: {
      failures: failureStats,
      sync: syncStats,
    },
  });
});

export default app;
