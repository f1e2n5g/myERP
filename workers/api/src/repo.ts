// M1.3: accounts/transactions/assets repo,所有 query 強制帶 user_id 過濾
// M2.2: 跨幣別交易餘額用 FX rate 換算後寫入
import { getDb, schema, assertUserId, scopedWhere } from '@erp/db';
import { eq, desc, and } from 'drizzle-orm';
import { convertWith } from '@erp/core';
import type { Account, Asset, Transaction } from '@erp/types';
import { loadFxRates } from './systemProfile.js';

// === Accounts ===
export async function listAccounts(d1: D1Database, userId: string): Promise<Account[]> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const rows = await db
    .select()
    .from(schema.accounts)
    .where(eq(schema.accounts.userId, uid))
    .all();
  return rows.map(toAccount);
}

export async function getAccount(
  d1: D1Database,
  userId: string,
  id: string,
): Promise<Account | null> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const row = await db
    .select()
    .from(schema.accounts)
    .where(and(eq(schema.accounts.userId, uid), eq(schema.accounts.id, id)))
    .get();
  return row ? toAccount(row) : null;
}

export async function createAccount(
  d1: D1Database,
  userId: string,
  data: Omit<Account, 'id' | 'createdAt' | 'updatedAt' | 'isArchived'> & {
    isArchived?: boolean;
  },
): Promise<Account> {
  const uid = assertUserId(userId);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const db = getDb(d1);
  await db.insert(schema.accounts).values({
    id,
    userId: uid,
    name: data.name,
    bank: data.bank,
    currency: data.currency,
    type: data.type,
    balance: data.balance,
    isArchived: data.isArchived ?? false,
    createdAt: now,
    updatedAt: now,
  });
  return { ...data, id, isArchived: data.isArchived ?? false, createdAt: now, updatedAt: now };
}

export async function updateAccount(
  d1: D1Database,
  userId: string,
  id: string,
  patch: Partial<Omit<Account, 'id' | 'createdAt'>>,
): Promise<Account | null> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const now = new Date().toISOString();
  await db
    .update(schema.accounts)
    .set({ ...patch, updatedAt: now })
    .where(and(eq(schema.accounts.userId, uid), eq(schema.accounts.id, id)));
  return getAccount(d1, uid, id);
}

export async function deleteAccount(d1: D1Database, userId: string, id: string): Promise<void> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  await db
    .delete(schema.accounts)
    .where(and(eq(schema.accounts.userId, uid), eq(schema.accounts.id, id)));
}

// === Transactions ===
export async function listTransactions(
  d1: D1Database,
  userId: string,
  opts: { accountId?: string; limit?: number } = {},
): Promise<Transaction[]> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const limit = opts.limit ?? 100;
  const conditions = [eq(schema.transactions.userId, uid)];
  if (opts.accountId) conditions.push(eq(schema.transactions.accountId, opts.accountId));
  const where = and(...conditions);
  const rows = await db
    .select()
    .from(schema.transactions)
    .where(where)
    .orderBy(desc(schema.transactions.date))
    .limit(limit)
    .all();
  return rows.map(toTransaction);
}

export async function createTransaction(
  d1: D1Database,
  userId: string,
  data: Omit<Transaction, 'id' | 'createdAt'>,
): Promise<Transaction> {
  const uid = assertUserId(userId);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const db = getDb(d1);
  await db.insert(schema.transactions).values({
    id,
    userId: uid,
    accountId: data.accountId,
    date: data.date,
    amount: data.amount,
    currency: data.currency,
    direction: data.direction,
    category: data.category,
    merchant: data.merchant,
    note: data.note,
    createdAt: now,
  });

  // 更新帳戶餘額(限定此用戶)
  // M2.2: 跨幣別交易用 FX rate 換算成 acc.currency 後再寫入
  // M2.x: direction === 'transfer' 不更新餘額(待 M2.4 對帳 + transfer 流程設計)
  const acc = await getAccount(d1, uid, data.accountId);
  if (acc && data.direction !== 'transfer') {
    const sign = data.direction === 'income' ? 1 : data.direction === 'expense' ? -1 : 0;
    let delta: number;
    if (data.currency === acc.currency) {
      delta = data.amount * sign;
    } else {
      // 跨幣別:用 FX rate 換算
      const rates = await loadFxRates(d1);
      delta = convertWith(data.amount, data.currency, acc.currency, rates) * sign;
    }
    if (delta !== 0) {
      await updateAccount(d1, uid, data.accountId, {
        balance: acc.balance + delta,
      });
    }
  }

  return { ...data, id, createdAt: now };
}

export async function deleteTransaction(d1: D1Database, userId: string, id: string): Promise<void> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  await db
    .delete(schema.transactions)
    .where(and(eq(schema.transactions.userId, uid), eq(schema.transactions.id, id)));
}

// === Assets ===
export async function listAssets(d1: D1Database, userId: string): Promise<Asset[]> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const rows = await db
    .select()
    .from(schema.assets)
    .where(eq(schema.assets.userId, uid))
    .all();
  return rows.map(toAsset);
}

export async function createAsset(
  d1: D1Database,
  userId: string,
  data: Omit<Asset, 'id' | 'createdAt' | 'updatedAt'>,
): Promise<Asset> {
  const uid = assertUserId(userId);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const db = getDb(d1);
  await db.insert(schema.assets).values({
    id,
    userId: uid,
    name: data.name,
    category: data.category,
    cost: data.cost,
    acquiredAt: data.acquiredAt,
    currentValue: data.currentValue,
    note: data.note,
    createdAt: now,
    updatedAt: now,
  });
  return { ...data, id, createdAt: now, updatedAt: now };
}

export async function updateAsset(
  d1: D1Database,
  userId: string,
  id: string,
  patch: Partial<Omit<Asset, 'id' | 'createdAt'>>,
): Promise<Asset | null> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const now = new Date().toISOString();
  await db
    .update(schema.assets)
    .set({ ...patch, updatedAt: now })
    .where(and(eq(schema.assets.userId, uid), eq(schema.assets.id, id)));
  return getAsset(d1, uid, id);
}

export async function getAsset(
  d1: D1Database,
  userId: string,
  id: string,
): Promise<Asset | null> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const row = await db
    .select()
    .from(schema.assets)
    .where(and(eq(schema.assets.userId, uid), eq(schema.assets.id, id)))
    .get();
  return row ? toAsset(row) : null;
}

export async function deleteAsset(d1: D1Database, userId: string, id: string): Promise<void> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  await db
    .delete(schema.assets)
    .where(and(eq(schema.assets.userId, uid), eq(schema.assets.id, id)));
}

// === mappers ===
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

function toTransaction(row: typeof schema.transactions.$inferSelect): Transaction {
  return {
    id: row.id,
    accountId: row.accountId,
    date: row.date,
    amount: row.amount,
    currency: row.currency as Transaction['currency'],
    direction: row.direction as Transaction['direction'],
    category: row.category as Transaction['category'],
    merchant: row.merchant,
    note: row.note,
    createdAt: row.createdAt,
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
