---
name: cloudflare-workers-rag
description: Workers AI + Vectorize 語意搜尋與 RAG 注入 SOP(Cloudflare 全原生)
source: auto-skill
extracted_at: '2026-06-11T01:30:47.436Z'
---

# Cloudflare Workers RAG SOP

把 Workers AI(embedding)+ Vectorize(向量索引)接進個人/單人系統,實作「資料寫入自動 embed」與「AI 助理自動注入 RAG context」。

## 何時用

- Cloudflare Workers 專案
- 需要「找得到語意相近的舊資料」(日記/筆記/文件/知識庫)
- AI 助理需要長期記憶(不要每次硬塞全部 context)
- 資料量小到中(個人級 ~10K 文件以下都順)

## 三個檔案位置

1. `packages/core/src/embeddings.ts` — 純函數抽象層(embed/upsert/delete/search)
2. `workers/api/src/embeddings.ts` — 同步協調層(D1 讀 + Vectorize 寫,graceful degradation)
3. `workers/api/src/assistant.ts` — 組 RAG context 注入 system prompt

## 啟用綁定(wrangler.toml)

```toml
[ai]
binding = "AI"

[[vectorize]]
binding = "MEMORY"
index_name = "erp-memory"
```

> **部署前先建索引**:`npx wrangler vectorize create erp-memory --dimensions=1024 --metric=cosine`
> 把輸出 id 對應到 wrangler.toml(本地 `--local` 模式不需)

## Embedding 模型選擇

| 用途 | Workers AI slug | 維度 | 備註 |
|---|---|---|---|
| 純英文 | `@cf/baai/bge-small-en-v1.5` | 384 | 免費方案可能就夠 |
| **中文/中英混**(推薦) | `@cf/baai/bge-m3` | 1024 | multilingual,中文友善 |
| 多模態 | `@cf/google/embeddinggemma-300m` | 768 | 更新但中文可能不夠好 |

## 核心抽象(核心層)

**Why**:把 Cloudflare 綁定包成可測試的純函數,跟 D1 解耦,便於 mock。
**How**:

```ts
// packages/core/src/embeddings.ts
import type { Ai, Vectorize } from '@cloudflare/workers-types';

export const EMBEDDING_MODEL = '@cf/baai/bge-m3';
export const EMBEDDING_DIM = 1024;

export interface EmbeddingDeps { ai: Ai; memory: Vectorize; }

export async function embedText(ai: Ai, text: string): Promise<number[]> {
  // bge-m3 限制 ~8192 tokens,先截
  const truncated = text.length > 8000 ? text.slice(0, 8000) : text;
  const resp = (await ai.run(EMBEDDING_MODEL, { text: truncated })) as { data?: number[][] };
  const vec = resp.data?.[0];
  if (!vec) throw new Error('embedding failed');
  return vec;
}

export function vectorId(source: string, id: string): string {
  return `${source}-${id}`;
}

export async function upsertVector(deps: EmbeddingDeps, args: {
  source: 'journal' | 'note';
  id: string;
  text: string;
  title: string;
  snippet?: string;
  ts?: string;
}): Promise<void> {
  const vec = await embedText(deps.ai, args.text);
  await deps.memory.upsert([{
    id: vectorId(args.source, args.id),
    values: vec,
    metadata: {
      source: args.source,
      id: args.id,
      title: args.title,
      snippet: (args.snippet ?? args.text).slice(0, 500),
      hash: await contentHash(args.text),
      ts: args.ts ?? new Date().toISOString(),
    },
  }]);
}

export function hasEmbeddings(env: { AI?: unknown; MEMORY?: unknown }): boolean {
  return !!env.AI && !!env.MEMORY;
}
```

**Why `hasEmbeddings()` 一定要做**:本地 dev 沒綁、AI 還沒建好時,系統要能正常運作,只是不帶 RAG。

## 同步層(API Worker)

**Why**:把 D1 ↔ Vectorize 的雙寫收斂在一個檔案,所有 mutation 路由都呼叫它,避免漏 embed。
**How**:

```ts
// workers/api/src/embeddings.ts
import { hasEmbeddings, upsertVector, deleteVector, semanticSearch, type EmbeddingDeps } from '@erp/core';

function deps(env: Env): EmbeddingDeps | null {
  if (!hasEmbeddings(env)) return null;
  return { ai: env.AI!, memory: env.MEMORY! };
}

// 寫入/更新時背景同步(在路由裡用 waitUntil 觸發)
export async function syncJournalEntry(d1: D1Database, env: Env, id: string): Promise<void> {
  const d = deps(env);
  if (!d) return;
  const entry = await journalRepo.getJournalEntryForSync(d1, id);
  if (!entry) { await deleteVector(d.memory, 'journal', id); return; }
  try {
    await upsertVector(d, { source: 'journal', id: entry.id, text: `${entry.date}\n${entry.contentMd}`, title: entry.date, snippet: entry.contentMd, ts: entry.updatedAt });
  } catch (e) { console.warn(`[embeddings] sync ${id} failed: ${e}`); }
}
```

