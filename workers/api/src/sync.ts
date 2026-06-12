// Diary ↔ ERP journal sync.
// 直接讀 diary-db.entries 投影到 erp-db.journal_entries(跳過 mirror 中間層)。
// 設計重點:全部走 batch SQL(VALUES (?,...), (?,...)),
//   避免 D1 1000 subrequest 限制。177 筆 diary 全量同步只花 ~10 個 D1 請求。
import { getDb, schema, assertUserId } from '@erp/db';
import { eq, and, like } from 'drizzle-orm';
import * as embeddings from './embeddings.js';
import { loadDiarySyncWatermark, saveDiarySyncWatermark } from './systemProfile.js';
import { recordSyncLog } from './diary/log.js';
import type { Env } from './types.js';

// D1 SQL 變數上限 999;ERP 端用 IN(...) 查既有條目時分批,留安全邊界
const IN_CHUNK = 90;

// diary-db.entries 欄位子集
interface DiaryEntryRow {
  id: number;
  entry_date: string;
  raw_content: string | null;
  mood: string | null;
  title: string | null;
  tags: string | null;
  ai_summary: string | null;
  energy_score: number | null;
  word_count: number | null;
  created_at: string;
  updated_at: string;
}

interface JournalRow {
  id: string;
  date: string;
  content_md: string;
  mood: number | null;
  weather: string | null;
  created_at: string;
  updated_at: string;
}

interface TagRow {
  id: string;
  name: string;
}

function parseMood(m: string | null): number | null {
  if (!m) return null;
  const val = parseInt(m, 10);
  if (!isNaN(val) && val >= 1 && val <= 5) return val;
  // 1=很差 2=差 3=普通 4=好 5=很好
  const moodMap: Record<string, number> = {
    // emoji
    '😭': 1, '😢': 1, '😡': 1, '😞': 1, '😨': 1, '🤮': 1, '🤬': 1,
    '😰': 2, '😔': 2, '😟': 2, '😕': 2, '🙁': 2, '😪': 2,
    '😐': 3, '😶': 3, '🤔': 3, '😑': 3, '😶‍🌫️': 3,
    '🙂': 4, '😌': 4, '🤗': 4, '😏': 4, '😉': 4,
    '😊': 5, '😀': 5, '😁': 5, '😂': 5, '🥰': 5, '😍': 5, '🤩': 5, '🥳': 5, '❤️': 5, '😘': 5, '😎': 5,
    // 英文小寫
    'awful': 1, 'terrible': 1, 'crying': 1, 'angry': 1, 'furious': 1, 'rage': 1, 'devastated': 1,
    'bad': 2, 'sad': 2, 'down': 2, 'stressed': 2, 'tired': 2, 'anxious': 2, 'worried': 2, 'sick': 2, 'lonely': 2,
    'ok': 3, 'okay': 3, 'meh': 3, 'neutral': 3, 'normal': 3, 'fine': 3, 'alright': 3, 'calm': 3,
    'good': 4, 'nice': 4, 'pleasant': 4, 'content': 4, 'glad': 4, 'relaxed': 4, 'productive': 4,
    'great': 5, 'amazing': 5, 'awesome': 5, 'fantastic': 5, 'love': 5, 'happy': 5, 'excited': 5, 'joyful': 5, 'proud': 5, 'grateful': 5, 'blessed': 5, 'energetic': 5,
  };
  return moodMap[m.trim().toLowerCase()] ?? null;
}

