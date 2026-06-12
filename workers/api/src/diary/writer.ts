// Write to diary D1 (using direct binding)
import type { Env } from '../types.js';
import type { DiaryEntry, DiaryBody, HttpError } from './types.js';
import { HttpError as HttpErrorClass } from './types.js';

export async function insertEntry(env: Env, body: DiaryBody): Promise<DiaryEntry> {
  const now = new Date().toISOString();
  const photoKey = body.photo_key ?? null;
  const attachmentKeys = body.attachment_keys_json ?? null;
  
  if (!env.DIARY_DB) {
    throw new Error('DIARY_DB binding not available');
  }
  
  const { meta } = await env.DIARY_DB.prepare(`
    INSERT INTO entries
      (entry_date, raw_content, mood, title, tags, photo_key,
       attachment_keys_json, ai_summary, energy_score, word_count,
       created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    body.date,
    body.body,
    body.mood ?? '',
    body.title ?? '',
    body.tags ?? '',
    photoKey,
    attachmentKeys,
    body.ai_summary ?? null,
    body.energy_score ?? null,
    body.word_count ?? (body.body?.length ?? 0),
    now,
    now
  ).run();
  
  const row = await env.DIARY_DB.prepare(
    'SELECT * FROM entries WHERE id = ?'
  ).bind(meta.last_row_id).first<DiaryEntry>();
  
  if (!row) throw new Error('Failed to retrieve inserted entry');
  return row;
}

export async function updateEntry(env: Env, id: number, body: DiaryBody): Promise<DiaryEntry> {
  if (!env.DIARY_DB) {
    throw new Error('DIARY_DB binding not available');
  }
  
  // Check existing entry's updated_at
  const existing = await env.DIARY_DB.prepare(
    'SELECT updated_at FROM entries WHERE id = ?'
  ).bind(id).first<{ updated_at: string }>();
  
  if (!existing) throw new HttpErrorClass(404, 'Entry not found');
  
  // Conflict check: client_updated_at must be newer
  if (new Date(body.client_updated_at) < new Date(existing.updated_at)) {
    throw new HttpErrorClass(409, 'Stale write');
  }
  
  const now = new Date().toISOString();
  const photoKey = body.photo_key ?? null;
  const attachmentKeys = body.attachment_keys_json ?? null;
  
  await env.DIARY_DB.prepare(`
    UPDATE entries SET
      entry_date=?, raw_content=?, mood=?, title=?, tags=?,
      photo_key=?, attachment_keys_json=?, ai_summary=?,
      energy_score=?, word_count=?, updated_at=?
    WHERE id=?
  `).bind(
    body.date,
    body.body,
    body.mood ?? '',
    body.title ?? '',
    body.tags ?? '',
    photoKey,
    attachmentKeys,
    body.ai_summary ?? null,
    body.energy_score ?? null,
    body.word_count ?? (body.body?.length ?? 0),
    now,
    id
  ).run();
  
  const row = await env.DIARY_DB.prepare(
    'SELECT * FROM entries WHERE id = ?'
  ).bind(id).first<DiaryEntry>();
  
  if (!row) throw new Error('Failed to retrieve updated entry');
  return row;
}

export async function deleteEntry(env: Env, id: number): Promise<void> {
  if (!env.DIARY_DB) {
    throw new Error('DIARY_DB binding not available');
  }
  
  const existing = await env.DIARY_DB.prepare(
    'SELECT id FROM entries WHERE id = ?'
  ).bind(id).first();
  
  if (!existing) throw new HttpErrorClass(404, 'Entry not found');
  
  await env.DIARY_DB.prepare('DELETE FROM entries WHERE id = ?').bind(id).run();
}

export async function getEntry(env: Env, id: number): Promise<DiaryEntry | null> {
  if (!env.DIARY_DB) {
    throw new Error('DIARY_DB binding not available');
  }
  
  const row = await env.DIARY_DB.prepare(
    'SELECT * FROM entries WHERE id = ?'
  ).bind(id).first<DiaryEntry>();
  return row ?? null;
}
