import { getDb, schema, assertUserId } from '@erp/db';
import { eq, and } from 'drizzle-orm';
import * as embeddings from './embeddings.js';
import type { Env } from './types.js';

interface MirrorDiary {
  id: number;
  entry_date: string;
  raw_content: string | null;
  mood: string | null;
  tags: string | null;
  created_at: string;
  source_updated_at: string;
}

function parseMood(m: string | null): number | null {
  if (!m) return null;
  const val = parseInt(m, 10);
  if (!isNaN(val)) return val;
  const moodMap: Record<string, number> = {
    '😭': 1, '😢': 1, '😡': 1,
    '😰': 2, '😔': 2,
    '😐': 3, '🙂': 4,
    '😊': 5, '😀': 5, '❤️': 5
  };
  return moodMap[m.trim()] ?? null;
}

export async function syncExternalDiaries(
  d1: D1Database,
  diaryD1: D1Database,
  env: Env,
  userId: string,
  ctx?: any
): Promise<{ success: boolean; syncedCount: number }> {
  const uid = assertUserId(userId);
  const db = getDb(d1);

  // 1. Fetch entries from local mirror table (diary_entries_mirror)
  const { results: rawEntries } = await d1.prepare("SELECT * FROM diary_entries_mirror").all<MirrorDiary>();
  if (!rawEntries || rawEntries.length === 0) {
    return { success: true, syncedCount: 0 };
  }

  let syncedCount = 0;
  for (const row of rawEntries) {
    const entryId = `diary-sync-${row.id}`;
    const date = row.entry_date;
    const content = row.raw_content || '';
    const moodVal = parseMood(row.mood);
    const weatherVal = null; // mirror table doesn't have weather
    const createdAt = row.created_at;
    const updatedAt = row.source_updated_at;

    // Check if entry already exists
    const existing = await db
      .select()
      .from(schema.journalEntries)
      .where(and(eq(schema.journalEntries.id, entryId), eq(schema.journalEntries.userId, uid)))
      .get();

    if (existing) {
      // Update entry if changed
      await db
        .update(schema.journalEntries)
        .set({
          date,
          contentMd: content,
          mood: moodVal,
          weather: weatherVal,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(schema.journalEntries.id, entryId));
    } else {
      // Insert new entry
      await db
        .insert(schema.journalEntries)
        .values({
          id: entryId,
          userId: uid,
          date,
          contentMd: content,
          mood: moodVal,
          weather: weatherVal,
          createdAt,
          updatedAt,
        });
      syncedCount++;
    }

    // Process tags
    if (row.tags) {
      const tagList = row.tags.split(',').map((t) => t.trim()).filter(Boolean);
      for (const t of tagList) {
        // Find or create tag
        let tagRow = await db
          .select()
          .from(schema.tags)
          .where(and(eq(schema.tags.userId, uid), eq(schema.tags.name, t)))
          .get();
        let tagId: string;
        if (tagRow) {
          tagId = tagRow.id;
        } else {
          tagId = crypto.randomUUID();
          await db.insert(schema.tags).values({ id: tagId, userId: uid, name: t, color: null });
        }

        // Associate tag
        await db
          .insert(schema.journalEntryTags)
          .values({
            userId: uid,
            entryId,
            tagId,
          })
          .onConflictDoNothing();
      }
    }

    // Embed content for search in the background (prevent timeout)
    if (ctx) {
      ctx.waitUntil(
        embeddings.syncJournalEntry(d1, env, uid, entryId).catch((e) => {
          console.warn(`[sync] failed to embed synced diary ${entryId}: ${String(e)}`);
        })
      );
    } else {
      embeddings.syncJournalEntry(d1, env, uid, entryId).catch((e) => {
        console.warn(`[sync] failed to embed synced diary ${entryId}: ${String(e)}`);
      });
    }
  }

  return { success: true, syncedCount };
}

export async function runScheduledSync(env: Env, ctx?: any): Promise<void> {
  const d1 = env.DB;
  const diaryD1 = env.DIARY_DB;
  if (!d1 || !diaryD1) return;

  const db = getDb(d1);
  const usersList = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.isSystem, 0))
    .all();

  for (const user of usersList) {
    if (user.id === 'anonymous') continue; // Skip dev dummy user
    try {
      await syncExternalDiaries(d1, diaryD1, env, user.id, ctx);
    } catch (e) {
      console.error(`[scheduled-sync] Failed to sync for user ${user.id}:`, e);
    }
  }
}
