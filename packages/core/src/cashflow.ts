import type {
  MonthlyCashflow,
  Transaction,
  TransactionCategory,
} from '@erp/types';
import { toTWD } from './fx.js';

export function monthKey(isoDate: string): string {
  // YYYY-MM
  return isoDate.slice(0, 7);
}

export function computeMonthlyCashflow(
  transactions: Transaction[],
  monthsBack = 6,
): MonthlyCashflow[] {
  // 取近 N 個月
  const now = new Date();
  const months: string[] = [];
  for (let i = monthsBack - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
    );
  }
  const monthSet = new Set(months);

  // 聚合
  const agg = new Map<
    string,
    {
      income: number;
      expense: number;
      byCategory: Partial<Record<TransactionCategory, number>>;
    }
  >();
  for (const m of months) {
    agg.set(m, { income: 0, expense: 0, byCategory: {} });
  }

  for (const tx of transactions) {
    const key = monthKey(tx.date);
    if (!monthSet.has(key)) continue;
    const entry = agg.get(key)!;
    const inTwd = toTWD(tx.amount, tx.currency);

    if (tx.direction === 'income') {
      entry.income += inTwd;
    } else if (tx.direction === 'expense') {
      entry.expense += inTwd;
    }
    // transfer 不計入現金流總額,但仍可分類觀察
    entry.byCategory[tx.category] =
      (entry.byCategory[tx.category] ?? 0) + inTwd;
  }

  return months.map((m) => {
    const e = agg.get(m)!;
    return {
      month: m,
      income: e.income,
      expense: e.expense,
      net: e.income - e.expense,
      byCategory: e.byCategory,
    };
  });
}
