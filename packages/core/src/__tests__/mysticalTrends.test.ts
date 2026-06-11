import { describe, it, expect } from 'vitest';
import { getTodayDailyPillar, hitPillars, type BaziChartLike } from '../mysticalTrends.js';

describe('mysticalTrends.getTodayDailyPillar', () => {
  it('今日流日回傳單一干支(各 1 字)', () => {
    const p = getTodayDailyPillar(new Date('2026-06-11T16:00:00Z'));
    expect(p.stem).toHaveLength(1);
    expect(p.branch).toHaveLength(1);
    // 干支需為合法天干地支
    expect('甲乙丙丁戊己庚辛壬癸'.split('')).toContain(p.stem);
    expect('子丑寅卯辰巳午未申酉戌亥'.split('')).toContain(p.branch);
  });

  it('不同日期回傳不同干支', () => {
    const a = getTodayDailyPillar(new Date('2026-06-10T16:00:00Z'));
    const b = getTodayDailyPillar(new Date('2026-06-11T16:00:00Z'));
    // 不一定每天都不同(60 日週期內會撞),但這兩天確實不同
    expect(a.stem + a.branch).not.toBe(b.stem + b.branch);
  });
});

describe('mysticalTrends.hitPillars', () => {
  function makeChart(overrides: Partial<{ y: string; m: string; d: string; h: string }> = {}): BaziChartLike {
    return {
      pillars: {
        year:  { stem: overrides.y?.[0] ?? '甲', branch: overrides.y?.[1] ?? '子' },
        month: { stem: overrides.m?.[0] ?? '乙', branch: overrides.m?.[1] ?? '丑' },
        day:   { stem: overrides.d?.[0] ?? '丙', branch: overrides.d?.[1] ?? '寅' },
        hour:  { stem: overrides.h?.[0] ?? '丁', branch: overrides.h?.[1] ?? '卯' },
      },
    } as BaziChartLike;
  }

  it('干支完全相同 → 命中 hour', () => {
    const chart = makeChart({ h: '丁卯' });
    const hits = hitPillars(chart, { stem: '丁', branch: '卯' });
    expect(hits).toContain('hour');
    expect(hits).toHaveLength(1);
  });

  it('地支三合水局(申子辰)→ 命中 year/month/day', () => {
    // 流日辰,命盤有 申子辰 → 三合全命中
    const chart = makeChart({ y: '甲申', m: '乙子', d: '丙辰', h: '丁午' });
    const hits = hitPillars(chart, { stem: '戊', branch: '辰' });
    expect(hits).toContain('year');
    expect(hits).toContain('month');
    expect(hits).toContain('day');
    // hour=午 不在三合內(申子辰),也不在六沖
    expect(hits).not.toContain('hour');
  });

  it('六沖(子午) → 流日午 命中 day(子)', () => {
    const chart = makeChart({ d: '丙子' });
    const hits = hitPillars(chart, { stem: '戊', branch: '午' });
    expect(hits).toContain('day');
  });

  it('部分相關流日 → 只命中三合成員', () => {
    // 流日 戊辰:申子辰 三合,命盤有 子(年)、辰(無);丑/寅/卯 不在三合也不在六沖
    const chart = makeChart({ y: '甲子', m: '乙丑', d: '丙寅', h: '丁卯' });
    const hits = hitPillars(chart, { stem: '戊', branch: '辰' });
    // 子 命中(三合)
    expect(hits).toContain('year');
    // 丑 不命中(不在三合、不在六沖)
    expect(hits).not.toContain('month');
    // 寅 不命中
    expect(hits).not.toContain('day');
    // 卯 不命中
    expect(hits).not.toContain('hour');
  });
});
