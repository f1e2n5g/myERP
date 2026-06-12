// Mirror table CRUD operations
import type { Env } from '../types.js';
import type { MirrorEntry } from './types.js';

export async function getMirrorEntry(env: Env, id: number): Promise<MirrorEntry | null> {
  const row = await env.DB.prepare(
    'SELECT * FROM diary_entries_mirror WHERE id = ?'
  ).bind(id).first<MirrorEntry>();
  return row ?? null;
}

export async function upsertMirrorEntry(env: Env, entry: {
  id: number;
  entry_date: string;
  raw_content: string;
  mood: string;
  title: string;
  tags: string;
  photo_keys_json: string;
  ai_summary: string | null;
  energy_score: number | null;
  word_count: number;
  created_at: string;
  source_updated_at: string;
}): Promise<void> {
  const now = new Date().toISOString();
  await env.DB.prepare(`
    INSERT INTO diary_entries_mirror
      (id, entry_date, raw_content, mood, title, tags, photo_keys_json,
       ai_summary, energy_score, word_count, created_at, source_updated_at, mirrored_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      entry_date = excluded.entry_date,
      raw_content = excluded.raw_content,
      mood = excluded.mood,
      title = excluded.title,
      tags = excluded.tags,
      photo_keys_json = excluded.photo_keys_json,
      ai_summary = excluded.ai_summary,
      energy_score = excluded.energy_score,
      word_count = excluded.word_count,
      created_at = excluded.created_at,
      source_updated_at = excluded.source_updated_at,
      mirrored_at = excluded.mirrored_at
  `).bind(
    entry.id,
    entry.entry_date,
    entry.raw_content,
    entry.mood,
    entry.title,
    entry.tags,
    entry.photo_keys_json,
    entry.ai_summary,
    entry.energy_score,
    entry.word_count,
    entry.created_at,
    entry.source_updated_at,
    now
  ).run();
}

export async function markMirrorDirty(env: Env, id: number): Promise<void> {
  await env.DB.prepare(
    'UPDATE diary_entries_mirror SET is_dirty = 1 WHERE id = ?'
  ).bind(id).run();
}

export async function clearMirrorDirty(env: Env, id: number): Promise<void> {
  await env.DB.prepare(
    'UPDATE diary_entries_mirror SET is_dirty = 0 WHERE id = ?'
  ).bind(id).run();
}

export async function deleteMirrorEntry(env: Env, id: number): Promise<void> {
  await env.DB.prepare(
    'DELETE FROM diary_entries_mirror WHERE id = ?'
  ).bind(id).run();
}

export async function listDirtyMirrors(env: Env, limit = 50): Promise<MirrorEntry[]> {
  const { results } = await env.DB.prepare(
    'SELECT * FROM diary_entries_mirror WHERE is_dirty = 1 LIMIT ?'
  ).bind(limit).all<MirrorEntry>();
  return results ?? [];
}

export async function listMirrorEntries(env: Env, since?: string, limit = 200): Promise<MirrorEntry[]> {
  let sql = 'SELECT * FROM diary_entries_mirror';
  const params: any[] = [];
  
  if (since) {
    sql += ' WHERE mirrored_at > ?';
    params.push(since);
  }
  
  sql += ' ORDER BY entry_date DESC, id DESC LIMIT ?';
  params.push(limit);
  
  const { results } = await env.DB.prepare(sql).bind(...params).all<MirrorEntry>();
  return results ?? [];
}
