// Cloudflare Workers AI + Vectorize 抽象層
// 給 workers/api 的同步邏輯與語意搜尋用
// 純函數:輸入 ai/memory binding,回傳嵌入/查詢結果
// 沒有副作用,不直接打 D1

import type { Ai, Vectorize } from '@cloudflare/workers-types';

export const EMBEDDING_MODEL = '@cf/baai/bge-m3' as const;
export const EMBEDDING_DIM = 1024;

export interface VectorMetadata {
  source: 'journal' | 'note';
  id: string;
  /** M1.3: 租戶過濾 key,所有 upsert/query 都必帶 */
  userId: string;
  /** 摘要/標題,給 LLM 看 */
  title: string;
  /** 文字片段(給 LLM 看,可能截斷) */
  snippet: string;
  /** 完整 hash,供 dedupe 判斷 */
  hash: string;
  ts: string; // 更新時間
}

export interface VectorMatch extends VectorMetadata {
  score: number;
}

export interface EmbeddingDeps {
  ai: Ai;
  memory: Vectorize;
}

/** 純文字 embedding(用 Workers AI bge-m3) */
export async function embedText(
  ai: Ai,
  text: string,
): Promise<number[]> {
  // bge-m3 支援 truncation;最長輸入約 8192 tokens
  const truncated = text.length > 8000 ? text.slice(0, 8000) : text;
  const resp = (await ai.run(EMBEDDING_MODEL, { text: truncated })) as {
    data?: number[][];
  };
  const vec = resp.data?.[0];
  if (!vec || !Array.isArray(vec)) {
    throw new Error(`embedding failed: empty response`);
  }
  return vec;
}

/** 計算內容 hash(用於 dedupe) */
export async function contentHash(text: string): Promise<string> {
  const buf = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 16);
}

/** 製作 vector ID(prefix + source + id) */
export function vectorId(source: 'journal' | 'note', id: string): string {
  return `${source}-${id}`;
}

/** upsert 單一條目 */
export async function upsertVector(
  deps: EmbeddingDeps,
  args: {
    source: 'journal' | 'note';
    id: string;
    userId: string;
    text: string;
    title: string;
    snippet?: string;
    ts?: string;
  },
): Promise<void> {
  const vec = await embedText(deps.ai, args.text);
  const hash = await contentHash(args.text);
  const id = vectorId(args.source, args.id);
  await deps.memory.upsert([
    {
      id,
      values: vec,
      metadata: {
        source: args.source,
        id: args.id,
        userId: args.userId,
        title: args.title,
        snippet: (args.snippet ?? args.text).slice(0, 500),
        hash,
        ts: args.ts ?? new Date().toISOString(),
      } satisfies VectorMetadata,
    },
  ]);
}

/** 刪除 vector(從 source 移除時呼叫) */
export async function deleteVector(
  memory: Vectorize,
  source: 'journal' | 'note',
  id: string,
): Promise<void> {
  await memory.deleteByIds([vectorId(source, id)]);
}

/** 語意搜尋 */
export async function semanticSearch(
  deps: EmbeddingDeps,
  query: string,
  opts: {
    /** M1.3: 必填,Vectorize metadata filter 用,阻擋跨租戶 */
    userId: string;
    topK?: number;
    source?: 'journal' | 'note';
  },
): Promise<VectorMatch[]> {
  if (!opts || !opts.userId) {
    throw new Error('semanticSearch: userId is required (multi-tenant invariant)');
  }
  const topK = opts.topK ?? 10;
  const vec = await embedText(deps.ai, query);
  const res = await deps.memory.query(vec, {
    topK,
    returnMetadata: 'all',
    filter: {
      userId: opts.userId,
      ...(opts.source ? { source: opts.source } : {}),
    },
  });
  const out: VectorMatch[] = [];
  for (const m of res.matches as Array<{ id: string; score: number; metadata?: unknown }>) {
    const meta = (m.metadata ?? {}) as Partial<VectorMetadata> & {
      source: 'journal' | 'note';
      id: string;
      title: string;
      snippet: string;
      hash: string;
      ts: string;
      userId: string;
    };
    // 雙保險:即便 filter 漏,client 端也擋(防 Vectorize filter bug)
    if (meta.userId && meta.userId !== opts.userId) continue;
    const match: VectorMatch = {
      source: meta.source,
      id: meta.id,
      userId: meta.userId,
      title: meta.title,
      snippet: meta.snippet,
      hash: meta.hash,
      ts: meta.ts,
      score: m.score,
    };
    out.push(match);
  }
  return out;
}

/** 檢查 embeddings 是否可用(用於優雅降級) */
export function hasEmbeddings(env: { AI?: unknown; MEMORY?: unknown }): boolean {
  return !!env.AI && !!env.MEMORY;
}
