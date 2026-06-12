// 0010 戰情指揮中心:里程碑 / 任務 / 每日追蹤 / 紀律 / 提醒 / 固定支出 / 決策 / 衝刺 / 夥伴現金流 / 關心訊息 / GitHub
import { Hono } from 'hono';
import * as cc from '../commandCenter.js';
import { fetchGithubHeatmap } from '../githubHeatmap.js';
import { reviewDecision } from '../decisionReview.js';
import { incrementUsage } from '../usage.js';
import {
  parseCreateMilestone, parseUpdateMilestone,
  parseCreateTask, parseUpdateTask,
  parseUpsertDailyLog, parseCreateStreak,
  parseCreateReminder, parseUpdateReminder,
  parseCreateFixedExpense, parseUpdateFixedExpense,
  parseCreateDecision, parseUpdateDecision,
  parseCreateSprintGoal, parseUpdateSprintGoal,
  parseCreatePartnerEntry, parseCreateCareMessage,
} from '@erp/types';
import { parseOr400, uid } from './_helpers.js';
import type { Env } from '../types.js';
import type { AuthVariables } from '../middleware/auth.js';

const app = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

// ── 里程碑 ──
app.get('/api/milestones', async (c) =>
  c.json({ data: await cc.listMilestones(c.env.DB, uid(c), { pinnedOnly: c.req.query('pinned') === 'true' }) })
);
app.post('/api/milestones', async (c) => {
  const userId = uid(c);
  const parsed = parseOr400(parseCreateMilestone, await c.req.json());
  if (parsed instanceof Response) return parsed;
  return c.json({ data: await cc.createMilestone(c.env.DB, userId, parsed) }, 201);
});
app.patch('/api/milestones/:id', async (c) => {
  const userId = uid(c);
  const parsed = parseOr400(parseUpdateMilestone, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const ok = await cc.updateMilestone(c.env.DB, userId, c.req.param('id'), parsed);
  return ok ? c.json({ ok: true }) : c.json({ error: 'not found' }, 404);
});
app.delete('/api/milestones/:id', async (c) => {
  await cc.deleteMilestone(c.env.DB, uid(c), c.req.param('id'));
  return c.json({ ok: true });
});

// ── 任務 ──
app.get('/api/tasks', async (c) =>
  c.json({ data: await cc.listTasks(c.env.DB, uid(c), { date: c.req.query('date') }) })
);
app.post('/api/tasks', async (c) => {
  const userId = uid(c);
  const parsed = parseOr400(parseCreateTask, await c.req.json());
  if (parsed instanceof Response) return parsed;
  return c.json({ data: await cc.createTask(c.env.DB, userId, parsed) }, 201);
});
app.patch('/api/tasks/:id', async (c) => {
  const userId = uid(c);
  const parsed = parseOr400(parseUpdateTask, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const ok = await cc.updateTask(c.env.DB, userId, c.req.param('id'), parsed);
  return ok ? c.json({ ok: true }) : c.json({ error: 'not found' }, 404);
});
app.delete('/api/tasks/:id', async (c) => {
  await cc.deleteTask(c.env.DB, uid(c), c.req.param('id'));
  return c.json({ ok: true });
});

// ── 每日追蹤(水量/健身/體重/補劑)──
app.get('/api/daily-logs', async (c) => {
  const userId = uid(c);
  const date = c.req.query('date');
  if (date) {
    const log = await cc.getDailyLog(c.env.DB, userId, date);
    return c.json({ data: log });
  }
  return c.json({ data: await cc.listDailyLogs(c.env.DB, userId, { from: c.req.query('from'), to: c.req.query('to') }) });
});
app.put('/api/daily-logs', async (c) => {
  const userId = uid(c);
  const parsed = parseOr400(parseUpsertDailyLog, await c.req.json());
  if (parsed instanceof Response) return parsed;
  return c.json({ data: await cc.upsertDailyLog(c.env.DB, userId, parsed) });
});

// ── 紀律計數器 ──
app.get('/api/streaks', async (c) => c.json({ data: await cc.listStreaks(c.env.DB, uid(c)) }));
app.post('/api/streaks', async (c) => {
  const userId = uid(c);
  const parsed = parseOr400(parseCreateStreak, await c.req.json());
  if (parsed instanceof Response) return parsed;
  return c.json({ data: await cc.createStreak(c.env.DB, userId, parsed) }, 201);
});
app.post('/api/streaks/:id/reset', async (c) => {
  const r = await cc.resetStreak(c.env.DB, uid(c), c.req.param('id'));
  return r ? c.json({ data: r }) : c.json({ error: 'not found' }, 404);
});
app.delete('/api/streaks/:id', async (c) => {
  await cc.deleteStreak(c.env.DB, uid(c), c.req.param('id'));
  return c.json({ ok: true });
});

// ── 提醒(補劑/保費/帳單/關心)──
app.get('/api/reminders', async (c) =>
  c.json({ data: await cc.listReminders(c.env.DB, uid(c), { targetPerson: c.req.query('person'), activeOnly: c.req.query('active') === 'true' }) })
);
app.post('/api/reminders', async (c) => {
  const userId = uid(c);
  const parsed = parseOr400(parseCreateReminder, await c.req.json());
  if (parsed instanceof Response) return parsed;
  return c.json({ data: await cc.createReminder(c.env.DB, userId, parsed) }, 201);
});
app.patch('/api/reminders/:id', async (c) => {
  const userId = uid(c);
  const parsed = parseOr400(parseUpdateReminder, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const ok = await cc.updateReminder(c.env.DB, userId, c.req.param('id'), parsed);
  return ok ? c.json({ ok: true }) : c.json({ error: 'not found' }, 404);
});
app.delete('/api/reminders/:id', async (c) => {
  await cc.deleteReminder(c.env.DB, uid(c), c.req.param('id'));
  return c.json({ ok: true });
});

// ── 固定支出 ──
app.get('/api/fixed-expenses', async (c) =>
  c.json({ data: await cc.listFixedExpenses(c.env.DB, uid(c), { targetPerson: c.req.query('person') }) })
);
app.post('/api/fixed-expenses', async (c) => {
  const userId = uid(c);
  const parsed = parseOr400(parseCreateFixedExpense, await c.req.json());
  if (parsed instanceof Response) return parsed;
  return c.json({ data: await cc.createFixedExpense(c.env.DB, userId, parsed) }, 201);
});
app.patch('/api/fixed-expenses/:id', async (c) => {
  const userId = uid(c);
  const parsed = parseOr400(parseUpdateFixedExpense, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const ok = await cc.updateFixedExpense(c.env.DB, userId, c.req.param('id'), parsed);
  return ok ? c.json({ ok: true }) : c.json({ error: 'not found' }, 404);
});
app.delete('/api/fixed-expenses/:id', async (c) => {
  await cc.deleteFixedExpense(c.env.DB, uid(c), c.req.param('id'));
  return c.json({ ok: true });
});

// ── 決策日誌 + AI 評分 ──
app.get('/api/decisions', async (c) => c.json({ data: await cc.listDecisions(c.env.DB, uid(c)) }));
app.post('/api/decisions', async (c) => {
  const userId = uid(c);
  const parsed = parseOr400(parseCreateDecision, await c.req.json());
  if (parsed instanceof Response) return parsed;
  return c.json({ data: await cc.createDecision(c.env.DB, userId, parsed) }, 201);
});
app.patch('/api/decisions/:id', async (c) => {
  const userId = uid(c);
  const parsed = parseOr400(parseUpdateDecision, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const d = await cc.updateDecision(c.env.DB, userId, c.req.param('id'), parsed);
  return d ? c.json({ data: d }) : c.json({ error: 'not found' }, 404);
});
app.delete('/api/decisions/:id', async (c) => {
  await cc.deleteDecision(c.env.DB, uid(c), c.req.param('id'));
  return c.json({ ok: true });
});
// 事後驗證:需先填 actualOutcome,再呼叫 AI 評分寫回
app.post('/api/decisions/:id/review', async (c) => {
  const userId = uid(c);
  const id = c.req.param('id');
  const decision = await cc.getDecision(c.env.DB, userId, id);
  if (!decision) return c.json({ error: 'not found' }, 404);
  if (!decision.actualOutcome) return c.json({ error: 'actualOutcome 尚未填寫,無法評分' }, 400);
  try {
    await incrementUsage(c.env.DB, userId, 'ai_call', 1);
  } catch { /* 不阻斷評分 */ }
  const review = await reviewDecision(c.env, decision);
  const updated = await cc.updateDecision(c.env.DB, userId, id, {
    status: 'verified',
    accuracyScore: review.score,
    aiReviewMd: review.reviewMd,
    reviewedAt: new Date().toISOString(),
  });
  return c.json({ data: updated, meta: { model: review.model } });
});

// ── 百日衝刺 + GitHub 熱力圖 ──
app.get('/api/sprint-goals', async (c) => c.json({ data: await cc.listSprintGoals(c.env.DB, uid(c)) }));
app.post('/api/sprint-goals', async (c) => {
  const userId = uid(c);
  const parsed = parseOr400(parseCreateSprintGoal, await c.req.json());
  if (parsed instanceof Response) return parsed;
  return c.json({ data: await cc.createSprintGoal(c.env.DB, userId, parsed) }, 201);
});
app.patch('/api/sprint-goals/:id', async (c) => {
  const userId = uid(c);
  const parsed = parseOr400(parseUpdateSprintGoal, await c.req.json());
  if (parsed instanceof Response) return parsed;
  const ok = await cc.updateSprintGoal(c.env.DB, userId, c.req.param('id'), parsed);
  return ok ? c.json({ ok: true }) : c.json({ error: 'not found' }, 404);
});
app.delete('/api/sprint-goals/:id', async (c) => {
  await cc.deleteSprintGoal(c.env.DB, uid(c), c.req.param('id'));
  return c.json({ ok: true });
});
app.get('/api/github/heatmap', async (c) => {
  const username = c.req.query('username');
  if (!username) return c.json({ error: 'username required' }, 400);
  try {
    return c.json({ data: await fetchGithubHeatmap(c.env, username) });
  } catch (e) {
    return c.json({ error: 'github_fetch_failed', reason: String(e) }, 502);
  }
});

// ── 壯壯現金流 ──
app.get('/api/partner/ledger', async (c) => c.json({ data: await cc.listPartnerEntries(c.env.DB, uid(c)) }));
app.post('/api/partner/ledger', async (c) => {
  const userId = uid(c);
  const parsed = parseOr400(parseCreatePartnerEntry, await c.req.json());
  if (parsed instanceof Response) return parsed;
  return c.json({ data: await cc.createPartnerEntry(c.env.DB, userId, parsed) }, 201);
});
app.delete('/api/partner/ledger/:id', async (c) => {
  await cc.deletePartnerEntry(c.env.DB, uid(c), c.req.param('id'));
  return c.json({ ok: true });
});

// ── 關心訊息草稿庫 ──
app.get('/api/care-messages', async (c) => c.json({ data: await cc.listCareMessages(c.env.DB, uid(c)) }));
app.post('/api/care-messages', async (c) => {
  const userId = uid(c);
  const parsed = parseOr400(parseCreateCareMessage, await c.req.json());
  if (parsed instanceof Response) return parsed;
  return c.json({ data: await cc.createCareMessage(c.env.DB, userId, parsed) }, 201);
});
app.post('/api/care-messages/:id/used', async (c) => {
  await cc.markCareMessageUsed(c.env.DB, uid(c), c.req.param('id'));
  return c.json({ ok: true });
});
app.delete('/api/care-messages/:id', async (c) => {
  await cc.deleteCareMessage(c.env.DB, uid(c), c.req.param('id'));
  return c.json({ ok: true });
});

export default app;
