// M1.3: embeddings 同步與語意搜尋,所有路徑收 userId
// 設計原則:AI/MEMORY 沒綁定時優雅降級(不報錯,只跳過)

import { getDb, schema, assertUserId } from '@erp/db';
import { eq } from 'drizzle-orm';
import {
  hasEmbeddings,
  upsertVector,
  deleteVector,
  semanticSearch,
  type EmbeddingDeps,
  type VectorMatch,
} from '@erp/core';
import type { SearchHit } from '@erp/types';
import * as journalRepo from './journal.js';
import type { Env } from './types.js';

function deps(env: Env): EmbeddingDeps | null {
  if (!hasEmbeddings(env)) return null;
  return { ai: env.AI!, memory: env.MEMORY! };
}

// === 同步(journal/note 寫入/更新時呼叫) ===

export async function syncJournalEntry(
  d1: D1Database,
  env: Env,
  userId: string,
  id: string,
): Promise<void> {
  const uid = assertUserId(userId);
  const d = deps(env);
  if (!d) return;
  const entry = await journalRepo.getJournalEntryForSync(d1, uid, id);
  if (!entry) {
    await deleteVector(d.memory, 'journal', id);
    return;
  }
  const tags = entry.tags.length > 0 ? `[${entry.tags.join(', ')}]\n` : '';
  const text = `${entry.date}\n${tags}${entry.contentMd}`;
  try {
    await upsertVector(d, {
      source: 'journal',
      id: entry.id,
      userId: uid,
      text,
      title: entry.date,
      snippet: entry.contentMd,
      ts: entry.updatedAt,
    });
  } catch (e) {
    console.warn(`[embeddings] syncJournal ${id} failed: ${String(e)}`);
  }
}

export async function syncNote(
  d1: D1Database,
  env: Env,
  userId: string,
  id: string,
): Promise<void> {
  const uid = assertUserId(userId);
  const d = deps(env);
  if (!d) return;
  const note = await journalRepo.getNoteForSync(d1, uid, id);
  if (!note) {
    await deleteVector(d.memory, 'note', id);
    return;
  }
  const tags = note.tags.length > 0 ? `[${note.tags.join(', ')}]\n` : '';
  const text = `${note.title}\n${tags}${note.contentMd}`;
  try {
    await upsertVector(d, {
      source: 'note',
      id: note.id,
      userId: uid,
      text,
      title: note.title,
      snippet: note.contentMd,
      ts: note.updatedAt,
    });
  } catch (e) {
    console.warn(`[embeddings] syncNote ${id} failed: ${String(e)}`);
  }
}

export async function removeJournalEntry(env: Env, id: string): Promise<void> {
  const d = deps(env);
  if (!d) return;
  try {
    await deleteVector(d.memory, 'journal', id);
  } catch (e) {
    console.warn(`[embeddings] removeJournal ${id} failed: ${String(e)}`);
  }
}

export async function removeNote(env: Env, id: string): Promise<void> {
  const d = deps(env);
  if (!d) return;
  try {
    await deleteVector(d.memory, 'note', id);
  } catch (e) {
    console.warn(`[embeddings] removeNote ${id} failed: ${String(e)}`);
  }
}

// === 搜尋(給前端用,自動回填原始資料) ===

function toSearchHit(m: VectorMatch, d1: D1Database, userId: string): Promise<SearchHit> {
  const uid = assertUserId(userId);
  if (m.source === 'journal') {
    return (async () => {
      const entry = await journalRepo.getJournalEntryForSync(d1, uid, m.id);
      return {
        id: m.id,
        source: 'journal' as const,
        title: m.title,
        snippet: m.snippet,
        score: m.score,
        date: entry?.date ?? m.title,
        url: `/journal#${m.id}`,
      };
    })();
  }
  return (async () => {
    const note = await journalRepo.getNoteForSync(d1, uid, m.id);
    return {
      id: m.id,
      source: 'note' as const,
      title: note?.title ?? m.title,
      snippet: m.snippet,
      score: m.score,
      date: note?.updatedAt ?? m.ts,
      url: `/notes#${m.id}`,
    };
  })();
}

export async function search(
  d1: D1Database,
  env: Env,
  userId: string,
  query: string,
  opts: { topK?: number; source?: 'journal' | 'note' } = {},
): Promise<SearchHit[]> {
  const uid = assertUserId(userId);
  const d = deps(env);
  if (!d) return [];
  if (!query.trim()) return [];
  const matches = await semanticSearch(d, query, { ...opts, userId: uid });
  return Promise.all(matches.map((m) => toSearchHit(m, d1, uid)));
}

// === RAG 組裝:給 AI 助理用的 context 字串 ===

export async function buildRagContext(
  d1: D1Database,
  env: Env,
  userId: string,
  query: string,
  opts: { topK?: number; maxChars?: number } = {},
): Promise<string | null> {
  const uid = assertUserId(userId);
  const topK = opts.topK ?? 6;
  const maxChars = opts.maxChars ?? 3000;
  const d = deps(env);
  if (!d) return null;
  if (!query.trim()) return null;

  const matches = await semanticSearch(d, query, { topK, userId: uid });
  if (matches.length === 0) return null;

  // 過濾掉太低的分數(< 0.5 通常不相關)
  const relevant = matches.filter((m) => m.score >= 0.5);
  if (relevant.length === 0) return null;

  // 格式化片段
  const blocks: string[] = [];
  let used = 0;
  for (const m of relevant) {
    if (used >= maxChars) break;
    const header = `[${m.source === 'journal' ? '日記' : '筆記'}] ${m.title} (score=${m.score.toFixed(2)})`;
    const body = m.snippet;
    const block = `${header}\n${body}`;
    blocks.push(block);
    used += block.length + 2;
  }
  return `以下是與使用者問題最相關的個人資料片段(語意搜尋):\n\n${blocks.join('\n\n')}`;
}

// === 一次性補embed(給管理員手動觸發或遷移用) ===

export async function rebuildAllEmbeddings(
  d1: D1Database,
  env: Env,
  userId: string,
): Promise<{
  journal: number;
  note: number;
  errors: string[];
}> {
  const uid = assertUserId(userId);
  const d = deps(env);
  const result = { journal: 0, note: 0, errors: [] as string[] };
  if (!d) {
    result.errors.push('AI/MEMORY not bound');
    return result;
  }

  try {
    const allJournal = await journalRepo.listAllJournalForSync(d1, uid);
    for (const e of allJournal) {
      try {
        await syncJournalEntry(d1, env, uid, e.id);
        result.journal += 1;
      } catch (err) {
        result.errors.push(`journal ${e.id}: ${String(err)}`);
      }
    }
  } catch (err) {
    result.errors.push(`list journal: ${String(err)}`);
  }

  try {
    const allNotes = await journalRepo.listAllNotesForSync(d1, uid);
    for (const n of allNotes) {
      try {
        await syncNote(d1, env, uid, n.id);
        result.note += 1;
      } catch (err) {
        result.errors.push(`note ${n.id}: ${String(err)}`);
      }
    }
  } catch (err) {
    result.errors.push(`list note: ${String(err)}`);
  }

  return result;
}
