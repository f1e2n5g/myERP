// M1.3 + M1.4 完整版 routes:每個 handler 從 c.get('user').sub 拿 userId,傳給 repo
// M1.4: 所有 POST/PATCH 套 zod 驗證,失敗回 400 + issues
import { Hono } from 'hono';
import { computeNetWorth, computeMonthlyCashflow } from '@erp/core';
import {
  SchemaError,
  parseCreateAccount, parseUpdateAccount,
  parseCreateTransaction,
  parseCreateAsset, parseUpdateAsset,
  parseCreatePosition, parseUpdatePosition,
  parseCreateJournal, parseUpdateJournal,
  parseCreateNote, parseUpdateNote,
  parseCreateFileUpload,
  parseCreateChart, parseUpdateChart, parseCreateReading,
  parseChatRequest, parseRiskRunRequest,
} from '@erp/types';
import * as repo from './repo.js';
import * as positions from './positions.js';
import { runRiskCheckForAll, runRiskCheckForPosition, listAlerts } from './risk.js';
import * as journal from './journal.js';
import * as charts from './charts.js';
import type { Env } from './types.js';
import { authMiddleware, type AuthVariables } from './middleware/auth.js';
import { corsMiddleware } from './middleware/cors.js';
import * as embeddings from './embeddings.js';
import * as assistant from './assistant.js';
import { rateLimitMiddleware } from './middleware/rateLimit.js';
import { getBalanceReconciliation, reconcileBalance } from './reconcile.js';
import { PLANS, PLAN_LIST, type Plan } from './plans.js';
import { getAllUsage, incrementUsage, getUsage } from './usage.js';
import { getUserPlan, setUserPlan, upsertSubscription } from './billing.js';
import { getCostEstimate } from './cost.js';
import { log } from './logger.js';
import { createApiKey, listApiKeys, revokeApiKey } from './b2bKeys.js';
import { b2bAuthMiddleware, requireScope } from './middleware/b2bAuth.js';
import { getDb, schema } from '@erp/db';
import { evaluatePosition, deriveIV, YahooFinanceProvider, lookupContract, type OptionChain } from '@erp/core';
import type { OptionLeg } from '@erp/types';
import { eq } from 'drizzle-orm';
import type { B2BScope } from '@erp/db';

const app = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

app.use('/*', corsMiddleware);
app.use('/*', authMiddleware);
app.use('/*', rateLimitMiddleware);

