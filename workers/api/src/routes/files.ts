// 檔案 / R2 上傳管理
import { Hono } from 'hono';
import * as journal from '../journal.js';
import { parseCreateFileUpload } from '@erp/types';
import { parseOr400, uid } from './_helpers.js';
import type { Env } from '../types.js';
import type { AuthVariables } from '../middleware/auth.js';

const app = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

// 產生 pre-signed upload URL(回前端用來直傳 R2)
app.post('/api/files/upload-url', async (c) => {
  const userId = uid(c);
  const parsed = parseOr400(parseCreateFileUpload, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const data = await journal.createFileUploadUrl(c.env.DB, userId, parsed);
  return c.json({ data });
});

app.get('/api/files', async (c) => {
  const userId = uid(c);
  const module = c.req.query('module');
  const data = await journal.listFiles(c.env.DB, userId, { module });
  return c.json({ data });
});

app.delete('/api/files/:id', async (c) => {
  const userId = uid(c);
  const id = c.req.param('id');
  const result = await journal.deleteFile(c.env.DB, userId, id);
  if (!result) return c.json({ error: 'not found' }, 404);
  if (c.env.STORAGE) {
    try {
      await c.env.STORAGE.delete(result.r2Key);
    } catch (e) {
      console.warn(`R2 delete failed for ${result.r2Key}: ${String(e)}`);
    }
  }
  return c.json({ ok: true });
});

// 二段式上傳:前端先 POST /upload-url 拿 key,再 PUT /:id/upload 傳 body
app.put('/api/files/:id/upload', async (c) => {
  if (!c.env.STORAGE) {
    return c.json({ error: 'R2 not configured' }, 500);
  }
  const userId = uid(c);
  const id = c.req.param('id');
  const file = await journal.getFileForUser(c.env.DB, userId, id);
  if (!file) return c.json({ error: 'file not found' }, 404);
  const body = await c.req.arrayBuffer();
  await c.env.STORAGE.put(file.r2Key, body, {
    httpMetadata: { contentType: file.mime },
  });
  return c.json({ ok: true, key: file.r2Key });
});

export default app;
