// M2.3 + M4.4: 每日快照淨值 + 流日推演 + 備份觸發
// 排程 16:07 UTC ≈ 00:07 Asia/Taipei
// 設計:per-user 跑(對應 M1.3 multi-tenant);UNIQUE(user_id, date) 約束由 migration 加
import { getDb, schema } from '@erp/db';
import { computeNetWorth } from '@erp/core';
import { and, eq, ne } from 'drizzle-orm';
import type { Account, Asset } from '@erp/types';
import { loadFxRates } from '../../api/src/systemProfile.js';
import { runMysticalDaily } from './mysticalDaily.js';
import { backupAllToR2 } from './backup.js';

export interface Env {
  DB: D1Database;
  R2?: R2Bucket;
  ENVIRONMENT?: string;
}

function toAccount(row: typeof schema.accounts.$inferSelect): Account {
  return {
    id: row.id,
    name: row.name,
    bank: row.bank,
    currency: row.currency as Account['currency'],
    type: row.type as Account['type'],
    balance: row.balance,
    isArchived: row.isArchived,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toAsset(row: typeof schema.assets.$inferSelect): Asset {
  return {
    id: row.id,
    name: row.name,
    category: row.category as Asset['category'],
    cost: row.cost,
    acquiredAt: row.acquiredAt ?? '',
    currentValue: row.currentValue,
    note: row.note,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function snapshotForUser(
  env: Env,
  userId: string,
  date: string,
): Promise<{ userId: string; date: string; total: number }> {
  const db = getDb(env.DB);
  const accRows = await db
    .select()
    .from(schema.accounts)
    .where(eq(schema.accounts.userId, userId))
    .all();
  const assetRows = await db
    .select()
    .from(schema.assets)
    .where(eq(schema.assets.userId, userId))
    .all();
  const accounts = accRows.map(toAccount);
  const assets = assetRows.map(toAsset);

  // M2.3:computeNetWorth 內部用 toTWD,目前走 fallback 靜態表;
  // 未來可注入 dynamicRates 進一步精準(需 computeNetWorth 改 signature)
  const nw = computeNetWorth(accounts, assets);

  // delete-then-insert 模式(避免 UNIQUE 衝突 + 雙 trigger 重複)
  await db
    .delete(schema.networthHistory)
    .where(and(eq(schema.networthHistory.userId, userId), eq(schema.networthHistory.date, date)));

  await db.insert(schema.networthHistory).values({
    id: crypto.randomUUID(),
    userId,
    date,
    totalValue: nw.total,
    breakdownJson: JSON.stringify(nw),
  });
  return { userId, date, total: nw.total };
}

async function snapshotAll(env: Env): Promise<{ count: number; date: string; errors: string[] }> {
  const db = getDb(env.DB);
  // 找出所有有資料的 user(從 accounts / assets / 任一表 DISTINCT)
  // 簡化:SELECT DISTINCT user_id FROM accounts UNION assets
  // SQLite 沒有 UNION,改為手動合併
  const accUsers = await db
    .selectDistinct({ userId: schema.accounts.userId })
    .from(schema.accounts)
    .where(ne(schema.accounts.userId, ''))
    .all();
  const assetUsers = await db
    .selectDistinct({ userId: schema.assets.userId })
    .from(schema.assets)
    .where(ne(schema.assets.userId, ''))
    .all();
  const userIds = new Set<string>();
  for (const r of accUsers) if (r.userId) userIds.add(r.userId);
  for (const r of assetUsers) if (r.userId) userIds.add(r.userId);

  const today = new Date().toISOString().slice(0, 10);
  const errors: string[] = [];
  let count = 0;
  for (const uid of userIds) {
    try {
      await snapshotForUser(env, uid, today);
      count++;
    } catch (e) {
      errors.push(`[user ${uid}] ${String(e)}`);
    }
  }
  return { count, date: today, errors };
}

export default {
  async scheduled(
    _event: ScheduledController,
    env: Env,
    _ctx: ExecutionContext,
  ): Promise<void> {
    console.log(`[cron-daily] tick at ${new Date().toISOString()}`);
    try {
      // 觸發 FX rate 載入(可放進未來的 FX 更新 cron,目前只是 lazy load 驗證)
      await loadFxRates(env.DB);
      const r = await snapshotAll(env);
      console.log(
        `[cron-daily] snapshot date=${r.date} users=${r.count} errors=${r.errors.length}`,
      );
      if (r.errors.length > 0) {
        console.warn(`[cron-daily] errors: ${r.errors.join('; ')}`);
      }
      // M2.5: 每日流日推演(命理模組)
      try {
        const m = await runMysticalDaily(env);
        console.log(
          `[cron-daily] mystical charts=${m.chartsScanned} readings=${m.readingsCreated} errors=${m.errors.length}`,
        );
        if (m.errors.length > 0) {
          console.warn(`[cron-daily] mystical errors: ${m.errors.join('; ')}`);
        }
      } catch (e) {
        console.error(`[cron-daily] mystical fatal: ${String(e)}`);
      }
    } catch (e) {
      console.error(`[cron-daily] fatal: ${String(e)}`);
    }
  },

  // 手動觸發(方便本機測試與 dashboard 按鈕)
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/run') {
      try {
        const [r, m, b] = await Promise.all([
          snapshotAll(env),
          runMysticalDaily(env),
          // M4.4: 備份(若有綁 R2 才跑,dev 模式可能沒有)
          env.R2 ? backupAllToR2(env) : Promise.resolve({ count: 0, errors: ['R2 not bound (skipped)'] }),
        ]);
        return Response.json({ ok: true, data: { snapshot: r, mystical: m, backup: b } });
      } catch (e) {
        return Response.json({ ok: false, error: String(e) }, { status: 500 });
      }
    }
    return new Response('cron-daily worker', { status: 200 });
  },
};
