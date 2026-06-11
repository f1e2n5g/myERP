// Phase 4: 命理 - charts/readings CRUD (M1.3 多租戶)
import { getDb, schema, assertUserId, type D1Database } from '@erp/db';
import { eq, desc, and } from 'drizzle-orm';
import {
  computeBazi,
  computeZiwei,
  computeAstrology,
  type BaziChart,
  type ZiweiChart,
  type AstrologyChart,
} from '@erp/core';
import type {
  Chart,
  ChartType,
  ChartGender,
  Reading,
  ReadingScope,
} from '@erp/types';

interface CreateChartInput {
  type: ChartType;
  name: string;
  birthDatetime: string; // ISO
  timezone?: string;
  location?: string;
  latitude?: number;
  longitude?: number;
  gender: ChartGender;
  note?: string;
}

interface UpdateChartInput {
  name?: string;
  note?: string;
  location?: string;
}

function rowToChart(row: typeof schema.charts.$inferSelect): Chart {
  return {
    id: row.id,
    type: row.type as ChartType,
    name: row.name,
    birthDatetime: row.birthDatetime,
    timezone: row.timezone,
    location: row.location,
    latitude: row.latitude,
    longitude: row.longitude,
    gender: row.gender as ChartGender,
    chartData: JSON.parse(row.chartDataJson) as Record<string, unknown>,
    note: row.note,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function rowToReading(row: typeof schema.readings.$inferSelect): Reading {
  return {
    id: row.id,
    chartId: row.chartId,
    scope: row.scope as ReadingScope,
    period: row.period,
    title: row.title,
    interpretationMd: row.interpretationMd,
    modelUsed: row.modelUsed,
    createdAt: row.createdAt,
  };
}

// === 計算(給前端 preview 用,不算存到 DB) ===

export function computeChartPreview(input: CreateChartInput): BaziChart | ZiweiChart | AstrologyChart {
  const d = new Date(input.birthDatetime);
  const base = {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    gender: input.gender,
  };
  if (input.type === 'bazi') {
    return computeBazi(base);
  }
  if (input.type === 'ziwei') {
    return computeZiwei(base);
  }
  return computeAstrology({
    ...base,
    latitude: input.latitude ?? 25.033,
    longitude: input.longitude ?? 121.5654,
  });
}

// === CRUD (M1.3:所有函式收 userId) ===

export async function listCharts(
  d1: D1Database,
  userId: string,
  opts: { type?: ChartType } = {},
): Promise<Chart[]> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const baseWhere = eq(schema.charts.userId, uid);
  const rows = opts.type
    ? await db
        .select()
        .from(schema.charts)
        .where(and(baseWhere, eq(schema.charts.type, opts.type)))
        .orderBy(desc(schema.charts.createdAt))
        .all()
    : await db
        .select()
        .from(schema.charts)
        .where(baseWhere)
        .orderBy(desc(schema.charts.createdAt))
        .all();
  return rows.map(rowToChart);
}

export async function getChart(
  d1: D1Database,
  userId: string,
  id: string,
): Promise<Chart | null> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const row = await db
    .select()
    .from(schema.charts)
    .where(and(eq(schema.charts.userId, uid), eq(schema.charts.id, id)))
    .get();
  return row ? rowToChart(row) : null;
}

export async function createChart(
  d1: D1Database,
  userId: string,
  input: CreateChartInput,
): Promise<Chart> {
  const uid = assertUserId(userId);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const chartData = computeChartPreview(input);
  const db = getDb(d1);
  await db.insert(schema.charts).values({
    id,
    userId: uid,
    type: input.type,
    name: input.name,
    birthDatetime: input.birthDatetime,
    timezone: input.timezone ?? 'Asia/Taipei',
    location: input.location ?? null,
    latitude: input.latitude ?? null,
    longitude: input.longitude ?? null,
    gender: input.gender,
    chartDataJson: JSON.stringify(chartData),
    note: input.note ?? null,
    createdAt: now,
    updatedAt: now,
  });
  const created = await getChart(d1, uid, id);
  if (!created) throw new Error('failed to create chart');
  return created;
}

