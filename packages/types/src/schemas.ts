// M1.4: zod 共用 schema
// 注意:這個檔不直接 import zod(避免 types 套件依賴 zod),改用純手寫的 runtime guard。
// 之後若前端要安裝 zod,可用 codegen 把這檔轉成 zod schema,或兩份並存(zod 版放 apps/web/src/lib/schemas.ts)。
//
// 設計:每個 export 都是 type guard 函式 + 對應的 type alias。
// 用 parse<T>(input): T 的形式,失敗丟 ZodError-like { issues: [...] }。

export interface ValidationIssue {
  path: string;
  message: string;
}

export class SchemaError extends Error {
  constructor(public issues: ValidationIssue[]) {
    super(issues.map((i) => `${i.path}: ${i.message}`).join('; '));
    this.name = 'SchemaError';
  }
}

function ok<T>(value: T): T {
  return value;
}

function fail(path: string, message: string): never {
  throw new SchemaError([{ path, message }]);
}

// === Primitives ===
function isString(v: unknown): v is string {
  return typeof v === 'string';
}
function isNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}
function isInteger(v: unknown): v is number {
  return Number.isInteger(v);
}
function isBoolean(v: unknown): v is boolean {
  return typeof v === 'boolean';
}
function isOneOf<T extends string>(values: readonly T[], v: unknown): v is T {
  return typeof v === 'string' && (values as readonly string[]).includes(v);
}
function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === 'string');
}
function isISODate(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  // YYYY-MM-DD
  return /^\d{4}-\d{2}-\d{2}$/.test(v);
}

// === Currency / Account / Transaction / Asset ===
export const Currency = ['TWD', 'USD', 'JPY', 'EUR', 'HKD', 'GBP'] as const;
export const AccountType = ['checking', 'savings', 'credit', 'cash', 'investment'] as const;
export const TransactionDirection = ['income', 'expense', 'transfer'] as const;
export const TransactionCategory = [
  'salary', 'food', 'transport', 'housing', 'utilities',
  'entertainment', 'health', 'shopping', 'transfer', 'investment', 'tax', 'other',
] as const;
export const AssetCategory = [
  'real_estate', 'vehicle', 'valuable', 'account', 'investment',
  'stock_tw', 'etf', 'crypto', 'insurance', 'fixed_expense', 'other',
] as const;

export function parseCreateAccount(input: unknown) {
  if (typeof input !== 'object' || input === null) fail('#', 'expected object');
  const o = input as Record<string, unknown>;
  if (!isString(o.name) || o.name.trim().length === 0) fail('name', 'required string');
  if (o.bank !== undefined && o.bank !== null && !isString(o.bank)) fail('bank', 'must be string or null');
  if (!isOneOf(Currency, o.currency)) fail('currency', `must be one of ${Currency.join(',')}`);
  if (!isOneOf(AccountType, o.type)) fail('type', `must be one of ${AccountType.join(',')}`);
  if (!isNumber(o.balance)) fail('balance', 'must be number');
  return ok({
    name: o.name,
    bank: (o.bank ?? null) as string | null,
    currency: o.currency,
    type: o.type,
    balance: o.balance,
    isArchived: o.isArchived === undefined ? false : (isBoolean(o.isArchived) ? o.isArchived : fail('isArchived', 'must be boolean')),
  });
}

export function parseUpdateAccount(input: unknown) {
  if (typeof input !== 'object' || input === null) fail('#', 'expected object');
  const o = input as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  if (o.name !== undefined) {
    if (!isString(o.name) || o.name.trim().length === 0) fail('name', 'must be non-empty string');
    out.name = o.name;
  }
  if (o.bank !== undefined) out.bank = o.bank;
  if (o.balance !== undefined) {
    if (!isNumber(o.balance)) fail('balance', 'must be number');
    out.balance = o.balance;
  }
  if (o.isArchived !== undefined) {
    if (!isBoolean(o.isArchived)) fail('isArchived', 'must be boolean');
    out.isArchived = o.isArchived;
  }
  return out;
}

