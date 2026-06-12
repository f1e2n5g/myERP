// M5: B2B API(對外收費,獨立 auth 鏈 — 不掛 userId auth,改掛 b2bAuthMiddleware)
// 與個人 SaaS(/api/*)完全分離的隔離設計
import { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import { evaluatePosition, deriveIV, YahooFinanceProvider } from '@erp/core';
import { getDb, schema, type B2BScope } from '@erp/db';
import { createApiKey, listApiKeys, revokeApiKey, type ApiKeyRecord } from '../b2bKeys.js';
import { b2bAuthMiddleware, requireScope } from '../middleware/b2bAuth.js';
import type { OptionLeg } from '@erp/types';
import type { Env } from '../types.js';

const app = new Hono<{ Bindings: Env; Variables: { b2bKey: ApiKeyRecord } }>();
app.use('/*', b2bAuthMiddleware);

// ── API key 管理(dev 模式限定)──
app.post('/keys', async (c) => {
  if (!(c.env.ENVIRONMENT === 'dev' && c.env.ALLOW_DEV_AUTH === 'true')) {
    return c.json({ error: 'forbidden in production' }, 403);
  }
  const body = (await c.req.json()) as {
    customerId: string;
    name: string;
    scopes?: B2BScope[];
    rateLimitPerMin?: number;
    monthlyQuota?: number;
  };
  if (!body.customerId || !body.name) {
    return c.json({ error: 'customerId and name required' }, 400);
  }
  const created = await createApiKey(c.env.DB, {
    customerId: body.customerId,
    name: body.name,
    scopes: body.scopes ?? ['evaluate-position', 'quote', 'iv-black-scholes'],
    rateLimitPerMin: body.rateLimitPerMin,
    monthlyQuota: body.monthlyQuota,
  });
  return c.json({ data: created }, 201);
});

app.get('/keys', async (c) => {
  const customerId = c.req.query('customerId');
  const keys = await listApiKeys(c.env.DB, customerId);
  return c.json({ data: keys }); // 安全:不回傳 key_hash
});

app.delete('/keys/:id', async (c) => {
  await revokeApiKey(c.env.DB, c.req.param('id'));
  return c.json({ ok: true });
});

app.get('/usage', async (c) => {
  const key = c.get('b2bKey');
  const period = new Date().toISOString().slice(0, 7);
  const db = getDb(c.env.DB);
  const rows = await db
    .select()
    .from(schema.b2bUsageCounters)
    .where(eq(schema.b2bUsageCounters.keyId, key.id))
    .all();
  return c.json({
    data: {
      keyId: key.id,
      customerId: key.customerId,
      monthlyQuota: key.monthlyQuota,
      period,
      used: rows.reduce((acc, r) => acc + r.value, 0),
      byMetric: Object.fromEntries(rows.map((r) => [r.metric, r.value])),
    },
  });
});

// ── 1) evaluate-position(主要商業端點)──
app.post('/evaluate-position', requireScope('evaluate-position'), async (c) => {
  const key = c.get('b2bKey');
  const body = (await c.req.json()) as {
    symbol: string;
    spot: number;
    netLiquidity: number;
    legs: Array<{
      legIndex: number;
      action: 'buy' | 'sell';
      optionType: 'call' | 'put';
      strike: number;
      expiry: string;
      premium: number;
      quantity: number;
    }>;
    openedAt?: string;
  };
  if (!body.symbol || !body.legs?.length) {
    return c.json({ error: 'symbol and legs required' }, 400);
  }
  const position = {
    id: 'b2b-eval',
    symbol: body.symbol,
    strategy: 'custom' as const,
    status: 'open' as const,
    openedAt: body.openedAt ?? new Date().toISOString().slice(0, 10),
    closedAt: null,
    netPremium: 0,
    contracts: body.legs.reduce((a, l) => a + l.quantity, 0),
    underlyingPriceAtOpen: body.spot,
    note: null,
    createdAt: new Date().toISOString(),
  };
  const legs: OptionLeg[] = body.legs.map((l, i) => ({
    id: `leg-${i}`,
    positionId: position.id,
    legIndex: l.legIndex,
    action: l.action,
    optionType: l.optionType,
    strike: l.strike,
    expiry: l.expiry,
    premium: l.premium,
    quantity: l.quantity,
  }));
  const ev = evaluatePosition({
    position,
    legs,
    spot: body.spot,
    netLiquidity: body.netLiquidity,
    now: new Date(),
  });
  await dbB2bUsage(c.env.DB, key.id, 'call');
  return c.json({
    data: {
      netPnl: ev.pnl.netPnl,
      marginRequirement: ev.marginRequirement,
      marginRatio: ev.marginRatio,
      dte: ev.dte,
      breachedRules: ev.hits.map((h) => ({ rule: h.rule, severity: h.severity, message: h.message })),
      legs: ev.pnl.currentLegValues,
    },
    meta: { requestId: crypto.randomUUID(), keyId: key.id, scope: 'evaluate-position' },
  });
});

// ── 2) quote(option chain)──
app.post('/quote', requireScope('quote'), async (c) => {
  const key = c.get('b2bKey');
  const body = (await c.req.json()) as { symbol: string; expiry: string };
  if (!body.symbol || !body.expiry) return c.json({ error: 'symbol and expiry required' }, 400);
  const yahoo = new YahooFinanceProvider();
  const chain = await yahoo.getOptionChain(body.symbol, body.expiry);
  await dbB2bUsage(c.env.DB, key.id, 'call');
  return c.json({
    data: { symbol: body.symbol, expiry: body.expiry, chain },
    meta: { requestId: crypto.randomUUID(), keyId: key.id, scope: 'quote' },
  });
});

// ── 3) iv-black-scholes(純計算)──
app.post('/iv-black-scholes', requireScope('iv-black-scholes'), async (c) => {
  const key = c.get('b2bKey');
  const body = (await c.req.json()) as {
    marketPrice: number;
    underlyingPrice: number;
    strike: number;
    expiry: string;
    optionType: 'call' | 'put';
  };
  if (!body.marketPrice || !body.underlyingPrice || !body.strike || !body.expiry || !body.optionType) {
    return c.json({ error: 'all fields required' }, 400);
  }
  const iv = deriveIV(body.marketPrice, body.underlyingPrice, body.strike, body.expiry, body.optionType);
  await dbB2bUsage(c.env.DB, key.id, 'call');
  return c.json({
    data: { iv, ...body },
    meta: { requestId: crypto.randomUUID(), keyId: key.id, scope: 'iv-black-scholes' },
  });
});

// helper:b2b 用量計數(同 keyId:metric:period 為唯一鍵,value 累加)
async function dbB2bUsage(d1: D1Database, keyId: string, metric: string) {
  const period = new Date().toISOString().slice(0, 7);
  const id = `${keyId}:${metric}:${period}`;
  const db = getDb(d1);
  await db
    .insert(schema.b2bUsageCounters)
    .values({ id, keyId, metric, period, value: 1, updatedAt: new Date().toISOString() })
    .onConflictDoNothing();
  await db
    .update(schema.b2bUsageCounters)
    .set({
      value: schema.b2bUsageCounters.value as unknown as number + 1,
      updatedAt: new Date().toISOString(),
    } as Record<string, unknown>)
    .where(eq(schema.b2bUsageCounters.id, id));
}

export default app;
