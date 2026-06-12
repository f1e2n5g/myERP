// Dashboard 聚合(總覽 + 戰情中心)
import { Hono } from 'hono';
import { and, asc, desc, eq, gte } from 'drizzle-orm';
import { computeNetWorth, computeMonthlyCashflow, toTWD, getDailyHexagram } from '@erp/core';
import { getDb, schema } from '@erp/db';
import * as repo from '../repo.js';
import * as positions from '../positions.js';
import * as journal from '../journal.js';
import * as cc from '../commandCenter.js';
import { listAlerts } from '../risk.js';
import { uid } from './_helpers.js';
import type { Env } from '../types.js';
import type { AuthVariables } from '../middleware/auth.js';

const app = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

// === 總覽儀表板:accounts/assets/transactions/openPositions/alerts/recentJournal/recentNotes ===
app.get('/api/dashboard', async (c) => {
  const userId = uid(c);
  const [accounts, assets, transactions, openPositions, alerts, recentJournal, recentNotes] =
    await Promise.all([
      repo.listAccounts(c.env.DB, userId),
      repo.listAssets(c.env.DB, userId),
      repo.listTransactions(c.env.DB, userId, { limit: 500 }),
      positions.listPositions(c.env.DB, userId, { status: 'open' }),
      listAlerts(c.env.DB, userId, { acknowledged: false, limit: 5 }),
      journal.listJournal(c.env.DB, userId, { limit: 3 }),
      journal.listNotes(c.env.DB, userId, { limit: 3 }),
    ]);

  const networth = computeNetWorth(accounts, assets);
  const cashflow = computeMonthlyCashflow(transactions, 6);

  const today = new Date();
  const dailyNet: Array<{ date: string; value: number }> = [];
  let useRealHistory = false;
  try {
    const db = getDb(c.env.DB);
    const thirtyDaysAgoStr = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const rows = await db
      .select({ date: schema.networthHistory.date, value: schema.networthHistory.totalValue })
      .from(schema.networthHistory)
      .where(
        and(
          eq(schema.networthHistory.userId, userId),
          gte(schema.networthHistory.date, thirtyDaysAgoStr),
        ),
      )
      .orderBy(asc(schema.networthHistory.date))
      .all();
    if (rows.length >= 2) {
      const byDate = new Map(rows.map((r) => [r.date, r.value]));
      const startMs = new Date(thirtyDaysAgoStr).getTime();
      const endMs = today.getTime();
      let lastValue: number | null = null;
      for (let ms = startMs; ms <= endMs; ms += 24 * 60 * 60 * 1000) {
        const dStr = new Date(ms).toISOString().slice(0, 10);
        if (byDate.has(dStr)) lastValue = byDate.get(dStr)!;
        if (lastValue !== null) dailyNet.push({ date: dStr, value: lastValue });
      }
      if (dailyNet.length >= 2) useRealHistory = true;
    }
  } catch (e) {
    console.warn(`[dashboard] networth_history read failed, fallback to estimate: ${String(e)}`);
  }

  if (!useRealHistory) {
    const thirtyDaysAgo = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000);
    const baselineNet = networth.total;
    const recentTx = transactions.filter((t) => new Date(t.date) >= thirtyDaysAgo);
    let cumulativeDelta = 0;
    for (let i = 30; i >= 0; i--) {
      const d = new Date(today.getTime() - i * 24 * 60 * 60 * 1000);
      const dStr = d.toISOString().slice(0, 10);
      const dayTx = recentTx.filter((t) => t.date === dStr);
      const dayNet = dayTx.reduce((acc, t) => {
        const inTwd = toTWD(t.amount, t.currency);
        return acc + (t.direction === 'income' ? inTwd : t.direction === 'expense' ? -inTwd : 0);
      }, 0);
      cumulativeDelta += dayNet;
      dailyNet.push({ date: dStr, value: baselineNet - cumulativeDelta });
    }
  }

  return c.json({
    data: {
      networth,
      cashflow,
      netWorth30d: dailyNet,
      counts: {
        accounts: accounts.filter((a) => !a.isArchived).length,
        assets: assets.length,
        transactions: transactions.length,
        openPositions: openPositions.length,
        unackAlerts: alerts.length,
      },
      unackAlerts: alerts,
      recentJournal: recentJournal.map((e) => ({
        id: e.id,
        date: e.date,
        contentMd: e.contentMd.slice(0, 150),
        tags: e.tags,
      })),
      recentNotes: recentNotes.map((n) => ({
        id: n.id,
        title: n.title,
        contentMd: n.contentMd.slice(0, 150),
        updatedAt: n.updatedAt,
      })),
    },
  });
});