export function parseCreateTransaction(input: unknown) {
  if (typeof input !== 'object' || input === null) fail('#', 'expected object');
  const o = input as Record<string, unknown>;
  if (!isString(o.accountId)) fail('accountId', 'required string');
  if (!isISODate(o.date)) fail('date', 'must be YYYY-MM-DD');
  if (!isNumber(o.amount) || o.amount < 0) fail('amount', 'must be non-negative number');
  if (!isOneOf(Currency, o.currency)) fail('currency', 'invalid');
  if (!isOneOf(TransactionDirection, o.direction)) fail('direction', 'invalid');
  if (!isOneOf(TransactionCategory, o.category)) fail('category', 'invalid');
  return ok({
    accountId: o.accountId,
    date: o.date,
    amount: o.amount,
    currency: o.currency,
    direction: o.direction,
    category: o.category,
    merchant: (o.merchant ?? null) as string | null,
    note: (o.note ?? null) as string | null,
  });
}

export function parseCreateAsset(input: unknown) {
  if (typeof input !== 'object' || input === null) fail('#', 'expected object');
  const o = input as Record<string, unknown>;
  if (!isString(o.name) || o.name.trim().length === 0) fail('name', 'required');
  if (!isOneOf(AssetCategory, o.category)) fail('category', 'invalid');
  if (!isNumber(o.cost) || o.cost < 0) fail('cost', 'must be non-negative number');
  if (o.acquiredAt !== undefined && o.acquiredAt !== null && !isISODate(o.acquiredAt)) fail('acquiredAt', 'must be YYYY-MM-DD');
  if (!isNumber(o.currentValue)) fail('currentValue', 'must be number');
  return ok({
    name: o.name,
    category: o.category,
    cost: o.cost,
    acquiredAt: (o.acquiredAt ?? null) as string | null,
    currentValue: o.currentValue,
    note: (o.note ?? null) as string | null,
  });
}

export function parseUpdateAsset(input: unknown) {
  if (typeof input !== 'object' || input === null) fail('#', 'expected object');
  const o = input as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  if (o.name !== undefined) out.name = o.name;
  if (o.currentValue !== undefined) {
    if (!isNumber(o.currentValue)) fail('currentValue', 'must be number');
    out.currentValue = o.currentValue;
  }
  if (o.cost !== undefined) {
    if (!isNumber(o.cost)) fail('cost', 'must be number');
    out.cost = o.cost;
  }
  if (o.note !== undefined) out.note = o.note;
  return out;
}

// === Position / OptionLeg ===
export const OptionAction = ['buy', 'sell'] as const;
export const OptionType = ['call', 'put'] as const;
export const OptionStrategy = [
  'long_call', 'long_put', 'short_call', 'short_put',
  'vertical_spread', 'iron_condor', 'straddle', 'strangle', 'butterfly', 'custom',
] as const;
export const PositionStatus = ['open', 'closed', 'expired', 'assigned'] as const;

export function parseCreatePosition(input: unknown) {
  if (typeof input !== 'object' || input === null) fail('#', 'expected object');
  const o = input as Record<string, unknown>;
  if (!isString(o.symbol) || o.symbol.length === 0) fail('symbol', 'required');
  if (!isOneOf(OptionStrategy, o.strategy)) fail('strategy', 'invalid');
  if (!isISODate(o.openedAt)) fail('openedAt', 'must be YYYY-MM-DD');
  if (!isNumber(o.netPremium)) fail('netPremium', 'must be number');
  if (!isInteger(o.contracts) || o.contracts < 1) fail('contracts', 'must be positive integer');
  if (o.underlyingPriceAtOpen !== null && o.underlyingPriceAtOpen !== undefined && !isNumber(o.underlyingPriceAtOpen)) {
    fail('underlyingPriceAtOpen', 'must be number or null');
  }
  if (!Array.isArray(o.legs)) fail('legs', 'must be array');
  const legs = o.legs.map((l: unknown, i: number) => {
    if (typeof l !== 'object' || l === null) fail(`legs[${i}]`, 'expected object');
    const lo = l as Record<string, unknown>;
    if (!isInteger(lo.legIndex)) fail(`legs[${i}].legIndex`, 'must be integer');
    if (!isOneOf(OptionAction, lo.action)) fail(`legs[${i}].action`, 'invalid');
    if (!isOneOf(OptionType, lo.optionType)) fail(`legs[${i}].optionType`, 'invalid');
    if (!isNumber(lo.strike) || lo.strike <= 0) fail(`legs[${i}].strike`, 'must be positive number');
    if (!isISODate(lo.expiry)) fail(`legs[${i}].expiry`, 'must be YYYY-MM-DD');
    if (!isNumber(lo.premium) || lo.premium < 0) fail(`legs[${i}].premium`, 'must be non-negative number');
    if (!isInteger(lo.quantity) || lo.quantity < 1) fail(`legs[${i}].quantity`, 'must be positive integer');
    return {
      legIndex: lo.legIndex,
      action: lo.action,
      optionType: lo.optionType,
      strike: lo.strike,
      expiry: lo.expiry,
      premium: lo.premium,
      quantity: lo.quantity,
    };
  });
  return ok({
    symbol: o.symbol,
    strategy: o.strategy,
    openedAt: o.openedAt,
    netPremium: o.netPremium,
    contracts: o.contracts,
    underlyingPriceAtOpen: (o.underlyingPriceAtOpen ?? null) as number | null,
    note: (o.note ?? null) as string | null,
    legs,
  });
}

