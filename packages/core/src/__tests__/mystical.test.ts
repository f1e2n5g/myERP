import { describe, it, expect } from 'vitest';
import { computeBazi, computeZiwei, computeAstrology } from '../index.js';

describe('bazi', () => {
  it('computes a known chart', () => {
    // 範例: 1990-06-15 14:30,男
    const chart = computeBazi({
      year: 1990,
      month: 6,
      day: 15,
      hour: 14,
      minute: 30,
      gender: 'male',
    });
    expect(chart.dayMaster).toBeTruthy();
    expect(chart.baziString).toContain(' ');
    expect(chart.pillars.year.stem).toHaveLength(1);
    expect(chart.pillars.hour.branch).toHaveLength(1);
    expect(chart.wuXing).toHaveProperty('金');
    expect(chart.luckCycle.decades.length).toBeGreaterThan(0);
  });
});

describe('ziwei', () => {
  it('computes a known chart', () => {
    const chart = computeZiwei({
      year: 1990,
      month: 6,
      day: 15,
      hour: 14,
      gender: 'male',
    });
    expect(chart.palaces).toHaveLength(12);
    expect(chart.soul).toBeTruthy();
    expect(chart.body).toBeTruthy();
    expect(chart.fiveElementsClass).toMatch(/[一二三四五六]局/);
    // 命宮應該有內容
    const mingGong = chart.palaces.find((p) => p.isOriginalPalace);
    expect(mingGong).toBeDefined();
  });
});

describe('astrology', () => {
  it('computes a known chart', () => {
    // 台北 1990-06-15 14:30
    const chart = computeAstrology({
      year: 1990,
      month: 6,
      day: 15,
      hour: 14,
      minute: 30,
      latitude: 25.033,
      longitude: 121.5654,
    });
    expect(chart.ascendant.sign).toBeTruthy();
    expect(chart.midheaven.sign).toBeTruthy();
    expect(chart.sunSign).toBeTruthy();
    // 10 大行星 + Chiron + Sirius = 12
    expect(chart.planets.length).toBeGreaterThanOrEqual(10);
    expect(chart.houses.length).toBe(12);
    const sun = chart.planets.find((p) => p.key === 'sun');
    expect(sun?.sign).toBeTruthy();
    // 1990-06-15 是雙子座
    expect(sun?.sign.toLowerCase()).toContain('gemini');
  });
});
