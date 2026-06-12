// M3: 方案 / 用量 / 計費 / Stripe checkout+webhook
import { Hono } from 'hono';
import { PLANS, PLAN_LIST, type Plan } from '../plans.js';
import { getAllUsage, incrementUsage } from '../usage.js';
import { getUserPlan, setUserPlan, upsertSubscription } from '../billing.js';
import { getCostEstimate } from '../cost.js';
import { log } from '../logger.js';
import { parseOr400, uid } from './_helpers.js';
import type { Env } from '../types.js';
import type { AuthVariables } from '../middleware/auth.js';

const app = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

app.get('/api/plan', async (c) => {
  const userId = uid(c);
  const plan = await getUserPlan(c.env.DB, userId);
  return c.json({ data: { plan, config: PLANS[plan], available: PLAN_LIST } });
});

app.get('/api/usage', async (c) => {
  const userId = uid(c);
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

app.get('/api/cost', async (c) => {
  const userId = uid(c);
  const model = c.env.ANTHROPIC_MODEL ?? 'claude-sonnet-4-6';
  const plan = await getUserPlan(c.env.DB, userId);
  const est = await getCostEstimate(c.env.DB, userId, model);
  est.plan = plan;
  log.info('cost', 'cost_estimate', { userId, model, calls: est.aiCalls, estCostUsd: est.estimatedCostUsd });
  return c.json({ data: est });
});

// M3 dev 模式:不接 Stripe,直接改 plan(production 由 env 雙閘保護)
app.post('/api/dev/set-plan', async (c) => {
  if (c.env.ENVIRONMENT === 'production' || c.env.ALLOW_DEV_AUTH !== 'true') {
    return c.json({ error: 'forbidden in production' }, 403);
  }
  const userId = uid(c);
  const planStr = c.req.query('plan');
  if (planStr !== 'free' && planStr !== 'pro' && planStr !== 'trader') {
    return c.json({ error: 'invalid plan (free|pro|trader)' }, 400);
  }
  const plan: Plan = planStr;
  await setUserPlan(c.env.DB, userId, plan);
  await upsertSubscription(c.env.DB, {
    userId,
    status: 'active',
    plan,
    currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    cancelAtPeriodEnd: false,
  });
  return c.json({ data: { plan, config: PLANS[plan] } });
});

app.post('/api/billing/checkout', async (c) => {
  const userId = uid(c);
  const planStr = c.req.query('plan');
  if (planStr !== 'pro' && planStr !== 'trader') {
    return c.json({ error: 'only pro and trader are purchasable' }, 400);
  }
  const plan: Plan = planStr;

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

export default app;
