import { sqliteTable, text, integer, real, index, primaryKey } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

// === Users(M1.1 多租戶) ===
export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull(),
  plan: text('plan').notNull().default('free'),
  isSystem: integer('is_system').notNull().default(0),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

// 帳戶
export const accounts = sqliteTable(
  'accounts',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    bank: text('bank'),
    currency: text('currency').notNull(),
    type: text('type').notNull(),
    balance: real('balance').notNull().default(0),
    isArchived: integer('is_archived', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => ({
    archivedIdx: index('accounts_archived_idx').on(t.isArchived),
    userIdx: index('accounts_user_idx').on(t.userId),
  }),
);

// 交易
export const transactions = sqliteTable(
  'transactions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    accountId: text('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    date: text('date').notNull(),
    amount: real('amount').notNull(),
    currency: text('currency').notNull(),
    direction: text('direction').notNull(),
    category: text('category').notNull(),
    merchant: text('merchant'),
    note: text('note'),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => ({
    accountIdx: index('tx_account_idx').on(t.accountId),
    dateIdx: index('tx_date_idx').on(t.date),
    userIdx: index('transactions_user_idx').on(t.userId),
    userDateIdx: index('transactions_user_date_idx').on(t.userId, t.date),
  }),
);

// 資產
export const assets = sqliteTable(
  'assets',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    category: text('category').notNull(),
    cost: real('cost').notNull().default(0),
    acquiredAt: text('acquired_at'),
    currentValue: real('current_value').notNull(),
    note: text('note'),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => ({
    categoryIdx: index('assets_category_idx').on(t.category),
    userIdx: index('assets_user_idx').on(t.userId),
  }),
);

// 淨值歷史
export const networthHistory = sqliteTable(
  'networth_history',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    date: text('date').notNull(),
    totalValue: real('total_value').notNull(),
    breakdownJson: text('breakdown_json').notNull(),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => ({
    userDateIdx: index('networth_history_user_date_idx').on(t.userId, t.date),
  }),
);

// === Phase 2 ===

export type OptionAction = 'buy' | 'sell';
export type OptionType = 'call' | 'put';
export type PositionStatus = 'open' | 'closed' | 'expired' | 'assigned';

export const positions = sqliteTable(
  'positions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    symbol: text('symbol').notNull(),
    strategy: text('strategy').notNull(),
    status: text('status').notNull().default('open'),
    openedAt: text('opened_at').notNull(),
    closedAt: text('closed_at'),
    netPremium: real('net_premium').notNull(),
    contracts: integer('contracts').notNull().default(1),
    underlyingPriceAtOpen: real('underlying_price_at_open'),
    note: text('note'),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => ({
    symbolIdx: index('positions_symbol_idx').on(t.symbol),
    statusIdx: index('positions_status_idx').on(t.status),
    userIdx: index('positions_user_idx').on(t.userId),
    userStatusIdx: index('positions_user_status_idx').on(t.userId, t.status),
  }),
);

export const optionLegs = sqliteTable(
  'option_legs',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    positionId: text('position_id')
      .notNull()
      .references(() => positions.id, { onDelete: 'cascade' }),
    legIndex: integer('leg_index').notNull(),
    action: text('action').notNull(),
    optionType: text('option_type').notNull(),
    strike: real('strike').notNull(),
    expiry: text('expiry').notNull(),
    premium: real('premium').notNull(),
    quantity: integer('quantity').notNull().default(1),
  },
  (t) => ({
    positionIdx: index('legs_position_idx').on(t.positionId),
    userIdx: index('option_legs_user_idx').on(t.userId),
  }),
);

export const riskSnapshots = sqliteTable(
  'risk_snapshots',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    positionId: text('position_id')
      .notNull()
      .references(() => positions.id, { onDelete: 'cascade' }),
    ts: text('ts').notNull(),
    underlyingPrice: real('underlying_price').notNull(),
    netPnl: real('net_pnl').notNull(),
    marginRequirement: real('margin_requirement').notNull().default(0),
    marginRatio: real('margin_ratio').notNull().default(0),
    dte: integer('dte').notNull(),
    breachedRules: text('breached_rules').notNull().default('[]'),
    legsJson: text('legs_json').notNull(),
  },
  (t) => ({
    positionIdx: index('snapshots_position_idx').on(t.positionId),
    tsIdx: index('snapshots_ts_idx').on(t.ts),
    userIdx: index('risk_snapshots_user_idx').on(t.userId),
  }),
);

