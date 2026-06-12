// 知識筆記 CRUD + 語意搜尋
import { Hono } from 'hono';
import * as journal from '../journal.js';
import * as embeddings from '../embeddings.js';
import { parseCreateNote, parseUpdateNote } from '@erp/types';
import { parseOr400, uid } from './_helpers.js';
import type { Env } from '../types.js';
import type { AuthVariables } from '../middleware/auth.js';

const app = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

app.get('/api/notes', async (c) => {
  const userId = uid(c);
  const q = c.req.query('q');
  const semantic = c.req.query('semantic') === 'true';
  const limit = c.req.query('limit') ? Number(c.req.query('limit')) : undefined;
  if (semantic && q) {
    const data = await embeddings.search(c.env.DB, c.env, userId, q, {
      topK: limit ?? 20,
      source: 'note',
    });
    return c.json({ data, mode: 'semantic' });
  }
  const data = await journal.listNotes(c.env.DB, userId, { q, limit });
  return c.json({ data, mode: 'keyword' });
});

app.post('/api/notes', async (c) => {
  const userId = uid(c);
  const parsed = parseOr400(parseCreateNote, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const data = await journal.createNote(c.env.DB, userId, parsed);
  c.executionCtx.waitUntil(embeddings.syncNote(c.env.DB, c.env, userId, data.id));
  return c.json({ data }, 201);
});

app.patch('/api/notes/:id', async (c) => {
  const userId = uid(c);
  const id = c.req.param('id');
  const parsed = parseOr400(parseUpdateNote, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const data = await journal.updateNote(c.env.DB, userId, id, parsed);
  if (!data) return c.json({ error: 'not found' }, 404);
  c.executionCtx.waitUntil(embeddings.syncNote(c.env.DB, c.env, userId, data.id));
  return c.json({ data });
});

app.delete('/api/notes/:id', async (c) => {
  await journal.deleteNote(c.env.DB, uid(c), c.req.param('id'));
  c.executionCtx.waitUntil(embeddings.removeNote(c.env, c.req.param('id')));
  return c.json({ ok: true });
});

// 全文重建 embeddings(背景跑;完成回 200)
app.post('/api/embeddings/rebuild', async (c) => {
  const userId = uid(c);
  const result = await embeddings.rebuildAllEmbeddings(c.env.DB, c.env, userId);
  return c.json({ data: result });
});

export default app;
