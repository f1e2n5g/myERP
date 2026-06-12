// 帳戶 CRUD + 餘額對帳
import { Hono } from 'hono';
import * as repo from '../repo.js';
import { parseCreateAccount, parseUpdateAccount } from '@erp/types';
import { getBalanceReconciliation, reconcileBalance } from '../reconcile.js';
import { parseOr400, uid } from './_helpers.js';
import type { Env } from '../types.js';
import type { AuthVariables } from '../middleware/auth.js';

const app = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

app.get('/api/accounts', async (c) => {
  const data = await repo.listAccounts(c.env.DB, uid(c));
  return c.json({ data });
});

app.post('/api/accounts', async (c) => {
  const userId = uid(c);
  const parsed = parseOr400(parseCreateAccount, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const acc = await repo.createAccount(c.env.DB, userId, parsed);
  return c.json({ data: acc }, 201);
});

app.post('/api/accounts/batch', async (c) => {
  const userId = uid(c);
  const body = await c.req.json();
  if (!body || !Array.isArray(body.accounts)) return c.json({ error: 'expected { accounts: [] }' }, 400);

  const results = [];
  for (const item of body.accounts) {
    if (item.id) {
      const parsed = parseOr400(parseUpdateAccount, item);
      if (parsed instanceof Response) return parsed; // halt on first error
      const acc = await repo.updateAccount(c.env.DB, userId, item.id, parsed);
      results.push(acc);
    } else {
      const parsed = parseOr400(parseCreateAccount, item);
      if (parsed instanceof Response) return parsed;
      const acc = await repo.createAccount(c.env.DB, userId, parsed);
      results.push(acc);
    }
  }
  return c.json({ data: results }, 200);
});

app.patch('/api/accounts/:id', async (c) => {
  const userId = uid(c);
  const id = c.req.param('id');
  const parsed = parseOr400(parseUpdateAccount, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const acc = await repo.updateAccount(c.env.DB, userId, id, parsed);
  if (!acc) return c.json({ error: 'not found' }, 404);
  return c.json({ data: acc });
});

app.delete('/api/accounts/:id', async (c) => {
  await repo.deleteAccount(c.env.DB, uid(c), c.req.param('id'));
  return c.json({ ok: true });
});

// M2.4: 餘額對帳(從交易明細 sum,與 accounts.balance 對比)
app.get('/api/accounts/:id/balance-check', async (c) => {
  const r = await getBalanceReconciliation(c.env.DB, uid(c), c.req.param('id'));
  if (!r) return c.json({ error: 'not found' }, 404);
  return c.json({ data: r });
});

// M2.4: 主動修正 accounts.balance 為交易 sum
app.post('/api/accounts/:id/reconcile', async (c) => {
  const r = await reconcileBalance(c.env.DB, uid(c), c.req.param('id'));
  if (!r) return c.json({ error: 'not found' }, 404);
  return c.json({ data: r });
});

export default app;