export const riskAlerts = sqliteTable(
  'risk_alerts',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    positionId: text('position_id')
      .notNull()
      .references(() => positions.id, { onDelete: 'cascade' }),
    ts: text('ts').notNull(),
    severity: text('severity').notNull(),
    rule: text('rule').notNull(),
    message: text('message').notNull(),
    snapshotId: text('snapshot_id'),
    acknowledged: integer('acknowledged', { mode: 'boolean' })
      .notNull()
      .default(false),
  },
  (t) => ({
    positionIdx: index('alerts_position_idx').on(t.positionId),
    tsIdx: index('alerts_ts_idx').on(t.ts),
    ackIdx: index('alerts_ack_idx').on(t.acknowledged),
    userIdx: index('risk_alerts_user_idx').on(t.userId),
    userAckIdx: index('risk_alerts_user_ack_idx').on(t.userId, t.acknowledged),
  }),
);

export const quoteCache = sqliteTable('quote_cache', {
  symbol: text('symbol').primaryKey(),
  price: real('price').notNull(),
  source: text('source').notNull(),
  ts: text('ts').notNull(),
  raw: text('raw'),
});

// === Phase 3 ===

export const tags = sqliteTable(
  'tags',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    color: text('color'),
  },
  (t) => ({
    userNameIdx: index('tags_user_name_idx').on(t.userId, t.name),
    userIdx: index('tags_user_idx').on(t.userId),
  }),
);

export const journalEntries = sqliteTable(
  'journal_entries',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    date: text('date').notNull(),
    contentMd: text('content_md').notNull(),
    mood: integer('mood'),
    weather: text('weather'),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => ({
    dateIdx: index('journal_date_idx').on(t.date),
    userIdx: index('journal_entries_user_idx').on(t.userId),
    userDateIdx: index('journal_entries_user_date_idx').on(t.userId, t.date),
  }),
);

export const journalEntryTags = sqliteTable(
  'journal_entry_tags',
  {
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    entryId: text('entry_id')
      .notNull()
      .references(() => journalEntries.id, { onDelete: 'cascade' }),
    tagId: text('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (t) => ({
    pk: index('journal_tag_pk').on(t.entryId, t.tagId),
    userIdx: index('journal_entry_tags_user_idx').on(t.userId),
  }),
);

export const notes = sqliteTable(
  'notes',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    contentMd: text('content_md').notNull(),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => ({
    titleIdx: index('notes_title_idx').on(t.title),
    userIdx: index('notes_user_idx').on(t.userId),
  }),
);

export const noteTags = sqliteTable(
  'note_tags',
  {
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    noteId: text('note_id')
      .notNull()
      .references(() => notes.id, { onDelete: 'cascade' }),
    tagId: text('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (t) => ({
    pk: index('note_tag_pk').on(t.noteId, t.tagId),
    userIdx: index('note_tags_user_idx').on(t.userId),
  }),
);

export const files = sqliteTable(
  'files',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    r2Key: text('r2_key').notNull().unique(),
    filename: text('filename').notNull(),
    mime: text('mime').notNull(),
    size: integer('size').notNull(),
    linkedModule: text('linked_module'),
    linkedId: text('linked_id'),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => ({
    moduleIdx: index('files_module_idx').on(t.linkedModule, t.linkedId),
    userIdx: index('files_user_idx').on(t.userId),
  }),
);

export const fileTags = sqliteTable(
  'file_tags',
  {
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    fileId: text('file_id')
      .notNull()
      .references(() => files.id, { onDelete: 'cascade' }),
    tagId: text('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (t) => ({
    pk: index('file_tag_pk').on(t.fileId, t.tagId),
    userIdx: index('file_tags_user_idx').on(t.userId),
  }),
);

