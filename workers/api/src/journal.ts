// M1.3: journal / notes / files / tags repo,所有 query 帶 userId
// R2 object key 改為 ${userId}/${linkedModule}/${id}-${filename}(per-user namespace)
import { getDb, schema, assertUserId } from '@erp/db';
import { eq, like, or, desc, inArray, and } from 'drizzle-orm';
import { normalizeTag } from '@erp/core';
import type { JournalEntry, Note, Tag, FileMeta, FileUploadUrl } from '@erp/types';

// === Tags (per-user,UNIQUE(user_id, name)) ===
async function getOrCreateTag(
  d1: D1Database,
  userId: string,
  name: string,
): Promise<Tag> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const norm = normalizeTag(name);
  const existing = await db
    .select()
    .from(schema.tags)
    .where(and(eq(schema.tags.userId, uid), eq(schema.tags.name, norm)))
    .get();
  if (existing) return { id: existing.id, name: existing.name, color: existing.color };
  const id = crypto.randomUUID();
  await db.insert(schema.tags).values({ id, userId: uid, name: norm, color: null });
  return { id, name: norm, color: null };
}

// === 給 embeddings 同步用的 helper(直接從 DB 抓單筆/全部,繞過 listJournal 的 limit) ===

export async function getJournalEntryForSync(
  d1: D1Database,
  userId: string,
  id: string,
): Promise<JournalEntry | null> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const row = await db
    .select()
    .from(schema.journalEntries)
    .where(and(eq(schema.journalEntries.userId, uid), eq(schema.journalEntries.id, id)))
    .get();
  if (!row) return null;
  return (await enrichJournal(d1, uid, [row]))[0] ?? null;
}

export async function listAllJournalForSync(
  d1: D1Database,
  userId: string,
): Promise<JournalEntry[]> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const rows = await db
    .select()
    .from(schema.journalEntries)
    .where(eq(schema.journalEntries.userId, uid))
    .orderBy(desc(schema.journalEntries.date))
    .all();
  return enrichJournal(d1, uid, rows);
}

export async function getNoteForSync(
  d1: D1Database,
  userId: string,
  id: string,
): Promise<Note | null> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const row = await db
    .select()
    .from(schema.notes)
    .where(and(eq(schema.notes.userId, uid), eq(schema.notes.id, id)))
    .get();
  if (!row) return null;
  return (await enrichNotes(d1, uid, [row]))[0] ?? null;
}

export async function listAllNotesForSync(
  d1: D1Database,
  userId: string,
): Promise<Note[]> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const rows = await db
    .select()
    .from(schema.notes)
    .where(eq(schema.notes.userId, uid))
    .orderBy(desc(schema.notes.updatedAt))
    .all();
  return enrichNotes(d1, uid, rows);
}

// === Journal ===
export async function listJournal(
  d1: D1Database,
  userId: string,
  opts: { q?: string; limit?: number } = {},
): Promise<JournalEntry[]> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const limit = opts.limit ?? 100;
  const baseWhere = eq(schema.journalEntries.userId, uid);
  let rows;
  if (opts.q) {
    rows = await db
      .select()
      .from(schema.journalEntries)
      .where(and(baseWhere, like(schema.journalEntries.contentMd, `%${opts.q}%`)))
      .orderBy(desc(schema.journalEntries.date))
      .limit(limit)
      .all();
  } else {
    rows = await db
      .select()
      .from(schema.journalEntries)
      .where(baseWhere)
      .orderBy(desc(schema.journalEntries.date))
      .limit(limit)
      .all();
  }
  return enrichJournal(d1, uid, rows);
}

