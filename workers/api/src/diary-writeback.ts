// ERP journal → diary-db 回寫(路徑 B 的輕量版,只給 Journal CRUD 用)
// 設計:diary-db 為單一擁有者來源,只有 DIARY_OWNER 的日記會回寫。
//   - 建立:先寫 diary-db 取得整數 id → erp 端用 diary-sync-{uid}-{id} 命名
//     (與 sync.ts 路徑 A 同一套命名,故再同步時不會重複拉)
//   - 編輯/刪除:從 erp id 解析出 diary 整數 id → 同步 diary-db
//   - best-effort:diary-db 寫入失敗時 ERP 本地照常存檔,不阻斷使用者
import * as journal from './journal.js';
import type { Env } from './types.js';
import type { JournalEntry } from '@erp/types';

interface JournalData {
  date: string;
  contentMd: string;
  mood: number | null;
  weather: string | null;
  tags: string[];
}

function ownerId(env: Env): string {
  return env.DIARY_OWNER_USER_ID ?? 'f1e2n5g';
}

/** 只有「擁有者本人 + diary-db 已綁定」時才回寫 */
function writebackEnabled(env: Env, userId: string): boolean {
  return !!env.DIARY_DB && userId === ownerId(env);
}

/** 從 erp journal id 解析出對應的 diary-db 整數 id;非 diary-sync 命名(舊的原生 UUID 條目)回 null */
function diaryIdFromErpId(erpId: string, userId: string): number | null {
  const prefix = `diary-sync-${userId}-`;
  if (!erpId.startsWith(prefix)) return null;
  const n = Number(erpId.slice(prefix.length));
  return Number.isInteger(n) && n > 0 ? n : null;
}

function moodToText(mood: number | null): string {
  return mood == null ? '' : String(mood);
}

/** 寫一筆到 diary-db.entries,回傳新整數 id */
async function insertDiaryEntry(env: Env, data: JournalData): Promise<number> {
  const now = new Date().toISOString();
  const { meta } = await env.DIARY_DB!.prepare(
    `INSERT INTO entries
       (entry_date, raw_content, mood, title, tags, photo_key, attachment_keys_json,
        ai_summary, energy_score, word_count, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      data.date,
      data.contentMd,
      moodToText(data.mood),
      '', // title:erp journal 無標題欄位
      data.tags.join(','),
      null, // photo_key
      null, // attachment_keys_json
      null, // ai_summary
      null, // energy_score
      data.contentMd.length,
      now,
      now,
    )
    .run();
  return meta.last_row_id as number;
}

// === 對外:三個帶回寫的 CRUD ===

export async function createJournalSynced(
  env: Env,
  userId: string,
  data: JournalData,
): Promise<JournalEntry> {
  if (writebackEnabled(env, userId)) {
    try {
      const diaryId = await insertDiaryEntry(env, data);
      const erpId = `diary-sync-${userId}-${diaryId}`;
      return await journal.createJournal(env.DB, userId, data, { id: erpId });
    } catch (e) {
      console.warn(`[diary-writeback] create push failed, local-only fallback: ${String(e)}`);
    }
  }
  return journal.createJournal(env.DB, userId, data);
}

export async function updateJournalSynced(
  env: Env,
  userId: string,
  id: string,
  patch: Partial<Pick<JournalEntry, 'date' | 'contentMd' | 'mood' | 'weather' | 'tags'>>,
): Promise<JournalEntry | null> {
  const updated = await journal.updateJournal(env.DB, userId, id, patch);
  if (updated && writebackEnabled(env, userId)) {
    const diaryId = diaryIdFromErpId(id, userId);
    if (diaryId) {
      try {
        const now = new Date().toISOString();
        await env.DIARY_DB!.prepare(
          `UPDATE entries SET entry_date=?, raw_content=?, mood=?, tags=?, word_count=?, updated_at=? WHERE id=?`
        )
          .bind(
            updated.date,
            updated.contentMd,
            moodToText(updated.mood),
            updated.tags.join(','),
            updated.contentMd.length,
            now,
            diaryId,
          )
          .run();
      } catch (e) {
        console.warn(`[diary-writeback] update push failed (diaryId=${diaryId}): ${String(e)}`);
      }
    }
  }
  return updated;
}

export async function deleteJournalSynced(env: Env, userId: string, id: string): Promise<void> {
  // 先從 id 解析 diary 整數 id(刪除後就拿不到了)
  const diaryId = writebackEnabled(env, userId) ? diaryIdFromErpId(id, userId) : null;
  await journal.deleteJournal(env.DB, userId, id);
  if (diaryId) {
    try {
      await env.DIARY_DB!.prepare('DELETE FROM entries WHERE id=?').bind(diaryId).run();
    } catch (e) {
      console.warn(`[diary-writeback] delete push failed (diaryId=${diaryId}): ${String(e)}`);
    }
  }
}
