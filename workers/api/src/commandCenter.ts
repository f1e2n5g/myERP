// 0010 戰情指揮中心 repo:milestones / tasks / daily_logs / streaks /
// reminders / fixed_expenses / decisions / sprint_goals / partner_ledger / care_messages
// 所有 query 強制帶 user_id(多租戶不變式),與 repo.ts/positions.ts 同風格
import { getDb, schema, assertUserId } from '@erp/db';
import { eq, and, desc, gte, lte } from 'drizzle-orm';
import type {
  Milestone, TodoTask, DailyLog, Streak, Reminder, FixedExpense,
  Decision, SprintGoal, PartnerEntry, CareMessage, SupplementItem,
} from '@erp/types';

const todayStr = () => new Date().toISOString().slice(0, 10);

function daysBetween(fromIso: string, toIso: string): number {
  const a = new Date(fromIso + 'T00:00:00Z').getTime();
  const b = new Date(toIso + 'T00:00:00Z').getTime();
  return Math.round((b - a) / 86400000);
}

// ===================== Milestones =====================

export async function listMilestones(d1: D1Database, userId: string, opts: { pinnedOnly?: boolean } = {}): Promise<Milestone[]> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const conds = [eq(schema.milestones.userId, uid)];
  if (opts.pinnedOnly) conds.push(eq(schema.milestones.pinned, true));
  const rows = await db.select().from(schema.milestones).where(and(...conds)).all();
  const today = todayStr();
  return rows
    .map((r) => ({
      id: r.id, title: r.title, date: r.date, category: r.category as Milestone['category'],
      icon: r.icon, pinned: r.pinned, note: r.note, createdAt: r.createdAt,
      daysLeft: daysBetween(today, r.date),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export async function createMilestone(d1: D1Database, userId: string, data: { title: string; date: string; category: string; icon: string | null; pinned: boolean; note: string | null }): Promise<Milestone> {
  const uid = assertUserId(userId);
  const id = crypto.randomUUID();
  await getDb(d1).insert(schema.milestones).values({ id, userId: uid, ...data });
  return { id, ...data, category: data.category as Milestone['category'], createdAt: new Date().toISOString(), daysLeft: daysBetween(todayStr(), data.date) };
}

export async function updateMilestone(d1: D1Database, userId: string, id: string, patch: Record<string, unknown>): Promise<boolean> {
  const uid = assertUserId(userId);
  const res = await getDb(d1).update(schema.milestones).set(patch).where(and(eq(schema.milestones.userId, uid), eq(schema.milestones.id, id)));
  return (res as { meta?: { changes?: number } }).meta?.changes !== 0;
}

export async function deleteMilestone(d1: D1Database, userId: string, id: string): Promise<void> {
  const uid = assertUserId(userId);
  await getDb(d1).delete(schema.milestones).where(and(eq(schema.milestones.userId, uid), eq(schema.milestones.id, id)));
}

// ===================== Tasks =====================

export async function listTasks(d1: D1Database, userId: string, opts: { date?: string } = {}): Promise<TodoTask[]> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const conds = [eq(schema.tasks.userId, uid)];
  if (opts.date) conds.push(eq(schema.tasks.date, opts.date));
  const rows = await db.select().from(schema.tasks).where(and(...conds)).orderBy(desc(schema.tasks.priority)).all();
  return rows.map((r) => ({ id: r.id, title: r.title, date: r.date, done: r.done, priority: r.priority, note: r.note, createdAt: r.createdAt }));
}

export async function createTask(d1: D1Database, userId: string, data: { title: string; date: string; priority: number; note: string | null }): Promise<TodoTask> {
  const uid = assertUserId(userId);
  const id = crypto.randomUUID();
  await getDb(d1).insert(schema.tasks).values({ id, userId: uid, done: false, ...data });
  return { id, ...data, done: false, createdAt: new Date().toISOString() };
}

export async function updateTask(d1: D1Database, userId: string, id: string, patch: Record<string, unknown>): Promise<boolean> {
  const uid = assertUserId(userId);
  const res = await getDb(d1).update(schema.tasks).set(patch).where(and(eq(schema.tasks.userId, uid), eq(schema.tasks.id, id)));
  return (res as { meta?: { changes?: number } }).meta?.changes !== 0;
}

export async function deleteTask(d1: D1Database, userId: string, id: string): Promise<void> {
  const uid = assertUserId(userId);
  await getDb(d1).delete(schema.tasks).where(and(eq(schema.tasks.userId, uid), eq(schema.tasks.id, id)));
}

// ===================== Daily logs =====================

function toDailyLog(r: typeof schema.dailyLogs.$inferSelect): DailyLog {
  let supplements: SupplementItem[] = [];
  try { supplements = JSON.parse(r.supplementsJson) as SupplementItem[]; } catch { supplements = []; }
  return {
    id: r.id, date: r.date, waterMl: r.waterMl, workoutDone: r.workoutDone, workoutPart: r.workoutPart,
    weightKg: r.weightKg, bodyFatPct: r.bodyFatPct, energy: r.energy, mood: r.mood,
    supplements, note: r.note, createdAt: r.createdAt, updatedAt: r.updatedAt,
  };
}

export async function getDailyLog(d1: D1Database, userId: string, date: string): Promise<DailyLog | null> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const row = await db.select().from(schema.dailyLogs).where(and(eq(schema.dailyLogs.userId, uid), eq(schema.dailyLogs.date, date))).get();
  return row ? toDailyLog(row) : null;
}

export async function listDailyLogs(d1: D1Database, userId: string, opts: { from?: string; to?: string } = {}): Promise<DailyLog[]> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const conds = [eq(schema.dailyLogs.userId, uid)];
  if (opts.from) conds.push(gte(schema.dailyLogs.date, opts.from));
  if (opts.to) conds.push(lte(schema.dailyLogs.date, opts.to));
  const rows = await db.select().from(schema.dailyLogs).where(and(...conds)).orderBy(desc(schema.dailyLogs.date)).all();
  return rows.map(toDailyLog);
}