export async function updateChart(
  d1: D1Database,
  userId: string,
  id: string,
  patch: UpdateChartInput,
): Promise<Chart | null> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const now = new Date().toISOString();
  const updates: Record<string, unknown> = { updatedAt: now };
  if (patch.name !== undefined) updates.name = patch.name;
  if (patch.note !== undefined) updates.note = patch.note;
  if (patch.location !== undefined) updates.location = patch.location;
  await db
    .update(schema.charts)
    .set(updates)
    .where(and(eq(schema.charts.userId, uid), eq(schema.charts.id, id)));
  return getChart(d1, uid, id);
}

export async function deleteChart(
  d1: D1Database,
  userId: string,
  id: string,
): Promise<void> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  await db
    .delete(schema.charts)
    .where(and(eq(schema.charts.userId, uid), eq(schema.charts.id, id)));
}

export async function recomputeChart(
  d1: D1Database,
  userId: string,
  id: string,
): Promise<Chart | null> {
  const existing = await getChart(d1, userId, id);
  if (!existing) return null;
  const chartData = computeChartPreview({
    type: existing.type,
    name: existing.name,
    birthDatetime: existing.birthDatetime,
    timezone: existing.timezone,
    location: existing.location ?? undefined,
    latitude: existing.latitude ?? undefined,
    longitude: existing.longitude ?? undefined,
    gender: existing.gender,
  });
  const db = getDb(d1);
  const uid = assertUserId(userId);
  await db
    .update(schema.charts)
    .set({ chartDataJson: JSON.stringify(chartData), updatedAt: new Date().toISOString() })
    .where(and(eq(schema.charts.userId, uid), eq(schema.charts.id, id)));
  return getChart(d1, uid, id);
}

// === Readings ===

export async function listReadings(
  d1: D1Database,
  userId: string,
  opts: { chartId?: string; scope?: ReadingScope; limit?: number } = {},
): Promise<Reading[]> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const conditions = [eq(schema.readings.userId, uid)];
  if (opts.chartId) conditions.push(eq(schema.readings.chartId, opts.chartId));
  if (opts.scope) conditions.push(eq(schema.readings.scope, opts.scope));
  const rows = await db
    .select()
    .from(schema.readings)
    .where(and(...conditions))
    .orderBy(desc(schema.readings.createdAt))
    .limit(opts.limit ?? 50)
    .all();
  return rows.map(rowToReading);
}

export async function getReading(
  d1: D1Database,
  userId: string,
  id: string,
): Promise<Reading | null> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const row = await db
    .select()
    .from(schema.readings)
    .where(and(eq(schema.readings.userId, uid), eq(schema.readings.id, id)))
    .get();
  return row ? rowToReading(row) : null;
}

export interface CreateReadingInput {
  chartId: string;
  scope: ReadingScope;
  period?: string;
  title: string;
  interpretationMd: string;
  modelUsed?: string;
}

export async function createReading(
  d1: D1Database,
  userId: string,
  input: CreateReadingInput,
): Promise<Reading> {
  const uid = assertUserId(userId);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const db = getDb(d1);
  await db.insert(schema.readings).values({
    id,
    userId: uid,
    chartId: input.chartId,
    scope: input.scope,
    period: input.period ?? null,
    title: input.title,
    interpretationMd: input.interpretationMd,
    modelUsed: input.modelUsed ?? null,
    createdAt: now,
  });
  const created = await getReading(d1, uid, id);
  if (!created) throw new Error('failed to create reading');
  return created;
}

export async function deleteReading(
  d1: D1Database,
  userId: string,
  id: string,
): Promise<void> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  await db
    .delete(schema.readings)
    .where(and(eq(schema.readings.userId, uid), eq(schema.readings.id, id)));
}