// === Phase 5 ===

export const conversations = sqliteTable(
  'conversations',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    summary: text('summary'),
    summarizedThroughId: text('summarized_through_id'),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => ({
    updatedIdx: index('conv_updated_idx').on(t.updatedAt),
    userIdx: index('conversations_user_idx').on(t.userId),
  }),
);

export const messages = sqliteTable(
  'messages',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    conversationId: text('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    role: text('role').notNull(),
    content: text('content').notNull(),
    toolCallsJson: text('tool_calls_json'),
    toolCallId: text('tool_call_id'),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => ({
    convIdx: index('msg_conv_idx').on(t.conversationId),
    userIdx: index('messages_user_idx').on(t.userId),
  }),
);

export const toolAudit = sqliteTable(
  'tool_audit',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    conversationId: text('conversation_id').notNull(),
    toolName: text('tool_name').notNull(),
    argsJson: text('args_json').notNull(),
    resultJson: text('result_json'),
    status: text('status').notNull(),
    ts: text('ts').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => ({
    tsIdx: index('audit_ts_idx').on(t.ts),
    userIdx: index('tool_audit_user_idx').on(t.userId),
  }),
);

// profile(M1.1 拆為複合 PK;FX rates 等全域值在 system_profile)
export const profile = sqliteTable(
  'profile',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    valueJson: text('value_json').notNull(),
    updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.userId, t.key] }),
    userIdx: index('profile_user_idx').on(t.userId),
  }),
);

