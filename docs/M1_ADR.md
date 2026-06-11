# M1 多租戶改造 — 架構決策紀錄 (ADR)

> 對應 M1.1 0006_multitenancy.sql。所有權衡取捨集中於此，便於日後追問「為什麼這樣設計」。

## 決策 1: 租戶隔離採 single-DB + row-level `user_id`

**Why:** 對 D1（單人量級）足夠，最簡單、最便宜。DB-per-tenant 雖隔離更強但管理複雜度高（D1 數量上限、備份/遷移、連線管理），第一版不適合。

**How to apply:** 每張業務表加 `user_id TEXT`（FK → `users.id`，ON DELETE SET NULL）。所有 query 走 `scopedRepo(d1, userId)` 統一注入 WHERE。

## 決策 2: `quote_cache` 不加 `user_id`（共用市場資料）

**Why:** 報價是市場資料，跨用戶共用。加 `user_id` 反而誤導（相同 symbol 重複快取），且會讓 risk.ts 與 cron 共用時出現代價。

**How to apply:** `quote_cache` 不進 scopedRepo 過濾；但「誰的 cron 拿來用」仍由呼叫端 userId 控管，不混資料。

## 決策 3: `tags` 的 UNIQUE 拆為 `(user_id, name)`

**Why:** 原本 `UNIQUE(name)` 假設全系統單一用戶。多租戶化後不同用戶可叫同名 tag（如 "work"），必須拆。**共用 tag 模型在 join 表的可逆性差**（journalEntryTags/noteTags/fileTags 級聯引用），所以選擇在 0006 一次拆解而非延後。

**How to apply:**
- Drizzle schema 改 `unique` 為複合 `(userId, name)`
- 0006 SQL: 新增 nullable user_id → UPDATE 'legacy' → 建 UNIQUE(user_id, name) → DROP 原 UNIQUE 索引
- join 表 FK 行為保留現有 cascade（不變），因為 tag 已有 user_id 後刪除一個 tag 不會再跨用戶

## 決策 4: `profile` PK 拆為 `(user_id, key)` 複合，`system_profile` 同步建出

**Why:** 原本 `profile` 是全域 key-value（FX rates、settings）。多租戶化後用戶有自己的 profile，但 FX rates 是全系統共用，必須分離。

**How to apply:**
- 新建 `system_profile(key PK, value_json, updated_at)` 放 FX rates 等
- 重建 `profile(user_id, key)` 複合 PK，FK `users.id` ON DELETE CASCADE
- 0006 自動將現有 `profile` 資料搬入 `system_profile`（並保留為 `legacy` 用戶的 user-specific profile 副本，便於查閱歷史）

## 決策 5: owner 表 vs join 表的 NULL 政策不同

**Why:** 業務 owner 表（accounts/transactions/...）若 user_id 為 NULL 等於「髒資料」，必須有保險；join 表（option_legs/risk_snapshots/...）允許 NULL 是合理的（父表被刪時 child 跟著 CASCADE，user_id 變 NULL 不影響）。

**How to apply:**
- owner 表：用 **trigger** 強制寫入時 user_id NOT NULL（SQLite 不支援 ALTER COLUMN NOT NULL，trigger 是等效手段）
- join 表：保留 nullable，不加 trigger
- 評估:生產環境 user_id NULL 在 join 表代表「父表被刪但 child 留下」，屬預期內行為，無需修補

## 決策 6: `tool_audit` 加 `user_id` 與 `conversationId` FK（CASCADE）

**Why:** 評審要求「合規稽核日後要回答 user X 在時間 Y 做了什麼 AI 指令」，必須有 user_id。conversationId FK CASCADE 確保刪對話時同步刪稽核。

**How to apply:**
- 0006 加欄位 + backfill（從 conversations 取 user_id）
- FK 約束在 Drizzle schema 用 `references(() => conversations.id, { onDelete: 'cascade' })` 補上
- SQLite 不能在既有表加 FK（需重建），Drizzle 建表時就會帶 FK；既有資料由 trigger 保證

## 決策 7: `risk_alerts.snapshot_id` 加 FK ON DELETE SET NULL

**Why:** 風險快照可能被清理，告警若仍指向已刪的快照不應破壞。SET NULL 保留告警但斷開指向。

**How to apply:** Drizzle schema 加 `references(() => riskSnapshots.id, { onDelete: 'set null' })`。

## 決策 8: `users.id` FK 採 `ON DELETE SET NULL`（非 CASCADE）

**Why:** 刪除一個 user 不能連鎖刪業務資料（合規要求、可能需還原）。SET NULL 讓業務資料變「孤兒」標記可事後清理。

**How to apply:** 所有業務表 FK 寫 `references(() => users.id, { onDelete: 'set null' })`。

## 決策 9: 預設 `user_id = 'legacy'`（系統用戶）

**Why:** 既有單人資料全部屬於「現有使用者」，加欄位時要回填才能 NOT NULL。'legacy' 字串標記是過渡方案，未來真實用戶登入後，可由應用層「認領」legacy 資料（將 user_id 改成真實 sub）。

