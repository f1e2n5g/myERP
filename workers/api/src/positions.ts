// M1.3: positions / option_legs repo,所有 query 強制帶 user_id
import { getDb, schema, assertUserId } from '@erp/db';
import { eq, desc, and, inArray } from 'drizzle-orm';
import type { OptionLeg, Position } from '@erp/types';

export async function listPositions(
  d1: D1Database,
  userId: string,
  opts: { status?: Position['status'] } = {},
): Promise<Position[]> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const conditions = [eq(schema.positions.userId, uid)];
  if (opts.status) conditions.push(eq(schema.positions.status, opts.status));
  const rows = await db
    .select()
    .from(schema.positions)
    .where(and(...conditions))
    .orderBy(desc(schema.positions.openedAt))
    .all();
  return rows.map(toPosition);
}

export async function getPosition(
  d1: D1Database,
  userId: string,
  id: string,
): Promise<Position | null> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const row = await db
    .select()
    .from(schema.positions)
    .where(and(eq(schema.positions.userId, uid), eq(schema.positions.id, id)))
    .get();
  return row ? toPosition(row) : null;
}

export async function getLegsForPosition(
  d1: D1Database,
  userId: string,
  positionId: string,
): Promise<OptionLeg[]> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const rows = await db
    .select()
    .from(schema.optionLegs)
    .where(and(eq(schema.optionLegs.userId, uid), eq(schema.optionLegs.positionId, positionId)))
    .all();
  return rows
    .map(toLeg)
    .sort((a, b) => a.legIndex - b.legIndex);
}

export async function createPosition(
  d1: D1Database,
  userId: string,
  data: {
    symbol: string;
    strategy: Position['strategy'];
    openedAt: string;
    netPremium: number;
    contracts: number;
    underlyingPriceAtOpen: number | null;
    note: string | null;
    legs: Array<Omit<OptionLeg, 'id' | 'positionId'>>;
  },
): Promise<Position> {
  const uid = assertUserId(userId);
  const id = crypto.randomUUID();
  const db = getDb(d1);
  await db.insert(schema.positions).values({
    id,
    userId: uid,
    symbol: data.symbol,
    strategy: data.strategy,
    status: 'open',
    openedAt: data.openedAt,
    closedAt: null,
    netPremium: data.netPremium,
    contracts: data.contracts,
    underlyingPriceAtOpen: data.underlyingPriceAtOpen,
    note: data.note,
  });
  for (const leg of data.legs) {
    await db.insert(schema.optionLegs).values({
      id: crypto.randomUUID(),
      userId: uid,
      positionId: id,
      legIndex: leg.legIndex,
      action: leg.action,
      optionType: leg.optionType,
      strike: leg.strike,
      expiry: leg.expiry,
      premium: leg.premium,
      quantity: leg.quantity,
    });
  }
  return {
    id,
    symbol: data.symbol,
    strategy: data.strategy,
    status: 'open',
    openedAt: data.openedAt,
    closedAt: null,
    netPremium: data.netPremium,
    contracts: data.contracts,
    underlyingPriceAtOpen: data.underlyingPriceAtOpen,
    note: data.note,
    createdAt: new Date().toISOString(),
  };
}

export async function updatePosition(
  d1: D1Database,
  userId: string,
  id: string,
  patch: Partial<Pick<Position, 'status' | 'closedAt' | 'note'>>,
): Promise<Position | null> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  await db
    .update(schema.positions)
    .set(patch)
    .where(and(eq(schema.positions.userId, uid), eq(schema.positions.id, id)));
  return getPosition(d1, uid, id);
}

export async function deletePosition(d1: D1Database, userId: string, id: string): Promise<void> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  await db
    .delete(schema.positions)
    .where(and(eq(schema.positions.userId, uid), eq(schema.positions.id, id)));
}

function toPosition(row: typeof schema.positions.$inferSelect): Position {
  return {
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
}

function toLeg(row: typeof schema.optionLegs.$inferSelect): OptionLeg {
  return {
    id: row.id,
    positionId: row.positionId,
    legIndex: row.legIndex,
    action: row.action as 'buy' | 'sell',
    optionType: row.optionType as 'call' | 'put',
    strike: row.strike,
    expiry: row.expiry,
    premium: row.premium,
    quantity: row.quantity,
  };
}
