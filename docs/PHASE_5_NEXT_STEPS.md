# Phase 5 後續：Vectorize 與寫入類工具

> 版本：v0.1（設計稿，未實作）｜範圍：Phase 5 唯讀版後的下兩條主線

---

## 0. 文件目的

Phase 5 規劃的是「唯讀版 AI 助理」（能查淨值、交易、日記、風控，**不能寫、不能記**）。本文件接在唯讀版之後，拆成兩條主線：

- **A. Vectorize 語意記憶**：讓助理「記得」日記、筆記、知識檔案，能回答「去年我寫過類似的事嗎？」「我對 NVDA 的看法這半年怎麼變的？」這類跨時間查詢。
- **B. 寫入類工具**：讓助理「代你按按鈕」——記一筆交易、新增一則日記、設一個提醒。**所有不可逆動作必須二次確認**（規劃書 5.5）。

C 節給出優先順序與 PR 切法。

---

## A. Vectorize 語意記憶

### A.1 為什麼需要

`search_journal` / `search_notes` 是 SQL `LIKE '%q%'`（見 `workers/api/src/journal.ts`），只能精確字串比對，**做不到**：

| 查詢 | 為什麼 SQL 不行 | Vectorize 可 |
|---|---|---|
| 「我之前怎麼看 NVDA 的？」 | 沒有「NVDA」字串、但有「輝達」「黃仁勳」「半導體」 | 語意相近即命中 |
| 「去年情緒低落的時候怎麼度過的？」 | 沒統一字串、跨多篇 | 跨日記聚合相近段落 |
| 「我寫過關於選擇權時間價值的那篇筆記？」 | 用了不同詞（Theta、時間衰減） | 同義檢索 |
| 「找之前類似的工作瓶頸」 | 描述口語、沒精確詞 | 段落級語意比對 |

**核心價值**：把助理從「資料庫查詢介面」升級為「真的有長期記憶的副駕」，補上規劃書 5.2「語意記憶（RAG）」的缺口。

### A.2 綁定設定

`wrangler.toml` 加兩條 binding（API 與 assistant 兩 worker 都需）：

```toml
[ai]
binding = "AI"

[[vectorize]]
binding = "VECTOR"
index_name = "erp-semantic"
index_id = "你的-index-id"   # 由 `wrangler vectorize create erp-semantic --dimensions=1024 --metric=cosine` 產出
```

`types.ts` 的 `Env` 加 `AI: Ai` 與 `VECTOR: VectorizeIndex`。

### A.3 Embedding 模型選擇

候選（都跑 Workers AI、免自管 key）：

| 模型 | 維度 | 中英 |
|---|---|---|
| `@cf/baai/bge-base-en-v1.5` | 768 | 英文極佳、中文堪用 |
| `@cf/baai/bge-m3` | **1024** | **中英雙優、多語** |

**推薦 `bge-m3`**：1) 日記/筆記 80% 中文；2) 混合輸入不劣化；3) 1024 vs 768 維成本差 33%，單人量級可忽略；4) query 與文件同模型（不要混用）。

### A.4 資料模型

向量本體存 Vectorize，D1 只存「chunks 的中繼資料 + 指向來源列」，方便重建與刪除 cascade。

**D1 新表 `vector_chunks`**（`migrations/0005_phase5_vectorize.sql`）：

```sql
CREATE TABLE `vector_chunks` (
  `id` text PRIMARY KEY NOT NULL,            -- 與 Vectorize vector id 一致
  `source_type` text NOT NULL,               -- 'journal' | 'note' | 'file'
  `source_id` text NOT NULL,
  `chunk_index` integer NOT NULL,
  `content_text` text NOT NULL,              -- chunk 原文（給 UI / 重新 embed）
  `char_start` integer NOT NULL,
  `char_end` integer NOT NULL,
  `content_hash` text NOT NULL,              -- SHA-256(chunk) 偵測改動
  `created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
  `updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE INDEX `vc_source_idx` ON `vector_chunks` (`source_type`, `source_id`);
CREATE INDEX `vc_hash_idx` ON `vector_chunks` (`content_hash`);
```

`content_text` 留一份：前端 hover 直接顯示原文、reindex 時比對 hash 跳過未改動。

**Drizzle schema 補丁**（`packages/db/src/schema.ts` 末尾）：

