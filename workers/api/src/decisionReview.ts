// ③ 決策日誌「事後驗證」AI 評分
// 給定一筆決策(理性分析 + 命理依據 + 當時選擇 + 預期結果 + 實際結果),
// 請 AI 給 0-100 準確度評分 + 一段 markdown 檢討。
// 供應商優先序:Anthropic → MiniMax → Workers AI(env.AI)→ 啟發式 fallback
import type { Env } from './types.js';
import type { Decision } from '@erp/types';

export interface DecisionReview {
  score: number; // 0-100
  reviewMd: string;
  model: string;
}

function buildPrompt(d: Decision): { system: string; user: string } {
  const system =
    '你是一位冷靜的決策覆盤教練,擅長融合理性分析與東方命理視角。' +
    '請依「當時的判斷」與「實際結果」的吻合程度,給出 0-100 的準確度評分,' +
    '並寫一段繁體中文 markdown 檢討(200字內,含:命中/落空之處、可學到的教訓)。' +
    '只回傳 JSON,格式:{"score": <0-100整數>, "review": "<markdown>"}。不要有其他文字。';
  const user = [
    `# 決策:${d.title}`,
    `日期:${d.date}`,
    ``,
    `## 理性分析\n${d.rationalMd || '(無)'}`,
    `## 命理依據\n${d.mysticalMd || '(無)'}`,
    `## 當時的選擇\n${d.choice || '(無)'}`,
    `## 預期結果\n${d.expectedOutcome || '(無)'}`,
    `## 實際結果\n${d.actualOutcome || '(無)'}`,
  ].join('\n');
  return { system, user };
}

function extractJson(text: string): { score: number; review: string } | null {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const o = JSON.parse(match[0]) as { score?: unknown; review?: unknown };
    const score = Math.max(0, Math.min(100, Math.round(Number(o.score))));
    const review = typeof o.review === 'string' ? o.review : '';
    if (!Number.isFinite(score)) return null;
    return { score, review };
  } catch {
    return null;
  }
}

async function viaAnthropic(apiKey: string, model: string, p: { system: string; user: string }): Promise<string> {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model, system: p.system, messages: [{ role: 'user', content: p.user }], max_tokens: 800 }),
  });
  if (!res.ok) throw new Error(`anthropic ${res.status}: ${(await res.text()).slice(0, 160)}`);
  const data = (await res.json()) as { content: Array<{ type: string; text?: string }> };
  return data.content.filter((b) => b.type === 'text').map((b) => b.text ?? '').join('');
}

async function viaMinimax(apiKey: string, baseUrl: string, model: string, p: { system: string; user: string }): Promise<string> {
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages: [{ role: 'system', content: p.system }, { role: 'user', content: p.user }], max_tokens: 800 }),
  });
  if (!res.ok) throw new Error(`minimax ${res.status}: ${(await res.text()).slice(0, 160)}`);
  const data = (await res.json()) as { choices: Array<{ message: { content: string | null } }> };
  return data.choices[0]?.message.content ?? '';
}

async function viaWorkersAI(ai: Ai, p: { system: string; user: string }): Promise<string> {
  const out = (await ai.run('@cf/meta/llama-3.1-8b-instruct', {
    messages: [{ role: 'system', content: p.system }, { role: 'user', content: p.user }],
    max_tokens: 800,
  } as never)) as { response?: string };
  return out.response ?? '';
}

/** 啟發式 fallback:沒有任何 AI 供應商時,用簡單字串重疊估分,確保功能不空轉 */
function heuristic(d: Decision): DecisionReview {
  const expected = (d.expectedOutcome || '').toLowerCase();
  const actual = (d.actualOutcome || '').toLowerCase();
  let score = 50;
  if (expected && actual) {
    const eTokens = new Set(expected.split(/\s+|,|、|。/).filter(Boolean));
    const aTokens = actual.split(/\s+|,|、|。/).filter(Boolean);
    const overlap = aTokens.filter((t) => eTokens.has(t)).length;
    score = Math.max(0, Math.min(100, 40 + overlap * 12));
  }
  return {
    score,
    model: 'heuristic',
    reviewMd: `> 未設定 AI 供應商,以下為啟發式估算。\n\n預期與實際結果的關鍵詞吻合度約 **${score}%**。建議設定 \`ANTHROPIC_API_KEY\` 取得更深入的命理×理性覆盤。`,
  };
}

export async function reviewDecision(env: Env, d: Decision): Promise<DecisionReview> {
  const p = buildPrompt(d);
  // 1) Anthropic
  if (env.ANTHROPIC_API_KEY) {
    try {
      const model = env.ANTHROPIC_MODEL ?? 'claude-sonnet-4-6';
      const parsed = extractJson(await viaAnthropic(env.ANTHROPIC_API_KEY, model, p));
      if (parsed) return { score: parsed.score, reviewMd: parsed.review, model };
    } catch (e) { console.warn(`[decisionReview] anthropic failed: ${String(e)}`); }
  }
  // 2) MiniMax
  if (env.MINIMAX_API_KEY) {
    try {
      const baseUrl = env.MINIMAX_BASE_URL ?? 'https://api.minimax.chat/v1';
      const model = env.MINIMAX_MODEL ?? 'M3';
      const parsed = extractJson(await viaMinimax(env.MINIMAX_API_KEY, baseUrl, model, p));
      if (parsed) return { score: parsed.score, reviewMd: parsed.review, model };
    } catch (e) { console.warn(`[decisionReview] minimax failed: ${String(e)}`); }
  }
  // 3) Workers AI
  if (env.AI) {
    try {
      const parsed = extractJson(await viaWorkersAI(env.AI, p));
      if (parsed) return { score: parsed.score, reviewMd: parsed.review, model: '@cf/meta/llama-3.1-8b-instruct' };
    } catch (e) { console.warn(`[decisionReview] workers-ai failed: ${String(e)}`); }
  }
  // 4) heuristic
  return heuristic(d);
}
