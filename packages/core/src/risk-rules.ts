// 風控規則引擎
// 規則以純函數表達,接收快照上下文,回傳觸發結果
import type {
  OptionLeg,
  Position,
  RiskSnapshot,
  AlertSeverity,
} from '@erp/types';
import { computePositionPnL, type PnLBreakdown } from './position-pnl.js';

export interface RiskContext {
  position: Position;
  legs: OptionLeg[];
  spot: number;
  netLiquidity: number; // 帳戶可用流動性(用來算 margin ratio)
  now: Date;
  // 各腿真實 IV resolver(從 option chain 取);未提供時 P&L 用 0.3 fallback
  ivByLeg?: (leg: OptionLeg) => number;
}

export interface RuleHit {
  rule: string;
  severity: AlertSeverity;
  message: string;
}

export interface RiskEvaluation {
  pnl: PnLBreakdown;
  dte: number;
  hits: RuleHit[];
  marginRequirement: number;
  marginRatio: number;
}

const CONTRACT_MULTIPLIER = 100;

// 規則 1: 到期前 7 天還未平倉 → warn
// 規則 2: 到期前 0 天 → critical (應自動處理,但這裡只告警)
// 規則 3: 單一部位虧損超過 maxLoss 50% → warn
// 規則 4: 單一部位虧損超過 maxLoss 80% → critical
// 規則 5: 標的價跌破 short put 履約價超過 5% → critical (被指派風險)
// 規則 6: 未平倉曝險(單一標的 notional) > 流動性 20% → warn
// 規則 7: 部位集中度: 同一標的 open 部位曝險 > 流動性 40% → critical
// 規則 8: net 權利金為正(short 部位)且 P&L < 0 但 DTE < 14 → warn
export function evaluatePosition(ctx: RiskContext): RiskEvaluation {
  const { position, legs, spot, netLiquidity, now } = ctx;
  const pnl = computePositionPnL(position, legs, spot, ctx.ivByLeg);
  const earliestExpiry = legs.reduce(
    (min, l) => (l.expiry < min ? l.expiry : min),
    legs[0]?.expiry ?? '',
  );
  const dte =
    earliestExpiry
      ? Math.floor((new Date(earliestExpiry).getTime() - now.getTime()) / (24 * 60 * 60 * 1000))
      : 0;

  // margin requirement 簡化估計: short legs 履約價差 * 100 * qty
  let marginRequirement = 0;
  for (const leg of legs) {
    if (leg.action === 'sell') {
      marginRequirement += leg.strike * leg.quantity * CONTRACT_MULTIPLIER * 0.2; // 20% 簡化
    }
  }
  marginRequirement *= position.contracts;
  const marginRatio = netLiquidity > 0 ? marginRequirement / netLiquidity : 0;

  const hits: RuleHit[] = [];

  // Rule 1, 2
  if (dte <= 0) {
    hits.push({
      rule: 'expired',
      severity: 'critical',
      message: `部位 ${position.symbol} 已到期,需要手動處理(exercise/expire)`,
    });
  } else if (dte <= 7) {
    hits.push({
      rule: 'dte_warning',
      severity: 'warn',
      message: `部位 ${position.symbol} 剩 ${dte} 天到期,請決定平倉或滾倉`,
    });
  }

  // Rule 3, 4: 虧損占 maxLoss 比例
  // 注意: maxLoss 為負(代表最大可能虧損),僅在 netPnl < 0(實際虧損)時才計算比例,
  // 否則 netPnl / maxLoss 為負會讓 lossPct > 1 誤觸發 critical
  if (pnl.maxLoss < 0 && pnl.netPnl < 0) {
    const lossRatio = pnl.netPnl / pnl.maxLoss; // 都是負值,正值表接近 0
    const lossPct = 1 - lossRatio;
    if (lossPct >= 0.8) {
      hits.push({
        rule: 'loss_critical',
        severity: 'critical',
        message: `部位 ${position.symbol} 虧損達最大損失 ${(lossPct * 100).toFixed(0)}%`,
      });
    } else if (lossPct >= 0.5) {
      hits.push({
        rule: 'loss_warning',
        severity: 'warn',
        message: `部位 ${position.symbol} 虧損達最大損失 ${(lossPct * 100).toFixed(0)}%`,
      });
    }
  }

  // Rule 5: short put 履約價
  for (const leg of legs) {
    if (leg.action === 'sell' && leg.optionType === 'put' && spot < leg.strike * 0.95) {
      hits.push({
        rule: 'short_put_breach',
        severity: 'critical',
        message: `${position.symbol} 跌破 short put 履約價 $${leg.strike},現價 $${spot.toFixed(2)}`,
      });
    }
    if (leg.action === 'sell' && leg.optionType === 'call' && spot > leg.strike * 1.05) {
      hits.push({
        rule: 'short_call_breach',
        severity: 'warn',
        message: `${position.symbol} 漲破 short call 履約價 $${leg.strike},現價 $${spot.toFixed(2)}`,
      });
    }
  }

  // Rule 6, 7: 集中度 (以部位 notional = max(strikes)*100*qty*contracts 為粗估)
  const notional =
    Math.max(...legs.map((l) => l.strike), 0) * position.contracts * CONTRACT_MULTIPLIER;
  if (netLiquidity > 0) {
    const concentration = notional / netLiquidity;
    if (concentration > 0.4) {
      hits.push({
        rule: 'concentration_critical',
        severity: 'critical',
        message: `部位 ${position.symbol} 曝險 ${(concentration * 100).toFixed(0)}% > 流動性 40%`,
      });
    } else if (concentration > 0.2) {
      hits.push({
        rule: 'concentration_warning',
        severity: 'warn',
        message: `部位 ${position.symbol} 曝險 ${(concentration * 100).toFixed(0)}% > 流動性 20%`,
      });
    }
  }

  return {
    pnl,
    dte,
    hits,
    marginRequirement,
    marginRatio,
  };
}

export function buildSnapshot(args: {
  id: string;
  ctx: RiskContext;
  evaluation: RiskEvaluation;
}): Omit<RiskSnapshot, 'breachedRules'> & { breachedRules: string[] } {
  const { id, ctx, evaluation } = args;
  return {
    id,
    positionId: ctx.position.id,
    ts: ctx.now.toISOString(),
    underlyingPrice: ctx.spot,
    netPnl: evaluation.pnl.netPnl,
    marginRequirement: evaluation.marginRequirement,
    marginRatio: evaluation.marginRatio,
    dte: evaluation.dte,
    breachedRules: evaluation.hits.map((h) => h.rule),
    legs: evaluation.pnl.currentLegValues,
  };
}
