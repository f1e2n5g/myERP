// 薄殼 re-export:保持外部 import 路徑向後相容(`./assistant.js`)
// 實際程式碼拆到 assistant/ 子目錄:
//   - prompts.ts    → SYSTEM_PROMPT、摘要常數、generatePreview
//   - toolDefs.ts   → READ/WRITE_TOOLS、TOOL_SAFETY、getToolSafety
//   - executors.ts  → 280 行 executeTool switch(M1.3 userId 強制注入)
export {
  ALL_TOOLS,
  READ_ONLY_TOOLS,
  WRITE_TOOLS,
  TOOL_SAFETY,
  getToolSafety,
  type ToolSafety,
} from './assistant/toolDefs.js';
export { SYSTEM_PROMPT, SUMMARY_TRIGGER_MSG_COUNT, KEEP_RECENT_MSGS, MAX_SUMMARY_TOKENS, generatePreview, getToolSeverity } from './assistant/prompts.js';
export { executeTool } from './assistant/executors.js';

// 對外主要 API(chat/confirm/CRUD/summary)仍在此檔,因為它們引用了上面的內部型別
// 完整 chat agent loop 保留在這裡以避免循環依賴
import { eq, desc, and } from 'drizzle-orm';
import { getDb, schema, assertUserId, type D1Database } from '@erp/db';
import type { Env } from './types.js';
import type { Message } from '@erp/types';
import { ALL_TOOLS as TOOLS, getToolSafety } from './assistant/toolDefs.js';
import { SYSTEM_PROMPT, generatePreview, getToolSeverity, SUMMARY_TRIGGER_MSG_COUNT, KEEP_RECENT_MSGS, MAX_SUMMARY_TOKENS } from './assistant/prompts.js';
import { executeTool as runTool } from './assistant/executors.js';
import { buildRagContext } from './embeddings.js';

// ChatRequest / ChatResponse 只在 assistant 內部使用,避免在 @erp/types 加多餘介面
interface ChatRequest {
  userMessage: string;
  conversationId?: string;
}
interface ChatResponse {
  conversationId: string;
  reply: string;
  toolCalls: Array<{ name: string; args: Record<string, unknown>; result: unknown }>;
  pendingConfirmation?: {
    token: string;
    toolName: string;
    args: Record<string, unknown>;
    preview: string;
    severity: 'normal' | 'high';
  };
}

interface InternalToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

interface HistoryMsg {
  id: string;
  role: string;
  content: string;
  toolCalls: InternalToolCall[] | null;
  toolCallId: string | null;
}

type ToolLog = Array<{ name: string; args: Record<string, unknown>; result: unknown }>;
type ProviderCall = (systemPrompt: string, userMessage: string) => Promise<string>;

// ===== DB CRUD(conversation/message)=====

export async function createConversation(d1: D1Database, userId: string, title: string) {
  const uid = assertUserId(userId);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const db = getDb(d1);
  await db.insert(schema.conversations).values({
    id, userId: uid, title, createdAt: now, updatedAt: now,
  });
  return { id, title, createdAt: now, updatedAt: now };
}

export async function listConversations(d1: D1Database, userId: string, limit = 50) {
  const uid = assertUserId(userId);
  const db = getDb(d1);
  return db.select().from(schema.conversations)
    .where(eq(schema.conversations.userId, uid))
    .orderBy(desc(schema.conversations.updatedAt)).limit(limit).all();
}

