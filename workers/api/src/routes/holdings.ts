// 股票/ETF/加密貨幣持倉 CRUD + 統計
import { Hono } from 'hono';
import * as holdings from '../holdings.js';
import { uid } from './_helpers.js';
import type { Env } from '../types.js';
import type { AuthVariables } from '../middleware/auth.js';

const app = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

app.get('/api/holdings', async (c) => {
  const userId = uid(c);
  if (c.req.query('stats') === 'true') {
    return c.json({ data: await holdings.getHoldingsStats(c.env.DB, userId) });
  }
  return c.json({
    data: await holdings.listHoldings(c.env.DB, userId, {
      market: c.req.query('market') ?? undefined,
      account: c.req.query('account') ?? undefined,
      search: c.req.query('q') ?? undefined,
      sortBy: (c.req.query('sort') as any) ?? 'market_value',
      limit: c.req.query('limit') ? Number(c.req.query('limit')) : undefined,
    }),
  });
});

app.get('/api/holdings/:id', async (c) => {
  const h = await holdings.getHolding(c.env.DB, uid(c), c.req.param('id'));
  return h ? c.json({ data: h }) : c.json({ error: 'not found' }, 404);
});

app.post('/api/holdings', async (c) => {
  const userId = uid(c);
  const body = (await c.req.json()) as Record<string, unknown>;
  if (!body.market || !body.symbol || !body.name || !body.assetClass) {
    return c.json({ error: 'market, symbol, name, assetClass are required' }, 400);
  }
  return c.json({ data: await holdings.createHolding(c.env.DB, userId, body as any) }, 201);
});

app.patch('/api/holdings/:id', async (c) => {
  const ok = await holdings.updateHolding(c.env.DB, uid(c), c.req.param('id'), await c.req.json());
  return ok ? c.json({ ok: true }) : c.json({ error: 'not found' }, 404);
});

app.delete('/api/holdings/:id', async (c) => {
  const ok = await holdings.deleteHolding(c.env.DB, uid(c), c.req.param('id'));
  return ok ? c.json({ ok: true }) : c.json({ error: 'not found' }, 404);
});

export default app;