export function parseUpdatePosition(input: unknown) {
  if (typeof input !== 'object' || input === null) fail('#', 'expected object');
  const o = input as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  if (o.status !== undefined) {
    if (!isOneOf(PositionStatus, o.status)) fail('status', 'invalid');
    out.status = o.status;
  }
  if (o.closedAt !== undefined) out.closedAt = o.closedAt;
  if (o.note !== undefined) out.note = o.note;
  return out;
}

// === Journal / Notes / Files / Tags ===
export function parseCreateJournal(input: unknown) {
  if (typeof input !== 'object' || input === null) fail('#', 'expected object');
  const o = input as Record<string, unknown>;
  if (!isISODate(o.date)) fail('date', 'must be YYYY-MM-DD');
  if (!isString(o.contentMd)) fail('contentMd', 'required string');
  if (o.mood !== undefined && o.mood !== null && (!isInteger(o.mood) || o.mood < 1 || o.mood > 5)) {
    fail('mood', 'must be 1-5 or null');
  }
  if (o.tags !== undefined && !isStringArray(o.tags)) fail('tags', 'must be string array');
  return ok({
    date: o.date,
    contentMd: o.contentMd,
    mood: (o.mood ?? null) as number | null,
    weather: (o.weather ?? null) as string | null,
    tags: (o.tags ?? []) as string[],
  });
}

export function parseUpdateJournal(input: unknown) {
  if (typeof input !== 'object' || input === null) fail('#', 'expected object');
  const o = input as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  if (o.date !== undefined) {
    if (!isISODate(o.date)) fail('date', 'must be YYYY-MM-DD');
    out.date = o.date;
  }
  if (o.contentMd !== undefined) out.contentMd = o.contentMd;
  if (o.mood !== undefined) out.mood = o.mood;
  if (o.weather !== undefined) out.weather = o.weather;
  if (o.tags !== undefined) {
    if (!isStringArray(o.tags)) fail('tags', 'must be string array');
    out.tags = o.tags;
  }
  return out;
}

export function parseCreateNote(input: unknown) {
  if (typeof input !== 'object' || input === null) fail('#', 'expected object');
  const o = input as Record<string, unknown>;
  if (!isString(o.title) || o.title.trim().length === 0) fail('title', 'required');
  if (!isString(o.contentMd)) fail('contentMd', 'required string');
  if (o.tags !== undefined && !isStringArray(o.tags)) fail('tags', 'must be string array');
  return ok({
    title: o.title,
    contentMd: o.contentMd,
    tags: (o.tags ?? []) as string[],
  });
}

export function parseUpdateNote(input: unknown) {
  if (typeof input !== 'object' || input === null) fail('#', 'expected object');
  const o = input as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  if (o.title !== undefined) out.title = o.title;
  if (o.contentMd !== undefined) out.contentMd = o.contentMd;
  if (o.tags !== undefined) {
    if (!isStringArray(o.tags)) fail('tags', 'must be string array');
    out.tags = o.tags;
  }
  return out;
}

