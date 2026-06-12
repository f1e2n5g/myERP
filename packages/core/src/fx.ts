// M2.1: FX 動態匯率
// 設計:toTWD / convert 維持原 signature 與 fallback 靜態表(向後相容),
// 新增 FxRateTable 介面 + 純函式版本,讓呼叫端可注入動態 rate。
// 動態 rate 從 D1 system_profile 讀取(worker-api/src/systemProfile.ts 處理 D1 I/O)
import type { Currency } from '@erp/types';

export type FxRateTable = Partial<Record<Currency, number>>;

// 預設靜態表(向後相容 + fallback 用途)
const FALLBACK_RATES: FxRateTable = {
  TWD: 1,
  USD: 32.0,
  USDT: 32.0, // 穩定幣,1:1 對標 USD
  JPY: 0.21,
  EUR: 35.0,
  HKD: 4.1,
  GBP: 41.0,
  CNY: 4.5,
};

export const FX_FALLBACK_RATES: Readonly<FxRateTable> = FALLBACK_RATES;
export const FX_SYSTEM_PROFILE_KEY = 'fx.rates.v1' as const;

/** 取得 rate(優先用動態表,缺值才 fallback 靜態表) */
export function getRate(currency: Currency, dynamic?: FxRateTable): number {
  const r = dynamic?.[currency] ?? FALLBACK_RATES[currency];
  if (r === undefined) throw new Error(`Unknown currency: ${currency}`);
  return r;
}

/** 純函式:換算到 TWD,rate 表由 caller 注入 */
export function toTWDWith(
  amount: number,
  currency: Currency,
  rates?: FxRateTable,
): number {
  return amount * getRate(currency, rates);
}

/** 純函式:跨幣別換算,rate 表由 caller 注入 */
export function convertWith(
  amount: number,
  from: Currency,
  to: Currency,
  rates?: FxRateTable,
): number {
  if (from === to) return amount;
  const inTwd = toTWDWith(amount, from, rates);
  return inTwd / getRate(to, rates);
}

// === 向後相容的舊 API(用 fallback 靜態表)===
/** @deprecated 改用 toTWDWith(..., dynamicRates) 以支援動態匯率 */
export function toTWD(amount: number, currency: Currency): number {
  return toTWDWith(amount, currency);
}

/** @deprecated 改用 convertWith(..., dynamicRates) */
export function convert(amount: number, from: Currency, to: Currency): number {
  return convertWith(amount, from, to);
}

/** @deprecated 改用 getRate(currency, dynamicRates) */
export function getStaticRate(currency: Currency): number {
  return getRate(currency);
}