**Why 用 try/catch 包**:embed 失敗絕對不能讓主寫入流程 rollback — 資料庫先存好,之後可 rebuild。

## 路由整合 pattern

```ts
// workers/api/src/routes.ts
app.post('/api/journal', async (c) => {
  const data = await journal.createJournal(c.env.DB, body);
  // 背景同步,不阻塞 response
  c.executionCtx.waitUntil(embeddings.syncJournalEntry(c.env.DB, c.env, data.id));
  return c.json({ data }, 201);
});

app.delete('/api/journal/:id', async (c) => {
  await journal.deleteJournal(c.env.DB, id);
  c.executionCtx.waitUntil(embeddings.removeJournalEntry(c.env, id));
  return c.json({ ok: true });
});

// 語意搜尋
app.get('/api/journal', async (c) => {
  const q = c.req.query('q');
  const semantic = c.req.query('semantic') === 'true';
  if (semantic && q) {
    const data = await embeddings.search(c.env.DB, c.env, q, { topK: 20, source: 'journal' });
    return c.json({ data, mode: 'semantic' });
  }
  // 退回原本的關鍵字 LIKE 搜尋
  const data = await journal.listJournal(c.env.DB, { q });
  return c.json({ data, mode: 'keyword' });
});
```

**Why `c.executionCtx.waitUntil`**:Worker 可能提早 return response,waitUntil 確保 embed 真的跑完才 freeze isolate。

## AI 助理的 RAG context 注入

**Why**:在 assistant.ts 組 user message 之前撈相關片段,塞進 system prompt 的 `<personal_context>` 區塊,讓 LLM 自然引用。
**How**:

```ts
// 在 chat() 函式裡,append user message 之後,呼叫 provider 之前
let ragContext: string | null = null;
try {
  const { buildRagContext } = await import('./embeddings.js');
  ragContext = await buildRagContext(env.DB, env, req.userMessage, { topK: 6, maxChars: 3000 });
} catch (e) { console.warn(`[assistant] RAG failed: ${e}`); }

// 然後把 ragContext 傳進 runClaudeLoop / runOpenAILoop
// 內部塞進 system prompt:
// const systemPrompt = ragContext
//   ? `${SYSTEM_PROMPT}\n\n<personal_context>\n${ragContext}\n</personal_context>`
//   : SYSTEM_PROMPT;
```

**`buildRagContext` 設計要點**:
- 用 cosine score ≥ 0.5 過濾(分數太低不相關)
- 累加字數到 `maxChars`(預設 3000),避免 context 爆炸
- 每個片段 header 加 `[日記] 日期` / `[筆記] 標題` 標明來源

## 重建既有資料的維運 endpoint

第一次部署後,把既有的日記/筆記補 embed:

```ts
app.post('/api/embeddings/rebuild', async (c) => {
  const result = await embeddings.rebuildAllEmbeddings(c.env);
  return c.json({ data: result });
});
```

`rebuildAllEmbeddings` 用 listAllJournalForSync / listAllNotesForSync(繞過 list limit),逐筆 embed,回傳 `{journal, note, errors}`。

## 前端:語意/關鍵字 toggle

```tsx
const [mode, setMode] = useState<'keyword' | 'semantic'>('keyword');
// API 端根據 ?semantic=true 決定走哪條路
// 語意模式顯示 score 百分比(用 score * 100)
```

## 必踩的坑(已驗證)

1. **Vectorize query 的 matches 元素是 `any`**,要明確標型別:
   ```ts
   res.matches.map((m: { id: string; score: number; metadata?: unknown }) => { ... })
   ```
2. **沒建索引就 deploy** → 部署成功但 query 會 500。務必先建。
3. **Workers AI 免費方案** 對 bge-m3 有呼叫次數限制,大量 rebuild 會被 throttle。
4. **D1 已有資料但 Vectorize 沒有** → 不會自動 sync,必須跑 rebuild endpoint。
5. **編輯 / 刪除時別忘了同步** — 漏了 removeJournalEntry 會留下幽靈向量。

## 驗證步驟

```bash
# 本機 dev 沒 AI/Vectorize → 優雅降級,語意搜尋回空陣列
curl 'http://127.0.0.1:8787/api/journal?semantic=true&q=test'
# → {"data":[],"mode":"semantic"}

# 部署後
curl -X POST https://api.example.workers.dev/api/embeddings/rebuild
# → {"data":{"journal":42,"note":7,"errors":[]}}

# 建立一筆新資料 → 背景 sync → 5 秒內就能語意搜到
```

## 相關檔案

- `wrangler.toml` — `[ai]` + `[[vectorize]]` 綁定
- `workers/api/src/types.ts` — `Env` 加 `AI?: Ai; MEMORY?: Vectorize;`
- `workers/cron-market/wrangler.toml` — 也需要同樣綁定(若 cron 也用 AI)
