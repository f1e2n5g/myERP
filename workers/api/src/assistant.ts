// Phase 5: AI 助理 (M1.3 多租戶)
// 支援 Claude API（優先）或任何 OpenAI-compat API（備選：MiniMax / DeepSeek 等）
// 所有函式收 userId;executeTool 強制注入 userId 到下游 query

import { getDb, schema, assertUserId, type D1Database } from '@erp/db';
import { eq, desc, and } from 'drizzle-orm';
import { computeNetWorth } from '@erp/core';
import type { Env } from './types.js';
import type { Account, Asset, Message, ToolDefinition, Transaction } from '@erp/types';
import * as repo from './repo.js';
import * as positions from './positions.js';
import * as journal from './journal.js';

const SYSTEM_PROMPT = `你是「個人 ERP」的 AI 助理，單人使用。
職責：
- 查詢並彙整財務、資產、交易、投資部位、風控、日記、筆記資料
- 用繁體中文自然語言回答
- 只透過工具讀取或寫入資料，不編造數字
- 你現在可以執行寫入操作（記帳、新增日記、新增帳戶等）
- 涉及金錢的操作（記帳、新增帳戶/資產/部位）系統會自動觸發二次確認，使用者會看到確認框
- 新增日記和筆記可直接執行，不需確認
- 不支援刪除操作（安全考量）
- 記帳前請先用 list_accounts 確認帳戶 ID
- 投資部位僅做記錄，不會真的下單
- 回答簡潔，用具體數字與日期`;

// === 滾動摘要設定（避免長對話撐爆 token） ===
const SUMMARY_TRIGGER_MSG_COUNT = 20;
const KEEP_RECENT_MSGS = 10;
const MAX_SUMMARY_TOKENS = 500;

// 內部 tool call 格式（和 OpenAI/Claude wire format 分開）
interface InternalToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

// HistoryMsg 是從 DB 讀出的簡化版，不帶完整 Message 型別
interface HistoryMsg {
  id: string;
  role: string;
  content: string;
  toolCalls: InternalToolCall[] | null;
  toolCallId: string | null;
}

// === 工具定義 ===

export const READ_ONLY_TOOLS: ToolDefinition[] = [
  {
    name: 'get_net_worth',
    description: '取得目前總淨值（含帳戶與資產，以 TWD 計算）',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'list_accounts',
    description: '列出所有銀行帳戶',
    parameters: {
      type: 'object',
      properties: {
        includeArchived: { type: 'boolean', description: '是否含已封存帳戶' },
      },
    },
  },
  {
    name: 'list_transactions',
    description: '列出最近的交易記錄',
    parameters: {
      type: 'object',
      properties: {
        accountId: { type: 'string', description: '帳戶 ID（選填）' },
        limit: { type: 'number', description: '筆數上限，預設 20' },
      },
    },
  },
  {
    name: 'list_positions',
    description: '列出投資/期權部位',
    parameters: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['open', 'closed', 'expired', 'assigned'] },
      },
    },
  },
  {
    name: 'list_risk_alerts',
    description: '列出風控告警',
    parameters: {
      type: 'object',
      properties: {
        acknowledged: { type: 'boolean' },
        limit: { type: 'number' },
      },
    },
  },
  {
    name: 'search_journal',
    description: '搜尋日記（關鍵字）',
    parameters: {
      type: 'object',
      properties: { q: { type: 'string', description: '搜尋關鍵字' } },
      required: ['q'],
    },
  },
  {
    name: 'search_notes',
    description: '搜尋筆記（標題或內容）',
    parameters: {
      type: 'object',
      properties: { q: { type: 'string', description: '搜尋關鍵字' } },
      required: ['q'],
    },
  },
  {
    name: 'list_charts',
    description: '列出已建立的命盤（八字/紫微/占星）',
    parameters: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['bazi', 'ziwei', 'astrology'] },
      },
    },
  },
  {
    name: 'get_chart',
    description: '取特定命盤完整資料（含計算後的柱位/宮位/星曜）',
    parameters: {
      type: 'object',
      properties: { chartId: { type: 'string', description: '命盤 ID' } },
      required: ['chartId'],
    },
  },
  {
    name: 'compute_chart_preview',
    description: '試算命盤（不存 DB），回傳計算後的命盤資料',
    parameters: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['bazi', 'ziwei', 'astrology'] },
        name: { type: 'string' },
        birthDatetime: { type: 'string', description: 'ISO 8601' },
        gender: { type: 'string', enum: ['male', 'female'] },
        latitude: { type: 'number' },
        longitude: { type: 'number' },
      },
      required: ['type', 'name', 'birthDatetime', 'gender'],
    },
  },
  {
    name: 'list_readings',
    description: '列出某命盤的解讀（natal / 流年 / 流月 / 流日 / 問事）',
    parameters: {
      type: 'object',
      properties: {
        chartId: { type: 'string' },
        scope: { type: 'string', enum: ['natal', 'decade', 'yearly', 'monthly', 'daily', 'question'] },
        limit: { type: 'number' },
      },
      required: ['chartId'],
    },
  },
];

