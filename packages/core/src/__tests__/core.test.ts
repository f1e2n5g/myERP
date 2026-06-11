import { describe, it, expect } from 'vitest';
import { toTWD, convert, getRate } from '../fx.js';
import { computeNetWorth } from '../networth.js';
import { computeMonthlyCashflow, monthKey } from '../cashflow.js';
import type { Account, Asset, Transaction } from '@erp/types';

describe('fx', () => {
  it('toTWD: TWD 不變', () => {
    expect(toTWD(1000, 'TWD')).toBe(1000);
  });
  it('toTWD: USD 用預設匯率', () => {
    expect(toTWD(100, 'USD')).toBe(3200);
  });
  it('convert: 跨幣別換算', () => {
    // 100 USD = 3200 TWD = 3200/35 EUR ≈ 91.43
    const eur = convert(100, 'USD', 'EUR');
    expect(eur).toBeCloseTo(91.43, 1);
  });
  it('getRate: 已知幣別', () => {
    expect(getRate('TWD')).toBe(1);
  });
});

describe('networth', () => {
  const accounts: Account[] = [
    {
      id: 'a1',
      name: '台新活儲',
      bank: '台新',
      currency: 'TWD',
      type: 'savings',
      balance: 100_000,
      isArchived: false,
      updatedAt: '2026-06-01T00:00:00Z',
      createdAt: '2026-01-01T00:00:00Z',
    },
    {
      id: 'a2',
      name: 'Chase Checking',
      bank: 'Chase',
      currency: 'USD',
      type: 'checking',
      balance: 5_000,
      isArchived: false,
      updatedAt: '2026-06-01T00:00:00Z',
      createdAt: '2026-01-01T00:00:00Z',
    },
  ];
  const assets: Asset[] = [
    {
      id: 'x1',
      name: '台北房子',
      category: 'real_estate',
      cost: 10_000_000,
      acquiredAt: '2020-01-01',
      currentValue: 12_000_000,
      note: null,
      updatedAt: '2026-06-01T00:00:00Z',
      createdAt: '2026-01-01T00:00:00Z',
    },
  ];

  it('加總帳戶與資產(換算成 TWD)', () => {
    const nw = computeNetWorth(accounts, assets);
    // accounts: 100,000 + 5,000*32 = 260,000 TWD
    // assets: 12,000,000 TWD
    // total: 12,260,000
    expect(nw.accounts).toBe(260_000);
    expect(nw.assets).toBe(12_000_000);
    expect(nw.total).toBe(12_260_000);
  });

  it('archived 帳戶不計入', () => {
    const a3 = { ...accounts[0]!, isArchived: true };
    const nw = computeNetWorth([a3, ...accounts.slice(1)], assets);
    expect(nw.accounts).toBe(160_000); // 只剩 USD 帳戶
  });

  it('依類別與幣別彙整', () => {
    const nw = computeNetWorth(accounts, assets);
    expect(nw.byCategory.real_estate).toBe(12_000_000);
    expect(nw.byCurrency.TWD).toBe(100_000);
    expect(nw.byCurrency.USD).toBe(5_000);
  });
});

describe('cashflow', () => {
  it('monthKey 取前 7 字元', () => {
    expect(monthKey('2026-06-15T10:00:00Z')).toBe('2026-06');
  });

  it('聚合近 6 個月', () => {
    const now = new Date();
    const tx: Transaction[] = [
      {
        id: 't1',
        accountId: 'a1',
        date: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-15`,
        amount: 50_000,
        currency: 'TWD',
        direction: 'income',
        category: 'salary',
        merchant: '公司',
        note: null,
        createdAt: '2026-06-01T00:00:00Z',
      },
      {
        id: 't2',
        accountId: 'a1',
        date: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-16`,
        amount: 1_000,
        currency: 'TWD',
        direction: 'expense',
        category: 'food',
        merchant: '餐廳',
        note: null,
        createdAt: '2026-06-01T00:00:00Z',
      },
    ];
    const cf = computeMonthlyCashflow(tx, 3);
    const last = cf[cf.length - 1]!;
    expect(last.income).toBe(50_000);
    expect(last.expense).toBe(1_000);
    expect(last.net).toBe(49_000);
  });
});