export function parseCreateFileUpload(input: unknown) {
  if (typeof input !== 'object' || input === null) fail('#', 'expected object');
  const o = input as Record<string, unknown>;
  if (!isString(o.filename) || o.filename.length === 0) fail('filename', 'required');
  if (!isString(o.mime)) fail('mime', 'required');
  if (!isInteger(o.size) || o.size < 0) fail('size', 'must be non-negative integer');
  if (o.linkedModule !== undefined && o.linkedModule !== null && !isString(o.linkedModule)) {
    fail('linkedModule', 'must be string or null');
  }
  if (o.linkedId !== undefined && o.linkedId !== null && !isString(o.linkedId)) {
    fail('linkedId', 'must be string or null');
  }
  if (o.tags !== undefined && !isStringArray(o.tags)) fail('tags', 'must be string array');
  return ok({
    filename: o.filename,
    mime: o.mime,
    size: o.size,
    linkedModule: (o.linkedModule ?? undefined) as string | undefined,
    linkedId: (o.linkedId ?? undefined) as string | undefined,
    tags: (o.tags ?? []) as string[],
  });
}

// === Charts / Readings ===
export const ChartType = ['bazi', 'ziwei', 'astrology'] as const;
export const ChartGender = ['male', 'female'] as const;
export const ReadingScope = ['natal', 'decade', 'yearly', 'monthly', 'daily', 'question'] as const;

export function parseCreateChart(input: unknown) {
  if (typeof input !== 'object' || input === null) fail('#', 'expected object');
  const o = input as Record<string, unknown>;
  if (!isOneOf(ChartType, o.type)) fail('type', 'invalid');
  if (!isString(o.name) || o.name.trim().length === 0) fail('name', 'required');
  if (!isString(o.birthDatetime)) fail('birthDatetime', 'required ISO string');
  if (o.timezone !== undefined && o.timezone !== null && !isString(o.timezone)) fail('timezone', 'must be string');
  if (o.location !== undefined && o.location !== null && !isString(o.location)) fail('location', 'must be string or null');
  if (o.latitude !== undefined && o.latitude !== null && !isNumber(o.latitude)) fail('latitude', 'must be number or null');
  if (o.longitude !== undefined && o.longitude !== null && !isNumber(o.longitude)) fail('longitude', 'must be number or null');
  if (!isOneOf(ChartGender, o.gender)) fail('gender', 'invalid');
  return ok({
    type: o.type,
    name: o.name,
    birthDatetime: o.birthDatetime,
    timezone: (o.timezone ?? undefined) as string | undefined,
    location: (o.location ?? undefined) as string | undefined,
    latitude: (o.latitude ?? undefined) as number | undefined,
    longitude: (o.longitude ?? undefined) as number | undefined,
    gender: o.gender,
    note: (o.note ?? undefined) as string | undefined,
  });
}

export function parseUpdateChart(input: unknown) {
  if (typeof input !== 'object' || input === null) fail('#', 'expected object');
  const o = input as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  if (o.name !== undefined) out.name = o.name;
  if (o.note !== undefined) out.note = o.note;
  if (o.location !== undefined) out.location = o.location;
  return out;
}

export function parseCreateReading(input: unknown) {
  if (typeof input !== 'object' || input === null) fail('#', 'expected object');
  const o = input as Record<string, unknown>;
  if (!isOneOf(ReadingScope, o.scope)) fail('scope', 'invalid');
  if (!isString(o.title) || o.title.trim().length === 0) fail('title', 'required');
  if (!isString(o.interpretationMd)) fail('interpretationMd', 'required string');
  return ok({
    scope: o.scope,
    period: (o.period ?? undefined) as string | undefined,
    title: o.title,
    interpretationMd: o.interpretationMd,
    modelUsed: (o.modelUsed ?? undefined) as string | undefined,
  });
}