export const WRITE_TOOLS: ToolDefinition[] = [
  {
    name: 'add_transaction',
    description: '新增一筆交易記錄（記帳）。會自動更新帳戶餘額。需要二次確認。',
    parameters: {
      type: 'object',
      properties: {
        accountId: { type: 'string', description: '帳戶 ID（先用 list_accounts 查）' },
        date: { type: 'string', description: '日期 YYYY-MM-DD' },
        amount: { type: 'number', description: '金額（正數）' },
        currency: { type: 'string', enum: ['TWD', 'USD', 'JPY', 'EUR', 'HKD', 'GBP'] },
        direction: { type: 'string', enum: ['income', 'expense', 'transfer'] },
        category: {
          type: 'string',
          enum: ['salary', 'food', 'transport', 'housing', 'utilities', 'entertainment', 'health', 'shopping', 'transfer', 'investment', 'tax', 'other'],
        },
        merchant: { type: 'string', description: '商家名稱（選填）' },
        note: { type: 'string', description: '備註（選填）' },
      },
      required: ['accountId', 'date', 'amount', 'currency', 'direction', 'category'],
    },
  },
  {
    name: 'add_journal_entry',
    description: '新增一篇日記',
    parameters: {
      type: 'object',
      properties: {
        date: { type: 'string', description: '日期 YYYY-MM-DD' },
        contentMd: { type: 'string', description: '日記內容（Markdown）' },
        mood: { type: 'number', description: '心情 1-5（選填）' },
        tags: { type: 'array', items: { type: 'string' }, description: '標籤（選填）' },
      },
      required: ['date', 'contentMd'],
    },
  },
  {
    name: 'add_note',
    description: '新增一則筆記',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: '標題' },
        contentMd: { type: 'string', description: '內容（Markdown）' },
        tags: { type: 'array', items: { type: 'string' }, description: '標籤（選填）' },
      },
      required: ['title', 'contentMd'],
    },
  },
  {
    name: 'create_account',
    description: '新增一個銀行/金融帳戶。需要二次確認。',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: '帳戶名稱' },
        bank: { type: 'string', description: '銀行名稱（選填）' },
        currency: { type: 'string', enum: ['TWD', 'USD', 'JPY', 'EUR', 'HKD', 'GBP'] },
        type: { type: 'string', enum: ['checking', 'savings', 'credit', 'cash', 'investment'] },
        balance: { type: 'number', description: '初始餘額' },
      },
      required: ['name', 'currency', 'type', 'balance'],
    },
  },
  {
    name: 'create_asset',
    description: '新增一項資產（不動產、車輛、貴重物品等）。需要二次確認。',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: '資產名稱' },
        category: { type: 'string', enum: ['real_estate', 'vehicle', 'valuable', 'account', 'investment', 'other'] },
        cost: { type: 'number', description: '取得成本' },
        currentValue: { type: 'number', description: '目前估值' },
        acquiredAt: { type: 'string', description: '取得日期 YYYY-MM-DD（選填）' },
        note: { type: 'string', description: '備註（選填）' },
      },
      required: ['name', 'category', 'cost', 'currentValue'],
    },
  },
  {
    name: 'create_position',
    description: '新增一個投資/期權部位記錄（僅記錄，不會真的下單）。需要二次確認。',
    parameters: {
      type: 'object',
      properties: {
        symbol: { type: 'string', description: '標的代碼' },
        strategy: {
          type: 'string',
          enum: ['long_call', 'long_put', 'short_call', 'short_put', 'vertical_spread', 'iron_condor', 'straddle', 'strangle', 'butterfly', 'custom'],
        },
        contracts: { type: 'number', description: '合約數' },
        netPremium: { type: 'number', description: '淨權利金（正=收到, 負=付出）' },
        underlyingPriceAtOpen: { type: 'number', description: '建倉時標的價格（選填）' },
        note: { type: 'string', description: '備註（選填）' },
        legs: {
          type: 'array',
          description: '期權腿',
          items: {
            type: 'object',
            properties: {
              action: { type: 'string', enum: ['buy', 'sell'] },
              optionType: { type: 'string', enum: ['call', 'put'] },
              strike: { type: 'number' },
              expiry: { type: 'string', description: 'YYYY-MM-DD' },
              premium: { type: 'number' },
              quantity: { type: 'number' },
            },
            required: ['action', 'optionType', 'strike', 'expiry', 'premium', 'quantity'],
          },
        },
      },
      required: ['symbol', 'strategy', 'contracts', 'netPremium'],
    },
  },
  {
    name: 'update_asset_value',
    description: '更新某項資產的目前估值。需要二次確認。',
    parameters: {
      type: 'object',
      properties: {
        assetId: { type: 'string', description: '資產 ID' },
        currentValue: { type: 'number', description: '新的估值' },
      },
      required: ['assetId', 'currentValue'],
    },
  },
];

// 合併所有工具
export const ALL_TOOLS: ToolDefinition[] = [...READ_ONLY_TOOLS, ...WRITE_TOOLS];

// 工具安全等級
type ToolSafety = 'auto' | 'confirm';

const TOOL_SAFETY: Record<string, ToolSafety> = {
  // 讀取類 - auto
  get_net_worth: 'auto',
  list_accounts: 'auto',
  list_transactions: 'auto',
  list_positions: 'auto',
  list_risk_alerts: 'auto',
  search_journal: 'auto',
  search_notes: 'auto',
  list_charts: 'auto',
  get_chart: 'auto',
  compute_chart_preview: 'auto',
  list_readings: 'auto',
  // 寫入類 - 低風險, auto
  add_journal_entry: 'auto',
  add_note: 'auto',
  // 寫入類 - 需確認
  add_transaction: 'confirm',
  create_account: 'confirm',
  create_asset: 'confirm',
  create_position: 'confirm',
  update_asset_value: 'confirm',
};

function getToolSafety(name: string): ToolSafety {
  return TOOL_SAFETY[name] ?? 'confirm'; // 未知工具預設需確認
}