export async function upsertDailyLog(d1: D1Database, userId: string, patch: Record<string, unknown>): Promise<DailyLog> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const now = new Date().toISOString();
  const date = patch.date as string;
  const existing = await db.select().from(schema.dailyLogs).where(and(eq(schema.dailyLogs.userId, uid), eq(schema.dailyLogs.date, date))).get();
  const set: Record<string, unknown> = { updatedAt: now };
  for (const k of ['waterMl', 'workoutDone', 'workoutPart', 'weightKg', 'bodyFatPct', 'energy', 'mood', 'note'] as const) {
    if (patch[k] !== undefined) set[k] = patch[k];
  }
  if (patch.supplements !== undefined) set.supplementsJson = JSON.stringify(patch.supplements);
  if (existing) {
    await db.update(schema.dailyLogs).set(set).where(eq(schema.dailyLogs.id, existing.id));
  } else {
    await db.insert(schema.dailyLogs).values({
      id: crypto.randomUUID(), userId: uid, date, createdAt: now, updatedAt: now,
      ...set, supplementsJson: (set.supplementsJson as string) ?? '[]',
    });
  }
  return (await getDailyLog(d1, uid, date))!;
}

// ===================== Streaks =====================

export async function listStreaks(d1: D1Database, userId: string): Promise<Streak[]> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const rows = await db.select().from(schema.streaks).where(eq(schema.streaks.userId, uid)).all();
  const today = todayStr();
  return rows.map((r) => ({
    id: r.id, key: r.key as Streak['key'], label: r.label, startDate: r.startDate,
    bestDays: r.bestDays, lastResetDate: r.lastResetDate, note: r.note, createdAt: r.createdAt,
    currentDays: Math.max(0, daysBetween(r.startDate, today)),
  }));
}

export async function createStreak(d1: D1Database, userId: string, data: { key: string; label: string; startDate: string; note: string | null }): Promise<Streak> {
  const uid = assertUserId(userId);
  const id = crypto.randomUUID();
  await getDb(d1).insert(schema.streaks).values({ id, userId: uid, bestDays: 0, ...data });
  return { id, ...data, key: data.key as Streak['key'], bestDays: 0, lastResetDate: null, createdAt: new Date().toISOString(), currentDays: Math.max(0, daysBetween(data.startDate, todayStr())) };
}