// AI 生成解讀:scope 必填,period(流年/流月時期)與 question(問事)選填
export function parseGenerateReading(input: unknown) {
  if (typeof input !== 'object' || input === null) fail('#', 'expected object');
  const o = input as Record<string, unknown>;
  if (!isOneOf(ReadingScope, o.scope)) fail('scope', 'invalid');
  if (o.period !== undefined && o.period !== null && !isString(o.period)) fail('period', 'must be string');
  if (o.question !== undefined && o.question !== null && !isString(o.question)) fail('question', 'must be string');
  if (o.scope === 'question' && (!isString(o.question) || o.question.trim().length === 0)) {
    fail('question', 'required when scope=question');
  }
  return ok({
    scope: o.scope,
    period: (o.period ?? undefined) as string | undefined,
    question: (o.question ?? undefined) as string | undefined,
  });
}

// === Chat ===
export function parseChatRequest(input: unknown) {
  if (typeof input !== 'object' || input === null) fail('#', 'expected object');
  const o = input as Record<string, unknown>;
  if (!isString(o.userMessage) || o.userMessage.trim().length === 0) fail('userMessage', 'required string');
  if (o.conversationId !== undefined && o.conversationId !== null && !isString(o.conversationId)) {
    fail('conversationId', 'must be string or null');
  }
  return ok({
    userMessage: o.userMessage,
    conversationId: (o.conversationId ?? undefined) as string | undefined,
  });
}

export function parseRiskRunRequest(input: unknown) {
  if (typeof input !== 'object' || input === null) fail('#', 'expected object');
  const o = input as Record<string, unknown>;
  if (o.positionId !== undefined && o.positionId !== null && !isString(o.positionId)) {
    fail('positionId', 'must be string or null');
  }
  return ok({ positionId: (o.positionId ?? undefined) as string | undefined });
}

// === 0010 戰情指揮中心 ===

export const MilestoneCategory = [
  'reunion', 'training', 'finance', 'relationship', 'cooldown', 'anniversary', 'other',
] as const;
export const ReminderType = ['supplement', 'premium', 'bill', 'care', 'important_date', 'other'] as const;
export const ReminderCadence = ['daily', 'weekly', 'monthly', 'once'] as const;
export const TargetPerson = ['self', 'zhuang'] as const;
export const FixedExpenseCadence = ['monthly', 'quarterly', 'yearly', 'once'] as const;
export const FixedExpenseCategory = ['insurance', 'rent', 'subscription', 'remittance', 'utility', 'other'] as const;
export const SprintCategory = ['cert', 'github', 'python', 'fitness', 'other'] as const;
export const SprintStatus = ['active', 'done', 'paused'] as const;
export const StreakKey = ['nofap', 'checkin', 'cold_shower', 'custom'] as const;
export const LedgerDirection = ['income', 'expense'] as const;

function obj(input: unknown): Record<string, unknown> {
  if (typeof input !== 'object' || input === null) fail('#', 'expected object');
  return input as Record<string, unknown>;
}

export function parseCreateMilestone(input: unknown) {
  const o = obj(input);
  if (!isString(o.title) || o.title.trim().length === 0) fail('title', 'required');
  if (!isISODate(o.date)) fail('date', 'must be YYYY-MM-DD');
  if (o.category !== undefined && !isOneOf(MilestoneCategory, o.category)) fail('category', 'invalid');
  return ok({
    title: o.title,
    date: o.date,
    category: (o.category ?? 'other') as string,
    icon: (o.icon ?? null) as string | null,
    pinned: o.pinned === undefined ? false : isBoolean(o.pinned) ? o.pinned : fail('pinned', 'must be boolean'),
    note: (o.note ?? null) as string | null,
  });
}

export function parseUpdateMilestone(input: unknown) {
  const o = obj(input);
  const out: Record<string, unknown> = {};
  if (o.title !== undefined) out.title = o.title;
  if (o.date !== undefined) { if (!isISODate(o.date)) fail('date', 'must be YYYY-MM-DD'); out.date = o.date; }
  if (o.category !== undefined) { if (!isOneOf(MilestoneCategory, o.category)) fail('category', 'invalid'); out.category = o.category; }
  if (o.icon !== undefined) out.icon = o.icon;
  if (o.pinned !== undefined) { if (!isBoolean(o.pinned)) fail('pinned', 'must be boolean'); out.pinned = o.pinned; }
  if (o.note !== undefined) out.note = o.note;
  return out;
}

