// M2.1: 從 system_profile 讀取 FX rates
// 設計:不 cache(memory cache 對單 request 沒用);每次呼叫打 D1(系統 profile 變更頻率低,call 開銷可接受)
// 失敗一律 fallback 靜態表,絕不 throw
import { getDb, schema } from '@erp/db';
import { eq } from 'drizzle-orm';
import type { Currency } from '@erp/types';
import {
  FX_FALLBACK_RATES,
  FX_SYSTEM_PROFILE_KEY,
  type FxRateTable,
} from '@erp/core';

interface SystemProfileRow {
  valueJson: string;
}

export async function loadFxRates(d1: D1Database): Promise<FxRateTable> {
  try {
    const db = getDb(d1);
    const row = await db
      .select({ valueJson: schema.systemProfile.valueJson })
      .from(schema.systemProfile)
      .where(eq(schema.systemProfile.key, FX_SYSTEM_PROFILE_KEY))
      .get();
    if (!row) return { ...FX_FALLBACK_RATES };
    const parsed = JSON.parse(row.valueJson) as unknown;
    if (typeof parsed !== 'object' || parsed === null) {
      console.warn('[fx] system_profile.fx_rates value not object, fallback');
      return { ...FX_FALLBACK_RATES };
    }
    const out: FxRateTable = { ...FX_FALLBACK_RATES };
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        out[k as Currency] = v;
      }
    }
    return out;
  } catch (e) {
    console.warn(`[fx] loadFxRates failed, fallback: ${String(e)}`);
    return { ...FX_FALLBACK_RATES };
  }
}

/** 寫入 FX rates(JSON.stringify),供 cron 更新用 */
export async function saveFxRates(
  d1: D1Database,
  rates: FxRateTable,
): Promise<void> {
  const db = getDb(d1);
  const now = new Date().toISOString();
  await db
    .insert(schema.systemProfile)
    .values({
      key: FX_SYSTEM_PROFILE_KEY,
      valueJson: JSON.stringify(rates),
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: schema.systemProfile.key,
      set: { valueJson: JSON.stringify(rates), updatedAt: now },
    });
}

// === 日記增量同步水位(diary-db.entries.updated_at 高水位線)===
// 每個 owner 一條 key,只存「上次同步到的最大 updated_at」,
// 下次 sync 只撈 updated_at >= 水位 的 diary 條目,避免每次全表掃描。

const EPOCH = '1970-01-01T00:00:00.000Z';

function diarySyncWatermarkKey(userId: string): string {
  return `diary.sync.watermark.${userId}`;
}

/** 讀同步水位(ISO 字串);無記錄或解析失敗一律回 epoch(=全量),絕不 throw */
export async function loadDiarySyncWatermark(
  d1: D1Database,
  userId: string,
): Promise<string> {
  try {
    const db = getDb(d1);
    const row = await db
      .select({ valueJson: schema.systemProfile.valueJson })
      .from(schema.systemProfile)
      .where(eq(schema.systemProfile.key, diarySyncWatermarkKey(userId)))
      .get();
    if (!row) return EPOCH;
    const parsed = JSON.parse(row.valueJson) as unknown;
    if (typeof parsed === 'object' && parsed !== null && 'since' in parsed) {
      const since = (parsed as { since: unknown }).since;
      if (typeof since === 'string' && !Number.isNaN(Date.parse(since))) {
        return since;
      }
    }
    return EPOCH;
  } catch (e) {
    console.warn(`[sync] loadDiarySyncWatermark failed, fallback epoch: ${String(e)}`);
    return EPOCH;
  }
}

/** 寫同步水位(只前進、不回退) */
export async function saveDiarySyncWatermark(
  d1: D1Database,
  userId: string,
  since: string,
): Promise<void> {
  const db = getDb(d1);
  const now = new Date().toISOString();
  const valueJson = JSON.stringify({ since });
  await db
    .insert(schema.systemProfile)
    .values({
      key: diarySyncWatermarkKey(userId),
      valueJson,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: schema.systemProfile.key,
      set: { valueJson, updatedAt: now },
    });
}
