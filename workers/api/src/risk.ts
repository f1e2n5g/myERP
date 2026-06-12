// M1.3: 風控引擎 - 對所有 open position 跑一次評估
// 評審 topRisk:#5 cron 改為 per-user fan-out
// 透過 SELECT DISTINCT user_id 拿到有 open position 的用戶清單,逐 user 跑內部 evaluate
import {
  evaluatePosition,
  YahooFinanceProvider,
  CachedProvider,
  lookupContract,
  deriveIV,
  convertWith,
  type OptionChain,
  type FxRateTable,
} from '@erp/core';
import { getDb, schema, assertUserId } from '@erp/db';
import { eq, inArray, and, ne } from 'drizzle-orm';
import type { AlertSeverity, FrozenLeg, OptionLeg, Position, RiskAlert, Currency } from '@erp/types';
import { loadFxRates } from './systemProfile.js';

const CACHE_TTL_MS = 60_000; // 1 分鐘

function getProvider(d1: D1Database) {
  const yahoo = new YahooFinanceProvider();
  return new CachedProvider(
    yahoo,
    async (symbol) => {
      const db = getDb(d1);
      const row = await db
        .select()
        .from(schema.quoteCache)
        .where(eq(schema.quoteCache.symbol, symbol))
        .get();
      if (!row) return null;
      return {
        symbol: row.symbol,
        price: row.price,
        source: row.source as 'yahoo' | 'manual',
        ts: row.ts,
      };
    },
    async (q) => {
      const db = getDb(d1);
      await db
        .insert(schema.quoteCache)
        .values({
          symbol: q.symbol,
          price: q.price,
          source: q.source,
          ts: q.ts,
          raw: null,
        })
        .onConflictDoUpdate({
          target: schema.quoteCache.symbol,
          set: { price: q.price, ts: q.ts, source: q.source },
        });
    },
    CACHE_TTL_MS,
  );
}

// 從 option chain 取各腿真實 IV:優先用 chain 直接給的 IV,其次用 mid 反推,
// 都沒有才回 0.3 fallback。給 computePositionPnL 算 P&L 用。
function resolveLegIv(
  chain: OptionChain | null,
  leg: Pick<OptionLeg, 'strike' | 'optionType' | 'expiry'>,
  spot: number,
): number {
  if (chain) {
    const c = lookupContract(chain, leg.strike, leg.optionType);
    if (c) {
      // Yahoo 有時回 garbage IV(如 1e-5),低於 2% 視為無效 → 改用 mid 反推
      if (c.iv != null && c.iv > 0.02) return c.iv;
      if (c.mid > 0) return deriveIV(c.mid, chain.underlyingPrice || spot, leg.strike, leg.expiry, leg.optionType);
    }
  }
  return 0.3;
}