// system_profile(FX rates 等全域 key-value)
export const systemProfile = sqliteTable('system_profile', {
  key: text('key').primaryKey(),
  valueJson: text('value_json').notNull(),
  updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

// === M3: subscriptions + usage_counters ===

export type SubscriptionStatus = 'trialing' | 'active' | 'past_due' | 'canceled' | 'incomplete';
export type SubscriptionPlan = 'free' | 'pro' | 'trader';

export const subscriptions = sqliteTable(
  'subscriptions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    stripeCustomerId: text('stripe_customer_id'),
    stripeSubscriptionId: text('stripe_subscription_id'),
    status: text('status').notNull(),
    plan: text('plan').notNull(),
    currentPeriodStart: text('current_period_start'),
    currentPeriodEnd: text('current_period_end'),
    cancelAtPeriodEnd: integer('cancel_at_period_end').notNull().default(0),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => ({
    userUniq: index('subscriptions_user_uniq').on(t.userId),
    customerIdx: index('subscriptions_stripe_customer_idx').on(t.stripeCustomerId),
  }),
);

export type UsageMetric = 'ai_call' | 'cron_run' | 'quote_api' | 'rag_query';

export const usageCounters = sqliteTable(
  'usage_counters',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    metric: text('metric').notNull(),
    period: text('period').notNull(), // YYYY-MM
    value: integer('value').notNull().default(0),
    updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => ({
    userMetricPeriodUniq: index('usage_counters_user_metric_period_uniq').on(
      t.userId,
      t.metric,
      t.period,
    ),
    periodIdx: index('usage_counters_period_idx').on(t.period),
  }),
);

// === Phase 4 ===

export const charts = sqliteTable(
  'charts',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    type: text('type').notNull(),
    name: text('name').notNull(),
    birthDatetime: text('birth_datetime').notNull(),
    timezone: text('timezone').notNull().default('Asia/Taipei'),
    location: text('location'),
    latitude: real('latitude'),
    longitude: real('longitude'),
    gender: text('gender').notNull().default('male'),
    chartDataJson: text('chart_data_json').notNull(),
    note: text('note'),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => ({
    typeIdx: index('charts_type_idx').on(t.type),
    userIdx: index('charts_user_idx').on(t.userId),
    userTypeIdx: index('charts_user_type_idx').on(t.userId, t.type),
  }),
);

export const readings = sqliteTable(
  'readings',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    chartId: text('chart_id')
      .notNull()
      .references(() => charts.id, { onDelete: 'cascade' }),
    scope: text('scope').notNull(),
    period: text('period'),
    title: text('title').notNull(),
    interpretationMd: text('interpretation_md').notNull(),
    modelUsed: text('model_used'),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => ({
    chartIdx: index('readings_chart_idx').on(t.chartId),
    scopeIdx: index('readings_scope_idx').on(t.scope),
    userIdx: index('readings_user_idx').on(t.userId),
  }),
);

// === M5: B2B API keys + usage counters ===
// 注意:刻意不 FK 到 users 表(B2B 客戶與 SaaS 個人用戶完全分離)
export type B2BKeyStatus = 'active' | 'disabled' | 'revoked';
export type B2BScope = 'evaluate-position' | 'quote' | 'iv-black-scholes';

export const b2bApiKeys = sqliteTable(
  'b2b_api_keys',
  {
    id: text('id').primaryKey(),
    customerId: text('customer_id').notNull(),
    name: text('name').notNull(),
    keyPrefix: text('key_prefix').notNull(),
    keyHash: text('key_hash').notNull().unique(),
    scopesJson: text('scopes_json').notNull().default('[]'),
    rateLimitPerMin: integer('rate_limit_per_min').notNull().default(600),
    monthlyQuota: integer('monthly_quota').notNull().default(50000),
    status: text('status').notNull().default('active'),
    lastUsedAt: text('last_used_at'),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
    expiresAt: text('expires_at'),
    metadataJson: text('metadata_json').notNull().default('{}'),
  },
  (t) => ({
    customerIdx: index('b2b_api_keys_customer_idx').on(t.customerId),
    statusIdx: index('b2b_api_keys_status_idx').on(t.status),
  }),
);

export const b2bUsageCounters = sqliteTable(
  'b2b_usage_counters',
  {
    id: text('id').primaryKey(),
    keyId: text('key_id')
      .notNull()
      .references(() => b2bApiKeys.id, { onDelete: 'cascade' }),
    metric: text('metric').notNull(),
    period: text('period').notNull(), // YYYY-MM
    value: integer('value').notNull().default(0),
    updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => ({
    uniq: index('b2b_usage_counters_key_metric_period_uniq').on(t.keyId, t.metric, t.period),
  }),
);

// === 0010 戰情指揮中心(Command Center)===

export const milestones = sqliteTable(
  'milestones',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    date: text('date').notNull(),
    category: text('category').notNull().default('other'),
    icon: text('icon'),
    pinned: integer('pinned', { mode: 'boolean' }).notNull().default(false),
    note: text('note'),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => ({
    userIdx: index('milestones_user_idx').on(t.userId),
    userDateIdx: index('milestones_user_date_idx').on(t.userId, t.date),
  }),
);

export const tasks = sqliteTable(
  'tasks',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    date: text('date').notNull(),
    done: integer('done', { mode: 'boolean' }).notNull().default(false),
    priority: integer('priority').notNull().default(0),
    note: text('note'),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => ({
    userDateIdx: index('tasks_user_date_idx').on(t.userId, t.date),
  }),
);

export const dailyLogs = sqliteTable(
  'daily_logs',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    date: text('date').notNull(),
    waterMl: integer('water_ml').notNull().default(0),
    workoutDone: integer('workout_done', { mode: 'boolean' }).notNull().default(false),
    workoutPart: text('workout_part'),
    weightKg: real('weight_kg'),
    bodyFatPct: real('body_fat_pct'),
    energy: integer('energy'),
    mood: integer('mood'),
    supplementsJson: text('supplements_json').notNull().default('[]'),
    note: text('note'),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => ({
    userDateUniq: index('daily_logs_user_date_uniq').on(t.userId, t.date),
  }),
);

export const streaks = sqliteTable(
  'streaks',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    key: text('key').notNull(),
    label: text('label').notNull(),
    startDate: text('start_date').notNull(),
    bestDays: integer('best_days').notNull().default(0),
    lastResetDate: text('last_reset_date'),
    note: text('note'),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => ({
    userIdx: index('streaks_user_idx').on(t.userId),
  }),
);

export const reminders = sqliteTable(
  'reminders',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    type: text('type').notNull().default('other'),
    cadence: text('cadence').notNull().default('once'),
    dueDate: text('due_date'),
    targetPerson: text('target_person').notNull().default('self'),
    lastDoneDate: text('last_done_date'),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    note: text('note'),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => ({
    userActiveIdx: index('reminders_user_active_idx').on(t.userId, t.active),
  }),
);

export const fixedExpenses = sqliteTable(
  'fixed_expenses',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    amount: real('amount').notNull(),
    currency: text('currency').notNull().default('TWD'),
    cadence: text('cadence').notNull().default('monthly'),
    category: text('category').notNull().default('other'),
    dueDay: integer('due_day'),
    nextDueDate: text('next_due_date'),
    targetPerson: text('target_person').notNull().default('self'),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    note: text('note'),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => ({
    userActiveIdx: index('fixed_expenses_user_active_idx').on(t.userId, t.active),
  }),
);

export const insurancePolicies = sqliteTable(
  'insurance_policies',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    company: text('company').notNull(),
    policyName: text('policy_name').notNull(),
    annualPremium: real('annual_premium').notNull(),
    nextDueDate: text('next_due_date'),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    note: text('note'),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => ({
    userIdx: index('insurance_policies_user_idx').on(t.userId),
  }),
);

export const holdings = sqliteTable(
  'holdings',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    market: text('market').notNull(),
    symbol: text('symbol').notNull(),
    name: text('name').notNull(),
    assetClass: text('asset_class').notNull(),
    quantity: real('quantity').notNull().default(0),
    costBasis: real('cost_basis').notNull().default(0),
    costBasisCcy: text('cost_basis_ccy').notNull().default('TWD'),
    currentPrice: real('current_price'),
    marketValue: real('market_value').notNull().default(0),
    marketValueCcy: text('market_value_ccy').notNull().default('TWD'),
    pnl: real('pnl').notNull().default(0),
    pnlPct: real('pnl_pct'),
    account: text('account'),
    note: text('note'),
    asOfDate: text('as_of_date'),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => ({
    userIdx: index('holdings_user_idx').on(t.userId),
    marketIdx: index('holdings_market_idx').on(t.market),
    symbolIdx: index('holdings_symbol_idx').on(t.symbol),
  }),
);

export const decisions = sqliteTable(
  'decisions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    date: text('date').notNull(),
    rationalMd: text('rational_md').notNull().default(''),
    mysticalMd: text('mystical_md').notNull().default(''),
    choice: text('choice').notNull().default(''),
    expectedOutcome: text('expected_outcome').notNull().default(''),
    status: text('status').notNull().default('pending'),
    actualOutcome: text('actual_outcome'),
    accuracyScore: integer('accuracy_score'),
    aiReviewMd: text('ai_review_md'),
    reviewedAt: text('reviewed_at'),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => ({
    userDateIdx: index('decisions_user_date_idx').on(t.userId, t.date),
  }),
);

export const sprintGoals = sqliteTable(
  'sprint_goals',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    category: text('category').notNull().default('other'),
    targetDate: text('target_date'),
    progress: integer('progress').notNull().default(0),
    status: text('status').notNull().default('active'),
    note: text('note'),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => ({
    userIdx: index('sprint_goals_user_idx').on(t.userId),
  }),
);

export const partnerLedger = sqliteTable(
  'partner_ledger',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    date: text('date').notNull(),
    direction: text('direction').notNull(),
    amount: real('amount').notNull(),
    currency: text('currency').notNull().default('TWD'),
    category: text('category').notNull().default('other'),
    note: text('note'),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => ({
    userDateIdx: index('partner_ledger_user_date_idx').on(t.userId, t.date),
  }),
);

export const careMessages = sqliteTable(
  'care_messages',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    content: text('content').notNull(),
    category: text('category').notNull().default('general'),
    usedCount: integer('used_count').notNull().default(0),
    lastUsedAt: text('last_used_at'),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => ({
    userIdx: index('care_messages_user_idx').on(t.userId),
  }),
);
