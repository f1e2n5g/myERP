// 期權部位 CRUD
import { Hono } from 'hono';
import * as positions from '../positions.js';
import { parseCreatePosition, parseUpdatePosition } from '@erp/types';
import { parseOr400, uid } from './_helpers.js';
import type { Env } from '../types.js';
import type { AuthVariables } from '../middleware/auth.js';

const app = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

app.get('/api/positions', async (c) => {
  const userId = uid(c);
  const status = c.req.query('status') as 'open' | 'closed' | 'expired' | 'assigned' | undefined;
  const data = await positions.listPositions(c.env.DB, userId, { status });
  return c.json({ data });
});

app.get('/api/positions/:id', async (c) => {
  const userId = uid(c);
  const id = c.req.param('id');
  const pos = await positions.getPosition(c.env.DB, userId, id);
  if (!pos) return c.json({ error: 'not found' }, 404);
  const legs = await positions.getLegsForPosition(c.env.DB, userId, id);
  return c.json({ data: { ...pos, legs } });
});

app.post('/api/positions', async (c) => {
  const userId = uid(c);
  const parsed = parseOr400(parseCreatePosition, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const data = await positions.createPosition(c.env.DB, userId, parsed);
  return c.json({ data }, 201);
});

app.patch('/api/positions/:id', async (c) => {
  const userId = uid(c);
  const id = c.req.param('id');
  const parsed = parseOr400(parseUpdatePosition, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const data = await positions.updatePosition(c.env.DB, userId, id, parsed);
  if (!data) return c.json({ error: 'not found' }, 404);
  return c.json({ data });
});

app.delete('/api/positions/:id', async (c) => {
  await positions.deletePosition(c.env.DB, uid(c), c.req.param('id'));
  return c.json({ ok: true });
});

export default app;