// === Per-user 風控(被 fan-out 呼叫) ===
async function runRiskCheckForUser(
  d1: D1Database,
  userId: string,
): Promise<{ positions: number; snapshots: number; alerts: number; errors: string[] }> {
  const uid = assertUserId(userId);
  const db = getDb(d1);
  const openPositions = await db
    .select()
    .from(schema.positions)
    .where(and(eq(schema.positions.userId, uid), eq(schema.positions.status, 'open')))
    .all();
  if (openPositions.length === 0) {
    return { positions: 0, snapshots: 0, alerts: 0, errors: [] };
  }

  const ids = openPositions.map((p) => p.id);
  const allLegs = await db
    .select()
    .from(schema.optionLegs)
    .where(and(eq(schema.optionLegs.userId, uid), inArray(schema.optionLegs.positionId, ids)))
    .all();

  const legsByPos = new Map<string, OptionLeg[]>();
  for (const leg of allLegs) {
    const arr = legsByPos.get(leg.positionId) ?? [];
    arr.push({
      id: leg.id,
      positionId: leg.positionId,
      legIndex: leg.legIndex,
      action: leg.action as 'buy' | 'sell',
      optionType: leg.optionType as 'call' | 'put',
      strike: leg.strike,
      expiry: leg.expiry,
      premium: leg.premium,
      quantity: leg.quantity,
    });
    legsByPos.set(leg.positionId, arr);
  }

  const symbols = [...new Set(openPositions.map((p) => p.symbol))];
  const provider = getProvider(d1);

  const errors: string[] = [];
  let snapshots = 0;
  let alerts = 0;
  let quotes: Awaited<ReturnType<typeof provider.getQuotes>> = [];
  try {
    quotes = await provider.getQuotes(symbols);
  } catch (e) {
    errors.push(`quote fetch: ${String(e)}`);
  }
  const priceMap = new Map(quotes.map((q) => [q.symbol, q.price]));

  // M1.3: 流動性只算此 user 的帳戶
  // M2.1: 用動態 FX rate 換算各幣別到 USD
  const allAccounts = await db
    .select()
    .from(schema.accounts)
    .where(eq(schema.accounts.userId, uid))
    .all();
  const rates = await loadFxRates(d1);
  let netLiquidityUsd = 0;
  for (const acc of allAccounts) {
    if (acc.isArchived) continue;
    netLiquidityUsd += convertWith(acc.balance, acc.currency as Currency, 'USD', rates);
  }

  const expiriesBySymbol = new Map<string, Set<string>>();
  for (const row of openPositions) {
    const legs = legsByPos.get(row.id) ?? [];
    const set = expiriesBySymbol.get(row.symbol) ?? new Set();
    for (const l of legs) set.add(l.expiry);
    expiriesBySymbol.set(row.symbol, set);
  }
  const chainByKey = new Map<string, OptionChain | null>();
  for (const [sym, exps] of expiriesBySymbol) {
    for (const exp of exps) {
      const key = `${sym}|${exp}`;
      try {
        const chain = await provider.getOptionChain(sym, exp);
        chainByKey.set(key, chain);
      } catch {
        chainByKey.set(key, null);
      }
    }
  }

  for (const row of openPositions) {
    const position: Position = {
      id: row.id,
      symbol: row.symbol,
      strategy: row.strategy as Position['strategy'],
      status: row.status as Position['status'],
      openedAt: row.openedAt,
      closedAt: row.closedAt,
      netPremium: row.netPremium,
      contracts: row.contracts,
      underlyingPriceAtOpen: row.underlyingPriceAtOpen,
      note: row.note,
      createdAt: row.createdAt,
    };
    const legs = legsByPos.get(position.id) ?? [];
    if (legs.length === 0) {
      errors.push(`position ${position.id} (${position.symbol}) has no legs`);
      continue;
    }
    const spot = priceMap.get(position.symbol);
    if (spot == null) {
      errors.push(`no quote for ${position.symbol}`);
      continue;
    }

    const evaluation = evaluatePosition({
      position,
      legs,
      spot,
      netLiquidity: netLiquidityUsd,
      now: new Date(),
      // 用 option chain 的真實 IV 算 P&L(取代 0.3 fallback)
      ivByLeg: (leg) => resolveLegIv(chainByKey.get(`${position.symbol}|${leg.expiry}`) ?? null, leg, spot),
    });

    const enrichedLegs: FrozenLeg[] = evaluation.pnl.currentLegValues.map((f) => {
      const leg = legs.find((l) => l.id === f.id);
      if (!leg) return f;
      const key = `${position.symbol}|${leg.expiry}`;
      const chain = chainByKey.get(key);
      if (chain) {
        const c = lookupContract(chain, leg.strike, leg.optionType);
        if (c && c.mid > 0) {
          return { ...f, currentValue: c.mid };
        }
      }
      return f;
    });

    const snapId = crypto.randomUUID();
    await db.insert(schema.riskSnapshots).values({
      id: snapId,
      userId: uid,
      positionId: position.id,
      ts: new Date().toISOString(),
      underlyingPrice: spot,
      netPnl: evaluation.pnl.netPnl,
      marginRequirement: evaluation.marginRequirement,
      marginRatio: evaluation.marginRatio,
      dte: evaluation.dte,
      breachedRules: JSON.stringify(evaluation.hits.map((h) => h.rule)),
      legsJson: JSON.stringify(enrichedLegs),
    });
    snapshots++;

    for (const hit of evaluation.hits) {
      await db.insert(schema.riskAlerts).values({
        id: crypto.randomUUID(),
        userId: uid,
        positionId: position.id,
        ts: new Date().toISOString(),
        severity: hit.severity as AlertSeverity,
        rule: hit.rule,
        message: hit.message,
        snapshotId: snapId,
        acknowledged: false,
      });
      alerts++;
    }
  }

  return { positions: openPositions.length, snapshots, alerts, errors };
}

