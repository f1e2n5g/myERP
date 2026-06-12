// Holdings CRUD — 股票/ETF/加密貨幣持倉
// P1-4 修正:DB 只存原始量(quantity / costBasis / currentPrice / asOfDate),
// 衍生值(marketValue / pnl / pnlPct)在讀取時由 deriveHolding() 計算,
// 確保「價格更新但 pnl 沒重算」的雙寫漂移不再發生
import { getDb, schema, assertUserId } from '@erp/db';
import { eq, and, desc, asc, like } from 'drizzle-orm';

export interface Holding {
  id: string;
  userId: string;
  market: 'TW' | 'US' | 'MIXED' | 'CRYPTO';
  symbol: string;
  name: string;
  assetClass: 'stock' | 'etf' | 'crypto' | 'cash_equiv';
  quantity: number;
  costBasis: number;
  costBasisCcy: string;
  currentPrice: number | null;
  // 以下是衍生值 — DB 不寫死,讀取時由 deriveHolding() 計算
  marketValue: number;
  marketValueCcy: string;
  pnl: number;
  pnlPct: number | null;
  account: string | null;
  note: string | null;
  asOfDate: string | null;
  createdAt: string;
  updatedAt: string;
}

// ─── 衍生值計算(單一寫入路徑)───
// 規則:currentPrice 為 null 時,marketValue = costBasis(以成本當估值),pnl = 0
//       pnlPct = pnl / costBasis(避免除以 0)
function deriveHolding(row: {
  quantity: number; costBasis: number; currentPrice: number | null; costBasisCcy: string;
}): { marketValue: number; marketValueCcy: string; pnl: number; pnlPct: number | null } {
  const price = row.currentPrice ?? row.costBasis;
  const marketValue = price * row.quantity;
  const pnl = marketValue - row.costBasis;
  const pnlPct = row.costBasis > 0 ? (pnl / row.costBasis) * 100 : null;
  return { marketValue, marketValueCcy: row.costBasisCcy, pnl, pnlPct };
}

// DB row 對外 Holding 介面(套上衍生值)
type DbRow = {
  id: string; userId: string | null;
  market: string; symbol: string; name: string; assetClass: string;
  quantity: number; costBasis: number; costBasisCcy: string;
  currentPrice: number | null;
  marketValue: number; marketValueCcy: string; // 仍從 DB 讀(舊資料相容),但會被 deriveHolding 覆寫
  pnl: number; pnlPct: number | null;
  account: string | null; note: string | null; asOfDate: string | null;
  createdAt: string; updatedAt: string;
};
function rowToHolding(row: DbRow, uid: string): Holding {
  const derived = deriveHolding({
    quantity: row.quantity, costBasis: row.costBasis,
    currentPrice: row.currentPrice, costBasisCcy: row.costBasisCcy,
  });
  return {
    id: row.id, userId: row.userId ?? uid,
    market: row.market as Holding['market'],
    symbol: row.symbol, name: row.name,
    assetClass: row.assetClass as Holding['assetClass'],
    quantity: row.quantity, costBasis: row.costBasis, costBasisCcy: row.costBasisCcy,
    currentPrice: row.currentPrice,
    ...derived, // marketValue / marketValueCcy / pnl / pnlPct 由計算決定
    account: row.account, note: row.note, asOfDate: row.asOfDate,
    createdAt: row.createdAt, updatedAt: row.updatedAt,
  };
}

export async function listHoldings(
  d1: D1Database,
  userId: string,
  opts: { market?: string; account?: string; search?: string; sortBy?: 'pnl' | 'market_value' | 'symbol'; limit?: number } = {},
): Promise<Holding[]> {
  const uid = assertUserId(userId);
  const conds = [eq(schema.holdings.userId, uid)];
  if (opts.market) conds.push(eq(schema.holdings.market, opts.market));
  if (opts.account) conds.push(eq(schema.holdings.account, opts.account));
  if (opts.search) conds.push(like(schema.holdings.symbol, `%${opts.search}%`));
  // 排序用「衍生值計算後的結果」,所以撈出來後 in-memory sort
  const rows = (await getDb(d1).select().from(schema.holdings)
    .where(and(...conds))
    .all()) as unknown as DbRow[];
  const all = rows.map((r) => rowToHolding(r, uid));
  // 排序:market_value 預設 desc(大到小),pnl desc,symbol asc
  if (opts.sortBy === 'pnl') all.sort((a, b) => b.pnl - a.pnl);
  else if (opts.sortBy === 'market_value') all.sort((a, b) => b.marketValue - a.marketValue);
  else all.sort((a, b) => a.market.localeCompare(b.market));
  return opts.limit ? all.slice(0, opts.limit) : all;
}

export async function getHolding(d1: D1Database, userId: string, id: string): Promise<Holding | null> {
  const uid = assertUserId(userId);
  const row = (await getDb(d1).select().from(schema.holdings)
    .where(and(eq(schema.holdings.userId, uid), eq(schema.holdings.id, id)))
    .get()) as unknown as DbRow | undefined;
  return row ? rowToHolding(row, uid) : null;
}

