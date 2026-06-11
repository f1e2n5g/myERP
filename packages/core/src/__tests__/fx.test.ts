// M4.2: FX 整合測試
// 驗證:toTWDWith/convertWith 用 dynamicRates 時正確反映動態值;
// fallback 行為;邊界條件(零、負、未知幣別)
import { describe, it, expect } from 'vitest';
import { toTWDWith, convertWith, getRate, FX_FALLBACK_RATES } from '../fx.js';

describe('fx - 動態 rate', () => {
  it('toTWDWith: 動態 USD rate 覆寫預設', () => {
    // 預設 USD=32,動態 USD=30
    expect(toTWDWith(100, 'USD', { USD: 30 })).toBe(3000);
  });

  it('toTWDWith: 部分動態,缺值走 fallback', () => {
    // 動態只給 USD,JPY 走 fallback 0.21
    expect(toTWDWith(100, 'JPY', { USD: 30 })).toBe(21);
  });

  it('convertWith: USD→JPY 用動態 rate', () => {
    // 100 USD * 30 (動態) = 3000 TWD / 0.21 (fallback) ≈ 14285.71
    const r = convertWith(100, 'USD', 'JPY', { USD: 30 });
    expect(r).toBeCloseTo(14285.71, 1);
  });

  it('convertWith: 同幣別短路', () => {
    expect(convertWith(50, 'TWD', 'TWD', { TWD: 2 })).toBe(50);
  });

  it('getRate: 動態優先,缺值 fallback', () => {
    expect(getRate('USD', { USD: 30 })).toBe(30);
    expect(getRate('JPY', { USD: 30 })).toBe(FX_FALLBACK_RATES.JPY);
  });

  it('getRate: 完全空動態表,全部走 fallback', () => {
    expect(getRate('TWD', {})).toBe(1);
    expect(getRate('EUR', {})).toBe(35);
  });

  it('未知幣別 throw', () => {
    // 用 as any 強塞進去
    expect(() => getRate('XXX' as unknown as 'TWD')).toThrow();
  });

  it('邊界: amount=0 回傳 0', () => {
    expect(toTWDWith(0, 'USD', { USD: 30 })).toBe(0);
  });
});
