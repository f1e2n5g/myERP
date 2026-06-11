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