export async function syncExternalDiaries(
  d1: D1Database,
  diaryD1: D1Database,
  env: Env,
  userId: string,
  ctx?: any,
  opts: { fullResync?: boolean } = {}
): Promise<{
  success: boolean;
  syncedCount: number;
  updatedCount: number;
  scanned: number;
  watermark: string;
  incremental: boolean;
}> {
  const uid = assertUserId(userId);
  const db = getDb(d1);

  // 0. 讀同步水位(fullResync 時忽略,從 epoch 全量重跑)
  const since = opts.fullResync ? '1970-01-01T00:00:00.000Z' : await loadDiarySyncWatermark(d1, uid);
  const incremental = since !== '1970-01-01T00:00:00.000Z';

  // 1. 只撈 updated_at >= 水位 的 diary 條目(增量);用 >= 是因為同一時間戳可能有多筆,
  //    邊界條目被重掃時下方 diff 會自動去重(內容/時間未變 → 不寫入)
  const { results: rawEntries } = await diaryD1
    .prepare(
      `SELECT id, entry_date, raw_content, mood, title, tags, ai_summary, energy_score, word_count, created_at, updated_at
       FROM entries WHERE updated_at >= ? ORDER BY id ASC`
    )
    .bind(since)
    .all<DiaryEntryRow>();

  if (!rawEntries || rawEntries.length === 0) {
    return { success: true, syncedCount: 0, updatedCount: 0, scanned: 0, watermark: since, incremental };
  }

  // 2. 只查候選 ID 對應的既有 journal_entries(分批 IN,避免全表掃描 + 變數上限)
  const candidateIds = rawEntries.map((r) => `diary-sync-${uid}-${r.id}`);
  const existingById = new Map<string, JournalRow>();
  for (let i = 0; i < candidateIds.length; i += IN_CHUNK) {
    const slice = candidateIds.slice(i, i + IN_CHUNK);
    const placeholders = slice.map(() => '?').join(', ');
    const { results } = await d1
      .prepare(
        `SELECT id, date, content_md, mood, weather, created_at, updated_at
         FROM journal_entries
         WHERE user_id = ? AND id IN (${placeholders})`
      )
      .bind(uid, ...slice)
      .all<JournalRow>();
    for (const row of results ?? []) {
      existingById.set(row.id, row);
    }
  }

  // 3. 一次 SELECT 撈 erp-db 該 user 既有 tags
  const { results: existingTags } = await d1
    .prepare('SELECT id, name FROM tags WHERE user_id = ?')
    .bind(uid)
    .all<TagRow>();

  const tagByName = new Map<string, string>();
  for (const t of existingTags ?? []) {
    tagByName.set(t.name, t.id);
  }

  // 4. 計算 diff
  const toInsert: DiaryEntryRow[] = [];
  const toUpdate: { row: DiaryEntryRow; entryId: string }[] = [];
  const tagsToCreate = new Set<string>();
  const tagLinks: { entryId: string; tagName: string }[] = [];

  for (const row of rawEntries) {
    const entryId = `diary-sync-${uid}-${row.id}`;
    const existing = existingById.get(entryId);

    if (!existing) {
      toInsert.push(row);
    } else {
      // 更新條件任一成立:
      //  1. diary-db 端 updated_at 較新
      //  2. 現有 mood 為 null 但 source mood 對照後非 null(對照表擴充後可回填)
      //  3. 現有 content_md 與 source raw_content 不同
      const sourceUpdated = new Date(row.updated_at).getTime();
      const existingUpdated = new Date(existing.updated_at ?? 0).getTime();
      const newMood = parseMood(row.mood);
      const moodImproved = existing.mood == null && newMood != null;
      const contentChanged = (existing.content_md ?? '') !== (row.raw_content ?? '');
      if (sourceUpdated > existingUpdated || moodImproved || contentChanged) {
        toUpdate.push({ row, entryId });
      }
    }

    if (row.tags) {
      const tagList = row.tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      for (const t of tagList) {
        tagLinks.push({ entryId, tagName: t });
        if (!tagByName.has(t)) tagsToCreate.add(t);
      }
    }
  }

  // 5. batch INSERT 缺失的 tags(一次 SQL)
  const newTagIds: { name: string; id: string }[] = [];
  if (tagsToCreate.size > 0) {
    const tagValues: string[] = [];
    const tagParams: (string | null)[] = [];
    for (const name of tagsToCreate) {
      const id = crypto.randomUUID();
      newTagIds.push({ name, id });
      tagByName.set(name, id);
      tagValues.push('(?, ?, ?, NULL)');
      tagParams.push(id, uid, name);
    }
    await d1
      .prepare(
        `INSERT OR IGNORE INTO tags (id, user_id, name, color) VALUES ${tagValues.join(', ')}`
      )
      .bind(...tagParams)
      .run();
  }

  // 6. batch INSERT 新的 journal_entries(一次 SQL)
  if (toInsert.length > 0) {
    const values: string[] = [];
    const params: (string | number | null)[] = [];
    for (const row of toInsert) {
      const entryId = `diary-sync-${uid}-${row.id}`;
      values.push('(?, ?, ?, ?, ?, ?, ?, ?)');
      params.push(
        entryId,
        uid,
        row.entry_date,
        row.raw_content ?? '',
        parseMood(row.mood),
        null, // weather
        row.created_at,
        row.updated_at
      );
    }
    await d1
      .prepare(
        `INSERT OR IGNORE INTO journal_entries
         (id, user_id, date, content_md, mood, weather, created_at, updated_at)
         VALUES ${values.join(', ')}`
      )
      .bind(...params)
      .run();
  }

  // 7. batch UPDATE 變更的 journal_entries — 用單條 CASE WHEN batch 一次完成
  //    (原版每筆一條 UPDATE 對 N 筆更新產生 N 個 D1 RPC,這裡壓成 1 個)
  if (toUpdate.length > 0) {
    const updateStart = Date.now();
    // 每個欄位各自一組 WHEN...THEN,4 組 = 4 欄位
    const dateCases: string[] = [];
    const contentCases: string[] = [];
    const moodCases: string[] = [];
    const updatedAtCases: string[] = [];
    const params: (string | number | null)[] = [];
    for (const { row, entryId } of toUpdate) {
      dateCases.push('WHEN id = ? THEN ?');
      params.push(entryId, row.entry_date);
      contentCases.push('WHEN id = ? THEN ?');
      params.push(entryId, row.raw_content ?? '');
      moodCases.push('WHEN id = ? THEN ?');
      params.push(entryId, parseMood(row.mood));
      updatedAtCases.push('WHEN id = ? THEN ?');
      params.push(entryId, row.updated_at);
    }
    const idPlaceholders = toUpdate.map(() => '?').join(', ');
    const finalParams: (string | number | null)[] = [
      ...params,
      ...toUpdate.map((u) => u.entryId),
      uid,
    ];
    await d1
      .prepare(
        `UPDATE journal_entries
         SET date = CASE ${dateCases.join(' ')} END,
             content_md = CASE ${contentCases.join(' ')} END,
             mood = CASE ${moodCases.join(' ')} END,
             updated_at = CASE ${updatedAtCases.join(' ')} END
         WHERE user_id = ? AND id IN (${idPlaceholders})`
      )
      .bind(...finalParams)
      .run();
    // 觀察:每個 user 一次 sync 一筆(不每個 entry 都記,避免日誌暴增)
    await recordSyncLog(env, null, 'update_batch', 'to_erp', 'ok', Date.now() - updateStart, `updated=${toUpdate.length}`).catch(() => {});
  }

  // 8. batch INSERT 缺失的 journal_entry_tags(去重後一次 SQL)
  //    先撈現有的 links,差集才 insert(避免 PRIMARY KEY conflict)
  const entryIds = Array.from(new Set(tagLinks.map((l) => l.entryId)));
  let existingLinks = new Set<string>();
  if (entryIds.length > 0) {
    const placeholders = entryIds.map(() => '?').join(', ');
    const { results } = await d1
      .prepare(
        `SELECT entry_id, tag_id FROM journal_entry_tags WHERE user_id = ? AND entry_id IN (${placeholders})`
      )
      .bind(uid, ...entryIds)
      .all<{ entry_id: string; tag_id: string }>();
    for (const r of results ?? []) {
      existingLinks.add(`${r.entry_id}|${r.tag_id}`);
    }
  }

  const newLinks: { entryId: string; tagId: string }[] = [];
  for (const { entryId, tagName } of tagLinks) {
    const tagId = tagByName.get(tagName);
    if (!tagId) continue;
    const key = `${entryId}|${tagId}`;
    if (existingLinks.has(key)) continue;
    existingLinks.add(key);
    newLinks.push({ entryId, tagId });
  }

  // batch INSERT(每批 50 筆避免 SQL 太長)— 維持現有策略(已是最優)
  const BATCH = 50;
  for (let i = 0; i < newLinks.length; i += BATCH) {
    const slice = newLinks.slice(i, i + BATCH);
    const values = slice.map(() => '(?, ?, ?)').join(', ');
    const params = slice.flatMap((l) => [uid, l.entryId, l.tagId]);
    await d1
      .prepare(
        `INSERT OR IGNORE INTO journal_entry_tags (user_id, entry_id, tag_id) VALUES ${values}`
      )
      .bind(...params)
      .run();
  }

  // 9. Embed 背景(全部一起 waitUntil)
  if (ctx?.waitUntil) {
    const allEntryIds = [
      ...toInsert.map((r) => `diary-sync-${uid}-${r.id}`),
      ...toUpdate.map((u) => u.entryId),
    ];
    ctx.waitUntil(
      Promise.allSettled(
        allEntryIds.map((id) =>
          embeddings.syncJournalEntry(d1, env, uid, id).catch((e) => {
            console.warn(`[sync] embed failed for ${id}: ${String(e)}`);
          })
        )
      )
    );
  }

  // 10. 推進水位:取本批 updated_at 最大值(只前進,不回退)
  let newWatermark = since;
  for (const row of rawEntries) {
    if (row.updated_at && row.updated_at > newWatermark) newWatermark = row.updated_at;
  }
  if (newWatermark > since) {
    await saveDiarySyncWatermark(d1, uid, newWatermark).catch((e) =>
      console.warn(`[sync] saveDiarySyncWatermark failed: ${String(e)}`)
    );
  }

  return {
    success: true,
    syncedCount: toInsert.length,
    updatedCount: toUpdate.length,
    scanned: rawEntries.length,
    watermark: newWatermark,
    incremental,
  };
}

export async function runScheduledSync(env: Env, ctx?: any): Promise<void> {
  const d1 = env.DB;
  const diaryD1 = env.DIARY_DB;
  if (!d1 || !diaryD1) return;

  // diary-db.entries 是「本機開發者」的外部日記 source of truth,
  // 沒有 user 維度區分,所以只 sync 給單一擁有者 DIARY_OWNER_USER_ID
  // (預設 'f1e2n5g' 對應 X-Dev-User 短路的 dev 本機使用者)
  const ownerId = (env as Env).DIARY_OWNER_USER_ID ?? 'f1e2n5g';

  try {
    const res = await syncExternalDiaries(d1, diaryD1, env, ownerId, ctx);
    console.log(
      `[scheduled-sync] owner=${ownerId} scanned=${res.scanned} inserted=${res.syncedCount} updated=${res.updatedCount}`
    );
  } catch (e) {
    console.error(`[scheduled-sync] Failed to sync for owner ${ownerId}:`, e);
  }
}