/** 破戒/重置:把目前連續天數結算進 bestDays,startDate 設為今天 */
export async function resetStreak(d1: D1Database, userId: string, id: string): Promise<Streak | null> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const row = await db.select().from(schema.streaks).where(and(eq(schema.streaks.userId, uid), eq(schema.streaks.id, id))).get();
  if (!row) return null;
  const today = todayStr();
  const current = Math.max(0, daysBetween(row.startDate, today));
  const best = Math.max(row.bestDays, current);
  await db.update(schema.streaks).set({ startDate: today, bestDays: best, lastResetDate: today }).where(eq(schema.streaks.id, id));
  return { id: row.id, key: row.key as Streak['key'], label: row.label, startDate: today, bestDays: best, lastResetDate: today, note: row.note, createdAt: row.createdAt, currentDays: 0 };
}

export async function deleteStreak(d1: D1Database, userId: string, id: string): Promise<void> {
  const uid = assertUserId(userId);
  await getDb(d1).delete(schema.streaks).where(and(eq(schema.streaks.userId, uid), eq(schema.streaks.id, id)));
}

// ===================== Reminders =====================

export async function listReminders(d1: D1Database, userId: string, opts: { targetPerson?: string; activeOnly?: boolean } = {}): Promise<Reminder[]> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const conds = [eq(schema.reminders.userId, uid)];
  if (opts.activeOnly) conds.push(eq(schema.reminders.active, true));
  if (opts.targetPerson) conds.push(eq(schema.reminders.targetPerson, opts.targetPerson));
  const rows = await db.select().from(schema.reminders).where(and(...conds)).all();
  return rows.map((r) => ({
    id: r.id, title: r.title, type: r.type as Reminder['type'], cadence: r.cadence as Reminder['cadence'],
    dueDate: r.dueDate, targetPerson: r.targetPerson as Reminder['targetPerson'], lastDoneDate: r.lastDoneDate,
    active: r.active, note: r.note, createdAt: r.createdAt,
  }));
}

export async function createReminder(d1: D1Database, userId: string, data: { title: string; type: string; cadence: string; dueDate: string | null; targetPerson: string; note: string | null }): Promise<Reminder> {
  const uid = assertUserId(userId);
  const id = crypto.randomUUID();
  await getDb(d1).insert(schema.reminders).values({ id, userId: uid, active: true, ...data });
  return { id, ...data, type: data.type as Reminder['type'], cadence: data.cadence as Reminder['cadence'], targetPerson: data.targetPerson as Reminder['targetPerson'], lastDoneDate: null, active: true, createdAt: new Date().toISOString() };
}

export async function updateReminder(d1: D1Database, userId: string, id: string, patch: Record<string, unknown>): Promise<boolean> {
  const uid = assertUserId(userId);
  const res = await getDb(d1).update(schema.reminders).set(patch).where(and(eq(schema.reminders.userId, uid), eq(schema.reminders.id, id)));
  return (res as { meta?: { changes?: number } }).meta?.changes !== 0;
}

export async function deleteReminder(d1: D1Database, userId: string, id: string): Promise<void> {
  const uid = assertUserId(userId);
  await getDb(d1).delete(schema.reminders).where(and(eq(schema.reminders.userId, uid), eq(schema.reminders.id, id)));
}

// ===================== Fixed expenses =====================

export async function listFixedExpenses(d1: D1Database, userId: string, opts: { targetPerson?: string } = {}): Promise<FixedExpense[]> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const conds = [eq(schema.fixedExpenses.userId, uid)];
  if (opts.targetPerson) conds.push(eq(schema.fixedExpenses.targetPerson, opts.targetPerson));
  const rows = await db.select().from(schema.fixedExpenses).where(and(...conds)).all();
  return rows.map((r) => ({
    id: r.id, name: r.name, amount: r.amount, currency: r.currency as FixedExpense['currency'],
    cadence: r.cadence as FixedExpense['cadence'], category: r.category as FixedExpense['category'],
    dueDay: r.dueDay, nextDueDate: r.nextDueDate, targetPerson: r.targetPerson as FixedExpense['targetPerson'],
    active: r.active, note: r.note, createdAt: r.createdAt,
  }));
}

