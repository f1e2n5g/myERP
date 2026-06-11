// M3.1: subscriptions + users.plan sync
// 設計:subscriptions 是 source of truth(來自 Stripe webhook 寫入);
// users.plan 是 denormalized 給 rateLimit 快速讀(避免每次都 join)。
// 每次 upsert subscription 時同步 users.plan。
import { getDb, schema, assertUserId } from '@erp/db';
import { eq } from 'drizzle-orm';
import type { Plan } from './plans.js';

export async function setUserPlan(d1: D1Database, userId: string, plan: Plan): Promise<void> {
  const uid = assertUserId(userId);
  const db = getDb(d1);
  await db
    .update(schema.users)
    .set({ plan, updatedAt: new Date().toISOString() })
    .where(eq(schema.users.id, uid));
}

export async function getUserPlan(d1: D1Database, userId: string): Promise<Plan> {
  const uid = assertUserId(userId);
  const db = getDb(d1);
  const row = await db
    .select({ plan: schema.users.plan })
    .from(schema.users)
    .where(eq(schema.users.id, uid))
    .get();
  const p = (row?.plan ?? 'free') as string;
  return p === 'pro' || p === 'trader' ? p : 'free';
}

export async function upsertSubscription(
  d1: D1Database,
  args: {
    userId: string;
    stripeCustomerId?: string | null;
    stripeSubscriptionId?: string | null;
    status: string;
    plan: Plan;
    currentPeriodStart?: string | null;
    currentPeriodEnd?: string | null;
    cancelAtPeriodEnd?: boolean;
  },
): Promise<void> {
  const uid = assertUserId(args.userId);
  const db = getDb(d1);
  const id = `sub_${uid}`;
  const now = new Date().toISOString();
  await db
    .insert(schema.subscriptions)
    .values({
      id,
      userId: uid,
      stripeCustomerId: args.stripeCustomerId ?? null,
      stripeSubscriptionId: args.stripeSubscriptionId ?? null,
      status: args.status,
      plan: args.plan,
      currentPeriodStart: args.currentPeriodStart ?? null,
      currentPeriodEnd: args.currentPeriodEnd ?? null,
      cancelAtPeriodEnd: args.cancelAtPeriodEnd ? 1 : 0,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: schema.subscriptions.id,
      set: {
        status: args.status,
        plan: args.plan,
        stripeCustomerId: args.stripeCustomerId ?? null,
        stripeSubscriptionId: args.stripeSubscriptionId ?? null,
        currentPeriodStart: args.currentPeriodStart ?? null,
        currentPeriodEnd: args.currentPeriodEnd ?? null,
        cancelAtPeriodEnd: args.cancelAtPeriodEnd ? 1 : 0,
        updatedAt: now,
      },
    });
  // 同步 denormalized users.plan
  await setUserPlan(d1, uid, args.plan);
}
