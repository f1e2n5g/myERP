// 純函式:今日流日干支 + 命盤命中分析(不依賴 DB / Workers API)
// 為 Phase 4 流日 cron 與 AI 工具共用
import { Solar } from 'lunar-javascript';

export interface PillarMini {
  stem: string;
  branch: string;
}

export interface BaziPillarsLite {
  year: PillarMini & Record<string, unknown>;
  month: PillarMini & Record<string, unknown>;
  day: PillarMini & Record<string, unknown>;
  hour: PillarMini & Record<string, unknown>;
}

export interface BaziChartLike {
  pillars: BaziPillarsLite;
  [k: string]: unknown;
}

/**
 * 給定日期,回傳該日干支(以 UTC 日期為日界,簡化版 — 實務上日界在 23:00–01:00 之間
 * 依八字子時換日,單人量級先用本地日界;若未來要嚴謹再加 user timezone 偏好)
 */
export function getTodayDailyPillar(now: Date = new Date()): PillarMini {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth() + 1;
  const d = now.getUTCDate();
  const solar = Solar.fromYmdHms(y, m, d, 12, 0, 0);
  const lunar = solar.getLunar();
  const dayInGanZhi = lunar.getDayInGanZhi() ?? '甲子'; // fallback 安全網(d.ts 標 undefined)
  return {
    stem: dayInGanZhi[0] ?? '甲',
    branch: dayInGanZhi[1] ?? '子',
  };
}

// === 刑沖合會表 ===
// 三合(地支三合):申子辰水、寅午戌火、亥卯未木、巳酉丑金
const SAN_HE: Record<string, string[]> = {
  申子辰: ['申', '子', '辰'],
  寅午戌: ['寅', '午', '戌'],
  亥卯未: ['亥', '卯', '未'],
  巳酉丑: ['巳', '酉', '丑'],
};

// 三會(地支三會):巳酉丑金、寅午戌火、申子辰水、亥卯未木 — 同三合,語意不同但成員相同,本任務暫不區分
// 六沖:子午、丑未、寅申、卯酉、辰戌、巳亥
const LIU_CHONG: Record<string, [string, string]> = {
  子午: ['子', '午'],
  丑未: ['丑', '未'],
  寅申: ['寅', '申'],
  卯酉: ['卯', '酉'],
  辰戌: ['辰', '戌'],
  巳亥: ['巳', '亥'],
};

const PILLAR_KEYS = ['year', 'month', 'day', 'hour'] as const;
export type PillarKey = (typeof PILLAR_KEYS)[number];

/**
 * 判斷流日命中哪些柱:
 *  - 直接命中(干或支相同)
 *  - 三合(地支同組)
 *  - 六沖(地支對沖)
 */
export function hitPillars(chart: BaziChartLike, daily: PillarMini): PillarKey[] {
  const hit = new Set<PillarKey>();

  for (const p of PILLAR_KEYS) {
    const pp = chart.pillars[p];
    if (pp.stem === daily.stem || pp.branch === daily.branch) {
      hit.add(p);
    }
  }

  // 三合:流日地支在某組 → 同組的命盤地支也命中
  for (const tri of Object.values(SAN_HE)) {
    if (tri.includes(daily.branch)) {
      for (const p of PILLAR_KEYS) {
        if (tri.includes(chart.pillars[p].branch)) hit.add(p);
      }
    }
  }

  // 六沖:流日地支與命盤地支對沖也算命中(影響)
  for (const [a, b] of Object.values(LIU_CHONG)) {
    if (a === daily.branch || b === daily.branch) {
      const other = a === daily.branch ? b : a;
      for (const p of PILLAR_KEYS) {
        if (chart.pillars[p].branch === other) hit.add(p);
      }
    }
  }

  return PILLAR_KEYS.filter((p) => hit.has(p));
}