export async function createFixedExpense(d1: D1Database, userId: string, data: { name: string; amount: number; currency: string; cadence: string; category: string; dueDay: number | null; nextDueDate: string | null; targetPerson: string; note: string | null }): Promise<FixedExpense> {
  const uid = assertUserId(userId);
  const id = crypto.randomUUID();
  await getDb(d1).insert(schema.fixedExpenses).values({ id, userId: uid, active: true, ...data });
  return {
    id, name: data.name, amount: data.amount, currency: data.currency as FixedExpense['currency'],
    cadence: data.cadence as FixedExpense['cadence'], category: data.category as FixedExpense['category'],
    dueDay: data.dueDay, nextDueDate: data.nextDueDate, targetPerson: data.targetPerson as FixedExpense['targetPerson'],
    active: true, note: data.note, createdAt: new Date().toISOString(),
  };
}

export async function updateFixedExpense(d1: D1Database, userId: string, id: string, patch: Record<string, unknown>): Promise<boolean> {
  const uid = assertUserId(userId);
  const res = await getDb(d1).update(schema.fixedExpenses).set(patch).where(and(eq(schema.fixedExpenses.userId, uid), eq(schema.fixedExpenses.id, id)));
  return (res as { meta?: { changes?: number } }).meta?.changes !== 0;
}

export async function deleteFixedExpense(d1: D1Database, userId: string, id: string): Promise<void> {
  const uid = assertUserId(userId);
  await getDb(d1).delete(schema.fixedExpenses).where(and(eq(schema.fixedExpenses.userId, uid), eq(schema.fixedExpenses.id, id)));
}

// ===================== Decisions =====================

function toDecision(r: typeof schema.decisions.$inferSelect): Decision {
  return {
    id: r.id, title: r.title, date: r.date, rationalMd: r.rationalMd, mysticalMd: r.mysticalMd,
    choice: r.choice, expectedOutcome: r.expectedOutcome, status: r.status as Decision['status'],
    actualOutcome: r.actualOutcome, accuracyScore: r.accuracyScore, aiReviewMd: r.aiReviewMd,
    reviewedAt: r.reviewedAt, createdAt: r.createdAt, updatedAt: r.updatedAt,
  };
}

export async function listDecisions(d1: D1Database, userId: string): Promise<Decision[]> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const rows = await db.select().from(schema.decisions).where(eq(schema.decisions.userId, uid)).orderBy(desc(schema.decisions.date)).all();
  return rows.map(toDecision);
}

export async function getDecision(d1: D1Database, userId: string, id: string): Promise<Decision | null> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const row = await db.select().from(schema.decisions).where(and(eq(schema.decisions.userId, uid), eq(schema.decisions.id, id))).get();
  return row ? toDecision(row) : null;
}

export async function createDecision(d1: D1Database, userId: string, data: { title: string; date: string; rationalMd: string; mysticalMd: string; choice: string; expectedOutcome: string }): Promise<Decision> {
  const uid = assertUserId(userId);
  const id = crypto.randomUUID();
  await getDb(d1).insert(schema.decisions).values({ id, userId: uid, status: 'pending', ...data });
  return (await getDecision(d1, uid, id))!;
}

export async function updateDecision(d1: D1Database, userId: string, id: string, patch: Record<string, unknown>): Promise<Decision | null> {
  const uid = assertUserId(userId);
  await getDb(d1).update(schema.decisions).set({ ...patch, updatedAt: new Date().toISOString() }).where(and(eq(schema.decisions.userId, uid), eq(schema.decisions.id, id)));
  return getDecision(d1, uid, id);
}

export async function deleteDecision(d1: D1Database, userId: string, id: string): Promise<void> {
  const uid = assertUserId(userId);
  await getDb(d1).delete(schema.decisions).where(and(eq(schema.decisions.userId, uid), eq(schema.decisions.id, id)));
}

// ===================== Sprint goals =====================

export async function listSprintGoals(d1: D1Database, userId: string): Promise<SprintGoal[]> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const rows = await db.select().from(schema.sprintGoals).where(eq(schema.sprintGoals.userId, uid)).all();
  return rows.map((r) => ({
    id: r.id, title: r.title, category: r.category as SprintGoal['category'], targetDate: r.targetDate,
    progress: r.progress, status: r.status as SprintGoal['status'], note: r.note, createdAt: r.createdAt, updatedAt: r.updatedAt,
  }));
}

