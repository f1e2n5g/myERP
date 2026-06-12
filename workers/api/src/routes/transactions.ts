// 交易 CRUD
import { Hono } from 'hono';
import * as repo from '../repo.js';
import { parseCreateTransaction } from '@erp/types';
import { parseOr400, uid } from './_helpers.js';
import type { Env } from '../types.js';
import type { AuthVariables } from '../middleware/auth.js';

const app = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

app.get('/api/transactions', async (c) => {
  const userId = uid(c);
  const accountId = c.req.query('accountId');
  const limit = c.req.query('limit') ? Number(c.req.query('limit')) : undefined;
  const data = await repo.listTransactions(c.env.DB, userId, { accountId, limit });
  return c.json({ data });
});

app.post('/api/transactions', async (c) => {
  const userId = uid(c);
  const parsed = parseOr400(parseCreateTransaction, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const tx = await repo.createTransaction(c.env.DB, userId, parsed);
  return c.json({ data: tx }, 201);
});

app.delete('/api/transactions/:id', async (c) => {
  await repo.deleteTransaction(c.env.DB, uid(c), c.req.param('id'));
  return c.json({ ok: true });
});

export default app;
