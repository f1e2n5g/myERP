// 多腿部位 P&L 計算
// 1 contract = 100 shares(美股標準)
import type { OptionLeg, Position, FrozenLeg } from '@erp/types';
import { estimateLegValue } from './options.js';

const CONTRACT_MULTIPLIER = 100;

export interface PnLBreakdown {
  netPnl: number; // 損益(美元計),正值=獲利
  netPnlPerContract: number;
  netDebit: number; // 付出總權利金
  maxLoss: number; // 估算最大可能損失(USD,負值表虧損)
  maxProfit: number; // 估算最大可能獲利(USD,正值)
  breakevens: number[]; // breakeven 標的價(簡化: long 單腳 = strike+premium;spread = strikes 帶權重)
  currentLegValues: FrozenLeg[]; // 帶 currentValue
}

export function computePositionPnL(
  position: Position,
  legs: OptionLeg[],
  spot: number,
  // iv 可給單一數值(所有腿共用,預設 0.3 fallback),或給 per-leg resolver
  // 以套用各腿真實 IV(從 option chain 取得);無資料時 resolver 自行回 0.3
  iv: number | ((leg: OptionLeg) => number) = 0.3,
  rate = 0,
): PnLBreakdown {
  const ivFor = (leg: OptionLeg): number => (typeof iv === 'function' ? iv(leg) : iv);
  // 計算每腿現值 + 凍結進 snapshot
  const frozen: FrozenLeg[] = legs.map((leg) => ({
    ...leg,
    currentValue: estimateLegValue(leg, spot, rate, ivFor(leg)),
  }));

  // 開倉時的 debit/credit:
  // buy 付出, sell 收到
  // 用 netPremium(由 caller 算好帶入)代表 net debit/credit
  // 也可從 legs 反推:
  let openCredit = 0; // 收到
  let openDebit = 0; // 付出
  for (const leg of legs) {
    const cash = leg.premium * leg.quantity * CONTRACT_MULTIPLIER;
    if (leg.action === 'buy') openDebit += cash;
    else openCredit += cash;
  }
  const netDebit = openDebit - openCredit; // 正=淨付出

  // 收盤時理論 leg 價值
  let closeValue = 0; // 平倉可拿回的金額
  for (const f of frozen) {
    const cash = f.currentValue * f.quantity * CONTRACT_MULTIPLIER;
    if (f.action === 'buy') closeValue += cash; // 持倉 buy,平倉賣出可拿
    else closeValue -= cash; // 持倉 sell,平倉需買回
  }

  // 損益 = 平倉收入 - 開倉付出
  // 對 netCredit 部位: 損益 = 開倉收到 - 平倉買回 = (openCredit - closeValue)
  // 對 netDebit 部位:  損益 = 平倉賣出 - 開倉付出 = (closeValue - openDebit)
  // 統一寫法:
  const netPnl = (openCredit + closeValue) - openDebit;

  // 最大損益估算(簡化,假設到期)
  // 對單腿 long call: max loss = debit, max profit = ∞
  // 對單腿 short put: max loss = strike*100 - credit, max profit = credit
  // 多腿 spread: max loss = |K1-K2|*100*qty - credit, max profit = credit
  // 簡化版:用 legs 掃描
  const { maxLoss, maxProfit } = estimateMaxRange(legs, netDebit);

  // Breakeven 簡化: 從最低到最高履約價掃描(取近似)
  const breakevens = estimateBreakevens(legs, netDebit);

  return {
    netPnl: netPnl * position.contracts,
    netPnlPerContract: netPnl,
    netDebit: netDebit * position.contracts,
    maxLoss: maxLoss * position.contracts,
    maxProfit: maxProfit * position.contracts,
    breakevens,
    currentLegValues: frozen,
  };
}

function estimateMaxRange(
  legs: OptionLeg[],
  netDebit: number,
): { maxLoss: number; maxProfit: number } {
  // 掃描履約價範圍 ±50%
  if (legs.length === 0) return { maxLoss: -netDebit, maxProfit: -netDebit };
  const strikes = legs.map((l) => l.strike);
  const minK = Math.min(...strikes);
  const maxK = Math.max(...strikes);
  const low = 0.5 * minK;
  const high = 1.5 * maxK;

  // 對每個標的價,計算部位到期價值
  const samples = 200;
  const pnlAtExpiry: number[] = [];
  for (let i = 0; i <= samples; i++) {
    const S = low + (high - low) * (i / samples);
    pnlAtExpiry.push(intrinsicAtExpiry(legs, S));
  }
  // 多腿淨 cash flow: 開倉付出/收到 + 到期 payoff 方向反過來
  // 為簡化: 對純 short 期權(max profit 有限), maxProfit 與 netDebit 符號相反
  const openCash = legs.reduce(
    (acc, l) =>
      acc + (l.action === 'buy' ? -1 : 1) * l.premium * l.quantity * CONTRACT_MULTIPLIER,
    0,
  );
  const adjusted = pnlAtExpiry.map((v) => v + openCash);
  const maxLoss = Math.min(0, ...adjusted);
  const maxProfit = Math.max(0, ...adjusted);
  return { maxLoss, maxProfit };
}

function intrinsicAtExpiry(legs: OptionLeg[], S: number): number {
  // 到期時每腿的內含價值(已乘 quantity * 100)
  let sum = 0;
  for (const l of legs) {
    const intrinsic =
      l.optionType === 'call' ? Math.max(0, S - l.strike) : Math.max(0, l.strike - S);
    const sign = l.action === 'buy' ? 1 : -1;
    sum += sign * intrinsic * l.quantity * CONTRACT_MULTIPLIER;
  }
  return sum;
}

function estimateBreakevens(legs: OptionLeg[], netDebit: number): number[] {
  if (legs.length === 0) return [];
  const strikes = legs.map((l) => l.strike);
  const minK = Math.min(...strikes);
  const maxK = Math.max(...strikes);
  const low = 0.5 * minK;
  const high = 1.5 * maxK;
  const samples = 1000;
  const breakevens: number[] = [];
  let prev = 0;
  for (let i = 0; i <= samples; i++) {
    const S = low + (high - low) * (i / samples);
    const intrinsic = intrinsicAtExpiry(legs, S);
    const openCash = legs.reduce(
      (acc, l) =>
        acc + (l.action === 'buy' ? -1 : 1) * l.premium * l.quantity * CONTRACT_MULTIPLIER,
      0,
    );
    const total = intrinsic + openCash;
    if (i > 0 && Math.sign(total) !== Math.sign(prev) && prev !== 0) {
      breakevens.push(Math.round(S * 100) / 100);
    }
    prev = total;
  }
  return breakevens;
}