// === 工具執行 (M1.3:收 userId,強制注入) ===

export async function executeTool(
  d1: D1Database,
  userId: string,
  name: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const uid = assertUserId(userId);
  switch (name) {
    case 'get_net_worth': {
      const [accs, assets] = await Promise.all([
        repo.listAccounts(d1, uid),
        repo.listAssets(d1, uid),
      ]);
      return computeNetWorth(accs, assets);
    }
    case 'list_accounts': {
      const all = await repo.listAccounts(d1, uid);
      return args.includeArchived === true ? all : all.filter((a) => !a.isArchived);
    }
    case 'list_transactions':
      return repo.listTransactions(d1, uid, {
        accountId: args.accountId as string | undefined,
        limit: (args.limit as number | undefined) ?? 20,
      });
    case 'list_positions':
      return positions.listPositions(d1, uid, {
        status: args.status as 'open' | 'closed' | 'expired' | 'assigned' | undefined,
      });
    case 'list_risk_alerts': {
      const { listAlerts } = await import('./risk.js');
      return listAlerts(d1, uid, {
        acknowledged: args.acknowledged as boolean | undefined,
        limit: (args.limit as number | undefined) ?? 10,
      });
    }
    case 'search_journal':
      return journal.listJournal(d1, uid, { q: args.q as string, limit: 10 });
    case 'search_notes':
      return journal.listNotes(d1, uid, { q: args.q as string, limit: 10 });
    case 'list_charts': {
      const { listCharts } = await import('./charts.js');
      return listCharts(d1, uid, {
        type: args.type as 'bazi' | 'ziwei' | 'astrology' | undefined,
      });
    }
    case 'get_chart': {
      const { getChart } = await import('./charts.js');
      const r = await getChart(d1, uid, args.chartId as string);
      if (!r) throw new Error(`chart not found: ${args.chartId}`);
      return r;
    }
    case 'compute_chart_preview': {
      const { computeChartPreview } = await import('./charts.js');
      return computeChartPreview({
        type: args.type as 'bazi' | 'ziwei' | 'astrology',
        name: args.name as string,
        birthDatetime: args.birthDatetime as string,
        gender: args.gender as 'male' | 'female',
        latitude: args.latitude as number | undefined,
        longitude: args.longitude as number | undefined,
      });
    }
    case 'list_readings': {
      const { listReadings } = await import('./charts.js');
      return listReadings(d1, uid, {
        chartId: args.chartId as string,
        scope: args.scope as 'natal' | 'decade' | 'yearly' | 'monthly' | 'daily' | 'question' | undefined,
        limit: (args.limit as number | undefined) ?? 20,
      });
    }
    case 'add_transaction':
      return repo.createTransaction(d1, uid, {
        accountId: args.accountId as string,
        date: args.date as string,
        amount: args.amount as number,
        currency: (args.currency as string ?? 'TWD') as Transaction['currency'],
        direction: args.direction as 'income' | 'expense' | 'transfer',
        category: args.category as Transaction['category'],
        merchant: (args.merchant as string) ?? null,
        note: (args.note as string) ?? null,
      });
    case 'add_journal_entry':
      return journal.createJournal(d1, uid, {
        date: args.date as string,
        contentMd: args.contentMd as string,
        mood: (args.mood as number) ?? null,
        weather: null,
        tags: (args.tags as string[]) ?? [],
      });
    case 'add_note':
      return journal.createNote(d1, uid, {
        title: args.title as string,
        contentMd: args.contentMd as string,
        tags: (args.tags as string[]) ?? [],
      });
    case 'create_account':
      return repo.createAccount(d1, uid, {
        name: args.name as string,
        bank: (args.bank as string) ?? null,
        currency: args.currency as Account['currency'],
        type: args.type as Account['type'],
        balance: args.balance as number,
      });
    case 'create_asset':
      return repo.createAsset(d1, uid, {
        name: args.name as string,
        category: args.category as Asset['category'],
        cost: args.cost as number,
        currentValue: args.currentValue as number,
        acquiredAt: (args.acquiredAt as string) ?? '',
        note: (args.note as string) ?? null,
      });
    case 'create_position': {
      const rawLegs = (args.legs as Array<{
        action: string; optionType: string; strike: number;
        expiry: string; premium: number; quantity: number;
      }>) ?? [];
      return positions.createPosition(d1, uid, {
        symbol: args.symbol as string,
        strategy: args.strategy as string as import('@erp/types').OptionStrategy,
        openedAt: new Date().toISOString().slice(0, 10),
        contracts: args.contracts as number,
        netPremium: args.netPremium as number,
        underlyingPriceAtOpen: (args.underlyingPriceAtOpen as number) ?? null,
        note: (args.note as string) ?? null,
        legs: rawLegs.map((leg, i) => ({
          legIndex: i,
          action: leg.action as 'buy' | 'sell',
          optionType: leg.optionType as 'call' | 'put',
          strike: leg.strike,
          expiry: leg.expiry,
          premium: leg.premium,
          quantity: leg.quantity,
          id: '',
          positionId: '',
        })),
      });
    }
    case 'update_asset_value': {
      const updated = await repo.updateAsset(d1, uid, args.assetId as string, {
        currentValue: args.currentValue as number,
      });
      if (!updated) throw new Error(`asset not found: ${args.assetId}`);
      return updated;
    }
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

// === DB 操作 (M1.3:全部收 userId) ===

export async function createConversation(d1: D1Database, userId: string, title: string) {
  const uid = assertUserId(userId);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const db = getDb(d1);
  await db.insert(schema.conversations).values({
    id,
    userId: uid,
    title,
    createdAt: now,
    updatedAt: now,
  });
  return { id, title, createdAt: now, updatedAt: now };
}

export async function listConversations(d1: D1Database, userId: string, limit = 50) {
  const uid = assertUserId(userId);
  const db = getDb(d1);
  return db
    .select()
    .from(schema.conversations)
    .where(eq(schema.conversations.userId, uid))
    .orderBy(desc(schema.conversations.updatedAt))
    .limit(limit)
    .all();
}

export async function getMessages(
  d1: D1Database,
  userId: string,
  conversationId: string,
): Promise<Message[]> {
  const uid = assertUserId(userId);
  const db = getDb(d1);
  const rows = await db
    .select()
    .from(schema.messages)
    .where(and(eq(schema.messages.userId, uid), eq(schema.messages.conversationId, conversationId)))
    .all();
  return rows
    .map((r) => ({
      id: r.id,
      conversationId: r.conversationId,
      role: r.role as Message['role'],
      content: r.content,
      toolCalls: r.toolCallsJson
        ? (JSON.parse(r.toolCallsJson) as InternalToolCall[])
        : null,
      toolCallId: r.toolCallId,
      createdAt: r.createdAt,
    }))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

async function appendMsg(
  d1: D1Database,
  userId: string,
  conversationId: string,
  role: string,
  content: string,
  toolCalls: InternalToolCall[] | null,
  toolCallId: string | null,
): Promise<void> {
  const uid = assertUserId(userId);
  const now = new Date().toISOString();
  const db = getDb(d1);
  await db.insert(schema.messages).values({
    id: crypto.randomUUID(),
    userId: uid,
    conversationId,
    role,
    content,
    toolCallsJson: toolCalls ? JSON.stringify(toolCalls) : null,
    toolCallId,
  });
  await db
    .update(schema.conversations)
    .set({ updatedAt: now })
    .where(eq(schema.conversations.id, conversationId));
}

async function writeAudit(
  d1: D1Database,
  userId: string,
  conversationId: string,
  toolName: string,
  args: Record<string, unknown>,
  result: unknown,
  status: 'ok' | 'error',
): Promise<void> {
  const uid = assertUserId(userId);
  const db = getDb(d1);
  await db.insert(schema.toolAudit).values({
    id: crypto.randomUUID(),
    userId: uid,
    conversationId,
    toolName,
    argsJson: JSON.stringify(args),
    resultJson: JSON.stringify(result),
    status,
  });
}

// === 滾動摘要：當歷史過長時，把較舊的訊息壓成一段摘要 ===

export async function getConversationSummary(
  d1: D1Database,
  userId: string,
  conversationId: string,
): Promise<{ summary: string | null; summarizedThroughId: string | null }> {
  const uid = assertUserId(userId);
  const db = getDb(d1);
  const row = await db
    .select({
      summary: schema.conversations.summary,
      summarizedThroughId: schema.conversations.summarizedThroughId,
    })
    .from(schema.conversations)
    .where(and(eq(schema.conversations.userId, uid), eq(schema.conversations.id, conversationId)))
    .get();
  if (!row) return { summary: null, summarizedThroughId: null };
  return {
    summary: row.summary ?? null,
    summarizedThroughId: row.summarizedThroughId ?? null,
  };
}

function buildTranscript(msgs: HistoryMsg[]): string {
  return msgs
    .map((m) => {
      if (m.role === 'user') {
        return `[user] ${m.content}`;
      }
      if (m.role === 'assistant') {
        const text = m.content || '';
        const tc = (m.toolCalls ?? [])
          .map((c) => `  -> tool_call ${c.name}(${JSON.stringify(c.args).slice(0, 200)})`)
          .join('\n');
        return `[assistant] ${text}${tc ? '\n' + tc : ''}`;
      }
      if (m.role === 'tool') {
        const name = m.toolCalls?.[0]?.name ?? 'tool';
        const truncated = m.content.length > 400 ? m.content.slice(0, 400) + '…' : m.content;
        return `[tool ${name}] ${truncated}`;
      }
      return `[${m.role}] ${m.content}`;
    })
    .join('\n');
}

type ProviderCall = (systemPrompt: string, userMessage: string) => Promise<string>;

export async function summarizeHistoryIfNeeded(
  env: Env,
  userId: string,
  conversationId: string,
  history: HistoryMsg[],
  providerCall: ProviderCall,
): Promise<{ headSummary: string | null; recentHistory: HistoryMsg[] }> {
  const uid = assertUserId(userId);
  const existing = await getConversationSummary(env.DB, uid, conversationId);
  try {
    if (history.length < SUMMARY_TRIGGER_MSG_COUNT) {
      return { headSummary: existing.summary, recentHistory: history };
    }

    const older = history.slice(0, history.length - KEEP_RECENT_MSGS);
    const recentHistory = history.slice(-KEEP_RECENT_MSGS);

    const transcript = buildTranscript(older);
    const prior = existing.summary ? `以下是先前已存在的對話摘要：\n${existing.summary}\n\n` : '';
    const userPrompt = `${prior}請把以下對話紀錄濃縮成一段不超過 ${MAX_SUMMARY_TOKENS} tokens 的繁體中文摘要，保留關鍵數字、決定、待辦、與未解的問題。對話紀錄：\n\n${transcript}`;

    const systemPrompt =
      '你是個人 ERP 助理的對話摘要器。輸出純文字摘要，不要 JSON、不要 markdown 標題。';
    const newSummary = await providerCall(systemPrompt, userPrompt);
    const trimmed = (newSummary || '').trim();

    const olderLast = older[older.length - 1];
    const summarizedThroughId = olderLast?.id ?? null;

    if (trimmed && summarizedThroughId) {
      const db = getDb(env.DB);
      await db
        .update(schema.conversations)
        .set({ summary: trimmed, summarizedThroughId })
        .where(eq(schema.conversations.id, conversationId));
    }

    return { headSummary: trimmed || existing.summary, recentHistory };
  } catch (e) {
    console.warn('[assistant] summarizeHistoryIfNeeded failed, falling back to raw history:', e);
    return { headSummary: existing.summary, recentHistory: history };
  }
}

// === Provider A: Claude (Anthropic) ===

type ClaudeBlock =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> };

type ClaudeMsg =
  | { role: 'user'; content: string | Array<{ type: 'tool_result'; tool_use_id: string; content: string }> }
  | { role: 'assistant'; content: ClaudeBlock[] };

function buildClaudeHistory(history: HistoryMsg[]): ClaudeMsg[] {
  const out: ClaudeMsg[] = [];
  let i = 0;
  while (i < history.length) {
    const m = history[i];
    if (!m) { i++; continue; }

    if (m.role === 'user') {
      out.push({ role: 'user', content: m.content });
      i++;
    } else if (m.role === 'assistant') {
      const blocks: ClaudeBlock[] = [];
      if (m.content) blocks.push({ type: 'text', text: m.content });
      for (const tc of m.toolCalls ?? []) {
        blocks.push({ type: 'tool_use', id: tc.id, name: tc.name, input: tc.args });
      }
      out.push({ role: 'assistant', content: blocks });
      i++;
    } else if (m.role === 'tool') {
      const results: Array<{ type: 'tool_result'; tool_use_id: string; content: string }> = [];
      while (i < history.length) {
        const curr = history[i];
        if (!curr || curr.role !== 'tool') break;
        results.push({
          type: 'tool_result',
          tool_use_id: curr.toolCallId ?? '',
          content: curr.content,
        });
        i++;
      }
      out.push({ role: 'user', content: results });
    } else {
      i++;
    }
  }
  return out;
}

type ToolLog = Array<{ name: string; args: Record<string, unknown>; result: unknown }>;

// === 確認預覽：生成人類可讀的工具呼叫摘要 ===

function generatePreview(toolName: string, args: Record<string, unknown>): string {
  switch (toolName) {
    case 'add_transaction': {
      const dir = args.direction === 'income' ? '收入' : args.direction === 'expense' ? '支出' : '轉帳';
      return `記帳：${dir} ${args.currency} ${args.amount}\n類別：${args.category}${args.merchant ? `\n商家：${args.merchant}` : ''}${args.note ? `\n備註：${args.note}` : ''}\n日期：${args.date}\n帳戶 ID：${args.accountId}`;
    }
    case 'create_account':
      return `新增帳戶：${args.name}\n銀行：${args.bank ?? '(無)'}\n幣別：${args.currency}\n類型：${args.type}\n初始餘額：${args.balance}`;
    case 'create_asset':
      return `新增資產：${args.name}\n類別：${args.category}\n成本：${args.cost}\n估值：${args.currentValue}${args.acquiredAt ? `\n取得日期：${args.acquiredAt}` : ''}`;
    case 'create_position': {
      const legs = (args.legs as unknown[]) ?? [];
      return `新增部位：${args.symbol} (${args.strategy})\n合約數：${args.contracts}\n淨權利金：${args.netPremium}${legs.length ? `\n腿數：${legs.length}` : ''}`;
    }
    case 'update_asset_value':
      return `更新資產估值\n資產 ID：${args.assetId}\n新估值：${args.currentValue}`;
    default:
      return `工具：${toolName}\n參數：${JSON.stringify(args, null, 2).slice(0, 300)}`;
  }
}

function getToolSeverity(toolName: string): 'normal' | 'high' {
  if (toolName === 'create_position') return 'high';
  return 'normal';
}

async function runClaudeLoop(
  d1: D1Database,
  userId: string,
  conversationId: string,
  history: HistoryMsg[],
  userMessage: string,
  apiKey: string,
  model: string,
  headSummary: string | null = null,
  ragContext: string | null = null,
  kv: KVNamespace,
): Promise<{ reply: string; toolCalls: ToolLog; pendingConfirmation?: ChatResponse['pendingConfirmation'] }> {
  const uid = assertUserId(userId);
  const msgs = buildClaudeHistory(history);
  msgs.push({ role: 'user', content: userMessage });

  let systemPrompt = SYSTEM_PROMPT;
  if (ragContext) {
    systemPrompt += `\n\n<personal_context>\n${ragContext}\n</personal_context>`;
  }
  if (headSummary) {
    systemPrompt += `\n\n<conversation_summary>\n${headSummary}\n</conversation_summary>`;
  }

  const toolLog: ToolLog = [];
  let finalReply = '';

  for (let round = 0; round < 5; round++) {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model,
        system: systemPrompt,
        messages: msgs,
        tools: ALL_TOOLS.map((t) => ({
          name: t.name,
          description: t.description,
          input_schema: t.parameters,
        })),
        max_tokens: 4096,
      }),
    });

    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`Claude API ${res.status}: ${txt.slice(0, 300)}`);
    }

    const data = (await res.json()) as {
      content: ClaudeBlock[];
      stop_reason: 'end_turn' | 'tool_use' | string;
    };

    const textContent = data.content
      .filter((b): b is { type: 'text'; text: string } => b.type === 'text')
      .map((b) => b.text)
      .join('');
    const toolUses = data.content.filter(
      (b): b is { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> } =>
        b.type === 'tool_use',
    );
    const internalCalls: InternalToolCall[] = toolUses.map((tu) => ({
      id: tu.id,
      name: tu.name,
      args: tu.input,
    }));

    await appendMsg(d1, uid, conversationId, 'assistant', textContent, internalCalls.length ? internalCalls : null, null);

    if (data.stop_reason === 'end_turn' || toolUses.length === 0) {
      finalReply = textContent;
      break;
    }

    const toolResults: Array<{ type: 'tool_result'; tool_use_id: string; content: string }> = [];
    for (const tu of toolUses) {
      // 檢查是否需要確認
      if (getToolSafety(tu.name) === 'confirm') {
        const token = crypto.randomUUID();
        const pending = {
          userId: uid,
          conversationId,
          toolCallId: tu.id,
          toolName: tu.name,
          args: tu.input,
        };
        await kv.put(`pending:${token}`, JSON.stringify(pending), { expirationTtl: 300 });

        // 記錄 audit (pending 狀態)
        await writeAudit(d1, uid, conversationId, tu.name, tu.input, { status: 'pending_confirmation' }, 'ok');

        return {
          reply: '',
          toolCalls: toolLog,
          pendingConfirmation: {
            token,
            toolName: tu.name,
            args: tu.input,
            preview: generatePreview(tu.name, tu.input),
            severity: getToolSeverity(tu.name),
          },
        };
      }

      let result: unknown;
      let status: 'ok' | 'error' = 'ok';
      try {
        result = await executeTool(d1, uid, tu.name, tu.input);
      } catch (e) {
        result = { error: String(e) };
        status = 'error';
      }
      toolLog.push({ name: tu.name, args: tu.input, result });
      await writeAudit(d1, uid, conversationId, tu.name, tu.input, result, status);
      const content = JSON.stringify(result);
      await appendMsg(d1, uid, conversationId, 'tool', content, null, tu.id);
      toolResults.push({ type: 'tool_result', tool_use_id: tu.id, content });
    }

    msgs.push({ role: 'assistant', content: data.content });
    msgs.push({ role: 'user', content: toolResults });
  }

  return { reply: finalReply, toolCalls: toolLog };
}

