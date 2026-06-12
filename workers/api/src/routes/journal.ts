// 日記 CRUD + 語意搜尋 + 外部 diary 同步
import { Hono } from 'hono';
import * as journal from '../journal.js';
import * as diaryWriteback from '../diary-writeback.js';
import * as embeddings from '../embeddings.js';
import * as sync from '../sync.js';
import { parseCreateJournal, parseUpdateJournal } from '@erp/types';
import { parseOr400, uid } from './_helpers.js';
import type { Env } from '../types.js';
import type { AuthVariables } from '../middleware/auth.js';

const app = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

app.get('/api/journal', async (c) => {
  const userId = uid(c);
  const q = c.req.query('q');
  const semantic = c.req.query('semantic') === 'true';
  const limit = c.req.query('limit') ? Number(c.req.query('limit')) : undefined;
  if (semantic && q) {
    const data = await embeddings.search(c.env.DB, c.env, userId, q, {
      topK: limit ?? 20,
      source: 'journal',
    });
    return c.json({ data, mode: 'semantic' });
  }
  const data = await journal.listJournal(c.env.DB, userId, { q, limit });
  return c.json({ data, mode: 'keyword' });
});

app.post('/api/journal', async (c) => {
  const userId = uid(c);
  const parsed = parseOr400(parseCreateJournal, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const data = await diaryWriteback.createJournalSynced(c.env, userId, parsed);
  c.executionCtx.waitUntil(embeddings.syncJournalEntry(c.env.DB, c.env, userId, data.id));
  return c.json({ data }, 201);
});

// 從外部 diary-db 同步 → 鏡像到 erp-db 的 journal_entries
// 任何登入 user 都可觸發;實際寫入 DIARY_OWNER_USER_ID 名下
app.post('/api/journal/sync-external', async (c) => {
  if (!c.env.DIARY_DB) {
    return c.json({ error: 'DIARY_DB binding is not configured' }, 400);
  }
  const ownerId = c.env.DIARY_OWNER_USER_ID ?? 'f1e2n5g';
  // ?full=true → 忽略水位全量重跑(水位損壞 / 改 mapping 邏輯時的逃生口)
  const fullResync = c.req.query('full') === 'true' || c.req.query('full') === '1';
  c.executionCtx.waitUntil(
    sync.syncExternalDiaries(c.env.DB, c.env.DIARY_DB, c.env, ownerId, c.executionCtx, { fullResync })
      .then((res) => console.log(`[sync] completed:`, res))
      .catch((err) => console.error(`[sync] failed:`, err))
  );
  return c.json({ ok: true, message: 'Sync started in background', owner: ownerId, fullResync });
});

app.patch('/api/journal/:id', async (c) => {
  const userId = uid(c);
  const id = c.req.param('id');
  const parsed = parseOr400(parseUpdateJournal, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const data = await diaryWriteback.updateJournalSynced(c.env, userId, id, parsed);
  if (!data) return c.json({ error: 'not found' }, 404);
  c.executionCtx.waitUntil(embeddings.syncJournalEntry(c.env.DB, c.env, userId, data.id));
  return c.json({ data });
});

app.delete('/api/journal/:id', async (c) => {
  await diaryWriteback.deleteJournalSynced(c.env, uid(c), c.req.param('id'));
  c.executionCtx.waitUntil(embeddings.removeJournalEntry(c.env, c.req.param('id')));
  return c.json({ ok: true });
});

export default app;
