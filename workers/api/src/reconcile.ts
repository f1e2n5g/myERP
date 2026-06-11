// M2.4: 餘額對帳機制
// 設計:不修改既有 createTransaction 的雙寫邏輯(避免破壞上線),僅在讀端做驗證。
// 提供 getBalanceReconciliation() 從交易明細 sum 出實際餘額,與 accounts.balance 比較;
// 差 > 0.01 時回傳 drift 警告。reconcileBalance() 主動修正。
import { getDb, schema, assertUserId } from '@erp/db';
import { eq, and, gte } from 'drizzle-orm';
import { convertWith } from '@erp/core';
import { loadFxRates } from './systemProfile.js';
import type { Account, Transaction, Currency } from '@erp/types';

export interface BalanceReconciliation {
  accountId: string;
  storedBalance: number;
  computedBalance: number;
  drift: number;
  driftRatio: number; // |drift| / max(1, |storedBalance|)
  hasDrift: boolean;
  reason: 'in_sync' | 'minor_rounding' | 'cross_currency_loss' | 'transfer_unhandled' | 'manual_edit';
}

const DRIFT_EPSILON = 0.01;
const DRIFT_WARNING_RATIO = 0.001; // 0.1% 以上視為顯著漂移

export async function getBalanceReconciliation(
  d1: D1Database,
  userId: string,
  accountId: string,
): Promise<BalanceReconciliation | null> {
  const uid = assertUserId(userId);
  const db = getDb(d1);

  const accRow = await db
    .select()
    .from(schema.accounts)
    .where(and(eq(schema.accounts.userId, uid), eq(schema.accounts.id, accountId)))
    .get();
  if (!accRow) return null;
  const storedBalance = accRow.balance;
  const accCurrency = accRow.currency as Currency;

  // 取所有交易(不限日期,因為 balance 應該是 sum 全歷史)
  const txRows = await db
    .select()
    .from(schema.transactions)
    .where(
      and(
        eq(schema.transactions.userId, uid),
        eq(schema.transactions.accountId, accountId),
      ),
    )
    .all();

  const rates = await loadFxRates(d1);
  let computed = 0;
  let transferCount = 0;
  for (const tx of txRows) {
    const txCurrency = tx.currency as Currency;
    const inAccCurrency =
      txCurrency === accCurrency
        ? tx.amount
        : convertWith(tx.amount, txCurrency, accCurrency, rates);
    if (tx.direction === 'income') computed += inAccCurrency;
    else if (tx.direction === 'expense') computed -= inAccCurrency;
    else if (tx.direction === 'transfer') transferCount++;
    // transfer: M2.2 已跳過,這裡同樣不計(避免雙重計算)
  }

  const drift = storedBalance - computed;
  const absDrift = Math.abs(drift);
  const hasDrift = absDrift > DRIFT_EPSILON;
  const driftRatio = absDrift / Math.max(1, Math.abs(storedBalance));

  let reason: BalanceReconciliation['reason'];
  if (!hasDrift) reason = 'in_sync';
  else if (driftRatio < DRIFT_WARNING_RATIO) reason = 'minor_rounding';
  else if (transferCount > 0) reason = 'transfer_unhandled';
  else if (rates !== undefined && Object.keys(rates).length > 0) reason = 'cross_currency_loss';
  else reason = 'manual_edit';

  return {
    accountId,
    storedBalance,
    computedBalance: computed,
    drift,
    driftRatio,
    hasDrift,
    reason,
  };
}

/** 主動把 accounts.balance 改為從交易 sum 出的值 */
export async function reconcileBalance(
  d1: D1Database,
  userId: string,
  accountId: string,
): Promise<BalanceReconciliation | null> {
  const r = await getBalanceReconciliation(d1, userId, accountId);
  if (!r) return null;
  const db = getDb(d1);
  const uid = assertUserId(userId);
  await db
    .update(schema.accounts)
    .set({ balance: r.computedBalance, updatedAt: new Date().toISOString() })
    .where(and(eq(schema.accounts.userId, uid), eq(schema.accounts.id, accountId)));
  return r;
}