export async function createSprintGoal(d1: D1Database, userId: string, data: { title: string; category: string; targetDate: string | null; progress: number; note: string | null }): Promise<SprintGoal> {
  const uid = assertUserId(userId);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await getDb(d1).insert(schema.sprintGoals).values({ id, userId: uid, status: 'active', createdAt: now, updatedAt: now, ...data });
  return { id, ...data, category: data.category as SprintGoal['category'], status: 'active', createdAt: now, updatedAt: now };
}

export async function updateSprintGoal(d1: D1Database, userId: string, id: string, patch: Record<string, unknown>): Promise<boolean> {
  const uid = assertUserId(userId);
  const res = await getDb(d1).update(schema.sprintGoals).set({ ...patch, updatedAt: new Date().toISOString() }).where(and(eq(schema.sprintGoals.userId, uid), eq(schema.sprintGoals.id, id)));
  return (res as { meta?: { changes?: number } }).meta?.changes !== 0;
}

export async function deleteSprintGoal(d1: D1Database, userId: string, id: string): Promise<void> {
  const uid = assertUserId(userId);
  await getDb(d1).delete(schema.sprintGoals).where(and(eq(schema.sprintGoals.userId, uid), eq(schema.sprintGoals.id, id)));
}

// ===================== Partner ledger(壯壯)=====================

export async function listPartnerEntries(d1: D1Database, userId: string): Promise<PartnerEntry[]> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const rows = await db.select().from(schema.partnerLedger).where(eq(schema.partnerLedger.userId, uid)).orderBy(desc(schema.partnerLedger.date)).all();
  return rows.map((r) => ({
    id: r.id, date: r.date, direction: r.direction as 'income' | 'expense', amount: r.amount,
    currency: r.currency as PartnerEntry['currency'], category: r.category, note: r.note, createdAt: r.createdAt,
  }));
}

export async function createPartnerEntry(d1: D1Database, userId: string, data: { date: string; direction: string; amount: number; currency: string; category: string; note: string | null }): Promise<PartnerEntry> {
  const uid = assertUserId(userId);
  const id = crypto.randomUUID();
  await getDb(d1).insert(schema.partnerLedger).values({ id, userId: uid, ...data });
  return { id, ...data, direction: data.direction as 'income' | 'expense', currency: data.currency as PartnerEntry['currency'], createdAt: new Date().toISOString() };
}

export async function deletePartnerEntry(d1: D1Database, userId: string, id: string): Promise<void> {
  const uid = assertUserId(userId);
  await getDb(d1).delete(schema.partnerLedger).where(and(eq(schema.partnerLedger.userId, uid), eq(schema.partnerLedger.id, id)));
}

// ===================== Care messages =====================

export async function listCareMessages(d1: D1Database, userId: string): Promise<CareMessage[]> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const rows = await db.select().from(schema.careMessages).where(eq(schema.careMessages.userId, uid)).orderBy(desc(schema.careMessages.createdAt)).all();
  return rows.map((r) => ({ id: r.id, content: r.content, category: r.category, usedCount: r.usedCount, lastUsedAt: r.lastUsedAt, createdAt: r.createdAt }));
}

export async function createCareMessage(d1: D1Database, userId: string, data: { content: string; category: string }): Promise<CareMessage> {
  const uid = assertUserId(userId);
  const id = crypto.randomUUID();
  await getDb(d1).insert(schema.careMessages).values({ id, userId: uid, usedCount: 0, ...data });
  return { id, ...data, usedCount: 0, lastUsedAt: null, createdAt: new Date().toISOString() };
}

export async function markCareMessageUsed(d1: D1Database, userId: string, id: string): Promise<void> {
  const db = getDb(d1);
  const uid = assertUserId(userId);
  const row = await db.select().from(schema.careMessages).where(and(eq(schema.careMessages.userId, uid), eq(schema.careMessages.id, id))).get();
  if (!row) return;
  await db.update(schema.careMessages).set({ usedCount: row.usedCount + 1, lastUsedAt: new Date().toISOString() }).where(eq(schema.careMessages.id, id));
}

export async function deleteCareMessage(d1: D1Database, userId: string, id: string): Promise<void> {
  const uid = assertUserId(userId);
  await getDb(d1).delete(schema.careMessages).where(and(eq(schema.careMessages.userId, uid), eq(schema.careMessages.id, id)));
}
