// 命理(八字/紫微/占星)CRUD + 雙人合盤
import { Hono } from 'hono';
import * as charts from '../charts.js';
import { baziSynastry, ziweiSynastry, astrologySynastry, getDailyHexagram, getTodayDailyPillar, type ZiweiSide } from '@erp/core';
import {
  parseCreateChart, parseUpdateChart, parseCreateReading, parseGenerateReading,
} from '@erp/types';
import { generateReading } from '../reading-ai.js';
import { parseOr400, uid } from './_helpers.js';
import type { Env } from '../types.js';
import type { AuthVariables } from '../middleware/auth.js';

const app = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

// 預覽(不寫 DB):給前端即時試算
app.post('/api/charts/preview', async (c) => {
  const body = (await c.req.json()) as Parameters<typeof charts.computeChartPreview>[0];
  try {
    const data = charts.computeChartPreview(body);
    return c.json({ data });
  } catch (e) {
    return c.json({ error: String(e) }, 400);
  }
});

app.get('/api/charts', async (c) => {
  const userId = uid(c);
  const type = c.req.query('type') as 'bazi' | 'ziwei' | 'astrology' | undefined;
  const data = await charts.listCharts(c.env.DB, userId, { type });
  return c.json({ data });
});

app.get('/api/charts/:id', async (c) => {
  const data = await charts.getChart(c.env.DB, uid(c), c.req.param('id'));
  if (!data) return c.json({ error: 'not found' }, 404);
  return c.json({ data });
});

