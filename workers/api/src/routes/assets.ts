// 資產 CRUD
import { Hono } from 'hono';
import * as repo from '../repo.js';
import { parseCreateAsset, parseUpdateAsset } from '@erp/types';
import { parseOr400, uid } from './_helpers.js';
import type { Env } from '../types.js';
import type { AuthVariables } from '../middleware/auth.js';

const app = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

app.get('/api/assets', async (c) => {
  const data = await repo.listAssets(c.env.DB, uid(c));
  return c.json({ data });
});

app.post('/api/assets', async (c) => {
  const userId = uid(c);
  const parsed = parseOr400(parseCreateAsset, await c.req.json());
  if (parsed instanceof Response) return parsed;
  // 補 acquiredAt:schema 允許 null,types 預設空字串
  const assetInput = { ...parsed, acquiredAt: parsed.acquiredAt ?? '' };
  const asset = await repo.createAsset(c.env.DB, userId, assetInput);
  return c.json({ data: asset }, 201);
});

app.patch('/api/assets/:id', async (c) => {
  const userId = uid(c);
  const id = c.req.param('id');
  const parsed = parseOr400(parseUpdateAsset, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const asset = await repo.updateAsset(c.env.DB, userId, id, parsed);
  if (!asset) return c.json({ error: 'not found' }, 404);
  return c.json({ data: asset });
});

app.delete('/api/assets/:id', async (c) => {
  await repo.deleteAsset(c.env.DB, uid(c), c.req.param('id'));
  return c.json({ ok: true });
});

export default app;