// === Public API ===

export async function runRiskCheckForAll(d1: D1Database): Promise<{
  positions: number;
  snapshots: number;
  alerts: number;
  errors: string[];
}> {
  const db = getDb(d1);
  // M1.3 fan-out: 拿有 open position 的所有 user_id,逐 user 跑
  const userRows = await db
    .selectDistinct({ userId: schema.positions.userId })
    .from(schema.positions)
    .where(ne(schema.positions.userId, ''))  // 全 user 含 NULL 不算(應該被 trigger 擋)
    .all();
  const userIds = userRows.map((r) => r.userId).filter((id): id is string => !!id);

  if (userIds.length === 0) {
    return { positions: 0, snapshots: 0, alerts: 0, errors: [] };
  }

  let totalPositions = 0;
  let totalSnapshots = 0;
  let totalAlerts = 0;
  const allErrors: string[] = [];

  for (const uid of userIds) {
    try {
      const r = await runRiskCheckForUser(d1, uid);
      totalPositions += r.positions;
      totalSnapshots += r.snapshots;
      totalAlerts += r.alerts;
      for (const e of r.errors) allErrors.push(`[user ${uid}] ${e}`);
    } catch (e) {
      allErrors.push(`[user ${uid}] fatal: ${String(e)}`);
    }
  }

  return {
    positions: totalPositions,
    snapshots: totalSnapshots,
    alerts: totalAlerts,
    errors: allErrors,
  };
}