export async function createJournal(
  d1: D1Database,
  userId: string,
  data: { date: string; contentMd: string; mood: number | null; weather: string | null; tags: string[] },
  opts: { id?: string } = {},
): Promise<JournalEntry> {
  const uid = assertUserId(userId);
  // opts.id:回寫 diary-db 時用 diary-sync-{uid}-{diaryId} 命名,讓 path A 認得是同一筆
  const id = opts.id ?? crypto.randomUUID();
  const db = getDb(d1);
  await db.insert(schema.journalEntries).values({
    id,
    userId: uid,
    date: data.date,
    contentMd: data.contentMd,
    mood: data.mood,
    weather: data.weather,
  });
  for (const t of data.tags) {
    const tag = await getOrCreateTag(d1, uid, t);
    await db
      .insert(schema.journalEntryTags)
      .values({ userId: uid, entryId: id, tagId: tag.id })
      .onConflictDoNothing();
  }
  return {
    id,
    date: data.date,
    contentMd: data.contentMd,
    mood: data.mood,
    weather: data.weather,
    tags: data.tags.map(normalizeTag),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export async function updateJournal(
  d1: D1Database,
  userId: string,
  id: string,
  patch: Partial<Pick<JournalEntry, 'date' | 'contentMd' | 'mood' | 'weather' | 'tags'>>,
): Promise<JournalEntry | null> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const now = new Date().toISOString();
  const updates: Record<string, unknown> = { updatedAt: now };
  if (patch.date !== undefined) updates.date = patch.date;
  if (patch.contentMd !== undefined) updates.contentMd = patch.contentMd;
  if (patch.mood !== undefined) updates.mood = patch.mood;
  if (patch.weather !== undefined) updates.weather = patch.weather;
  const r = await db
    .update(schema.journalEntries)
    .set(updates)
    .where(and(eq(schema.journalEntries.userId, uid), eq(schema.journalEntries.id, id)))
    .run();
  if (r.meta.changes === 0) return null;
  if (patch.tags !== undefined) {
    await db
      .delete(schema.journalEntryTags)
      .where(and(eq(schema.journalEntryTags.userId, uid), eq(schema.journalEntryTags.entryId, id)));
    for (const t of patch.tags) {
      const tag = await getOrCreateTag(d1, uid, t);
      await db
        .insert(schema.journalEntryTags)
        .values({ userId: uid, entryId: id, tagId: tag.id })
        .onConflictDoNothing();
    }
  }
  const row = await db
    .select()
    .from(schema.journalEntries)
    .where(and(eq(schema.journalEntries.userId, uid), eq(schema.journalEntries.id, id)))
    .get();
  if (!row) return null;
  return (await enrichJournal(d1, uid, [row]))[0]!;
}

export async function deleteJournal(d1: D1Database, userId: string, id: string): Promise<void> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  await db
    .delete(schema.journalEntries)
    .where(and(eq(schema.journalEntries.userId, uid), eq(schema.journalEntries.id, id)));
}

async function enrichJournal(
  d1: D1Database,
  userId: string,
  rows: (typeof schema.journalEntries.$inferSelect)[],
): Promise<JournalEntry[]> {
  if (rows.length === 0) return [];
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const ids = rows.map((r) => r.id);
  
  const joins: (typeof schema.journalEntryTags.$inferSelect)[] = [];
  const chunkSize = 50;
  for (let i = 0; i < ids.length; i += chunkSize) {
    const chunkIds = ids.slice(i, i + chunkSize);
    const chunkJoins = await db
      .select()
      .from(schema.journalEntryTags)
      .where(and(eq(schema.journalEntryTags.userId, uid), inArray(schema.journalEntryTags.entryId, chunkIds)))
      .all();
    joins.push(...chunkJoins);
  }

  const tagIds = [...new Set(joins.map((j) => j.tagId))];
  const tagRows: (typeof schema.tags.$inferSelect)[] = [];
  if (tagIds.length > 0) {
    for (let i = 0; i < tagIds.length; i += chunkSize) {
      const chunkTagIds = tagIds.slice(i, i + chunkSize);
      const chunkTags = await db
        .select()
        .from(schema.tags)
        .where(and(eq(schema.tags.userId, uid), inArray(schema.tags.id, chunkTagIds)))
        .all();
      tagRows.push(...chunkTags);
    }
  }

  const tagMap = new Map(tagRows.map((t) => [t.id, t.name]));
  const tagsByEntry = new Map<string, string[]>();
  for (const j of joins) {
    const arr = tagsByEntry.get(j.entryId) ?? [];
    const name = tagMap.get(j.tagId);
    if (name) arr.push(name);
    tagsByEntry.set(j.entryId, arr);
  }
  return rows.map((r) => ({
    id: r.id,
    date: r.date,
    contentMd: r.contentMd,
    mood: r.mood,
    weather: r.weather,
    tags: tagsByEntry.get(r.id) ?? [],
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  }));
}

