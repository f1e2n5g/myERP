// Black-Scholes 精簡版
// 用途: 給 option leg 估 fair value,反推 IV,做風險快照時填 legs.currentValue
// 假設: 歐式、無股息、r 採 0 (個人級近似,美股 Fed rate 可在 vars 改)

import type { OptionLeg, OptionType } from '@erp/types';

const SQRT_2PI = Math.sqrt(2 * Math.PI);

export interface BSInput {
  spot: number; // S
  strike: number; // K
  timeToExpiry: number; // T (年)
  rate: number; // r (年化)
  iv: number; // sigma
  type: OptionType;
}

function cdf(x: number): number {
  // Abramowitz-Stegun 7.5.26 近似
  // w 為 P(|x|) = CDF(|x|),需要對稱鏡像到 (-∞, x]
  const a1 = 0.31938153;
  const a2 = -0.356563782;
  const a3 = 1.781477937;
  const a4 = -1.821255978;
  const a5 = 1.330274429;
  const ax = Math.abs(x);
  const k = 1 / (1 + 0.2316419 * ax);
  const w =
    1 -
    (1 / SQRT_2PI) *
      Math.exp(-0.5 * ax * ax) *
      (a1 * k + a2 * k * k + a3 * k ** 3 + a4 * k ** 4 + a5 * k ** 5);
  return x >= 0 ? w : 1 - w;
}

function pdf(x: number): number {
  return Math.exp(-0.5 * x * x) / SQRT_2PI;
}

export function bsPrice(input: BSInput): number {
  const { spot, strike, timeToExpiry, rate, iv, type } = input;
  if (timeToExpiry <= 0) {
    return type === 'call' ? Math.max(0, spot - strike) : Math.max(0, strike - spot);
  }
  const sqrtT = Math.sqrt(timeToExpiry);
  const d1 = (Math.log(spot / strike) + (rate + 0.5 * iv * iv) * timeToExpiry) / (iv * sqrtT);
  const d2 = d1 - iv * sqrtT;
  if (type === 'call') {
    return spot * cdf(d1) - strike * Math.exp(-rate * timeToExpiry) * cdf(d2);
  }
  return strike * Math.exp(-rate * timeToExpiry) * cdf(-d2) - spot * cdf(-d1);
}

export function bsGreeks(input: BSInput): {
  delta: number;
  gamma: number;
  theta: number;
  vega: number;
} {
  const { spot, strike, timeToExpiry, rate, iv, type } = input;
  if (timeToExpiry <= 0) {
    return { delta: type === 'call' ? (spot > strike ? 1 : 0) : (spot < strike ? -1 : 0), gamma: 0, theta: 0, vega: 0 };
  }
  const sqrtT = Math.sqrt(timeToExpiry);
  const d1 = (Math.log(spot / strike) + (rate + 0.5 * iv * iv) * timeToExpiry) / (iv * sqrtT);
  const d2 = d1 - iv * sqrtT;
  const delta =
    type === 'call' ? cdf(d1) : cdf(d1) - 1;
  const gamma = pdf(d1) / (spot * iv * sqrtT);
  const theta =
    type === 'call'
      ? (-spot * pdf(d1) * iv) / (2 * sqrtT) -
        rate * strike * Math.exp(-rate * timeToExpiry) * cdf(d2)
      : (-spot * pdf(d1) * iv) / (2 * sqrtT) +
        rate * strike * Math.exp(-rate * timeToExpiry) * cdf(-d2);
  const vega = (spot * pdf(d1) * sqrtT) / 100; // per 1% IV
  return { delta, gamma, theta, vega };
}

// 用 Newton-Raphson 由市價反推 IV
export function impliedVol(
  marketPrice: number,
  spot: number,
  strike: number,
  timeToExpiry: number,
  rate: number,
  type: OptionType,
  initialGuess = 0.3,
): number {
  let iv = initialGuess;
  let lastDiff = Infinity;
  for (let i = 0; i < 50; i++) {
    const p = bsPrice({ spot, strike, timeToExpiry, rate, iv, type });
    const v = bsGreeks({ spot, strike, timeToExpiry, rate, iv, type }).vega * 100;
    if (Math.abs(v) < 1e-8) break;
    const diff = p - marketPrice;
    lastDiff = Math.abs(diff);
    if (lastDiff < 1e-5) return iv;
    iv = Math.max(0.01, iv - diff / v);
  }
  // 跑完 50 次但殘差過大 → Newton-Raphson 收斂失敗,回 0.3 fallback
  // (避免卡在 0.01 地板,讓後續風險快照可繼續運算)
  if (lastDiff > 0.5) {
    return 0.3;
  }
  return iv;
}

// 期權腿估值(沒有真實 IV 時,預設用 30%)
export function estimateLegValue(
  leg: OptionLeg,
  spot: number,
  rate = 0,
  iv = 0.3,
): number {
  const tte = Math.max(0, (new Date(leg.expiry).getTime() - Date.now()) / (365 * 24 * 60 * 60 * 1000));
  return bsPrice({ spot, strike: leg.strike, timeToExpiry: tte, rate, iv, type: leg.optionType });
}