export function parseCreateTask(input: unknown) {
  const o = obj(input);
  if (!isString(o.title) || o.title.trim().length === 0) fail('title', 'required');
  if (!isISODate(o.date)) fail('date', 'must be YYYY-MM-DD');
  if (o.priority !== undefined && !isInteger(o.priority)) fail('priority', 'must be integer');
  return ok({
    title: o.title,
    date: o.date,
    priority: (o.priority ?? 0) as number,
    note: (o.note ?? null) as string | null,
  });
}

export function parseUpdateTask(input: unknown) {
  const o = obj(input);
  const out: Record<string, unknown> = {};
  if (o.title !== undefined) out.title = o.title;
  if (o.done !== undefined) { if (!isBoolean(o.done)) fail('done', 'must be boolean'); out.done = o.done; }
  if (o.priority !== undefined) { if (!isInteger(o.priority)) fail('priority', 'must be integer'); out.priority = o.priority; }
  if (o.note !== undefined) out.note = o.note;
  return out;
}

export function parseUpsertDailyLog(input: unknown) {
  const o = obj(input);
  if (!isISODate(o.date)) fail('date', 'must be YYYY-MM-DD');
  const out: Record<string, unknown> = { date: o.date };
  if (o.waterMl !== undefined) { if (!isInteger(o.waterMl) || o.waterMl < 0) fail('waterMl', 'must be non-negative integer'); out.waterMl = o.waterMl; }
  if (o.workoutDone !== undefined) { if (!isBoolean(o.workoutDone)) fail('workoutDone', 'must be boolean'); out.workoutDone = o.workoutDone; }
  if (o.workoutPart !== undefined) out.workoutPart = o.workoutPart;
  if (o.weightKg !== undefined && o.weightKg !== null) { if (!isNumber(o.weightKg)) fail('weightKg', 'must be number'); out.weightKg = o.weightKg; } else if (o.weightKg === null) out.weightKg = null;
  if (o.bodyFatPct !== undefined && o.bodyFatPct !== null) { if (!isNumber(o.bodyFatPct)) fail('bodyFatPct', 'must be number'); out.bodyFatPct = o.bodyFatPct; } else if (o.bodyFatPct === null) out.bodyFatPct = null;
  if (o.energy !== undefined && o.energy !== null) { if (!isInteger(o.energy) || o.energy < 1 || o.energy > 5) fail('energy', 'must be 1-5'); out.energy = o.energy; } else if (o.energy === null) out.energy = null;
  if (o.mood !== undefined && o.mood !== null) { if (!isInteger(o.mood) || o.mood < 1 || o.mood > 5) fail('mood', 'must be 1-5'); out.mood = o.mood; } else if (o.mood === null) out.mood = null;
  if (o.supplements !== undefined) {
    if (!Array.isArray(o.supplements)) fail('supplements', 'must be array');
    out.supplements = o.supplements.map((s: unknown, i: number) => {
      const so = s as Record<string, unknown>;
      if (!isString(so?.name)) fail(`supplements[${i}].name`, 'required');
      return { name: so.name, done: so.done === true };
    });
  }
  if (o.note !== undefined) out.note = o.note;
  return ok(out);
}

export function parseCreateStreak(input: unknown) {
  const o = obj(input);
  if (!isOneOf(StreakKey, o.key)) fail('key', 'invalid');
  if (!isString(o.label) || o.label.trim().length === 0) fail('label', 'required');
  if (!isISODate(o.startDate)) fail('startDate', 'must be YYYY-MM-DD');
  return ok({ key: o.key, label: o.label, startDate: o.startDate, note: (o.note ?? null) as string | null });
}

export function parseCreateReminder(input: unknown) {
  const o = obj(input);
  if (!isString(o.title) || o.title.trim().length === 0) fail('title', 'required');
  if (o.type !== undefined && !isOneOf(ReminderType, o.type)) fail('type', 'invalid');
  if (o.cadence !== undefined && !isOneOf(ReminderCadence, o.cadence)) fail('cadence', 'invalid');
  if (o.dueDate !== undefined && o.dueDate !== null && !isISODate(o.dueDate)) fail('dueDate', 'must be YYYY-MM-DD');
  if (o.targetPerson !== undefined && !isOneOf(TargetPerson, o.targetPerson)) fail('targetPerson', 'invalid');
  return ok({
    title: o.title,
    type: (o.type ?? 'other') as string,
    cadence: (o.cadence ?? 'once') as string,
    dueDate: (o.dueDate ?? null) as string | null,
    targetPerson: (o.targetPerson ?? 'self') as string,
    note: (o.note ?? null) as string | null,
  });
}