// === Notes ===
export async function listNotes(
  d1: D1Database,
  userId: string,
  opts: { q?: string; limit?: number } = {},
): Promise<Note[]> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const limit = opts.limit ?? 100;
  const baseWhere = eq(schema.notes.userId, uid);
  let rows;
  if (opts.q) {
    rows = await db
      .select()
      .from(schema.notes)
      .where(
        and(
          baseWhere,
          or(like(schema.notes.title, `%${opts.q}%`), like(schema.notes.contentMd, `%${opts.q}%`)),
        ),
      )
      .orderBy(desc(schema.notes.updatedAt))
      .limit(limit)
      .all();
  } else {
    rows = await db
      .select()
      .from(schema.notes)
      .where(baseWhere)
      .orderBy(desc(schema.notes.updatedAt))
      .limit(limit)
      .all();
  }
  return enrichNotes(d1, uid, rows);
}

export async function createNote(
  d1: D1Database,
  userId: string,
  data: { title: string; contentMd: string; tags: string[] },
): Promise<Note> {
  const uid = assertUserId(userId);
  const id = crypto.randomUUID();
  const db = getDb(d1);
  await db.insert(schema.notes).values({ id, userId: uid, title: data.title, contentMd: data.contentMd });
  for (const t of data.tags) {
    const tag = await getOrCreateTag(d1, uid, t);
    await db
      .insert(schema.noteTags)
      .values({ userId: uid, noteId: id, tagId: tag.id })
      .onConflictDoNothing();
  }
  return {
    id,
    title: data.title,
    contentMd: data.contentMd,
    tags: data.tags.map(normalizeTag),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export async function updateNote(
  d1: D1Database,
  userId: string,
  id: string,
  patch: Partial<Pick<Note, 'title' | 'contentMd' | 'tags'>>,
): Promise<Note | null> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const now = new Date().toISOString();
  const updates: Record<string, unknown> = { updatedAt: now };
  if (patch.title !== undefined) updates.title = patch.title;
  if (patch.contentMd !== undefined) updates.contentMd = patch.contentMd;
  const r = await db
    .update(schema.notes)
    .set(updates)
    .where(and(eq(schema.notes.userId, uid), eq(schema.notes.id, id)))
    .run();
  if (r.meta.changes === 0) return null;
  if (patch.tags !== undefined) {
    await db
      .delete(schema.noteTags)
      .where(and(eq(schema.noteTags.userId, uid), eq(schema.noteTags.noteId, id)));
    for (const t of patch.tags) {
      const tag = await getOrCreateTag(d1, uid, t);
      await db
        .insert(schema.noteTags)
        .values({ userId: uid, noteId: id, tagId: tag.id })
        .onConflictDoNothing();
    }
  }
  const row = await db
    .select()
    .from(schema.notes)
    .where(and(eq(schema.notes.userId, uid), eq(schema.notes.id, id)))
    .get();
  if (!row) return null;
  return (await enrichNotes(d1, uid, [row]))[0]!;
}

export async function deleteNote(d1: D1Database, userId: string, id: string): Promise<void> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  await db.delete(schema.notes).where(and(eq(schema.notes.userId, uid), eq(schema.notes.id, id)));
}

async function enrichNotes(
  d1: D1Database,
  userId: string,
  rows: (typeof schema.notes.$inferSelect)[],
): Promise<Note[]> {
  if (rows.length === 0) return [];
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const ids = rows.map((r) => r.id);
  
  const joins: (typeof schema.noteTags.$inferSelect)[] = [];
  const chunkSize = 50;
  for (let i = 0; i < ids.length; i += chunkSize) {
    const chunkIds = ids.slice(i, i + chunkSize);
    const chunkJoins = await db
      .select()
      .from(schema.noteTags)
      .where(and(eq(schema.noteTags.userId, uid), inArray(schema.noteTags.noteId, chunkIds)))
      .all();
    joins.push(...chunkJoins);
  }

  const tagIds = [...new Set(joins.map((j) => j.tagId))];
  const tagRows: (typeof schema.tags.$inferSelect)[] = [];
  if (tagIds.length > 0) {
    for (let i = 0; i < tagIds.length; i += chunkSize) {
      const chunkTagIds = tagIds.slice(i, i + chunkSize);
      const chunkTags = await db
        .select()
        .from(schema.tags)
        .where(and(eq(schema.tags.userId, uid), inArray(schema.tags.id, chunkTagIds)))
        .all();
      tagRows.push(...chunkTags);
    }
  }

  const tagMap = new Map(tagRows.map((t) => [t.id, t.name]));
  const tagsByNote = new Map<string, string[]>();
  for (const j of joins) {
    const arr = tagsByNote.get(j.noteId) ?? [];
    const name = tagMap.get(j.tagId);
    if (name) arr.push(name);
    tagsByNote.set(j.noteId, arr);
  }
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    contentMd: r.contentMd,
    tags: tagsByNote.get(r.id) ?? [],
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  }));
}