export async function getMessages(d1: D1Database, userId: string, conversationId: string): Promise<Message[]> {
  const uid = assertUserId(userId);
  const db = getDb(d1);
  const rows = await db.select().from(schema.messages)
    .where(and(eq(schema.messages.userId, uid), eq(schema.messages.conversationId, conversationId)))
    .all();
  return rows
    .map((r) => ({
      id: r.id,
      conversationId: r.conversationId,
      role: r.role as Message['role'],
      content: r.content,
      toolCalls: r.toolCallsJson ? (JSON.parse(r.toolCallsJson) as InternalToolCall[]) : null,
      toolCallId: r.toolCallId,
      createdAt: r.createdAt,
    }))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

async function appendMsg(
  d1: D1Database, userId: string, conversationId: string,
  role: string, content: string,
  toolCalls: InternalToolCall[] | null, toolCallId: string | null,
): Promise<void> {
  const uid = assertUserId(userId);
  const now = new Date().toISOString();
  const db = getDb(d1);
  await db.insert(schema.messages).values({
    id: crypto.randomUUID(), userId: uid, conversationId, role, content,
    toolCallsJson: toolCalls ? JSON.stringify(toolCalls) : null,
    toolCallId,
  });
  await db.update(schema.conversations).set({ updatedAt: now })
    .where(eq(schema.conversations.id, conversationId));
}

async function writeAudit(
  d1: D1Database, userId: string, conversationId: string,
  toolName: string, args: Record<string, unknown>, result: unknown,
  status: 'ok' | 'error',
): Promise<void> {
  const uid = assertUserId(userId);
  const db = getDb(d1);
  await db.insert(schema.toolAudit).values({
    id: crypto.randomUUID(), userId: uid, conversationId, toolName,
    argsJson: JSON.stringify(args), resultJson: JSON.stringify(result), status,
  });
}

// ===== 滾動摘要 =====

export async function getConversationSummary(
  d1: D1Database, userId: string, conversationId: string,
): Promise<{ summary: string | null; summarizedThroughId: string | null }> {
  const uid = assertUserId(userId);
  const db = getDb(d1);
  const row = await db.select({
    summary: schema.conversations.summary,
    summarizedThroughId: schema.conversations.summarizedThroughId,
  }).from(schema.conversations)
    .where(and(eq(schema.conversations.id, conversationId), eq(schema.conversations.userId, uid)))
    .get();
  return {
    summary: row?.summary ?? null,
    summarizedThroughId: row?.summarizedThroughId ?? null,
  };
}

function buildTranscript(msgs: HistoryMsg[]): string {
  return msgs.map((m) => {
    if (m.role === 'user') return `[user] ${m.content}`;
    if (m.role === 'assistant') {
      const text = m.content || '';
      const tc = (m.toolCalls ?? []).map((c) => `  -> tool_call ${c.name}(${JSON.stringify(c.args).slice(0, 200)})`).join('\n');
      return `[assistant] ${text}${tc ? '\n' + tc : ''}`;
    }
    if (m.role === 'tool') {
      const name = m.toolCalls?.[0]?.name ?? 'tool';
      const truncated = m.content.length > 400 ? m.content.slice(0, 400) + '…' : m.content;
      return `[tool ${name}] ${truncated}`;
    }
    return `[${m.role}] ${m.content}`;
  }).join('\n');
}

export async function summarizeHistoryIfNeeded(
  env: Env, userId: string, conversationId: string,
  history: HistoryMsg[], providerCall: ProviderCall,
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
    const userPrompt = `${prior}請把以下對話紀錄濃縮成一段不超過 ${MAX_SUMMARY_TOKENS} tokens 的繁體中文摘要,保留關鍵數字、決定、待辦、與未解的問題。對話紀錄：\n\n${transcript}`;
    const systemPrompt = '你是個人 ERP 助理的對話摘要器。輸出純文字摘要,不要 JSON、不要 markdown 標題。';
    const newSummary = await providerCall(systemPrompt, userPrompt);
    const trimmed = (newSummary || '').trim();
    const olderLast = older[older.length - 1];
    const summarizedThroughId = olderLast?.id ?? null;
    if (trimmed && summarizedThroughId) {
      const db = getDb(env.DB);
      await db.update(schema.conversations)
        .set({ summary: trimmed, summarizedThroughId })
        .where(eq(schema.conversations.id, conversationId));
    }
    return { headSummary: trimmed || existing.summary, recentHistory };
  } catch (e) {
    console.warn('[assistant] summarizeHistoryIfNeeded failed:', e);
    return { headSummary: existing.summary, recentHistory: history };
  }
}

// ===== Provider wire types(Claude + OpenAI)=====

type ClaudeBlock = { type: 'text'; text: string } | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> };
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
      for (const tc of m.toolCalls ?? []) blocks.push({ type: 'tool_use', id: tc.id, name: tc.name, input: tc.args });
      out.push({ role: 'assistant', content: blocks });
      i++;
    } else if (m.role === 'tool') {
      const results: Array<{ type: 'tool_result'; tool_use_id: string; content: string }> = [];
      while (i < history.length) {
        const curr = history[i];
        if (!curr || curr.role !== 'tool') break;
        results.push({ type: 'tool_result', tool_use_id: curr.toolCallId ?? '', content: curr.content });
        i++;
      }
      out.push({ role: 'user', content: results });
    } else {
      i++;
    }
  }
  return out;
}

type OAIMsg =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: Array<{ id: string; type: 'function'; function: { name: string; arguments: string } }> }
  | { role: 'tool'; tool_call_id: string; content: string };

