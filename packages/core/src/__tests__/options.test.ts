import { describe, it, expect } from 'vitest';
import { bsPrice, bsGreeks, impliedVol } from '../options.js';
import { computePositionPnL } from '../position-pnl.js';
import { evaluatePosition } from '../risk-rules.js';
import type { OptionLeg, Position } from '@erp/types';

describe('Black-Scholes', () => {
  it('call 在價內時接近內含價值', () => {
    const price = bsPrice({
      spot: 110,
      strike: 100,
      timeToExpiry: 0.001, // 接近到期
      rate: 0,
      iv: 0.3,
      type: 'call',
    });
    expect(price).toBeGreaterThan(9.5);
    expect(price).toBeLessThan(10.5);
  });

  it('call 在價外時接近 0', () => {
    const price = bsPrice({
      spot: 90,
      strike: 100,
      timeToExpiry: 0.001,
      rate: 0,
      iv: 0.3,
      type: 'call',
    });
    expect(price).toBeLessThan(0.1);
  });

  it('put-call parity 近似成立', () => {
    const S = 100,
      K = 100,
      T = 0.25,
      r = 0.05,
      sigma = 0.2;
    const c = bsPrice({ spot: S, strike: K, timeToExpiry: T, rate: r, iv: sigma, type: 'call' });
    const p = bsPrice({ spot: S, strike: K, timeToExpiry: T, rate: r, iv: sigma, type: 'put' });
    // C - P ≈ S - K*exp(-rT)
    const parity = c - p - (S - K * Math.exp(-r * T));
    expect(Math.abs(parity)).toBeLessThan(0.01);
  });

  it('delta 在 0~1 之間', () => {
    const g = bsGreeks({
      spot: 100,
      strike: 100,
      timeToExpiry: 0.25,
      rate: 0.05,
      iv: 0.2,
      type: 'call',
    });
    expect(g.delta).toBeGreaterThan(0.4);
    expect(g.delta).toBeLessThan(0.7);
  });

  it('IV 反推', () => {
    const target = 0.35;
    const mkt = bsPrice({
      spot: 100,
      strike: 100,
      timeToExpiry: 0.5,
      rate: 0.04,
      iv: target,
      type: 'call',
    });
    const iv = impliedVol(mkt, 100, 100, 0.5, 0.04, 'call');
    expect(iv).toBeCloseTo(target, 2);
  });
});

describe('computePositionPnL', () => {
  it('long call: max loss ≈ 付出權利金', () => {
    const legs: OptionLeg[] = [
      {
        id: 'l1',
        positionId: 'p1',
        legIndex: 0,
        action: 'buy',
        optionType: 'call',
        strike: 100,
        expiry: '2027-01-15',
        premium: 5,
        quantity: 1,
      },
    ];
    const position: Position = {
      id: 'p1',
      symbol: 'TEST',
      strategy: 'long_call',
      status: 'open',
      openedAt: '2026-06-01',
      closedAt: null,
      netPremium: -5,
      contracts: 1,
      underlyingPriceAtOpen: 100,
      note: null,
      createdAt: '2026-06-01T00:00:00Z',
    };
    const pnl = computePositionPnL(position, legs, 100, 0.3, 0);
    // 付出 5 * 100 = 500
    expect(pnl.netDebit).toBeCloseTo(500, 0);
    // max loss ≈ 500(debit)
    expect(pnl.maxLoss).toBeCloseTo(-500, 0);
  });

  it('per-leg IV resolver:真實 IV 會改變 currentValue 與 netPnl', () => {
    const legs: OptionLeg[] = [
      {
        id: 'l1', positionId: 'p1', legIndex: 0,
        action: 'sell', optionType: 'put', strike: 100,
        expiry: '2027-01-15', premium: 5, quantity: 1,
      },
    ];
    const position: Position = {
      id: 'p1', symbol: 'TEST', strategy: 'short_put', status: 'open',
      openedAt: '2026-06-01', closedAt: null, netPremium: 5, contracts: 1,
      underlyingPriceAtOpen: 100, note: null, createdAt: '2026-06-01T00:00:00Z',
    };
    const lowIv = computePositionPnL(position, legs, 100, 0.3, 0);
    // resolver 給較高的真實 IV → 選擇權現值變高
    const highIv = computePositionPnL(position, legs, 100, () => 0.6, 0);
    const lowVal = lowIv.currentLegValues[0]!.currentValue;
    const highVal = highIv.currentLegValues[0]!.currentValue;
    expect(highVal).toBeGreaterThan(lowVal);
    // short put:買回成本變高 → netPnl 變低
    expect(highIv.netPnl).toBeLessThan(lowIv.netPnl);
  });

  it('evaluatePosition 吃 ivByLeg 後 P&L 與預設 0.3 不同', () => {
    const legs: OptionLeg[] = [
      {
        id: 'l1', positionId: 'p1', legIndex: 0,
        action: 'sell', optionType: 'put', strike: 100,
        expiry: '2027-01-15', premium: 5, quantity: 1,
      },
    ];
    const position: Position = {
      id: 'p1', symbol: 'TEST', strategy: 'short_put', status: 'open',
      openedAt: '2026-06-01', closedAt: null, netPremium: 5, contracts: 1,
      underlyingPriceAtOpen: 100, note: null, createdAt: '2026-06-01T00:00:00Z',
    };
    const base = { position, legs, spot: 100, netLiquidity: 100_000, now: new Date() };
    const def = evaluatePosition(base);
    const real = evaluatePosition({ ...base, ivByLeg: () => 0.6 });
    expect(real.pnl.netPnl).not.toBeCloseTo(def.pnl.netPnl, 1);
  });
});