**How to apply:**
- 0006 預先 INSERT 'legacy' 進 users 表（is_system=1, plan='trader'）
- 既有資料全部 UPDATE user_id='legacy'
- 評估:M2 可加「認領 legacy 資料」流程

## 決策 10: Access JWT dev shortcut 採「雙閘」(env + explicit var)

**Why:** 評審指出 `wrangler.jsonc vars.ENVIRONMENT = "development"` 會跟著 deploy 到 production，等同關閉認證。雙閘 `ENVIRONMENT==='dev' && ALLOW_DEV_AUTH==='true'` 是零誤開保險。

**How to apply:**
- `wrangler.jsonc` 拆 `[env.dev]/[env.staging]/[env.production]` 三段
- prod 段不帶 `ALLOW_DEV_AUTH`
- 中介層檢查兩者同時為真才走 dev 短路
- CI 加檢查:prod 環境 `ALLOW_DEV_AUTH` 必為空/false

## 決策 11: M1.3 一次涵蓋 DB + AI + embeddings + RAG

**Why:** 評審指出若 DB 隔離先做、AI 隔離後做，中間過渡期 RAG 仍會跨用戶讀，產生 P0 級事故。**拒絕分階段**。

**How to apply:**
- M1.3 衝刺範圍一次涵蓋:repo/positions/journal/charts/assistant/embeddings/risk.ts 全鏈
- 0-tolerance grep gate: `grep -R 'executeTool(' workers/api/src | grep -v userId` 應為空
- 部署前 staging 跑 cross-tenant E2E:alice 寫 journal 內含 secret、bob 觸發 AI chat 問秘密不得含此字串

## 決策 12: JWK cache TTL 5 分鐘（評審從 15 分鐘改 5 分鐘）

**Why:** Worker 同一 isolate 多實例下 15 分鐘內可能出現「舊 key/新 key」短暫不一致。Access 輪換金鑰週期遠大於 5 分鐘。

**How to apply:** middleware 內 `CACHE_TTL_MS = 5 * 60 * 1000`。

## 決策 13: rate limit fail-open（KV 故障不擋請求）

**Why:** KV 故障不該變成 API 故障。`try/catch` 包 KV 寫入，失敗 log error 但放行請求。

**How to apply:** `rateLimit.ts` 內 try/catch 包 KV 寫入與讀取，任一失敗 `console.warn` 後 `await next()`。

## M1 完成（2026-06-11）

## 決策 14: 本地 wrangler dev 啟動順序

**Why:** `wrangler dev` 用 sql.js 模擬 D1（in-memory），**不會持久化到 .wrangler/state/v3/d1 底下的 sqlite file**。若先啟 wrangler dev 再跑 `wrangler d1 migrations apply --local`，migration 寫到的 file 與 dev 載入的 sql.js 是不同的狀態 → 第一次 request 會 `no such table`。

**How to apply:**
1. 第一次：先跑 `pnpm db:migrate:local`（建好 D1 file 與 schema）
2. 再啟 `pnpm dev:api`（wrangler dev 載入已 migrate 過的 D1）
3. 若中間有加新 migration：先 Ctrl-C wrangler dev → 跑 migrate → 重啟 wrangler dev
4. 重置本地 D1：`rm -rf .wrangler/state/v3/d1` 後重跑 migrate

## 決策 15: top-level `vars.ENVIRONMENT` 統一為 `"dev"`（小寫）

**Why:** middleware 雙閘檢查 `c.env.ENVIRONMENT === 'dev'`。原本 top-level 設 `"development"`，需帶 `--env dev` 才會切到小寫，違背「wrangler dev 直接能跑」的便利性。

**How to apply:** `wrangler.jsonc` 頂層 `vars.ENVIRONMENT = "dev"`、`ALLOW_DEV_AUTH = "true"`。正式部署時用 `wrangler deploy --env production`，prod 段不帶 `ALLOW_DEV_AUTH` 也不帶 `ENVIRONMENT=dev`（用 `[env.production].vars.ENVIRONMENT = "production"`）。

## M1 完成（2026-06-11）

驗證結果見 `docs/M1_VERIFICATION.md`。

**完成項目:**
- M0 衛生（migration 衝突修復、stack 關閉、CORS 白名單）
- M1.1 schema 多租戶化 + 0006_multitenancy.sql
- M1.2 auth middleware（Access JWT + dev 雙閘 + 嚴格驗章）
- M1.3 scopedRepo + AI pipeline + RAG + R2 + risk fan-out
- M1.4 zod 輸入驗證（手寫 schemas 共用給前端/後端）
- M1.5 rate limit（KV sliding window, fail-open）
- M1.6 SQL 級多租戶隔離 + 複合索引 EXPLAIN 驗證

**待 staging 驗證(HTTP 級 17 條):** 見 `docs/M1_VERIFICATION.md` 末段

**評審三個 topRisk 處理:**
- R1 RAG 跨租戶 → Vectorize filter `{ userId }` + client-side 雙保險 ✓
- R2 JWT dev shortcut → 雙閘 + 環境隔離 ✓
- R3 chat 全鏈 userId → assistant.ts 全收 userId ✓