function buildOpenAIHistory(history: HistoryMsg[]): OAIMsg[] {
  return history.map((m) => {
    if (m.role === 'user') return { role: 'user', content: m.content };
    if (m.role === 'assistant') {
      return {
        role: 'assistant',
        content: m.content || null,
        tool_calls: (m.toolCalls ?? []).map((tc) => ({
          id: tc.id, type: 'function' as const,
          function: { name: tc.name, arguments: JSON.stringify(tc.args) },
        })),
      };
    }
    if (m.role === 'tool') return { role: 'tool', tool_call_id: m.toolCallId ?? '', content: m.content };
    return { role: 'user', content: m.content };
  });
}

// ===== Provider LOOPS =====

async function runClaudeLoop(
  d1: D1Database, userId: string, conversationId: string,
  history: HistoryMsg[], userMessage: string,
  apiKey: string, model: string,
  headSummary: string | null, ragContext: string | null, kv: KVNamespace,
): Promise<{ reply: string; toolCalls: ToolLog; pendingConfirmation?: ChatResponse['pendingConfirmation'] }> {
  const uid = assertUserId(userId);
  const msgs = buildClaudeHistory(history);
  msgs.push({ role: 'user', content: userMessage });

  let systemPrompt = SYSTEM_PROMPT;
  if (ragContext) systemPrompt += `\n\n<personal_context>\n${ragContext}\n</personal_context>`;
  if (headSummary) systemPrompt += `\n\n<conversation_summary>\n${headSummary}\n</conversation_summary>`;

  const toolLog: ToolLog = [];
  let finalReply = '';

  for (let round = 0; round < 5; round++) {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model, system: systemPrompt, messages: msgs,
        tools: TOOLS.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters })),
        max_tokens: 4096,
      }),
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`anthropic ${res.status}: ${txt.slice(0, 300)}`);
    }
    const data = (await res.json()) as { content: ClaudeBlock[]; stop_reason: string };
    const blocks = data.content ?? [];
    const textContent = blocks.filter((b) => b.type === 'text').map((b) => (b as { type: 'text'; text: string }).text).join('\n');
    const toolUses = blocks.filter((b) => b.type === 'tool_use') as Array<{ type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }>;
    await appendMsg(d1, uid, conversationId, 'assistant', textContent, toolUses.map((tu) => ({ id: tu.id, name: tu.name, args: tu.input })), null);

    if (data.stop_reason === 'end_turn' || toolUses.length === 0) {
      finalReply = textContent;
      break;
    }

    const toolResults: Array<{ type: 'tool_result'; tool_use_id: string; content: string }> = [];
    for (const tu of toolUses) {
      const safety = getToolSafety(tu.name);
      if (safety === 'confirm') {
        const token = crypto.randomUUID();
        const pending = { toolName: tu.name, args: tu.input, userId: uid, conversationId };
        await kv.put(`pending:${token}`, JSON.stringify(pending), { expirationTtl: 300 });
        await writeAudit(d1, uid, conversationId, tu.name, tu.input, { status: 'pending_confirmation', token }, 'ok');
        const preview = generatePreview(tu.name, tu.input);
        return {
          reply: '',
          toolCalls: [...toolLog, { name: tu.name, args: tu.input, result: { pending: true, token } }],
          pendingConfirmation: { token, toolName: tu.name, args: tu.input, preview, severity: getToolSeverity(tu.name) },
        };
      }
      try {
        const result = await runTool(d1, uid, tu.name, tu.input);
        toolResults.push({ type: 'tool_result', tool_use_id: tu.id, content: JSON.stringify(result).slice(0, 8000) });
        toolLog.push({ name: tu.name, args: tu.input, result });
        await writeAudit(d1, uid, conversationId, tu.name, tu.input, result, 'ok');
      } catch (e) {
        const errMsg = (e as Error).message;
        toolResults.push({ type: 'tool_result', tool_use_id: tu.id, content: `ERROR: ${errMsg}` });
        toolLog.push({ name: tu.name, args: tu.input, result: { error: errMsg } });
        await writeAudit(d1, uid, conversationId, tu.name, tu.input, { error: errMsg }, 'error');
      }
    }
    for (const tr of toolResults) await appendMsg(d1, uid, conversationId, 'tool', tr.content, null, tr.tool_use_id);
    msgs.push({ role: 'assistant', content: toolUses.map((tu) => ({ type: 'tool_use', id: tu.id, name: tu.name, input: tu.input })) });
    msgs.push({ role: 'user', content: toolResults });
    if (round === 4) finalReply = textContent;
  }
  return { reply: finalReply, toolCalls: toolLog };
}