// === Files (R2:per-user namespace) ===
export async function createFileUploadUrl(
  d1: D1Database,
  userId: string,
  data: {
    filename: string;
    mime: string;
    size: number;
    linkedModule?: string;
    linkedId?: string;
    tags?: string[];
  },
): Promise<FileUploadUrl> {
  const uid = assertUserId(userId);
  const id = crypto.randomUUID();
  const db = getDb(d1);
  // M1.3:R2 object key 改為 ${userId}/${linkedModule}/${id}-${filename}
  // 既有資料(無 userId 前綴)需由 scripts/migrate-0006.ts 一次 copy 過去
  const r2Key = `${uid}/${data.linkedModule ?? 'misc'}/${id}-${data.filename}`;
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  await db.insert(schema.files).values({
    id,
    userId: uid,
    r2Key,
    filename: data.filename,
    mime: data.mime,
    size: data.size,
    linkedModule: data.linkedModule ?? null,
    linkedId: data.linkedId ?? null,
  });
  for (const t of data.tags ?? []) {
    const tag = await getOrCreateTag(d1, uid, t);
    await db
      .insert(schema.fileTags)
      .values({ userId: uid, fileId: id, tagId: tag.id })
      .onConflictDoNothing();
  }
  return {
    fileId: id,
    r2Key,
    uploadUrl: `/api/files/${id}/upload`,
    method: 'PUT',
    expiresAt,
  };
}

export async function listFiles(
  d1: D1Database,
  userId: string,
  opts: { module?: string; limit?: number } = {},
): Promise<FileMeta[]> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const limit = opts.limit ?? 100;
  const baseWhere = eq(schema.files.userId, uid);
  let rows;
  if (opts.module) {
    rows = await db
      .select()
      .from(schema.files)
      .where(and(baseWhere, eq(schema.files.linkedModule, opts.module)))
      .orderBy(desc(schema.files.createdAt))
      .limit(limit)
      .all();
  } else {
    rows = await db
      .select()
      .from(schema.files)
      .where(baseWhere)
      .orderBy(desc(schema.files.createdAt))
      .limit(limit)
      .all();
  }
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const joins = await db
    .select()
    .from(schema.fileTags)
    .where(and(eq(schema.fileTags.userId, uid), inArray(schema.fileTags.fileId, ids)))
    .all();
  const tagIds = [...new Set(joins.map((j) => j.tagId))];
  const tagRows =
    tagIds.length > 0
      ? await db
          .select()
          .from(schema.tags)
          .where(and(eq(schema.tags.userId, uid), inArray(schema.tags.id, tagIds)))
          .all()
      : [];
  const tagMap = new Map(tagRows.map((t) => [t.id, t.name]));
  const tagsByFile = new Map<string, string[]>();
  for (const j of joins) {
    const arr = tagsByFile.get(j.fileId) ?? [];
    const name = tagMap.get(j.tagId);
    if (name) arr.push(name);
    tagsByFile.set(j.fileId, arr);
  }
  return rows.map((r) => ({
    id: r.id,
    r2Key: r.r2Key,
    filename: r.filename,
    mime: r.mime,
    size: r.size,
    linkedModule: r.linkedModule,
    linkedId: r.linkedId,
    tags: tagsByFile.get(r.id) ?? [],
    createdAt: r.createdAt,
  }));
}

export async function getFileForUser(
  d1: D1Database,
  userId: string,
  id: string,
): Promise<{ id: string; r2Key: string; mime: string } | null> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const row = await db
    .select({ id: schema.files.id, r2Key: schema.files.r2Key, mime: schema.files.mime })
    .from(schema.files)
    .where(and(eq(schema.files.userId, uid), eq(schema.files.id, id)))
    .get();
  return row ?? null;
}

export async function deleteFile(
  d1: D1Database,
  userId: string,
  id: string,
): Promise<{ r2Key: string } | null> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const row = await db
    .select()
    .from(schema.files)
    .where(and(eq(schema.files.userId, uid), eq(schema.files.id, id)))
    .get();
  if (!row) return null;
  await db
    .delete(schema.files)
    .where(and(eq(schema.files.userId, uid), eq(schema.files.id, id)));
  return { r2Key: row.r2Key };
}
