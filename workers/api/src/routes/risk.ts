// 期權風控:run(單/全) + alerts list + ack
import { Hono } from 'hono';
import { and, eq } from 'drizzle-orm';
import { runRiskCheckForAll, runRiskCheckForPosition, listAlerts } from '../risk.js';
import { getDb, schema } from '@erp/db';
import { parseRiskRunRequest } from '@erp/types';
import { parseOr400, uid } from './_helpers.js';
import type { Env } from '../types.js';
import type { AuthVariables } from '../middleware/auth.js';

const app = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

app.post('/api/risk/run', async (c) => {
  const userId = uid(c);
  const raw = await c.req.json().catch(() => ({}));
  const parsed = parseOr400(parseRiskRunRequest, raw);
  if (parsed instanceof Response) return parsed;
  if (parsed.positionId) {
    const result = await runRiskCheckForPosition(c.env.DB, userId, parsed.positionId);
    return c.json({ data: result });
  }
  const result = await runRiskCheckForAll(c.env.DB);
  return c.json({ data: result });
});

app.get('/api/risk/alerts', async (c) => {
  const userId = uid(c);
  const ack = c.req.query('acknowledged');
  const limit = c.req.query('limit') ? Number(c.req.query('limit')) : undefined;
  const acknowledged = ack === 'true' ? true : ack === 'false' ? false : undefined;
  const data = await listAlerts(c.env.DB, userId, { acknowledged, limit });
  return c.json({ data });
});

app.post('/api/risk/alerts/:id/ack', async (c) => {
  const userId = uid(c);
  const id = c.req.param('id');
  const db = getDb(c.env.DB);
  await db
    .update(schema.riskAlerts)
    .set({ acknowledged: true })
    .where(and(eq(schema.riskAlerts.userId, userId), eq(schema.riskAlerts.id, id)));
  return c.json({ ok: true });
});

export default app;
