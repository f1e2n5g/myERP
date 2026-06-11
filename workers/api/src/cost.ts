// M4.3: AI 成本粗估
// 設計:用 message 總字元數 / 4 粗估 token 數,乘上模型單價
// 真實成本要看 Anthropic / OpenAI usage header,本檔只給 dashboard 看
import { getDb, schema, assertUserId } from '@erp/db';
import { and, eq, gte } from 'drizzle-orm';
import { getAllUsage } from './usage.js';

// 粗估每 1K token 美元(2024-2025 區間價格,僅作 dashboard 顯示)
const MODEL_PRICE_PER_1K_TOKENS_USD: Record<string, { input: number; output: number }> = {
  'claude-sonnet-4-6': { input: 0.003, output: 0.015 },
  'claude-haiku-4-5-20251001': { input: 0.001, output: 0.005 },
  'M3': { input: 0.0005, output: 0.0015 }, // MiniMax M3 估計值
};

const DEFAULT_PRICE = { input: 0.002, output: 0.008 };

function monthStartIso(): string {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01T00:00:00Z`;
}

export interface CostEstimate {
  plan: string;
  period: string;
  aiCalls: number;
  // 粗估的 token 數量(實際須從 provider 取得)
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  estimatedCostUsd: number;
  model: string;
  pricePer1kInput: number;
  pricePer1kOutput: number;
}

export async function getCostEstimate(
  d1: D1Database,
  userId: string,
  model: string,
): Promise<CostEstimate> {
  const uid = assertUserId(userId);
  const db = getDb(d1);
  const period = new Date().toISOString().slice(0, 7);
  const since = monthStartIso();

  // 1) 用量(ai_call 數)
  const usage = await getAllUsage(d1, uid);
  const aiCalls = usage.ai_call ?? 0;

  // 2) 計算 messages 數量(粗估 input token:每則 1.5K tokens)
  //    與 output token:每 reply 平均 500 tokens
  const msgRows = await db
    .select({ id: schema.messages.id, content: schema.messages.content, role: schema.messages.role })
    .from(schema.messages)
    .where(and(eq(schema.messages.userId, uid), gte(schema.messages.createdAt, since)))
    .all();

  let totalChars = 0;
  let replyCount = 0;
  for (const m of msgRows) {
    totalChars += m.content.length;
    if (m.role === 'assistant') replyCount += 1;
  }
  // 約 4 char ≈ 1 token(英文);繁中比例約 1.5
  const estimatedInputTokens = Math.round((totalChars / 4) * 1.5);
  const estimatedOutputTokens = replyCount * 500;

  const price = MODEL_PRICE_PER_1K_TOKENS_USD[model] ?? DEFAULT_PRICE;
  const cost =
    (estimatedInputTokens / 1000) * price.input +
    (estimatedOutputTokens / 1000) * price.output;

  return {
    plan: '', // 由 caller 注入
    period,
    aiCalls,
    estimatedInputTokens,
    estimatedOutputTokens,
    estimatedCostUsd: Math.round(cost * 100) / 100,
    model,
    pricePer1kInput: price.input,
    pricePer1kOutput: price.output,
  };
}