export function parseUpdateReminder(input: unknown) {
  const o = obj(input);
  const out: Record<string, unknown> = {};
  if (o.title !== undefined) out.title = o.title;
  if (o.type !== undefined) { if (!isOneOf(ReminderType, o.type)) fail('type', 'invalid'); out.type = o.type; }
  if (o.cadence !== undefined) { if (!isOneOf(ReminderCadence, o.cadence)) fail('cadence', 'invalid'); out.cadence = o.cadence; }
  if (o.dueDate !== undefined) { if (o.dueDate !== null && !isISODate(o.dueDate)) fail('dueDate', 'must be YYYY-MM-DD'); out.dueDate = o.dueDate; }
  if (o.targetPerson !== undefined) { if (!isOneOf(TargetPerson, o.targetPerson)) fail('targetPerson', 'invalid'); out.targetPerson = o.targetPerson; }
  if (o.lastDoneDate !== undefined) out.lastDoneDate = o.lastDoneDate;
  if (o.active !== undefined) { if (!isBoolean(o.active)) fail('active', 'must be boolean'); out.active = o.active; }
  if (o.note !== undefined) out.note = o.note;
  return out;
}

export function parseCreateFixedExpense(input: unknown) {
  const o = obj(input);
  if (!isString(o.name) || o.name.trim().length === 0) fail('name', 'required');
  if (!isNumber(o.amount) || o.amount < 0) fail('amount', 'must be non-negative number');
  if (!isOneOf(Currency, o.currency)) fail('currency', 'invalid');
  if (o.cadence !== undefined && !isOneOf(FixedExpenseCadence, o.cadence)) fail('cadence', 'invalid');
  if (o.category !== undefined && !isOneOf(FixedExpenseCategory, o.category)) fail('category', 'invalid');
  if (o.dueDay !== undefined && o.dueDay !== null && (!isInteger(o.dueDay) || o.dueDay < 1 || o.dueDay > 31)) fail('dueDay', 'must be 1-31');
  if (o.nextDueDate !== undefined && o.nextDueDate !== null && !isISODate(o.nextDueDate)) fail('nextDueDate', 'must be YYYY-MM-DD');
  if (o.targetPerson !== undefined && !isOneOf(TargetPerson, o.targetPerson)) fail('targetPerson', 'invalid');
  return ok({
    name: o.name,
    amount: o.amount,
    currency: o.currency,
    cadence: (o.cadence ?? 'monthly') as string,
    category: (o.category ?? 'other') as string,
    dueDay: (o.dueDay ?? null) as number | null,
    nextDueDate: (o.nextDueDate ?? null) as string | null,
    targetPerson: (o.targetPerson ?? 'self') as string,
    note: (o.note ?? null) as string | null,
  });
}

export function parseUpdateFixedExpense(input: unknown) {
  const o = obj(input);
  const out: Record<string, unknown> = {};
  if (o.name !== undefined) out.name = o.name;
  if (o.amount !== undefined) { if (!isNumber(o.amount)) fail('amount', 'must be number'); out.amount = o.amount; }
  if (o.currency !== undefined) { if (!isOneOf(Currency, o.currency)) fail('currency', 'invalid'); out.currency = o.currency; }
  if (o.cadence !== undefined) { if (!isOneOf(FixedExpenseCadence, o.cadence)) fail('cadence', 'invalid'); out.cadence = o.cadence; }
  if (o.category !== undefined) { if (!isOneOf(FixedExpenseCategory, o.category)) fail('category', 'invalid'); out.category = o.category; }
  if (o.dueDay !== undefined) out.dueDay = o.dueDay;
  if (o.nextDueDate !== undefined) out.nextDueDate = o.nextDueDate;
  if (o.targetPerson !== undefined) { if (!isOneOf(TargetPerson, o.targetPerson)) fail('targetPerson', 'invalid'); out.targetPerson = o.targetPerson; }
  if (o.active !== undefined) { if (!isBoolean(o.active)) fail('active', 'must be boolean'); out.active = o.active; }
  if (o.note !== undefined) out.note = o.note;
  return out;
}