app.post('/api/charts', async (c) => {
  const userId = uid(c);
  const parsed = parseOr400(parseCreateChart, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const data = await charts.createChart(c.env.DB, userId, parsed);
  return c.json({ data }, 201);
});

app.patch('/api/charts/:id', async (c) => {
  const userId = uid(c);
  const id = c.req.param('id');
  const parsed = parseOr400(parseUpdateChart, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const data = await charts.updateChart(c.env.DB, userId, id, parsed);
  if (!data) return c.json({ error: 'not found' }, 404);
  return c.json({ data });
});

app.delete('/api/charts/:id', async (c) => {
  await charts.deleteChart(c.env.DB, uid(c), c.req.param('id'));
  return c.json({ ok: true });
});

app.post('/api/charts/:id/recompute', async (c) => {
  const data = await charts.recomputeChart(c.env.DB, uid(c), c.req.param('id'));
  if (!data) return c.json({ error: 'not found' }, 404);
  return c.json({ data });
});

app.get('/api/charts/:id/readings', async (c) => {
  const data = await charts.listReadings(c.env.DB, uid(c), { chartId: c.req.param('id') });
  return c.json({ data });
});

app.post('/api/charts/:id/readings', async (c) => {
  const userId = uid(c);
  const id = c.req.param('id');
  const parsed = parseOr400(parseCreateReading, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const data = await charts.createReading(c.env.DB, userId, { ...parsed, chartId: id });
  return c.json({ data }, 201);
});

// AI 生成解讀:取該盤結構化資料 → LLM 命理師 → 存成 reading
app.post('/api/charts/:id/readings/generate', async (c) => {
  const userId = uid(c);
  const id = c.req.param('id');
  const parsed = parseOr400(parseGenerateReading, await c.req.json().catch(() => ({})));
  if (parsed instanceof Response) return parsed;

  const chart = await charts.getChart(c.env.DB, userId, id);
  if (!chart) return c.json({ error: 'not found' }, 404);

  try {
    const gen = await generateReading(c.env, chart, parsed.scope, {
      period: parsed.period,
      question: parsed.question,
    });
    const data = await charts.createReading(c.env.DB, userId, {
      chartId: id,
      scope: parsed.scope,
      period: parsed.period,
      title: gen.title,
      interpretationMd: gen.interpretationMd,
      modelUsed: gen.modelUsed,
    });
    return c.json({ data }, 201);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg === 'NO_AI_PROVIDER') {
      return c.json({ error: '尚未設定 AI API key(ANTHROPIC_API_KEY 或 MINIMAX_API_KEY)' }, 503);
    }
    return c.json({ error: `生成解讀失敗:${msg}` }, 502);
  }
});

app.delete('/api/charts/readings/:id', async (c) => {
  await charts.deleteReading(c.env.DB, uid(c), c.req.param('id'));
  return c.json({ ok: true });
});

// 雙人合盤(個人盤 + 壯壯盤)
app.post('/api/charts/compare', async (c) => {
  const userId = uid(c);
  const body = (await c.req.json()) as { baziA?: string; baziB?: string; ziweiA?: string; ziweiB?: string; astroA?: string; astroB?: string };
  const result: Record<string, unknown> = {};

  if (body.baziA && body.baziB) {
    const [ca, cb] = await Promise.all([
      charts.getChart(c.env.DB, userId, body.baziA),
      charts.getChart(c.env.DB, userId, body.baziB),
    ]);
    if (ca?.type === 'bazi' && cb?.type === 'bazi') {
      const ex = (cd: Record<string, unknown>) => {
        const p = cd.pillars as Record<string, { branch: string }>;
        return {
          yearBranch: p.year?.branch ?? '', monthBranch: p.month?.branch ?? '',
          dayBranch: p.day?.branch ?? '', hourBranch: p.hour?.branch ?? '',
          wuXing: (cd.wuXing as Record<string, number>) ?? {},
          wuXingMissing: (cd.wuXingMissing as string[]) ?? [],
        };
      };
      result.bazi = baziSynastry(ex(ca.chartData), ex(cb.chartData));
    }
  }

  if (body.ziweiA && body.ziweiB) {
    const [ca, cb] = await Promise.all([
      charts.getChart(c.env.DB, userId, body.ziweiA),
      charts.getChart(c.env.DB, userId, body.ziweiB),
    ]);
    if (ca?.type === 'ziwei' && cb?.type === 'ziwei') {
      const ex = (cd: Record<string, unknown>) => ({
        fiveElementsClass: (cd.fiveElementsClass as string) ?? '',
        palaces: (cd.palaces as ZiweiSide['palaces']) ?? [],
      });
      result.ziwei = ziweiSynastry(ex(ca.chartData), ex(cb.chartData));
    }
  }

  if (body.astroA && body.astroB) {
    const [ca, cb] = await Promise.all([
      charts.getChart(c.env.DB, userId, body.astroA),
      charts.getChart(c.env.DB, userId, body.astroB),
    ]);
    if (ca?.type === 'astrology' && cb?.type === 'astrology') {
      const ex = (cd: Record<string, unknown>) => {
        const planets = ((cd.planets as Array<{ key: string; label: string; eclipticDegree?: number }>) ?? [])
          .map((p) => ({ key: p.key, label: p.label, eclipticDegree: p.eclipticDegree ?? NaN }));
        const asc = cd.ascendant as { eclipticDegree?: number } | undefined;
        if (asc?.eclipticDegree != null) planets.push({ key: 'ascendant', label: '上升', eclipticDegree: asc.eclipticDegree });
        return planets;
      };
      result.astro = astrologySynastry(ex(ca.chartData), ex(cb.chartData));
    }
  }

  return c.json({ data: result });
});

// 每日卦象 + 八字流日(③ 玄學獨立端點,讓儀表板快速取)
app.get('/api/hexagram/daily', (c) => {
  const dateParam = c.req.query('date');
  const date = dateParam ? new Date(dateParam + 'T12:00:00') : new Date();
  const hexagram = getDailyHexagram(date);
  let baziDay: { stem: string; branch: string } | null = null;
  try {
    baziDay = getTodayDailyPillar(date);
  } catch (e) {
    console.warn(`[hexagram] bazi pillar failed: ${String(e)}`);
  }
  return c.json({ data: { ...hexagram, baziDay } });
});

export default app;