export async function runRiskCheckForPosition(
  d1: D1Database,
  userId: string,
  positionId: string,
): Promise<{ snapshots: number; alerts: number; error?: string }> {
  const uid = assertUserId(userId);
  const db = getDb(d1);
  const row = await db
    .select()
    .from(schema.positions)
    .where(and(eq(schema.positions.userId, uid), eq(schema.positions.id, positionId)))
    .get();
  if (!row) return { snapshots: 0, alerts: 0, error: 'position not found' };

  const position: Position = {
    id: row.id,
    symbol: row.symbol,
    strategy: row.strategy as Position['strategy'],
    status: row.status as Position['status'],
    openedAt: row.openedAt,
    closedAt: row.closedAt,
    netPremium: row.netPremium,
    contracts: row.contracts,
    underlyingPriceAtOpen: row.underlyingPriceAtOpen,
    note: row.note,
    createdAt: row.createdAt,
  };
  const legRows = await db
    .select()
    .from(schema.optionLegs)
    .where(and(eq(schema.optionLegs.userId, uid), eq(schema.optionLegs.positionId, positionId)))
    .all();
  if (legRows.length === 0) return { snapshots: 0, alerts: 0, error: 'no legs' };

  const legs: OptionLeg[] = legRows.map((l) => ({
    id: l.id,
    positionId: l.positionId,
    legIndex: l.legIndex,
    action: l.action as 'buy' | 'sell',
    optionType: l.optionType as 'call' | 'put',
    strike: l.strike,
    expiry: l.expiry,
    premium: l.premium,
    quantity: l.quantity,
  }));

  const provider = getProvider(d1);
  let spot: number;
  try {
    const q = await provider.getQuote(position.symbol);
    spot = q.price;
  } catch (e) {
    return { snapshots: 0, alerts: 0, error: `quote: ${String(e)}` };
  }

  // M1.3 + M2.1: 流動性只算此 user,用動態 FX rate 換算到 USD
  const allAccounts = await db
    .select()
    .from(schema.accounts)
    .where(eq(schema.accounts.userId, uid))
    .all();
  const rates = await loadFxRates(d1);
  let netLiquidityUsd = 0;
  for (const acc of allAccounts) {
    if (acc.isArchived) continue;
    netLiquidityUsd += convertWith(acc.balance, acc.currency as Currency, 'USD', rates);
  }

  // 先抓 option chain,讓 P&L 用真實 IV(取代 0.3 fallback)
  let chain: OptionChain | null = null;
  try {
    chain = await provider.getOptionChain(position.symbol, legs[0]!.expiry);
  } catch {
    // 忽略,chain 維持 null → resolveLegIv 回 0.3
  }

  const evaluation = evaluatePosition({
    position,
    legs,
    spot,
    netLiquidity: netLiquidityUsd,
    now: new Date(),
    ivByLeg: (leg) => resolveLegIv(chain, leg, spot),
  });

  // legsJson 的 currentValue 優先用 chain 真實 mid
  const enrichedLegs = chain
    ? evaluation.pnl.currentLegValues.map((f) => {
        const leg = legs.find((l) => l.id === f.id);
        if (!leg) return f;
        const c = lookupContract(chain!, leg.strike, leg.optionType);
        if (c && c.mid > 0) return { ...f, currentValue: c.mid };
        return f;
      })
    : evaluation.pnl.currentLegValues;

  const snapId = crypto.randomUUID();
  await db.insert(schema.riskSnapshots).values({
    id: snapId,
    userId: uid,
    positionId: position.id,
    ts: new Date().toISOString(),
    underlyingPrice: spot,
    netPnl: evaluation.pnl.netPnl,
    marginRequirement: evaluation.marginRequirement,
    marginRatio: evaluation.marginRatio,
    dte: evaluation.dte,
    breachedRules: JSON.stringify(evaluation.hits.map((h) => h.rule)),
    legsJson: JSON.stringify(enrichedLegs),
  });

  let alerts = 0;
  for (const hit of evaluation.hits) {
    await db.insert(schema.riskAlerts).values({
      id: crypto.randomUUID(),
      userId: uid,
      positionId: position.id,
      ts: new Date().toISOString(),
      severity: hit.severity as AlertSeverity,
      rule: hit.rule,
      message: hit.message,
      snapshotId: snapId,
      acknowledged: false,
    });
    alerts++;
  }

  return { snapshots: 1, alerts };
}

export async function listAlerts(
  d1: D1Database,
  userId: string,
  opts: { acknowledged?: boolean; limit?: number } = {},
): Promise<RiskAlert[]> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const limit = opts.limit ?? 100;
  const conditions = [eq(schema.riskAlerts.userId, uid)];
  if (opts.acknowledged === false) {
    conditions.push(eq(schema.riskAlerts.acknowledged, false));
  } else if (opts.acknowledged === true) {
    conditions.push(eq(schema.riskAlerts.acknowledged, true));
  }
  const where = and(...conditions);
  const rows = await db
    .select()
    .from(schema.riskAlerts)
    .where(where)
    .orderBy(schema.riskAlerts.ts)
    .limit(limit)
    .all();
  return rows.map((r) => ({
    id: r.id,
    positionId: r.positionId,
    ts: r.ts,
    severity: r.severity as AlertSeverity,
    rule: r.rule,
    message: r.message,
    snapshotId: r.snapshotId,
    acknowledged: r.acknowledged,
  }));
}