export function parseCreateDecision(input: unknown) {
  const o = obj(input);
  if (!isString(o.title) || o.title.trim().length === 0) fail('title', 'required');
  if (!isISODate(o.date)) fail('date', 'must be YYYY-MM-DD');
  return ok({
    title: o.title,
    date: o.date,
    rationalMd: (o.rationalMd ?? '') as string,
    mysticalMd: (o.mysticalMd ?? '') as string,
    choice: (o.choice ?? '') as string,
    expectedOutcome: (o.expectedOutcome ?? '') as string,
  });
}

export function parseUpdateDecision(input: unknown) {
  const o = obj(input);
  const out: Record<string, unknown> = {};
  for (const k of ['title', 'rationalMd', 'mysticalMd', 'choice', 'expectedOutcome', 'actualOutcome'] as const) {
    if (o[k] !== undefined) out[k] = o[k];
  }
  if (o.date !== undefined) { if (!isISODate(o.date)) fail('date', 'must be YYYY-MM-DD'); out.date = o.date; }
  if (o.status !== undefined) { if (!isOneOf(['pending', 'verified'] as const, o.status)) fail('status', 'invalid'); out.status = o.status; }
  return out;
}

export function parseCreateSprintGoal(input: unknown) {
  const o = obj(input);
  if (!isString(o.title) || o.title.trim().length === 0) fail('title', 'required');
  if (o.category !== undefined && !isOneOf(SprintCategory, o.category)) fail('category', 'invalid');
  if (o.targetDate !== undefined && o.targetDate !== null && !isISODate(o.targetDate)) fail('targetDate', 'must be YYYY-MM-DD');
  if (o.progress !== undefined && (!isInteger(o.progress) || o.progress < 0 || o.progress > 100)) fail('progress', 'must be 0-100');
  return ok({
    title: o.title,
    category: (o.category ?? 'other') as string,
    targetDate: (o.targetDate ?? null) as string | null,
    progress: (o.progress ?? 0) as number,
    note: (o.note ?? null) as string | null,
  });
}

export function parseUpdateSprintGoal(input: unknown) {
  const o = obj(input);
  const out: Record<string, unknown> = {};
  if (o.title !== undefined) out.title = o.title;
  if (o.category !== undefined) { if (!isOneOf(SprintCategory, o.category)) fail('category', 'invalid'); out.category = o.category; }
  if (o.targetDate !== undefined) out.targetDate = o.targetDate;
  if (o.progress !== undefined) { if (!isInteger(o.progress) || o.progress < 0 || o.progress > 100) fail('progress', 'must be 0-100'); out.progress = o.progress; }
  if (o.status !== undefined) { if (!isOneOf(SprintStatus, o.status)) fail('status', 'invalid'); out.status = o.status; }
  if (o.note !== undefined) out.note = o.note;
  return out;
}

export function parseCreatePartnerEntry(input: unknown) {
  const o = obj(input);
  if (!isISODate(o.date)) fail('date', 'must be YYYY-MM-DD');
  if (!isOneOf(LedgerDirection, o.direction)) fail('direction', 'must be income|expense');
  if (!isNumber(o.amount) || o.amount < 0) fail('amount', 'must be non-negative number');
  if (o.currency !== undefined && !isOneOf(Currency, o.currency)) fail('currency', 'invalid');
  return ok({
    date: o.date,
    direction: o.direction,
    amount: o.amount,
    currency: (o.currency ?? 'TWD') as string,
    category: (o.category ?? 'other') as string,
    note: (o.note ?? null) as string | null,
  });
}

export function parseCreateCareMessage(input: unknown) {
  const o = obj(input);
  if (!isString(o.content) || o.content.trim().length === 0) fail('content', 'required');
  return ok({ content: o.content, category: (o.category ?? 'general') as string });
}