describe('risk rules', () => {
  const basePosition: Position = {
    id: 'p1',
    symbol: 'TEST',
    strategy: 'long_call',
    status: 'open',
    openedAt: '2026-06-01',
    closedAt: null,
    netPremium: -300,
    contracts: 1,
    underlyingPriceAtOpen: 100,
    note: null,
    createdAt: '2026-06-01T00:00:00Z',
  };

  const baseLegs: OptionLeg[] = [
    {
      id: 'l1',
      positionId: 'p1',
      legIndex: 0,
      action: 'buy',
      optionType: 'call',
      strike: 100,
      expiry: '2099-12-31', // 遠期避免 dte 觸發
      premium: 3,
      quantity: 1,
    },
  ];

  it('healthy position: 沒有 critical', () => {
    const ev = evaluatePosition({
      position: basePosition,
      legs: baseLegs,
      spot: 100,
      netLiquidity: 100_000,
      now: new Date(),
    });
    const crit = ev.hits.filter((h) => h.severity === 'critical');
    expect(crit).toHaveLength(0);
  });

  it('short put 跌破 5% → critical', () => {
    const shortPut: OptionLeg[] = [
      {
        ...baseLegs[0]!,
        action: 'sell',
        optionType: 'put',
        strike: 100,
        premium: 3,
      },
    ];
    const ev = evaluatePosition({
      position: basePosition,
      legs: shortPut,
      spot: 90, // -10% 跌破
      netLiquidity: 100_000,
      now: new Date(),
    });
    expect(ev.hits.some((h) => h.rule === 'short_put_breach' && h.severity === 'critical')).toBe(true);
  });

  it('DTE <= 7 → warn', () => {
    const soon = new Date();
    soon.setDate(soon.getDate() + 5);
    const dateStr = soon.toISOString().slice(0, 10);
    const ev = evaluatePosition({
      position: basePosition,
      legs: [{ ...baseLegs[0]!, expiry: dateStr }],
      spot: 100,
      netLiquidity: 100_000,
      now: new Date(),
    });
    expect(ev.hits.some((h) => h.rule === 'dte_warning')).toBe(true);
  });

  it('DTE <= 0 → critical', () => {
    const past = new Date();
    past.setDate(past.getDate() - 1);
    const dateStr = past.toISOString().slice(0, 10);
    const ev = evaluatePosition({
      position: basePosition,
      legs: [{ ...baseLegs[0]!, expiry: dateStr }],
      spot: 100,
      netLiquidity: 100_000,
      now: new Date(),
    });
    expect(ev.hits.some((h) => h.rule === 'expired' && h.severity === 'critical')).toBe(true);
  });
});