// === Provider B: OpenAI-compat (MiniMax / DeepSeek / 其他) ===

type OAIMsg = Record<string, unknown>;

function buildOpenAIHistory(history: HistoryMsg[]): OAIMsg[] {
  return history.map((m) => {
    if (m.role === 'tool') {
      return { role: 'tool', tool_call_id: m.toolCallId, content: m.content };
    }
    if (m.role === 'assistant' && m.toolCalls) {
      return {
        role: 'assistant',
        content: m.content || null,
        tool_calls: m.toolCalls.map((tc) => ({
          id: tc.id,
          type: 'function',
          function: { name: tc.name, arguments: JSON.stringify(tc.args) },
        })),
      };
    }
    return { role: m.role, content: m.content };
  });
}

async function runOpenAILoop(
  d1: D1Database,
  userId: string,
  conversationId: string,
  history: HistoryMsg[],
  userMessage: string,
  apiKey: string,
  baseUrl: string,
  model: string,
  headSummary: string | null = null,
  ragContext: string | null = null,
  kv: KVNamespace,
): Promise<{ reply: string; toolCalls: ToolLog; pendingConfirmation?: ChatResponse['pendingConfirmation'] }> {
  const uid = assertUserId(userId);
  let systemContent = SYSTEM_PROMPT;
  if (ragContext) {
    systemContent += `\n\n<personal_context>\n${ragContext}\n</personal_context>`;
  }
  if (headSummary) {
    systemContent += `\n\n<conversation_summary>\n${headSummary}\n</conversation_summary>`;
  }
  const msgs: OAIMsg[] = [
    { role: 'system', content: systemContent },
    ...buildOpenAIHistory(history),
    { role: 'user', content: userMessage },
  ];

  const toolLog: ToolLog = [];
  let finalReply = '';

  for (let round = 0; round < 5; round++) {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: msgs,
        tools: ALL_TOOLS.map((t) => ({
          type: 'function',
          function: { name: t.name, description: t.description, parameters: t.parameters },
        })),
        tool_choice: 'auto',
      }),
    });

    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`${model} API ${res.status}: ${txt.slice(0, 300)}`);
    }

    const data = (await res.json()) as {
      choices: Array<{
        message: {
          role: string;
          content: string | null;
          tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }>;
        };
      }>;
    };

    const choice = data.choices[0];
    if (!choice) throw new Error('No choices in API response');

    const { content, tool_calls: rawCalls = [] } = choice.message;
    const internalCalls: InternalToolCall[] = rawCalls.map((tc) => {
      let args: Record<string, unknown> = {};
      try { args = JSON.parse(tc.function.arguments) as Record<string, unknown>; } catch { /* ignore */ }
      return { id: tc.id, name: tc.function.name, args };
    });

    await appendMsg(d1, uid, conversationId, 'assistant', content ?? '', internalCalls.length ? internalCalls : null, null);

    if (internalCalls.length === 0) {
      finalReply = content ?? '';
      break;
    }

    msgs.push({
      role: 'assistant',
      content: content ?? null,
      tool_calls: internalCalls.map((tc) => ({
        id: tc.id,
        type: 'function',
        function: { name: tc.name, arguments: JSON.stringify(tc.args) },
      })),
    });

    for (const tc of internalCalls) {
      // 檢查是否需要確認
      if (getToolSafety(tc.name) === 'confirm') {
        const token = crypto.randomUUID();
        const pending = {
          userId: uid,
          conversationId,
          toolCallId: tc.id,
          toolName: tc.name,
          args: tc.args,
        };
        await kv.put(`pending:${token}`, JSON.stringify(pending), { expirationTtl: 300 });

        // 記錄 audit (pending 狀態)
        await writeAudit(d1, uid, conversationId, tc.name, tc.args, { status: 'pending_confirmation' }, 'ok');

        return {
          reply: '',
          toolCalls: toolLog,
          pendingConfirmation: {
            token,
            toolName: tc.name,
            args: tc.args,
            preview: generatePreview(tc.name, tc.args),
            severity: getToolSeverity(tc.name),
          },
        };
      }

      let result: unknown;
      let status: 'ok' | 'error' = 'ok';
      try {
        result = await executeTool(d1, uid, tc.name, tc.args);
      } catch (e) {
        result = { error: String(e) };
        status = 'error';
      }
      toolLog.push({ name: tc.name, args: tc.args, result });
      await writeAudit(d1, uid, conversationId, tc.name, tc.args, result, status);
      const resultContent = JSON.stringify(result);
      await appendMsg(d1, uid, conversationId, 'tool', resultContent, null, tc.id);
      msgs.push({ role: 'tool', tool_call_id: tc.id, content: resultContent });
    }
  }

  return { reply: finalReply, toolCalls: toolLog };
}

