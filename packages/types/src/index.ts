// 共用型別定義 - 跨 packages / workers / apps 引用
export * from './schemas.js';

export type Currency = 'TWD' | 'USD' | 'JPY' | 'EUR' | 'HKD' | 'GBP';

export type AccountType = 'checking' | 'savings' | 'credit' | 'cash' | 'investment';

export type AssetCategory =
  | 'real_estate'
  | 'vehicle'
  | 'valuable'
  | 'account'
  | 'investment'
  | 'other';

export type TransactionDirection = 'income' | 'expense' | 'transfer';

export type TransactionCategory =
  | 'salary'
  | 'food'
  | 'transport'
  | 'housing'
  | 'utilities'
  | 'entertainment'
  | 'health'
  | 'shopping'
  | 'transfer'
  | 'investment'
  | 'tax'
  | 'other';

export interface Account {
  id: string;
  name: string;
  bank: string | null;
  currency: Currency;
  type: AccountType;
  balance: number;
  isArchived: boolean;
  updatedAt: string;
  createdAt: string;
}

export interface Transaction {
  id: string;
  accountId: string;
  date: string; // ISO date
  amount: number; // 正數
  currency: Currency;
  direction: TransactionDirection;
  category: TransactionCategory;
  merchant: string | null;
  note: string | null;
  createdAt: string;
}

export interface Asset {
  id: string;
  name: string;
  category: AssetCategory;
  cost: number;
  acquiredAt: string;
  currentValue: number;
  note: string | null;
  updatedAt: string;
  createdAt: string;
}

export interface NetWorthBreakdown {
  accounts: number;
  assets: number;
  total: number;
  byCategory: Record<AssetCategory, number>;
  byCurrency: Record<Currency, number>;
}

export interface MonthlyCashflow {
  month: string; // YYYY-MM
  income: number;
  expense: number;
  net: number;
  byCategory: Partial<Record<TransactionCategory, number>>;
}

// === Phase 2: 期權 ===

export type OptionAction = 'buy' | 'sell';
export type OptionType = 'call' | 'put';
export type PositionStatus = 'open' | 'closed' | 'expired' | 'assigned';
export type OptionStrategy =
  | 'long_call'
  | 'long_put'
  | 'short_call'
  | 'short_put'
  | 'vertical_spread'
  | 'iron_condor'
  | 'straddle'
  | 'strangle'
  | 'butterfly'
  | 'custom';

export interface Position {
  id: string;
  symbol: string;
  strategy: OptionStrategy;
  status: PositionStatus;
  openedAt: string;
  closedAt: string | null;
  netPremium: number; // 正=收到(credit), 負=付出(debit)
  contracts: number;
  underlyingPriceAtOpen: number | null;
  note: string | null;
  createdAt: string;
}

export interface OptionLeg {
  id: string;
  positionId: string;
  legIndex: number;
  action: OptionAction;
  optionType: OptionType;
  strike: number;
  expiry: string; // YYYY-MM-DD
  premium: number; // per share
  quantity: number; // contracts
}

export interface RiskSnapshot {
  id: string;
  positionId: string;
  ts: string;
  underlyingPrice: number;
  netPnl: number;
  marginRequirement: number;
  marginRatio: number;
  dte: number;
  breachedRules: string[]; // rule names
  legs: FrozenLeg[]; // frozen at snapshot time
}

export interface FrozenLeg extends OptionLeg {
  // Snapshot 時的 leg 估值(由 BS 反推/或直接報 mid)
  currentValue: number; // per share, leg 收盤理論價
}

export type AlertSeverity = 'info' | 'warn' | 'critical';

export interface RiskAlert {
  id: string;
  positionId: string;
  ts: string;
  severity: AlertSeverity;
  rule: string;
  message: string;
  snapshotId: string | null;
  acknowledged: boolean;
}

export interface Quote {
  symbol: string;
  price: number;
  source: 'yahoo' | 'manual' | 'cache';
  ts: string;
}

// === Phase 3: 日誌 + 知識 + 檔案 ===

export interface Tag {
  id: string;
  name: string;
  color: string | null;
}

export interface JournalEntry {
  id: string;
  date: string;
  contentMd: string;
  mood: number | null;
  weather: string | null;
  tags: string[]; // tag names
  createdAt: string;
  updatedAt: string;
}

export interface Note {
  id: string;
  title: string;
  contentMd: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface FileMeta {
  id: string;
  r2Key: string;
  filename: string;
  mime: string;
  size: number;
  linkedModule: string | null;
  linkedId: string | null;
  tags: string[];
  createdAt: string;
}

export interface FileUploadUrl {
  fileId: string;
  r2Key: string;
  uploadUrl: string; // presigned URL (or R2 put URL)
  method: 'PUT';
  expiresAt: string;
}

// === Phase 5: AI 助理 ===

export type ConversationRole = 'system' | 'user' | 'assistant' | 'tool';

export interface Conversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface Message {
  id: string;
  conversationId: string;
  role: ConversationRole;
  content: string;
  toolCalls: ToolCall[] | null;
  toolCallId: string | null;
  createdAt: string;
}

export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export interface ToolAuditEntry {
  id: string;
  conversationId: string;
  toolName: string;
  args: Record<string, unknown>;
  result: unknown;
  status: 'ok' | 'error' | 'denied';
  ts: string;
}

// === Phase 4: 命理 ===

export type ChartType = 'bazi' | 'ziwei' | 'astrology';
export type ChartGender = 'male' | 'female';
export type ReadingScope = 'natal' | 'decade' | 'yearly' | 'monthly' | 'daily' | 'question';

export interface Chart {
  id: string;
  type: ChartType;
  name: string;
  birthDatetime: string;
  timezone: string;
  location: string | null;
  latitude: number | null;
  longitude: number | null;
  gender: ChartGender;
  chartData: Record<string, unknown>;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Reading {
  id: string;
  chartId: string;
  scope: ReadingScope;
  period: string | null;
  title: string;
  interpretationMd: string;
  modelUsed: string | null;
  createdAt: string;
}

// === Phase 5 RAG: 語意搜尋結果 ===

export interface SearchHit {
  id: string;
  source: 'journal' | 'note';
  title: string | null; // note 有, journal 沒有
  snippet: string;
  score: number; // cosine similarity, 0~1
  date: string; // journal 為日記日期, note 為 updatedAt
  url: string; // 前端跳轉用
}

// === Phase 5.5: AI 寫入工具確認機制 ===

export interface PendingConfirmation {
  token: string;
  toolName: string;
  args: Record<string, unknown>;
  preview: string; // human-readable preview
  severity: 'normal' | 'high'; // normal = yellow, high = red
}
