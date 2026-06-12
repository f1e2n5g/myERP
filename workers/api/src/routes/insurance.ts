// 壽險保單 CRUD
import { Hono } from 'hono';
import * as insurance from '../insurance.js';
import { uid } from './_helpers.js';
import type { Env } from '../types.js';
import type { AuthVariables } from '../middleware/auth.js';

const app = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

app.get('/api/insurance', async (c) => {
  const userId = uid(c);
  if (c.req.query('upcoming') === 'true') {
    const within = Number(c.req.query('within') ?? 30);
    return c.json({ data: await insurance.listUpcomingDuePolicies(c.env.DB, userId, within) });
  }
  return c.json({ data: await insurance.listInsurancePolicies(c.env.DB, userId) });
});

app.post('/api/insurance', async (c) => {
  const userId = uid(c);
  const body = (await c.req.json()) as {
    company: string;
    policyName: string;
    annualPremium: number;
    nextDueDate?: string | null;
    note?: string | null;
  };
  if (!body.company || !body.policyName || typeof body.annualPremium !== 'number') {
    return c.json({ error: 'company, policyName, annualPremium are required' }, 400);
  }
  return c.json({ data: await insurance.createInsurancePolicy(c.env.DB, userId, body) }, 201);
});

app.patch('/api/insurance/:id', async (c) => {
  const body = (await c.req.json()) as Record<string, unknown>;
  const ok = await insurance.updateInsurancePolicy(c.env.DB, uid(c), c.req.param('id'), body);
  return ok ? c.json({ ok: true }) : c.json({ error: 'not found' }, 404);
});

app.delete('/api/insurance/:id', async (c) => {
  const ok = await insurance.deleteInsurancePolicy(c.env.DB, uid(c), c.req.param('id'));
  return ok ? c.json({ ok: true }) : c.json({ error: 'not found' }, 404);
});

export default app;