// === 主入口 ===

interface ChatRequest {
  conversationId?: string;
  userMessage: string;
}

interface ChatResponse {
  conversationId: string;
  reply: string;
  toolCalls: ToolLog;
  pendingConfirmation?: {
    token: string;
    toolName: string;
    args: Record<string, unknown>;
    preview: string;
    severity: 'normal' | 'high';
  };
}

export async function chat(env: Env, req: ChatRequest, userId: string): Promise<ChatResponse> {
  const uid = assertUserId(userId);
  const anthropicKey = env.ANTHROPIC_API_KEY;
  const minimaxKey = env.MINIMAX_API_KEY;

  if (!anthropicKey && !minimaxKey) {
    return {
      conversationId: req.conversationId ?? '',
      reply: [
        '⚠️ AI 助理未設定 API Key。請在 .dev.vars 加入以下其中一項：',
        '',
        '**選項 A（推薦）— Claude API：**',
        'ANTHROPIC_API_KEY=sk-ant-...',
        '',
        '**選項 B — OpenAI-compat API（MiniMax / DeepSeek 等）：**',
        'MINIMAX_API_KEY=...',
        'MINIMAX_BASE_URL=https://...',
        '',
        '設定後重新啟動 wrangler dev。',
      ].join('\n'),
      toolCalls: [],
    };
  }

  let conversationId = req.conversationId;
  if (!conversationId) {
    const conv = await createConversation(env.DB, uid, req.userMessage.slice(0, 50));
    conversationId = conv.id;
  }

  // M3.3: AI 助理呼叫計數
  try {
    const { incrementUsage } = await import('./usage.js');
    await incrementUsage(env.DB, uid, 'ai_call', 1);
  } catch (e) {
    console.warn(`[assistant] usage increment failed: ${String(e)}`);
  }

  const rawHistory = (await getMessages(env.DB, uid, conversationId)).filter(
    (m) => m.role !== 'system',
  );
  const history: HistoryMsg[] = rawHistory.map((m) => ({
    id: m.id,
    role: m.role,
    content: m.content,
    toolCalls: m.toolCalls as InternalToolCall[] | null,
    toolCallId: m.toolCallId,
  }));

  await appendMsg(env.DB, uid, conversationId, 'user', req.userMessage, null, null);

  let headSummary: string | null = null;
  let recentHistory: HistoryMsg[] = history;
  if (anthropicKey) {
    const apiKey = anthropicKey;
    const model = env.ANTHROPIC_MODEL ?? 'claude-sonnet-4-6';
    const providerCall: ProviderCall = async (sys, user) => {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model,
          system: sys,
          messages: [{ role: 'user', content: user }],
          max_tokens: MAX_SUMMARY_TOKENS,
        }),
      });
      if (!res.ok) {
        const txt = await res.text();
        throw new Error(`Claude summary ${res.status}: ${txt.slice(0, 200)}`);
      }
      const data = (await res.json()) as { content: ClaudeBlock[] };
      return data.content
        .filter((b): b is { type: 'text'; text: string } => b.type === 'text')
        .map((b) => b.text)
        .join('');
    };
    const summarized = await summarizeHistoryIfNeeded(env, uid, conversationId, history, providerCall);
    headSummary = summarized.headSummary;
    recentHistory = summarized.recentHistory;
  } else if (minimaxKey) {
    const apiKey = minimaxKey;
    const baseUrl = env.MINIMAX_BASE_URL ?? 'https://api.minimax.chat/v1';
    const model = env.MINIMAX_MODEL ?? 'M3';
    const providerCall: ProviderCall = async (sys, user) => {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: sys },
            { role: 'user', content: user },
          ],
          max_tokens: MAX_SUMMARY_TOKENS,
        }),
      });
      if (!res.ok) {
        const txt = await res.text();
        throw new Error(`${model} summary ${res.status}: ${txt.slice(0, 200)}`);
      }
      const data = (await res.json()) as {
        choices: Array<{ message: { content: string | null } }>;
      };
      return data.choices[0]?.message.content ?? '';
    };
    const summarized = await summarizeHistoryIfNeeded(env, uid, conversationId, history, providerCall);
    headSummary = summarized.headSummary;
    recentHistory = summarized.recentHistory;
  }

  // M1.3 RAG:userId 注入
  let ragContext: string | null = null;
  try {
    const { buildRagContext } = await import('./embeddings.js');
    ragContext = await buildRagContext(env.DB, env, uid, req.userMessage, {
      topK: 6,
      maxChars: 3000,
    });
  } catch (e) {
    console.warn(`[assistant] RAG failed: ${String(e)}`);
  }

  let result: { reply: string; toolCalls: ToolLog; pendingConfirmation?: ChatResponse['pendingConfirmation'] };

  if (anthropicKey) {
    const model = env.ANTHROPIC_MODEL ?? 'claude-sonnet-4-6';
    result = await runClaudeLoop(
      env.DB,
      uid,
      conversationId,
      recentHistory,
      req.userMessage,
      anthropicKey,
      model,
      headSummary,
      ragContext,
      env.KV,
    );
  } else {
    const baseUrl = env.MINIMAX_BASE_URL ?? 'https://api.minimax.chat/v1';
    const model = env.MINIMAX_MODEL ?? 'M3';
    result = await runOpenAILoop(
      env.DB,
      uid,
      conversationId,
      recentHistory,
      req.userMessage,
      minimaxKey!,
      baseUrl,
      model,
      headSummary,
      ragContext,
      env.KV,
    );
  }

  return { conversationId, ...result };
}