async function runOpenAILoop(
  d1: D1Database, userId: string, conversationId: string,
  history: HistoryMsg[], userMessage: string,
  apiKey: string, baseUrl: string, model: string,
  headSummary: string | null, ragContext: string | null, kv: KVNamespace,
): Promise<{ reply: string; toolCalls: ToolLog; pendingConfirmation?: ChatResponse['pendingConfirmation'] }> {
  const uid = assertUserId(userId);
  const msgs: OAIMsg[] = buildOpenAIHistory(history);
  msgs.push({ role: 'user', content: userMessage });

  let systemPrompt = SYSTEM_PROMPT;
  if (ragContext) systemPrompt += `\n\n<personal_context>\n${ragContext}\n</personal_context>`;
  if (headSummary) systemPrompt += `\n\n<conversation_summary>\n${headSummary}\n</conversation_summary>`;
  const oaiTools = TOOLS.map((t) => ({ type: 'function' as const, function: { name: t.name, description: t.description, parameters: t.parameters } }));

  const toolLog: ToolLog = [];
  let finalReply = '';

  for (let round = 0; round < 5; round++) {
    const res = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { 'authorization': `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model, messages: [{ role: 'system', content: systemPrompt }, ...msgs], tools: oaiTools, max_tokens: 4096 }),
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`openai-compat ${res.status}: ${txt.slice(0, 300)}`);
    }
    const data = (await res.json()) as { choices: Array<{ finish_reason: string; message: { content: string | null; tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }> } }> };
    const choice = data.choices[0];
    if (!choice) break;
    const textContent = choice.message.content ?? '';
    const toolCalls = choice.message.tool_calls ?? [];
    await appendMsg(d1, uid, conversationId, 'assistant', textContent, toolCalls.map((tc) => ({ id: tc.id, name: tc.function.name, args: safeJsonParse(tc.function.arguments) })), null);

    if (choice.finish_reason === 'stop' || toolCalls.length === 0) {
      finalReply = textContent;
      break;
    }

    const toolResults: Array<{ id: string; content: string }> = [];
    for (const tc of toolCalls) {
      const args = safeJsonParse(tc.function.arguments);
      const safety = getToolSafety(tc.function.name);
      if (safety === 'confirm') {
        const token = crypto.randomUUID();
        await kv.put(`pending:${token}`, JSON.stringify({ toolName: tc.function.name, args, userId: uid, conversationId }), { expirationTtl: 300 });
        await writeAudit(d1, uid, conversationId, tc.function.name, args, { status: 'pending_confirmation', token }, 'ok');
        return {
          reply: '',
          toolCalls: [...toolLog, { name: tc.function.name, args, result: { pending: true, token } }],
          pendingConfirmation: { token, toolName: tc.function.name, args, preview: generatePreview(tc.function.name, args), severity: getToolSeverity(tc.function.name) },
        };
      }
      try {
        const result = await runTool(d1, uid, tc.function.name, args);
        toolResults.push({ id: tc.id, content: JSON.stringify(result).slice(0, 8000) });
        toolLog.push({ name: tc.function.name, args, result });
        await writeAudit(d1, uid, conversationId, tc.function.name, args, result, 'ok');
      } catch (e) {
        const errMsg = (e as Error).message;
        toolResults.push({ id: tc.id, content: `ERROR: ${errMsg}` });
        toolLog.push({ name: tc.function.name, args, result: { error: errMsg } });
        await writeAudit(d1, uid, conversationId, tc.function.name, args, { error: errMsg }, 'error');
      }
    }
    for (const tr of toolResults) await appendMsg(d1, uid, conversationId, 'tool', tr.content, null, tr.id);
    msgs.push({ role: 'assistant', content: textContent || null, tool_calls: toolCalls.map((tc) => ({ id: tc.id, type: 'function' as const, function: { name: tc.function.name, arguments: tc.function.arguments } })) });
    for (const tr of toolResults) msgs.push({ role: 'tool', tool_call_id: tr.id, content: tr.content });
    if (round === 4) finalReply = textContent;
  }
  return { reply: finalReply, toolCalls: toolLog };
}

function safeJsonParse(s: string): Record<string, unknown> {
  try { return JSON.parse(s); } catch { return {}; }
}

// ===== 主入口 + 確認 =====

export async function chat(env: Env, req: ChatRequest, userId: string): Promise<ChatResponse> {
  const uid = assertUserId(userId);
  const anthropicKey = env.ANTHROPIC_API_KEY;
  const minimaxKey = env.MINIMAX_API_KEY;
  if (!anthropicKey && !minimaxKey) {
    return {
      conversationId: '',
      reply: '尚未設定 AI API key(ANTHROPIC_API_KEY 或 MINIMAX_API_KEY)。請到 Cloudflare dashboard → Workers → Secrets 設值。',
      toolCalls: [],
    };
  }
  let conversationId = req.conversationId;
  if (!conversationId) {
    const conv = await createConversation(env.DB, uid, req.userMessage.slice(0, 50));
    conversationId = conv.id;
  }
  await appendMsg(env.DB, uid, conversationId, 'user', req.userMessage, null, null);

  const all = await getMessages(env.DB, uid, conversationId);
  const history = all.filter((m) => m.role !== 'system');

  // 摘要(>=20 則觸發)
  const providerCall: ProviderCall = anthropicKey
    ? async (sp, um) => {
        const r = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: { 'x-api-key': anthropicKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
          body: JSON.stringify({ model: env.ANTHROPIC_MODEL ?? 'claude-sonnet-4-6', system: sp, messages: [{ role: 'user', content: um }], max_tokens: 600 }),
        });
        const j = (await r.json()) as { content: Array<{ type: 'text'; text: string }> };
        return (j.content?.[0]?.text ?? '').trim();
      }
    : async (sp, um) => {
        const r = await fetch(`${(env.MINIMAX_BASE_URL ?? 'https://api.minimax.chat/v1').replace(/\/$/, '')}/chat/completions`, {
          method: 'POST',
          headers: { 'authorization': `Bearer ${minimaxKey}`, 'content-type': 'application/json' },
          body: JSON.stringify({ model: env.MINIMAX_MODEL ?? 'M3', messages: [{ role: 'system', content: sp }, { role: 'user', content: um }], max_tokens: 600 }),
        });
        const j = (await r.json()) as { choices: Array<{ message: { content: string } }> };
        return (j.choices?.[0]?.message?.content ?? '').trim();
      };

  const { headSummary, recentHistory } = await summarizeHistoryIfNeeded(env, uid, conversationId, history, providerCall);

  // RAG
  let ragContext: string | null = null;
  try {
    ragContext = await buildRagContext(env.DB, env, uid, req.userMessage, { topK: 6, maxChars: 3000 });
  } catch { /* 失敗不致命 */ }

  const loopResult = anthropicKey
    ? await runClaudeLoop(env.DB, uid, conversationId, recentHistory, req.userMessage, anthropicKey, env.ANTHROPIC_MODEL ?? 'claude-sonnet-4-6', headSummary, ragContext, env.KV)
    : await runOpenAILoop(env.DB, uid, conversationId, recentHistory, req.userMessage, minimaxKey!, env.MINIMAX_BASE_URL ?? 'https://api.minimax.chat/v1', env.MINIMAX_MODEL ?? 'M3', headSummary, ragContext, env.KV);

  return {
    conversationId,
    reply: loopResult.reply,
    toolCalls: loopResult.toolCalls,
    pendingConfirmation: loopResult.pendingConfirmation,
  };
}

export async function confirmTool(env: Env, userId: string, token: string, approved: boolean) {
  const uid = assertUserId(userId);
  const raw = await env.KV.get(`pending:${token}`);
  if (!raw) return { ok: false, reason: 'token_expired' };
  const pending = JSON.parse(raw) as { toolName: string; args: Record<string, unknown>; userId: string; conversationId: string };
  if (pending.userId !== uid) return { ok: false, reason: 'token_user_mismatch' };
  await env.KV.delete(`pending:${token}`);

  if (!approved) {
    await writeAudit(env.DB, uid, pending.conversationId, pending.toolName, pending.args, { rejected: true }, 'ok');
    return { ok: true, executed: false };
  }

  try {
    const result = await runTool(env.DB, uid, pending.toolName, pending.args);
    await writeAudit(env.DB, uid, pending.conversationId, pending.toolName, pending.args, result, 'ok');
    return { ok: true, executed: true, result };
  } catch (e) {
    const errMsg = (e as Error).message;
    await writeAudit(env.DB, uid, pending.conversationId, pending.toolName, pending.args, { error: errMsg }, 'error');
    return { ok: false, executed: false, reason: errMsg };
  }
}