// === 戰情中心聚合(0010)===
app.get('/api/dashboard/command', async (c) => {
  const userId = uid(c);
  const today = new Date().toISOString().slice(0, 10);

  const [pinned, todayTasks, streaks, todayLog, reminders, fixedExpenses, openPositions] =
    await Promise.all([
      cc.listMilestones(c.env.DB, userId, { pinnedOnly: true }),
      cc.listTasks(c.env.DB, userId, { date: today }),
      cc.listStreaks(c.env.DB, userId),
      cc.getDailyLog(c.env.DB, userId, today),
      cc.listReminders(c.env.DB, userId, { activeOnly: true }),
      cc.listFixedExpenses(c.env.DB, userId, {}),
      positions.listPositions(c.env.DB, userId, { status: 'open' }),
    ]);

  // 期權浮動損益:每個未平倉部位「最近一次 risk snapshot」的 netPnl 加總
  let optionsPnl: number | null = null;
  let pnlSource = 'none';
  try {
    const db = getDb(c.env.DB);
    const snaps = await db
      .select({ positionId: schema.riskSnapshots.positionId, netPnl: schema.riskSnapshots.netPnl, ts: schema.riskSnapshots.ts })
      .from(schema.riskSnapshots)
      .where(eq(schema.riskSnapshots.userId, userId))
      .orderBy(desc(schema.riskSnapshots.ts))
      .all();
    const openIds = new Set(openPositions.map((p) => p.id));
    const latestByPos = new Map<string, number>();
    for (const s of snaps) {
      if (openIds.has(s.positionId) && !latestByPos.has(s.positionId)) latestByPos.set(s.positionId, s.netPnl);
    }
    if (latestByPos.size > 0) {
      optionsPnl = Array.from(latestByPos.values()).reduce((a, b) => a + b, 0);
      pnlSource = 'snapshot';
    }
  } catch (e) {
    console.warn(`[dashboard/command] options pnl failed: ${String(e)}`);
  }

  // 到期提醒(未來 14 天內):reminders(once/monthly 有 dueDate)+ fixed_expenses(nextDueDate)
  const horizon = 14;
  const daysTo = (d: string) => Math.round((new Date(d + 'T00:00:00Z').getTime() - new Date(today + 'T00:00:00Z').getTime()) / 86400000);
  const dueSoon: Array<{ kind: string; title: string; date: string; daysLeft: number; person: string }> = [];
  for (const r of reminders) {
    if (r.dueDate) {
      const dl = daysTo(r.dueDate);
      if (dl >= 0 && dl <= horizon) dueSoon.push({ kind: r.type, title: r.title, date: r.dueDate, daysLeft: dl, person: r.targetPerson });
    }
  }
  for (const f of fixedExpenses) {
    if (f.active && f.nextDueDate) {
      const dl = daysTo(f.nextDueDate);
      if (dl >= 0 && dl <= horizon) dueSoon.push({ kind: f.category, title: `${f.name}（${f.amount} ${f.currency}）`, date: f.nextDueDate, daysLeft: dl, person: f.targetPerson });
    }
  }
  dueSoon.sort((a, b) => a.daysLeft - b.daysLeft);

  const hexagram = getDailyHexagram(new Date());

  return c.json({
    data: {
      pinnedMilestones: pinned,
      todayTasks,
      streaks,
      water: { ml: todayLog?.waterMl ?? 0, goalMl: 3000 },
      hexagram,
      dueSoon,
      optionsPnl,
      pnlSource,
    },
  });
});

export default app;