// 寫入介面:只收原始量;接受舊欄位向後相容,但實際寫入時忽略衍生值
export interface CreateHoldingInput {
  market: string; symbol: string; name: string; assetClass: string;
  quantity: number; costBasis: number; costBasisCcy?: string;
  currentPrice?: number | null; account?: string | null;
  note?: string | null; asOfDate?: string | null;
}

export async function createHolding(
  d1: D1Database, userId: string, data: CreateHoldingInput,
): Promise<Holding> {
  const uid = assertUserId(userId);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await getDb(d1).insert(schema.holdings).values({
    id, userId: uid,
    market: data.market, symbol: data.symbol, name: data.name, assetClass: data.assetClass,
    quantity: data.quantity, costBasis: data.costBasis, costBasisCcy: data.costBasisCcy ?? 'TWD',
    currentPrice: data.currentPrice ?? null,
    // 衍生值欄位:DB 預設 0;讀取時由 deriveHolding() 算
    marketValue: 0, marketValueCcy: data.costBasisCcy ?? 'TWD', pnl: 0, pnlPct: null,
    account: data.account ?? null, note: data.note ?? null, asOfDate: data.asOfDate ?? null,
    createdAt: now, updatedAt: now,
  });
  const row: DbRow = {
    id, userId: uid,
    market: data.market, symbol: data.symbol, name: data.name, assetClass: data.assetClass,
    quantity: data.quantity, costBasis: data.costBasis, costBasisCcy: data.costBasisCcy ?? 'TWD',
    currentPrice: data.currentPrice ?? null,
    marketValue: 0, marketValueCcy: data.costBasisCcy ?? 'TWD', pnl: 0, pnlPct: null,
    account: data.account ?? null, note: data.note ?? null, asOfDate: data.asOfDate ?? null,
    createdAt: now, updatedAt: now,
  };
  return rowToHolding(row, uid);
}

// 寫入介面:只允許修改原始量欄位;衍生值欄位被過濾掉
const UPDATABLE_HOLDING_FIELDS = new Set([
  'market', 'symbol', 'name', 'assetClass',
  'quantity', 'costBasis', 'costBasisCcy',
  'currentPrice', 'account', 'note', 'asOfDate',
]);

export async function updateHolding(
  d1: D1Database, userId: string, id: string, patch: Record<string, unknown>,
): Promise<boolean> {
  const uid = assertUserId(userId);
  // 過濾掉衍生值欄位與 userId,避免 LLM 工具任意改
  const safePatch: Record<string, unknown> = { updatedAt: new Date().toISOString() };
  for (const [k, v] of Object.entries(patch)) {
    if (UPDATABLE_HOLDING_FIELDS.has(k)) safePatch[k] = v;
  }
  const res = await getDb(d1).update(schema.holdings).set(safePatch)
    .where(and(eq(schema.holdings.userId, uid), eq(schema.holdings.id, id)));
  return (res as { meta?: { changes?: number } }).meta?.changes !== 0;
}

export async function deleteHolding(
  d1: D1Database, userId: string, id: string,
): Promise<boolean> {
  const uid = assertUserId(userId);
  const res = await getDb(d1).delete(schema.holdings)
    .where(and(eq(schema.holdings.userId, uid), eq(schema.holdings.id, id)));
  return (res as { meta?: { changes?: number } }).meta?.changes !== 0;
}

// 統計 — 用 core/convertWith 走動態匯率(取代寫死 USD_TWD)
import { toTWDWith } from '@erp/core';
import { loadFxRates } from './systemProfile.js';
import type { FxRateTable } from '@erp/core';

export interface HoldingsStats {
  totalCount: number;
  totalMarketValueTwd: number;
  totalPnlTwd: number;
  byMarket: Record<string, { count: number; valueTwd: number; pnlTwd: number }>;
  byAssetClass: Record<string, { count: number; valueTwd: number; pnlTwd: number }>;
}

export async function getHoldingsStats(d1: D1Database, userId: string): Promise<HoldingsStats> {
  const all = await listHoldings(d1, userId);
  const fx: FxRateTable = await loadFxRates(d1);
  const byMarket: HoldingsStats['byMarket'] = {};
  const byAssetClass: HoldingsStats['byAssetClass'] = {};
  let totalValueTwd = 0;
  let totalPnlTwd = 0;
  for (const h of all) {
    const ccy = h.marketValueCcy as Parameters<typeof toTWDWith>[1];
    const valueTwd = toTWDWith(h.marketValue, ccy, fx);
    const pnlTwd = toTWDWith(h.pnl, ccy, fx);
    totalValueTwd += valueTwd;
    totalPnlTwd += pnlTwd;
    if (!byMarket[h.market]) byMarket[h.market] = { count: 0, valueTwd: 0, pnlTwd: 0 };
    const mbucket = byMarket[h.market]!;
    mbucket.count++;
    mbucket.valueTwd += valueTwd;
    mbucket.pnlTwd += pnlTwd;
    if (!byAssetClass[h.assetClass]) byAssetClass[h.assetClass] = { count: 0, valueTwd: 0, pnlTwd: 0 };
    const bucket = byAssetClass[h.assetClass]!;
    bucket.count++;
    bucket.valueTwd += valueTwd;
    bucket.pnlTwd += pnlTwd;
  }
  return { totalCount: all.length, totalMarketValueTwd: totalValueTwd, totalPnlTwd, byMarket, byAssetClass };
}
