// M4.4: D1 → R2 備份
// 對每個 user 序列化帳戶/交易/資產/部位寫成 JSON 上傳 R2
// 路徑:backups/YYYY-MM-DD/{userId}.json
import { getDb, schema } from '@erp/db';
import { ne } from 'drizzle-orm';

export interface BackupResult {
  count: number;
  errors: string[];
}

export async function backupAllToR2(env: { DB: D1Database; R2?: R2Bucket }): Promise<BackupResult> {
  if (!env.R2) return { count: 0, errors: ['R2 not bound'] };
  const db = getDb(env.DB);
  const result: BackupResult = { count: 0, errors: [] };

  const today = new Date().toISOString().slice(0, 10);
  const accUsers = await db
    .selectDistinct({ userId: schema.accounts.userId })
    .from(schema.accounts)
    .where(ne(schema.accounts.userId, ''))
    .all();
  const txUsers = await db
    .selectDistinct({ userId: schema.transactions.userId })
    .from(schema.transactions)
    .where(ne(schema.transactions.userId, ''))
    .all();
  const assetUsers = await db
    .selectDistinct({ userId: schema.assets.userId })
    .from(schema.assets)
    .where(ne(schema.assets.userId, ''))
    .all();

  const userIds = new Set<string>();
  for (const r of [...accUsers, ...txUsers, ...assetUsers]) {
    if (r.userId) userIds.add(r.userId);
  }

  for (const uid of userIds) {
    try {
      const accounts = await db
        .select()
        .from(schema.accounts)
        .where(ne(schema.accounts.userId, ''))
        .all()
        .then((rows) => rows.filter((r) => r.userId === uid));
      const transactions = await db
        .select()
        .from(schema.transactions)
        .where(ne(schema.transactions.userId, ''))
        .all()
        .then((rows) => rows.filter((r) => r.userId === uid));
      const assets = await db
        .select()
        .from(schema.assets)
        .where(ne(schema.assets.userId, ''))
        .all()
        .then((rows) => rows.filter((r) => r.userId === uid));

      const payload = {
        userId: uid,
        ts: new Date().toISOString(),
        counts: { accounts: accounts.length, transactions: transactions.length, assets: assets.length },
        data: { accounts, transactions, assets },
      };
      const key = `backups/${today}/${uid}.json`;
      await env.R2.put(key, JSON.stringify(payload, null, 2), {
        httpMetadata: { contentType: 'application/json' },
      });
      result.count++;
    } catch (e) {
      result.errors.push(`[user ${uid}] ${String(e)}`);
    }
  }
  return result;
}