```ts
export const vectorChunks = sqliteTable('vector_chunks', {
  id: text('id').primaryKey(),
  sourceType: text('source_type').notNull(),
  sourceId: text('source_id').notNull(),
  chunkIndex: integer('chunk_index').notNull(),
  contentText: text('content_text').notNull(),
  charStart: integer('char_start').notNull(),
  charEnd: integer('char_end').notNull(),
  contentHash: text('content_hash').notNull(),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => ({
  sourceIdx: index('vc_source_idx').on(t.sourceType, t.sourceId),
  hashIdx: index('vc_hash_idx').on(t.contentHash),
}));
```

**Vectorize metadata**（扁平 key-value、上限 10KB）：
```ts
{ source_type: 'journal', date: '2025-08-12', title: '...', tags: '工作,瓶頸', chunk_index: 0 }
```

> Vectorize 沒有 WHERE 子句，**時間過濾在 client 端**：query 時拿 topK=20 留 buffer，再按 date 篩。

### A.5 Ingestion Pipeline

**觸發點**：
- journal / note create/update：`workers/api/src/journal.ts` 末尾呼叫 `ingestSource(env, d1, sourceType, sourceId)`
- 刪除：cascade `vectorize.deleteByIds(...)` + 刪 `vector_chunks` rows
- 手動 reindex：`POST /api/vector/reindex`（admin 端點）

**流程**：

```
ingestSource(sourceType, sourceId):
  1. 從 D1 撈該 source 全文
  2. chunks = chunkMarkdown(contentMd)        ← 借用 packages/core/src/markdown.ts
  3. for each chunk:
       hash = sha256(chunk)
       與 vector_chunks WHERE source_id = ? AND chunk_index = ? 比對
       - hash 一致 → 跳過
       - hash 變更 → 更新 vector_chunks + vectorize.upsert
       - 新增 → 新 vector_chunks + vectorize.upsert
  4. 比對 vector_chunks 與目前 chunks 數，多的（已被切掉）→ 刪除
```

`chunkMarkdown` 已存在於 `packages/core/src/markdown.ts`，**直接 import 即可**。

**批次寫入**：每 chunk 一次 `env.AI.run('@cf/baai/bge-m3', { text })` → 1024 維向量 → `vectorize.upsert`。單 source 通常 < 20 chunks，sequential 可接受；單篇 >50 chunks 時 `Promise.allSettled` 限制並發 5。Backfill 端點分批 100 chunks/組。

### A.6 檢索

加進 `READ_ONLY_TOOLS`：

```ts
{ name: 'semantic_search_journal',
  description: '語意搜尋日記（依意思找，非精確字串）',
  parameters: { type: 'object',
    properties: { q: { type: 'string' }, topK: { type: 'number' } },
    required: ['q'] } },
{ name: 'semantic_search_notes',
  description: '語意搜尋筆記（同上）',
  parameters: { type: 'object',
    properties: { q: { type: 'string' }, topK: { type: 'number' } },
    required: ['q'] } },
```

`executeTool` 加兩個 case 呼叫 `semanticSearch(env, d1, 'journal'|'note', q, topK)`。

**檢索骨架**：

```ts
async function semanticSearch(env, d1, sourceType, query, topK) {
  const emb = await env.AI.run('@cf/baai/bge-m3', { text: query });
  const matches = await env.VECTOR.query(emb.data, {
    topK, returnMetadata: 'all',
    filter: { source_type: sourceType },
  });
  if (!matches.matches.length) return [];

  const ids = matches.matches.map((m) => String(m.id));
  const rows = await db.select().from(schema.vectorChunks)
    .where(inArray(schema.vectorChunks.id, ids)).all();
  const byId = new Map(rows.map((r) => [r.id, r]));
  return matches.matches
    .map((m) => byId.get(String(m.id)) && {
      score: m.score,
      text: byId.get(String(m.id))!.contentText,
      sourceId: byId.get(String(m.id))!.sourceId,
    })
    .filter(Boolean);
}
```

模型拿到結構化 JSON（`score / text / sourceId`），自然會引用「來源: 日記 2025-08-12」；前端可點擊連結由 PR6 收尾。

### A.7 成本估計

**Embedding（Workers AI bge-m3）**：個人量級假設（500 字/天日記 + 2000 字/週筆記 + 50 字×20 次/天查詢）年化 ~650k tokens；Workers AI 免費層每日 10,000 神經元，**遠在免費層內**。