// helper:parse 失敗回 400
function parseOr400<T>(fn: (i: unknown) => T, input: unknown): T | Response {
  try {
    return fn(input);
  } catch (e) {
    if (e instanceof SchemaError) {
      return new Response(JSON.stringify({ error: 'validation_failed', issues: e.issues }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    throw e;
  }
}

app.get('/api/health', (c) =>
  c.json({ ok: true, ts: new Date().toISOString() }),
);

// === M3: 方案 / 用量 / 計費 ===

app.get('/api/plan', async (c) => {
  const userId = c.get('user').sub;
  const plan = await getUserPlan(c.env.DB, userId);
  return c.json({ data: { plan, config: PLANS[plan], available: PLAN_LIST } });
});

app.get('/api/usage', async (c) => {
  const userId = c.get('user').sub;
  const usage = await getAllUsage(c.env.DB, userId);
  const plan = await getUserPlan(c.env.DB, userId);
  const limits = PLANS[plan].monthlyLimits;
  return c.json({
    data: {
      plan,
      period: new Date().toISOString().slice(0, 7),
      usage,
      limits,
      remaining: {
        ai_call: Math.max(0, limits.aiCall - (usage.ai_call ?? 0)),
        cron_run: Math.max(0, limits.cronRun - (usage.cron_run ?? 0)),
        quote_api: Math.max(0, limits.quoteApi - (usage.quote_api ?? 0)),
        rag_query: Math.max(0, limits.ragQuery - (usage.rag_query ?? 0)),
      },
    },
  });
});

// M4.3: AI 成本粗估(讀 messages 表算 token + 套模型單價)
app.get('/api/cost', async (c) => {
  const userId = c.get('user').sub;
  const model = c.env.ANTHROPIC_MODEL ?? 'claude-sonnet-4-6';
  const plan = await getUserPlan(c.env.DB, userId);
  const est = await getCostEstimate(c.env.DB, userId, model);
  est.plan = plan;
  log.info('cost', 'cost_estimate', { userId, model, calls: est.aiCalls, estCostUsd: est.estimatedCostUsd });
  return c.json({ data: est });
});

// M3 dev 模式:不接 Stripe,直接改 plan(用於本機演示與測試)
// production 環境此端點會回 403(由 env 雙閘保護)
app.post('/api/dev/set-plan', async (c) => {
  if (c.env.ENVIRONMENT === 'production' || c.env.ALLOW_DEV_AUTH !== 'true') {
    return c.json({ error: 'forbidden in production' }, 403);
  }
  const userId = c.get('user').sub;
  const planStr = c.req.query('plan');
  if (planStr !== 'free' && planStr !== 'pro' && planStr !== 'trader') {
    return c.json({ error: 'invalid plan (free|pro|trader)' }, 400);
  }
  const plan: Plan = planStr;
  await setUserPlan(c.env.DB, userId, plan);
  // 同步寫一筆 subscription 記錄(讓 dashboard 顯示來源)
  await upsertSubscription(c.env.DB, {
    userId,
    status: 'active',
    plan,
    currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    cancelAtPeriodEnd: false,
  });
  return c.json({ data: { plan, config: PLANS[plan] } });
});

// M3 Stripe Checkout 起點(本機:沒設 STRIPE_SECRET_KEY 時回 dev mock URL)
app.post('/api/billing/checkout', async (c) => {
  const userId = c.get('user').sub;
  const planStr = c.req.query('plan');
  if (planStr !== 'pro' && planStr !== 'trader') {
    return c.json({ error: 'only pro and trader are purchasable' }, 400);
  }
  const plan: Plan = planStr;

  // 若沒設 STRIPE_SECRET_KEY,走 dev mock:直接升級
  if (!c.env.STRIPE_SECRET_KEY) {
    await setUserPlan(c.env.DB, userId, plan);
    await upsertSubscription(c.env.DB, {
      userId,
      status: 'active',
      plan,
      currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      cancelAtPeriodEnd: false,
    });
    return c.json({
      data: {
        mock: true,
        plan,
        message: 'STRIPE_SECRET_KEY not set; upgraded locally. Set it for real Stripe Checkout.',
        redirectUrl: `${new URL(c.req.url).origin}/plans?upgraded=${plan}`,
      },
    });
  }

  // 真實 Stripe Checkout(需要 staging 環境跑)
  try {
    const form = new URLSearchParams();
    form.set('mode', 'subscription');
    form.set('line_items[0][price]', plan === 'pro' ? (c.env.STRIPE_PRICE_PRO ?? '') : (c.env.STRIPE_PRICE_TRADER ?? ''));
    form.set('line_items[0][quantity]', '1');
    form.set('success_url', `${new URL(c.req.url).origin}/plans?upgraded=${plan}`);
    form.set('cancel_url', `${new URL(c.req.url).origin}/plans`);
    form.set('client_reference_id', userId);
    const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${c.env.STRIPE_SECRET_KEY}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`stripe ${res.status}: ${txt.slice(0, 200)}`);
    }
    const session = (await res.json()) as { url: string; id: string };
    return c.json({ data: { mock: false, sessionId: session.id, redirectUrl: session.url } });
  } catch (e) {
    return c.json({ error: 'stripe_checkout_failed', reason: String(e) }, 500);
  }
});

// M3 Stripe Webhook(在 staging 設定;signature verification 需 STRIPE_WEBHOOK_SECRET)
app.post('/api/stripe/webhook', async (c) => {
  if (!c.env.STRIPE_WEBHOOK_SECRET) {
    return c.json({ error: 'webhook not configured' }, 503);
  }
  const sig = c.req.header('Stripe-Signature');
  if (!sig) return c.json({ error: 'missing signature' }, 400);
  const rawBody = await c.req.text();
  // TODO: parse sig header 與 compute HMAC(需要 Stripe SDK 或手寫)
  // 範例(實作時用 stripe SDK):stripe.webhooks.constructEvent(rawBody, sig, secret)
  // 為避免本地無法測試,先 log 並 return 200;真實部署時實作完整 signature check
  console.warn(`[stripe-webhook] received (signature verification TODO), body=${rawBody.slice(0, 200)}`);
  return c.json({ ok: true, note: 'signature verification pending implementation' });
});

// === Accounts ===
app.get('/api/accounts', async (c) => {
  const userId = c.get('user').sub;
  const data = await repo.listAccounts(c.env.DB, userId);
  return c.json({ data });
});

app.post('/api/accounts', async (c) => {
  const userId = c.get('user').sub;
  const parsed = parseOr400(parseCreateAccount, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const acc = await repo.createAccount(c.env.DB, userId, parsed);
  return c.json({ data: acc }, 201);
});

app.patch('/api/accounts/:id', async (c) => {
  const userId = c.get('user').sub;
  const id = c.req.param('id');
  const parsed = parseOr400(parseUpdateAccount, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const acc = await repo.updateAccount(c.env.DB, userId, id, parsed);
  if (!acc) return c.json({ error: 'not found' }, 404);
  return c.json({ data: acc });
});

app.delete('/api/accounts/:id', async (c) => {
  const userId = c.get('user').sub;
  const id = c.req.param('id');
  await repo.deleteAccount(c.env.DB, userId, id);
  return c.json({ ok: true });
});

// M2.4: 餘額對帳(從交易明細 sum,與 accounts.balance 對比)
app.get('/api/accounts/:id/balance-check', async (c) => {
  const userId = c.get('user').sub;
  const id = c.req.param('id');
  const r = await getBalanceReconciliation(c.env.DB, userId, id);
  if (!r) return c.json({ error: 'not found' }, 404);
  return c.json({ data: r });
});

// M2.4: 主動修正 accounts.balance 為交易 sum
app.post('/api/accounts/:id/reconcile', async (c) => {
  const userId = c.get('user').sub;
  const id = c.req.param('id');
  const r = await reconcileBalance(c.env.DB, userId, id);
  if (!r) return c.json({ error: 'not found' }, 404);
  return c.json({ data: r });
});

// === Transactions ===
app.get('/api/transactions', async (c) => {
  const userId = c.get('user').sub;
  const accountId = c.req.query('accountId');
  const limit = c.req.query('limit') ? Number(c.req.query('limit')) : undefined;
  const data = await repo.listTransactions(c.env.DB, userId, { accountId, limit });
  return c.json({ data });
});

app.post('/api/transactions', async (c) => {
  const userId = c.get('user').sub;
  const parsed = parseOr400(parseCreateTransaction, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const tx = await repo.createTransaction(c.env.DB, userId, parsed);
  return c.json({ data: tx }, 201);
});

app.delete('/api/transactions/:id', async (c) => {
  const userId = c.get('user').sub;
  const id = c.req.param('id');
  await repo.deleteTransaction(c.env.DB, userId, id);
  return c.json({ ok: true });
});

// === Assets ===
app.get('/api/assets', async (c) => {
  const userId = c.get('user').sub;
  const data = await repo.listAssets(c.env.DB, userId);
  return c.json({ data });
});

app.post('/api/assets', async (c) => {
  const userId = c.get('user').sub;
  const parsed = parseOr400(parseCreateAsset, await c.req.json());
  if (parsed instanceof Response) return parsed;
  // 補 acquiredAt:schema 允許 null,types 預設空字串
  const assetInput = {
    ...parsed,
    acquiredAt: parsed.acquiredAt ?? '',
  };
  const asset = await repo.createAsset(c.env.DB, userId, assetInput);
  return c.json({ data: asset }, 201);
});

app.patch('/api/assets/:id', async (c) => {
  const userId = c.get('user').sub;
  const id = c.req.param('id');
  const parsed = parseOr400(parseUpdateAsset, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const asset = await repo.updateAsset(c.env.DB, userId, id, parsed);
  if (!asset) return c.json({ error: 'not found' }, 404);
  return c.json({ data: asset });
});

app.delete('/api/assets/:id', async (c) => {
  const userId = c.get('user').sub;
  const id = c.req.param('id');
  await repo.deleteAsset(c.env.DB, userId, id);
  return c.json({ ok: true });
});

// === Dashboard 聚合 ===
app.get('/api/dashboard', async (c) => {
  const userId = c.get('user').sub;
  const [accounts, assets, transactions, openPositions, alerts, recentJournal, recentNotes] =
    await Promise.all([
      repo.listAccounts(c.env.DB, userId),
      repo.listAssets(c.env.DB, userId),
      repo.listTransactions(c.env.DB, userId, { limit: 500 }),
      positions.listPositions(c.env.DB, userId, { status: 'open' }),
      listAlerts(c.env.DB, userId, { acknowledged: false, limit: 5 }),
      journal.listJournal(c.env.DB, userId, { limit: 3 }),
      journal.listNotes(c.env.DB, userId, { limit: 3 }),
    ]);

  const networth = computeNetWorth(accounts, assets);
  const cashflow = computeMonthlyCashflow(transactions, 6);

  const today = new Date();
  const dailyNet: Array<{ date: string; value: number }> = [];
  let useRealHistory = false;
  try {
    const { getDb, schema } = await import('@erp/db');
    const { and, gte, asc, eq } = await import('drizzle-orm');
    const db = getDb(c.env.DB);
    const thirtyDaysAgoStr = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const rows = await db
      .select({ date: schema.networthHistory.date, value: schema.networthHistory.totalValue })
      .from(schema.networthHistory)
      .where(
        and(
          eq(schema.networthHistory.userId, userId),
          gte(schema.networthHistory.date, thirtyDaysAgoStr),
        ),
      )
      .orderBy(asc(schema.networthHistory.date))
      .all();
    if (rows.length >= 2) {
      const byDate = new Map(rows.map((r) => [r.date, r.value]));
      const startMs = new Date(thirtyDaysAgoStr).getTime();
      const endMs = today.getTime();
      let lastValue: number | null = null;
      for (let ms = startMs; ms <= endMs; ms += 24 * 60 * 60 * 1000) {
        const dStr = new Date(ms).toISOString().slice(0, 10);
        if (byDate.has(dStr)) lastValue = byDate.get(dStr)!;
        if (lastValue !== null) dailyNet.push({ date: dStr, value: lastValue });
      }
      if (dailyNet.length >= 2) useRealHistory = true;
    }
  } catch (e) {
    console.warn(`[dashboard] networth_history read failed, fallback to estimate: ${String(e)}`);
  }

  if (!useRealHistory) {
    const thirtyDaysAgo = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000);
    const baselineNet = networth.total;
    const recentTx = transactions.filter((t) => new Date(t.date) >= thirtyDaysAgo);
    const { toTWD } = await import('@erp/core');
    let cumulativeDelta = 0;
    for (let i = 30; i >= 0; i--) {
      const d = new Date(today.getTime() - i * 24 * 60 * 60 * 1000);
      const dStr = d.toISOString().slice(0, 10);
      const dayTx = recentTx.filter((t) => t.date === dStr);
      const dayNet = dayTx.reduce((acc, t) => {
        const inTwd = toTWD(t.amount, t.currency);
        return acc + (t.direction === 'income' ? inTwd : t.direction === 'expense' ? -inTwd : 0);
      }, 0);
      cumulativeDelta += dayNet;
      dailyNet.push({ date: dStr, value: baselineNet - cumulativeDelta });
    }
  }

  return c.json({
    data: {
      networth,
      cashflow,
      netWorth30d: dailyNet,
      counts: {
        accounts: accounts.filter((a) => !a.isArchived).length,
        assets: assets.length,
        transactions: transactions.length,
        openPositions: openPositions.length,
        unackAlerts: alerts.length,
      },
      unackAlerts: alerts,
      recentJournal: recentJournal.map((e) => ({
        id: e.id,
        date: e.date,
        contentMd: e.contentMd.slice(0, 150),
        tags: e.tags,
      })),
      recentNotes: recentNotes.map((n) => ({
        id: n.id,
        title: n.title,
        contentMd: n.contentMd.slice(0, 150),
        updatedAt: n.updatedAt,
      })),
    },
  });
});

// === Phase 2: Positions ===
app.get('/api/positions', async (c) => {
  const userId = c.get('user').sub;
  const status = c.req.query('status') as 'open' | 'closed' | 'expired' | 'assigned' | undefined;
  const data = await positions.listPositions(c.env.DB, userId, { status });
  return c.json({ data });
});

app.get('/api/positions/:id', async (c) => {
  const userId = c.get('user').sub;
  const id = c.req.param('id');
  const pos = await positions.getPosition(c.env.DB, userId, id);
  if (!pos) return c.json({ error: 'not found' }, 404);
  const legs = await positions.getLegsForPosition(c.env.DB, userId, id);
  return c.json({ data: { ...pos, legs } });
});

app.post('/api/positions', async (c) => {
  const userId = c.get('user').sub;
  const parsed = parseOr400(parseCreatePosition, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const data = await positions.createPosition(c.env.DB, userId, parsed);
  return c.json({ data }, 201);
});

app.patch('/api/positions/:id', async (c) => {
  const userId = c.get('user').sub;
  const id = c.req.param('id');
  const parsed = parseOr400(parseUpdatePosition, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const data = await positions.updatePosition(c.env.DB, userId, id, parsed);
  if (!data) return c.json({ error: 'not found' }, 404);
  return c.json({ data });
});

app.delete('/api/positions/:id', async (c) => {
  const userId = c.get('user').sub;
  const id = c.req.param('id');
  await positions.deletePosition(c.env.DB, userId, id);
  return c.json({ ok: true });
});

// === Phase 2: Risk ===
app.post('/api/risk/run', async (c) => {
  const userId = c.get('user').sub;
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
  const userId = c.get('user').sub;
  const ack = c.req.query('acknowledged');
  const limit = c.req.query('limit') ? Number(c.req.query('limit')) : undefined;
  const acknowledged =
    ack === 'true' ? true : ack === 'false' ? false : undefined;
  const data = await listAlerts(c.env.DB, userId, { acknowledged, limit });
  return c.json({ data });
});

app.post('/api/risk/alerts/:id/ack', async (c) => {
  const userId = c.get('user').sub;
  const id = c.req.param('id');
  const { getDb, schema } = await import('@erp/db');
  const { and, eq } = await import('drizzle-orm');
  const db = getDb(c.env.DB);
  await db
    .update(schema.riskAlerts)
    .set({ acknowledged: true })
    .where(and(eq(schema.riskAlerts.userId, userId), eq(schema.riskAlerts.id, id)));
  return c.json({ ok: true });
});

// === Phase 3: Journal / Notes / Files ===
app.get('/api/journal', async (c) => {
  const userId = c.get('user').sub;
  const q = c.req.query('q');
  const semantic = c.req.query('semantic') === 'true';
  const limit = c.req.query('limit') ? Number(c.req.query('limit')) : undefined;
  if (semantic && q) {
    const data = await embeddings.search(c.env.DB, c.env, userId, q, {
      topK: limit ?? 20,
      source: 'journal',
    });
    return c.json({ data, mode: 'semantic' });
  }
  const data = await journal.listJournal(c.env.DB, userId, { q, limit });
  return c.json({ data, mode: 'keyword' });
});

app.post('/api/journal', async (c) => {
  const userId = c.get('user').sub;
  const parsed = parseOr400(parseCreateJournal, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const data = await journal.createJournal(c.env.DB, userId, parsed);
  c.executionCtx.waitUntil(embeddings.syncJournalEntry(c.env.DB, c.env, userId, data.id));
  return c.json({ data }, 201);
});

app.post('/api/journal/sync-external', async (c) => {
  const userId = c.get('user').sub;
  if (!c.env.DIARY_DB) {
    return c.json({ error: 'DIARY_DB binding is not configured' }, 400);
  }
  const { syncExternalDiaries } = await import('./sync.js');
  
  // 在背景執行同步以避免 HTTP 30 秒逾時
  c.executionCtx.waitUntil(
    syncExternalDiaries(c.env.DB, c.env.DIARY_DB, c.env, userId, c.executionCtx)
      .then((res) => {
        console.log(`[sync] background sync completed:`, res);
      })
      .catch((err) => {
        console.error(`[sync] background sync failed:`, err);
      })
  );

  return c.json({ ok: true, message: 'Sync started in background' });
});

app.patch('/api/journal/:id', async (c) => {
  const userId = c.get('user').sub;
  const id = c.req.param('id');
  const parsed = parseOr400(parseUpdateJournal, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const data = await journal.updateJournal(c.env.DB, userId, id, parsed);
  if (!data) return c.json({ error: 'not found' }, 404);
  c.executionCtx.waitUntil(embeddings.syncJournalEntry(c.env.DB, c.env, userId, data.id));
  return c.json({ data });
});

app.delete('/api/journal/:id', async (c) => {
  const userId = c.get('user').sub;
  const id = c.req.param('id');
  await journal.deleteJournal(c.env.DB, userId, id);
  c.executionCtx.waitUntil(embeddings.removeJournalEntry(c.env, id));
  return c.json({ ok: true });
});

app.get('/api/notes', async (c) => {
  const userId = c.get('user').sub;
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
  const userId = c.get('user').sub;
  const parsed = parseOr400(parseCreateNote, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const data = await journal.createNote(c.env.DB, userId, parsed);
  c.executionCtx.waitUntil(embeddings.syncNote(c.env.DB, c.env, userId, data.id));
  return c.json({ data }, 201);
});

app.patch('/api/notes/:id', async (c) => {
  const userId = c.get('user').sub;
  const id = c.req.param('id');
  const parsed = parseOr400(parseUpdateNote, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const data = await journal.updateNote(c.env.DB, userId, id, parsed);
  if (!data) return c.json({ error: 'not found' }, 404);
  c.executionCtx.waitUntil(embeddings.syncNote(c.env.DB, c.env, userId, data.id));
  return c.json({ data });
});

app.delete('/api/notes/:id', async (c) => {
  const userId = c.get('user').sub;
  const id = c.req.param('id');
  await journal.deleteNote(c.env.DB, userId, id);
  c.executionCtx.waitUntil(embeddings.removeNote(c.env, id));
  return c.json({ ok: true });
});

app.post('/api/embeddings/rebuild', async (c) => {
  const userId = c.get('user').sub;
  const result = await embeddings.rebuildAllEmbeddings(c.env.DB, c.env, userId);
  return c.json({ data: result });
});

app.post('/api/files/upload-url', async (c) => {
  const userId = c.get('user').sub;
  const parsed = parseOr400(parseCreateFileUpload, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const data = await journal.createFileUploadUrl(c.env.DB, userId, parsed);
  return c.json({ data });
});

app.get('/api/files', async (c) => {
  const userId = c.get('user').sub;
  const module = c.req.query('module');
  const data = await journal.listFiles(c.env.DB, userId, { module });
  return c.json({ data });
});

app.delete('/api/files/:id', async (c) => {
  const userId = c.get('user').sub;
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

app.put('/api/files/:id/upload', async (c) => {
  if (!c.env.STORAGE) {
    return c.json({ error: 'R2 not configured' }, 500);
  }
  const userId = c.get('user').sub;
  const id = c.req.param('id');
  const file = await journal.getFileForUser(c.env.DB, userId, id);
  if (!file) return c.json({ error: 'file not found' }, 404);
  const body = await c.req.arrayBuffer();
  await c.env.STORAGE.put(file.r2Key, body, {
    httpMetadata: { contentType: file.mime },
  });
  return c.json({ ok: true, key: file.r2Key });
});

// === Phase 4: Charts ===
app.post('/api/charts/preview', async (c) => {
  const body = (await c.req.json()) as Parameters<typeof charts.computeChartPreview>[0];
  try {
    const data = charts.computeChartPreview(body);
    return c.json({ data });
  } catch (e) {
    return c.json({ error: String(e) }, 400);
  }
});

app.get('/api/charts', async (c) => {
  const userId = c.get('user').sub;
  const type = c.req.query('type') as 'bazi' | 'ziwei' | 'astrology' | undefined;
  const data = await charts.listCharts(c.env.DB, userId, { type });
  return c.json({ data });
});

app.get('/api/charts/:id', async (c) => {
  const userId = c.get('user').sub;
  const id = c.req.param('id');
  const data = await charts.getChart(c.env.DB, userId, id);
  if (!data) return c.json({ error: 'not found' }, 404);
  return c.json({ data });
});

app.post('/api/charts', async (c) => {
  const userId = c.get('user').sub;
  const parsed = parseOr400(parseCreateChart, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const data = await charts.createChart(c.env.DB, userId, parsed);
  return c.json({ data }, 201);
});

app.patch('/api/charts/:id', async (c) => {
  const userId = c.get('user').sub;
  const id = c.req.param('id');
  const parsed = parseOr400(parseUpdateChart, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const data = await charts.updateChart(c.env.DB, userId, id, parsed);
  if (!data) return c.json({ error: 'not found' }, 404);
  return c.json({ data });
});

app.delete('/api/charts/:id', async (c) => {
  const userId = c.get('user').sub;
  const id = c.req.param('id');
  await charts.deleteChart(c.env.DB, userId, id);
  return c.json({ ok: true });
});

app.post('/api/charts/:id/recompute', async (c) => {
  const userId = c.get('user').sub;
  const id = c.req.param('id');
  const data = await charts.recomputeChart(c.env.DB, userId, id);
  if (!data) return c.json({ error: 'not found' }, 404);
  return c.json({ data });
});

app.get('/api/charts/:id/readings', async (c) => {
  const userId = c.get('user').sub;
  const id = c.req.param('id');
  const data = await charts.listReadings(c.env.DB, userId, { chartId: id });
  return c.json({ data });
});

app.post('/api/charts/:id/readings', async (c) => {
  const userId = c.get('user').sub;
  const id = c.req.param('id');
  const parsed = parseOr400(parseCreateReading, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const data = await charts.createReading(c.env.DB, userId, { ...parsed, chartId: id });
  return c.json({ data }, 201);
});

app.delete('/api/charts/readings/:id', async (c) => {
  const userId = c.get('user').sub;
  const id = c.req.param('id');
  await charts.deleteReading(c.env.DB, userId, id);
  return c.json({ ok: true });
});

// === Phase 5: AI 助理 ===
app.get('/api/chat/conversations', async (c) => {
  const userId = c.get('user').sub;
  const data = await assistant.listConversations(c.env.DB, userId);
  return c.json({ data });
});

app.get('/api/chat/conversations/:id/messages', async (c) => {
  const userId = c.get('user').sub;
  const id = c.req.param('id');
  const data = await assistant.getMessages(c.env.DB, userId, id);
  return c.json({ data });
});

app.post('/api/chat', async (c) => {
  const userId = c.get('user').sub;
  const parsed = parseOr400(parseChatRequest, await c.req.json());
  if (parsed instanceof Response) return parsed;
  try {
    const result = await assistant.chat(c.env, parsed, userId);
    return c.json({ data: result });
  } catch (e) {
    return c.json({ error: String(e) }, 500);
  }
});

// Phase 5.5: AI 工具確認/拒絕
app.post('/api/chat/confirm', async (c) => {
  const env = c.env as Env;
  const userId = c.get('user').sub;
  const body = await c.req.json<{ token: string; approved: boolean }>();
  if (!body.token) return c.json({ ok: false, error: 'missing token' }, 400);
  const { confirmTool } = await import('./assistant.js');
  const result = await confirmTool(env, userId, body.token, body.approved);
  return c.json({ ok: true, data: result });
});

// 全域錯誤處理
app.onError((err, c) => {
  const requestId = crypto.randomUUID();
  console.error(`[api error] ${requestId} ${c.req.method} ${c.req.path}:`, err);
  return c.json({ error: 'internal error', requestId }, 500);
});

// ============================================================
// M5: B2B API(對外收費,獨立 auth 鏈)
// 路由 /api/b2b/* 不掛 userId auth;改掛 b2bAuthMiddleware(API key)
// 與個人 SaaS(/api/*)完全分離的隔離設計
// ============================================================

const b2b = new Hono<{ Bindings: Env; Variables: { b2bKey: import('./b2bKeys.js').ApiKeyRecord } }>();
b2b.use('/*', b2bAuthMiddleware);

// 申請 API key(dev 模式限定;prod 應從管理後台建立)
b2b.post('/keys', async (c) => {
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

b2b.get('/keys', async (c) => {
  const customerId = c.req.query('customerId');
  const keys = await listApiKeys(c.env.DB, customerId);
  // 安全:不回傳 key_hash
  return c.json({ data: keys });
});

b2b.delete('/keys/:id', async (c) => {
  await revokeApiKey(c.env.DB, c.req.param('id'));
  return c.json({ ok: true });
});

b2b.get('/usage', async (c) => {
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

// === 1) evaluate-position(主要商業端點)===
b2b.post('/evaluate-position', requireScope('evaluate-position'), async (c) => {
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
  // M5.2: 計用量
  await dbB2bUsage(c.env.DB, key.id, 'call');
  return c.json({
    data: {
      netPnl: ev.pnl.netPnl,
      marginRequirement: ev.marginRequirement,
      marginRatio: ev.marginRatio,
      dte: ev.dte,
      breachedRules: ev.hits.map((h) => ({
        rule: h.rule,
        severity: h.severity,
        message: h.message,
      })),
      legs: ev.pnl.currentLegValues,
    },
    meta: {
      requestId: crypto.randomUUID(),
      keyId: key.id,
      scope: 'evaluate-position',
    },
  });
});

// === 2) quote(option chain)===
b2b.post('/quote', requireScope('quote'), async (c) => {
  const key = c.get('b2bKey');
  const body = (await c.req.json()) as { symbol: string; expiry: string };
  if (!body.symbol || !body.expiry) {
    return c.json({ error: 'symbol and expiry required' }, 400);
  }
  const yahoo = new YahooFinanceProvider();
  const chain = await yahoo.getOptionChain(body.symbol, body.expiry);
  await dbB2bUsage(c.env.DB, key.id, 'call');
  return c.json({
    data: { symbol: body.symbol, expiry: body.expiry, chain },
    meta: { requestId: crypto.randomUUID(), keyId: key.id, scope: 'quote' },
  });
});

// === 3) iv-black-scholes(純計算)===
b2b.post('/iv-black-scholes', requireScope('iv-black-scholes'), async (c) => {
  const key = c.get('b2bKey');
  const body = (await c.req.json()) as {
    marketPrice: number;
    underlyingPrice: number;
    strike: number;
    expiry: string; // YYYY-MM-DD
    optionType: 'call' | 'put';
  };
  if (
    !body.marketPrice ||
    !body.underlyingPrice ||
    !body.strike ||
    !body.expiry ||
    !body.optionType
  ) {
    return c.json({ error: 'all fields required' }, 400);
  }
  const iv = deriveIV(
    body.marketPrice,
    body.underlyingPrice,
    body.strike,
    body.expiry,
    body.optionType,
  );
  await dbB2bUsage(c.env.DB, key.id, 'call');
  return c.json({
    data: { iv, ...body },
    meta: { requestId: crypto.randomUUID(), keyId: key.id, scope: 'iv-black-scholes' },
  });
});

// helper:b2b usage 計數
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

app.route('/api/b2b', b2b);

export default app;
