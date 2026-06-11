// M2.5: 每日流日推演 - 對每位用戶的每張八字命盤產今日解讀佔位
// 流程: 取所有 charts → 對每張 bazi 跑 hitPillars → 寫入 readings(scope=daily, period=today)
// 註:真實 LLM 解讀由 AI 助理手動觸發(避免 cron 開 LLM API key);本檔只做骨架
import { getDb, schema, assertUserId, type D1Database } from '@erp/db';
import { eq, and, isNotNull } from 'drizzle-orm';
import { getTodayDailyPillar, hitPillars, type BaziChartLike } from '@erp/core';

interface UserEnv {
  DB: D1Database;
}

export interface MysticalDailyResult {
  chartsScanned: number;
  readingsCreated: number;
  errors: string[];
}

export async function runMysticalDaily(env: UserEnv): Promise<MysticalDailyResult> {
  const db = getDb(env.DB);
  // 找出所有有 charts 的 user
  const users = await db
    .selectDistinct({ userId: schema.charts.userId })
    .from(schema.charts)
    .where(isNotNull(schema.charts.userId))
    .all();

  const today = new Date().toISOString().slice(0, 10);
  const dailyPillar = getTodayDailyPillar();
  const errors: string[] = [];
  let chartsScanned = 0;
  let readingsCreated = 0;

  for (const { userId } of users) {
    if (!userId) continue;
    const uid = assertUserId(userId);
    try {
      // 取出該用戶所有 charts(type=bazi only,MVP scope)
      const rows = await db
        .select()
        .from(schema.charts)
        .where(and(eq(schema.charts.userId, uid), eq(schema.charts.type, 'bazi')))
        .all();

      for (const row of rows) {
        chartsScanned++;
        const hits = hitPillars(row.chartDataJson ? (JSON.parse(row.chartDataJson) as BaziChartLike) : ({} as BaziChartLike), dailyPillar);

        // 跳過若今日流日解讀已存在
        const existing = await db
          .select({ id: schema.readings.id })
          .from(schema.readings)
          .where(
            and(
              eq(schema.readings.userId, uid),
              eq(schema.readings.chartId, row.id),
              eq(schema.readings.scope, 'daily'),
              eq(schema.readings.period, today),
            ),
          )
          .get();
        if (existing) continue;

        const interpretationMd = [
          `# ${row.name} 今日流日(${today})`,
          ``,
          `流日干支:**${dailyPillar.stem}${dailyPillar.branch}**`,
          ``,
          hits.length > 0
            ? `命中柱位:${hits.join('、')}`
            : '今日流日與命盤無直接衝合',
          ``,
          `*(本條目由 cron-daily 自動建立,完整解讀請於 AI 對話觸發補上)*`,
        ].join('\n');

        await db.insert(schema.readings).values({
          id: crypto.randomUUID(),
          userId: uid,
          chartId: row.id,
          scope: 'daily',
          period: today,
          title: `流日 ${today}`,
          interpretationMd,
          modelUsed: 'cron-daily-skeleton',
          createdAt: new Date().toISOString(),
        });
        readingsCreated++;
      }
    } catch (e) {
      errors.push(`[user ${uid}] ${String(e)}`);
    }
  }

  return { chartsScanned, readingsCreated, errors };
}