**Vectorize 儲存**：~500 chunks × 1024 dim × 4 bytes ≈ 2 MB；計價單位「vectors × dimensions」月費，500 vectors 個人量級 **≈ $0**（免費層就已含數萬 vectors）。查詢 20 次/天 × 30 = 600 次/月，**同樣在免費層**。

**結論：Vectorize + Workers AI 合計月費可忽略**（< $0.01 級距）。保留 `topK` 上限即可，無需成本最佳化設計。

### A.8 開放問題

- **R2 內的 PDF / 照片要不要 embed？** → **先不做**。PDF 需先抽文字、照片需多模態 embedding；現階段日記/筆記純文字已能覆蓋 90% 查詢。
- **何時 reindex？** → **觸發式為主**（寫入/更新時自動），**保留 `/api/vector/reindex` admin 端點**作為 fallback（換 embedding 模型時全清重建）。
- **是否 embed 對話歷史？** → **不 embed**。對話歷史已是線性可查（D1 `messages`），用 RAG 反而模糊語境。Vectorize 留給真正非結構化的日記/筆記。

---

## B. 寫入類工具

### B.1 為什麼分階段

規劃書 5.5 明確要求「**涉及金錢、刪除、不可逆的動作必須二次確認**」+「不自動交易」+「全程稽核」。

- **唯讀**：失敗頂多給錯資訊，可隨時再問。
- **寫入**：錯誤執行就**寫進去了**，可能改變帳戶餘額、刪掉日記、誤設提醒時間。

所以寫入類工具不能像 `list_transactions` 無腦接，必須設計「human-in-the-loop」確認機制。

### B.2 工具清單

**全部都要二次確認**（沒有「無害可跳過」的寫入）：

| 工具 | 風險 | 說明 |
|---|---|---|
| `add_transaction` / `update_account_balance` | **高** | 改帳戶餘額 |
| `delete_journal_entry` / `delete_note` / `delete_transaction` | **高** | 不可逆刪除 |
| `add_journal_entry` / `update_journal_entry` | 中 | 破壞回憶連續性 |
| `add_note` | 中 | 寫筆記 |
| `upload_file_meta` | 中 | 寫 D1 metadata（本體 R2 已直傳） |
| `set_reminder` | 中 | 影響未來推播 |
| `close_position` | 中 | 投資部位關倉 |

### B.3 二次確認機制 — 兩選項

#### 選項 1：前端 in-line 確認（推薦）

助理收到寫入工具呼叫時，**先不執行**；改回傳 `pending_action`，前端渲染確認 UI，使用者點確認才打第二個 endpoint 真正執行。

```
使用者：「幫我記今天中午吃飯 120 元，從中信帳戶」
  ↓
[round 1] 模型呼叫 add_transaction({...})
  ↓
Worker 攔截：偵測寫入類 → 不執行 → 回傳
  { pending_action: { id, tool, args, summary: '新增一筆支出：2026-06-11 / TWD 120 / 餐飲 / 中信帳戶' } }
  ↓
前端 ChatDrawer 渲染 [執行][取消] 鈕
  ↓
使用者按「執行」→ POST /api/chat/confirm-action { actionId }
  ↓
Worker 拿 stored action 真正執行 → 寫 D1 + tool_audit → 回結果
```

**優點**：UI 在人類掌控；取消自然；不污染模型行為；與 tool_audit 自然整合。**缺點**：多一次 round-trip（單人可忽略）、需前端確認 UI。

#### 選項 2：模型 self-confirmation

寫入工具有 `dry_run: boolean`，第一輪必 `dry_run: true`，第二輪才真正寫入。

**優點**：不需前端改動。**缺點**：**模型可能繞過 dry_run**（長對話 context 被洗掉），安全依賴模型善意；工具介面變髒（每個寫入函式都要處理 dry_run 分支）。

#### 推薦：選項 1

1) 安全邊界畫在 Worker/API 層不依賴模型行為；2) 確認 UI 是 UX 改進，看見具體數字比「模型再問一次」直覺；3) 實作成本更低——不必污染每個寫入函式；4) 規劃書 5.5 的「前端跳確認框」本就是此意。

### B.4 Schema 變更

**推薦方案 A：擴充 `tool_audit`**（單人量級，語意混雜代價 < 多一張表）：