// === 確認/拒絕待確認的工具呼叫 ===

export async function confirmTool(
  env: Env,
  userId: string,
  token: string,
  approved: boolean,
): Promise<ChatResponse> {
  const uid = assertUserId(userId);
  const raw = await env.KV.get(`pending:${token}`);
  if (!raw) {
    return {
      conversationId: '',
      reply: '⚠️ 確認已過期或無效，請重新操作。',
      toolCalls: [],
    };
  }

  const pending = JSON.parse(raw) as {
    userId: string;
    conversationId: string;
    toolCallId: string;
    toolName: string;
    args: Record<string, unknown>;
  };

  // 驗證 userId
  if (pending.userId !== uid) {
    return {
      conversationId: '',
      reply: '⚠️ 權限不符。',
      toolCalls: [],
    };
  }

  // 刪除 token（單次使用）
  await env.KV.delete(`pending:${token}`);

  const { conversationId, toolCallId, toolName, args } = pending;

  if (!approved) {
    // 使用者拒絕：寫 audit + 告知 AI
    await writeAudit(env.DB, uid, conversationId, toolName, args, { status: 'rejected_by_user' }, 'ok');
    await appendMsg(env.DB, uid, conversationId, 'tool', JSON.stringify({ status: 'rejected_by_user', message: '使用者已取消此操作' }), null, toolCallId);

    // 繼續 agent loop 讓 AI 回覆「已取消」
    const history = (await getMessages(env.DB, uid, conversationId))
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        toolCalls: m.toolCalls as InternalToolCall[] | null,
        toolCallId: m.toolCallId,
      }));

    const anthropicKey = env.ANTHROPIC_API_KEY;
    if (anthropicKey) {
      const model = env.ANTHROPIC_MODEL ?? 'claude-sonnet-4-6';
      const result = await runClaudeLoop(env.DB, uid, conversationId, history, '', anthropicKey, model, null, null, env.KV);
      return { conversationId, ...result };
    } else {
      const minimaxKey = env.MINIMAX_API_KEY!;
      const baseUrl = env.MINIMAX_BASE_URL ?? 'https://api.minimax.chat/v1';
      const model = env.MINIMAX_MODEL ?? 'M3';
      const result = await runOpenAILoop(env.DB, uid, conversationId, history, '', minimaxKey, baseUrl, model, null, null, env.KV);
      return { conversationId, ...result };
    }
  }

  // 使用者確認：執行工具
  let result: unknown;
  let status: 'ok' | 'error' = 'ok';
  try {
    result = await executeTool(env.DB, uid, toolName, args);
  } catch (e) {
    result = { error: String(e) };
    status = 'error';
  }

  await writeAudit(env.DB, uid, conversationId, toolName, args, result, status);
  await appendMsg(env.DB, uid, conversationId, 'tool', JSON.stringify(result), null, toolCallId);

  // 繼續 agent loop
  const history = (await getMessages(env.DB, uid, conversationId))
    .filter((m) => m.role !== 'system')
    .map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      toolCalls: m.toolCalls as InternalToolCall[] | null,
      toolCallId: m.toolCallId,
    }));

  const anthropicKey = env.ANTHROPIC_API_KEY;
  if (anthropicKey) {
    const model = env.ANTHROPIC_MODEL ?? 'claude-sonnet-4-6';
    const result2 = await runClaudeLoop(env.DB, uid, conversationId, history, '', anthropicKey, model, null, null, env.KV);
    return { conversationId, ...result2 };
  } else {
    const minimaxKey = env.MINIMAX_API_KEY!;
    const baseUrl = env.MINIMAX_BASE_URL ?? 'https://api.minimax.chat/v1';
    const model = env.MINIMAX_MODEL ?? 'M3';
    const result2 = await runOpenAILoop(env.DB, uid, conversationId, history, '', minimaxKey, baseUrl, model, null, null, env.KV);
    return { conversationId, ...result2 };
  }
}