```sql
-- 0006_phase5_write_tools.sql
ALTER TABLE `tool_audit` ADD COLUMN `requires_confirmation` integer NOT NULL DEFAULT 0;
ALTER TABLE `tool_audit` ADD COLUMN `confirmation_status` text;  -- pending|confirmed|declined|auto_approved
ALTER TABLE `tool_audit` ADD COLUMN `confirmed_at` text;
ALTER TABLE `tool_audit` ADD COLUMN `summary_text` text;         -- 人類可讀的「將要執行：...」摘要
```

**方案 B** 是新表 `pending_actions`（id / tool_name / args_json / summary_text / status / created_at / resolved_at / resolved_by / result_audit_id）。語意乾淨但多一次 join，單人系統不划算。

### B.5 實作順序

按「實作簡單度 × 使用頻率」：

1. `add_journal_entry`（最先）— 寫日記最高頻且失敗成本低，作為確認機制 pilot。
2. `add_note` — 同上但對筆記。
3. `add_transaction` — 風險高，等前兩個 UI 流程穩定再做。
4. `update_account_balance` / `delete_*` / `close_position` — 最後做。

每做完一個，更新模型 prompt 開放的工具清單；不要一次全開。

---

## C. 哪個先做？

| 軸 | A. Vectorize 語意記憶 | B. 寫入類工具 |
|---|---|---|
| **體感效益** | **高**：能查「我之前怎麼想」「去年寫過類似的」，SQL 做不到 | 中：記帳/日記對話流暢度提升，但「按按鈕也能做」不算痛點 |
| **風險** | **低**：純 read-only，錯了頂多回傳不相關結果 | **中高**：寫入錯了改 D1、需二次確認機制 + UI |
| **開發時間** | ~1.5 個 PR-cycle（見 D 6 PR） | ~2-3 個 PR-cycle（確認 UI + 2 endpoint + ≥3 寫入工具 + prompt 調校） |
| **對後續鋪路** | **高**：投資筆記、命理解讀、知識檔案共用同一 pipeline | 中：寫入工具各自獨立，不形成共用基礎建設 |

### 結論

**先做 A（Vectorize 語意記憶）**。

理由：
1. **體感最大**：現有「我之前寫過類似的事嗎」這類查詢是完全空白的，A 上線就立刻能填補。
2. **零風險**：純 read-only，不需確認機制、不污染 D1、可隨時 rollback（刪 `vector_chunks` 表 + 清空 Vectorize index）。
3. **鋪路**：日後所有需要語意搜尋的模組（投資筆記、命理解讀、知識檔案）都吃同一條 pipeline。
4. **順序邏輯**：B 的寫入類工具會大量呼叫 ingestion（新增日記/筆記時要 embed），**等 A 做好再做 B 反而更順**——B 的 transaction 工具也可順手加一個語意搜尋交易備註的能力。

A 完成並穩定後，再接 B（預期 A 完成後 2-3 週）。

---

## D. 行動清單（先做 A 時切 PR）

6 個可獨立上線的小 PR：

- **PR1**：wrangler.toml 加 `[ai]` + `[[vectorize]]` binding；文件補 `npx wrangler vectorize create erp-semantic --dimensions=1024 --metric=cosine` 步驟；驗證 env.AI / env.VECTOR 兩 worker 都取得到。**不動 TS 邏輯**。
- **PR2**：migration 0005 + schema.ts 加 `vectorChunks` 表；跑 `pnpm db:migrate:local/remote`。純 schema 變更。
- **PR3**：`packages/core/src/embedding.ts` 寫 `embedText()`；`workers/api/src/embedding.ts` 寫 `ingestSource()`；`journal.ts` create/update/delete 觸發。**驗證**：建一則日記 → vector_chunks + Vectorize index 都有資料。
- **PR4**：assistant.ts 加 `semantic_search_journal` / `semantic_search_notes` 兩個工具 + `semanticSearch()` 實作。模型可呼叫，ChatDrawer 暫不顯示來源連結。
- **PR5**：`POST /api/vector/reindex` admin 端點，`X-Admin-Token` header 保護；掃描所有 journal + notes 重建 chunks。
- **PR6**：ChatDrawer 渲染「搜尋來源: 日記 2025-08-12」可點擊連結 → `/journal?date=...` 或 `/notes/:id`。

---

## 附錄：規劃書對照

5.2 語意記憶 → A；5.3 工具分級 → B.2；5.5 二次確認 → B.3/B.4；6 Vectorize metadata → A.4；8 路線圖 → C；9 Embedding → A.3；10 成本 → A.7。

*Phase 5 後續設計 v0.1。預估 A 主線 10-14 工作天可上線。*
