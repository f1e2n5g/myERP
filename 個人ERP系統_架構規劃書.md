# 個人 ERP 系統 — 架構規劃書

> 版本：v2.0｜技術路線：Cloudflare 原生 Serverless + GitHub 自動部署 + Claude Code 開發
> 新增：AI 助理層（MiniMax M3 智能副駕，跨模組）
> 定位：單人使用、長期自建、模組化、雲端 git 驅動更新、自然語言操作

---

## 0. 文件目的

本文件整理一套「個人 ERP（個人資源整合系統）」的完整架構規劃，作為後續分析與實作的藍圖。

- **六大資料模組**：財務記帳 / 投資風控 / 財產淨值 / 日誌日記 / 知識檔案儲存 / 命理分析。
- **一個跨模組 AI 助理層**：以 MiniMax M3 為核心，整合上述所有資料與個人資訊，提供統一對話入口，並能用自然語言指令完成實際操作（function calling）。

---

## 1. 設計原則

1. **單人系統**：只有你一個使用者，驗證權限極簡（Cloudflare Access 即可，不必自寫帳號系統）。
2. **長期自建**：不拼裝現成工具，全部自己寫，換取完全客製化與資料主權。
3. **雲端 git 驅動**：`改程式 → git push → Cloudflare 自動部署`，不碰伺服器維運。
4. **模組化**：每個模組能獨立運作、獨立上線，避免一開始追求大一統而卡死。
5. **資料可攜**：邏輯寫標準 TS，少綁死 Cloudflare 專屬 API；D1 底層是 SQLite，隨時可匯出。
6. **AI 為統一介面**：所有模組除了各自的頁面，都能透過 AI 助理用自然語言查詢與操作；AI 是「副駕」，重大/不可逆動作仍需你確認。

---

## 2. 技術架構總覽

```
                 GitHub (單一原始碼倉庫 monorepo)
                          │  push 觸發自動部署
                          ▼
   ┌────────────────────────────────────────────────────────┐
   │                    Cloudflare 平台                        │
   │                                                          │
   │   Pages (前端 SPA：各模組頁面 + 對話介面)                  │
   │        │                                                 │
   │   ┌────┴───────────────────┐                             │
   │   ▼                        ▼                             │
   │  API Worker            Assistant Worker (AI 副駕)         │
   │  (各模組 CRUD/邏輯)      agent loop + 工具呼叫             │
   │   │                      │                               │
   │   │                      ├──▶ MiniMax M3                  │
   │   │                      │    (Workers AI 綁定 或 直連 API)│
   │   │                      ├──▶ Vectorize (語意記憶/RAG)     │
   │   │                      └──▶ 呼叫 API Worker 的工具       │
   │   ▼                                                      │
   │  D1        R2        KV        Cron Triggers              │
   │ (關聯式)  (檔案/照片) (快取/設定) (排程)                     │
   │                                                          │
   │  Cloudflare Access (登入保護)                             │
   │  Secrets (M3 / 市場 API 金鑰)                             │
   └────────────────────────────────────────────────────────┘
                          │
                外部 API：市場報價 / (備援) MiniMax 直連
```

### 各組件職責

| 組件 | 角色 | 備註 |
|---|---|---|
| **Pages** | 前端（各模組頁面 + AI 對話介面） | 連 GitHub 自動部署 |
| **API Worker** | 各模組 CRUD、業務邏輯 | 框架建議 Hono |
| **Assistant Worker** | AI 助理 agent 迴圈、工具呼叫調度、上下文組裝 | 本次新增核心 |
| **MiniMax M3** | AI 助理大腦（對話、推理、決定要呼叫哪個工具） | 1M context、支援 tool use |
| **Vectorize** | 語意記憶（日誌/筆記/資料 embedding 後檢索） | Cloudflare 向量資料庫 |
| **D1** | 主資料庫（含對話歷史、工具稽核） | SQLite，單人量級足夠 |
| **R2** | 物件儲存（照片、檔案、對帳單） | S3 相容 |
| **KV** | 快取、系統設定 | 讀多寫少 |
| **Cron Triggers** | 排程（盤中報價、每日提醒、命理流日） | 取代自架 n8n |
| **Cloudflare Access** | 登入保護，只有你進得去 | 單人免費 |

---

## 3. 部署與開發工作流

### 倉庫結構（monorepo 建議）

```
personal-erp/
├── apps/
│   └── web/                 # 前端 (Pages)：React + Vite（含對話介面）
├── workers/
│   ├── api/                 # 各模組 API (Hono)
│   ├── assistant/           # AI 助理 Worker（agent loop）
│   ├── cron-market/         # 盤中抓報價 + 期權風控
│   └── cron-daily/          # 每日提醒 / 命理流日
├── packages/
│   ├── db/                  # D1 schema + Drizzle ORM
│   ├── core/                # 共用邏輯（風控計算、命理計算）
│   ├── tools/               # AI 助理可呼叫的工具定義（對應各模組操作）
│   └── types/               # 共用型別
├── migrations/              # D1 資料庫遷移
├── wrangler.toml            # Cloudflare 綁定（D1/R2/KV/Cron/AI/Vectorize/Access）
└── README.md
```

### 部署循環

```
Claude Code 改程式 → git commit & push → Cloudflare 偵測 push → 自動 build & 部署
```

> 釐清：**Claude Code 是開發期工具（只支援 Anthropic 模型），MiniMax M3 是執行期助理（跑在 ERP 裡）。** 兩者各司其職、不衝突、不需互換。

---

## 4. 模組規劃

### 4.1 財務記帳模組
- **功能**：多帳戶記帳、收支分類、月度現金流、跨幣別（TWD/USD）。
- **資料**：帳戶（25+ 銀行）、交易明細、分類標籤、預算。
- **重點**：先把「總覽」做出來——一頁看到所有帳戶餘額與本月現金流。最痛、回報最高。

### 4.2 投資 / 期權風控模組（核心亮點）
- **功能**：美股期權部位管理、損益追蹤、風控自動檢查、告警推播。
- **自動化邏輯**（Cron Worker，盤中定時跑）：fetch 報價 → 算損益平衡點/保證金佔比/是否破止損 → 寫 D1 → 觸發門檻推 LINE/Telegram/email。
- **資料**：標的、口數、行權價、到期日、權利金、即時損益、保證金。
- **重點**：把風控規則寫成程式自動盯盤；**僅記錄/監控/告警，不串接券商自動下單**。

### 4.3 財產 / 淨值模組
- **功能**：實體與金融資產總覽（不動產、車輛、貴重物品、帳戶、投資），自動彙整總淨值曲線。
- **資料**：資產項目、類別、成本、目前估值、估值更新紀錄。
- **重點**：與 4.1、4.2 串接，算出單一「總淨值」數字 + 歷史曲線。

### 4.4 日誌 / 日記模組
- **功能**：每日日記、心情記錄、標籤、全文搜尋、回顧（去年今日）。
- **資料**：日期、內容（markdown）、心情、標籤、關聯附件。
- **重點**：內容存 markdown，附件指向 R2；日記內容也餵進 Vectorize 供 AI 語意檢索。

### 4.5 知識 / 檔案 / 照片儲存模組
- **功能**：心得筆記、資料、照片、檔案上傳管理，含標籤與搜尋。
- **架構**：檔案本體存 **R2**，metadata 存 **D1**；筆記內容進 **Vectorize**。
- **重點**：上傳走前端直傳 R2（簽名 URL），Worker 只處理 metadata。

### 4.6 命理分析模組（八字 / 紫微斗數 / 星座盤）
分兩層：

**(A) 計算層（純運算、可重現、跑 Worker）**
- 八字：`lunar-javascript`（干支/節氣）。
- 紫微斗數：`iztro`（TS 原生，可跑 Worker）。
- 星座盤：Swiss Ephemeris（WASM）或 `circular-natal-horoscope-js`。**此項最需先驗證可行性**。

**(B) 解讀層（分析）**
- 計算層產出結構化命盤 JSON → 交給 AI 助理層（M3）生成解讀。
- 可加排程，每日自動產出流日推演存 D1。

> 使用前確認各開源庫的最新版本與維護狀態。

---

## 5. AI 助理層（MiniMax M3 智能副駕）★本次新增核心

這是橫跨所有模組的一層，做三件事：**統一對話入口、整合所有上下文、自然語言代辦**。

### 5.1 模型：MiniMax M3
- **規格**：1M token 上下文（最低保證 512K）、MSA 架構、原生支援 function calling、結構化輸出（JSON schema）、多模態（文字/圖片/影片）、thinking 開關。
- **API**：同時相容 OpenAI 與 Anthropic 格式；可用 OpenAI SDK 改 `base_url` 呼叫。
- **兩種接法**：
  - **(A) 直連 MiniMax API**：function calling 等功能最完整，API key 放 Secrets。
  - **(B) Cloudflare Workers AI 綁定**：`env.AI.run('minimax/m3', ...)`，與你的平台整合最緊、無須自管 key。**但須先驗證其工具呼叫支援度**；若不足則改用 (A)。
- **成本控制**：input ≤512K 走標準費率，超過跳長文費率（更貴）。→ **不要每次硬塞全部資料**，用 Vectorize 只撈相關片段，保持 prompt 精簡。

### 5.2 能力一：上下文整合（Context）
- **結構化即時快照**：每次對話前，從 D1 撈「當前狀態包」（總淨值、本月現金流、未平倉部位、近期日誌摘要、個人 profile / 命盤），注入 system context。M3 的大視窗讓這可行。
- **語意記憶（RAG）**：日誌、筆記、資料 embedding 後存入 **Vectorize**；對話時依語意撈相關片段注入。→ 這是「記得我所有資訊」的真正機制。
- **個人檔案常駐**：把目標、偏好、命盤等做成結構化 system prompt。

### 5.3 能力二：自然語言代辦（Function Calling）
定義一組「工具」對應 ERP 操作，M3 依你的話自動決定呼叫哪個，Assistant Worker 實際執行，再把結果回灌給 M3 產生回覆。

- **讀取類**（可自動執行）：`query_net_worth`、`get_positions`、`get_cashflow`、`search_journal`、`search_notes`、`compute_chart`（算命盤）。
- **寫入類**（部分需確認）：`add_transaction`、`add_journal_entry`、`add_note`、`upload_file_meta`、`set_reminder`。
- **分析類**：`run_risk_check`、`summarize_month`、`interpret_chart`。

**Agent 迴圈**：你說話 → 組 context（快照 + RAG）→ 呼叫 M3 帶工具定義 → M3 回傳要呼叫的工具 → Worker 執行 → 結果回灌 → 必要時多輪 → M3 產生最終回覆。

### 5.4 能力三：對話記憶（Conversation Memory）
- 對話歷史存 D1（`conversations` / `messages`），跨 session 延續。
- 長對話滾動摘要，避免無限增長與成本爆炸。

### 5.5 安全設計（重要：它會碰到財務資料）
1. **工具分級**：讀取/記錄類可自動執行；**涉及金錢、刪除、不可逆的動作必須二次確認**（前端跳確認框，或 M3 回問 yes/no 才執行）。
2. **不自動交易**：助理只做記錄、查詢、風控提醒、分析，**不串接券商自動下單**；實際交易仍由你手動執行。
3. **稽核**：所有工具呼叫寫入 `tool_audit` 表，事後可追。
4. **金鑰**：M3 key 放 Secrets，不進前端、不進倉庫。

---

## 6. 資料模型（D1 schema 草案）

```sql
-- 財務
CREATE TABLE accounts (id, name, bank, currency, type, balance, updated_at);
CREATE TABLE transactions (id, account_id, date, amount, currency, category, note, created_at);
CREATE TABLE budgets (id, category, period, limit_amount);

-- 投資 / 期權
CREATE TABLE positions (id, symbol, strategy, contracts, strike, expiry, premium, opened_at, status);
CREATE TABLE risk_snapshots (id, position_id, ts, price, pnl, margin_ratio, breached);

-- 財產
CREATE TABLE assets (id, name, category, cost, acquired_at, current_value, updated_at);
CREATE TABLE networth_history (id, date, total_value, breakdown_json);

-- 日誌
CREATE TABLE journal_entries (id, date, content_md, mood, tags, created_at);

-- 知識 / 檔案
CREATE TABLE files (id, r2_key, filename, mime, size, tags, linked_module, linked_id, created_at);
CREATE TABLE notes (id, title, content_md, tags, created_at, updated_at);

-- 命理
CREATE TABLE charts (id, type, birth_datetime, location, chart_data_json, created_at);
CREATE TABLE readings (id, chart_id, scope, period, interpretation_md, created_at);

-- AI 助理
CREATE TABLE conversations (id, title, created_at, updated_at);
CREATE TABLE messages (id, conversation_id, role, content, tool_calls_json, created_at);
CREATE TABLE tool_audit (id, conversation_id, tool_name, args_json, result_json, status, created_at);
CREATE TABLE profile (id, key, value_json, updated_at);  -- 個人檔案 / AI 常駐上下文

-- 語意記憶：向量存於 Cloudflare Vectorize，metadata 指回上述來源列（journal/notes/files）
```

---

## 7. 安全與資料保全

- **登入**：Cloudflare Access（Zero Trust），綁 email/passkey，只有你能進。
- **金鑰**：市場 API、M3 API key 放 Wrangler Secrets，不進倉庫。
- **備份**：定期把 D1 匯出（SQLite dump）存 R2 並下載一份本地；R2 開版本控管。
- **隱私**：日記、命盤、財務、對話都是高度隱私資料，上線前務必確認 Access 設定正確。
- **AI 動作邊界**：金錢/不可逆操作一律二次確認；不自動下單；工具呼叫全程稽核。

---

## 8. 分階段實作路線圖

| 階段 | 內容 | 產出 |
|---|---|---|
| **Phase 0 — 地基** | repo、wrangler 綁定（D1/R2/KV/Cron/AI/Vectorize）、Access、自動部署管線、Hono API + React 殼 | 能 git push 自動上線的空殼 |
| **Phase 1 — 財務 + 財產** | 帳戶/交易/資產 CRUD、總淨值總覽 | 淨值儀表板 MVP（最高優先） |
| **Phase 2 — 投資風控** | 期權部位管理 + 盤中 Cron 風控 + 告警 | 自動盯盤系統 |
| **Phase 3 — 日誌 + 檔案** | 日記、筆記、R2 上傳、搜尋 | 個人記錄中心 |
| **Phase 4 — 命理** | 八字/紫微/星座計算層 + 解讀層 | 命盤分析系統 |
| **Phase 5 — AI 助理層** | Assistant Worker + M3 接入 + 工具定義 + Vectorize 記憶 + 對話介面 + 安全確認機制 | 自然語言副駕 |
| **Phase 6 — 整合儀表板** | 跨模組總覽首頁、KPI、流日推送 | 完整個人 ERP |

> 提示：AI 助理可「分兩步走」——Phase 1 之後就先做**唯讀版**（只能查詢、不能寫入），先驗證 M3 接法與上下文整合；等模組陸續完成，再在 Phase 5 開放寫入類工具與確認機制。
> 原則：一次只上一個階段，每個能獨立跑再往下。

---

## 9. 技術選型清單

| 層 | 選型 | 理由 |
|---|---|---|
| 前端框架 | React + Vite | Claude Code 支援成熟、生態廣 |
| UI | Tailwind CSS + shadcn/ui | 快速做乾淨後台 + 對話介面 |
| 圖表 | Recharts / Chart.js | 淨值曲線、損益圖 |
| 前端託管 | Cloudflare Pages | 原生 Git 自動部署 |
| API 框架 | Hono | Workers 標準選擇、輕量 |
| 運算 | Cloudflare Workers | Serverless、scale to zero |
| 資料庫 | Cloudflare D1 | SQLite、單人足夠、可攜 |
| ORM | Drizzle ORM | D1 支援佳、型別安全、好 migration |
| 物件儲存 | Cloudflare R2 | 照片/檔案，S3 相容 |
| 排程 | Cron Triggers | 取代 n8n |
| **AI 助理模型** | **MiniMax M3** | 1M context、function calling、多模態、結構化輸出 |
| **M3 接法** | **Workers AI 綁定 或 直連 MiniMax API** | 前者整合緊、後者功能全；依工具呼叫需求選 |
| **語意記憶** | **Cloudflare Vectorize** | 向量檢索，做 AI 長期記憶 |
| **Embedding** | **Workers AI 內建 embedding 模型** | 與 Vectorize 同平台 |
| 八字 | lunar-javascript | 干支/節氣 |
| 紫微 | iztro | TS 原生、可跑 Worker |
| 星座盤 | Swiss Ephemeris (WASM) / circular-natal-horoscope-js | 行星位置 |
| 命理解讀 | MiniMax M3（同 AI 助理層） | 結構化命盤 → 自然語言分析 |

---

## 10. 風險與取捨

1. **廠商綁定**：全綁 Cloudflare。緩解：邏輯寫標準 TS、D1 可匯出。值得換便利。
2. **D1 / Workers 限制**：單人量級用不到上限；星曆 WASM 較重，Phase 4 前先做小型可行性驗證。
3. **AI 工具呼叫安全**：金錢/不可逆動作必須二次確認；不自動下單；全程稽核。
4. **M3 成本**：input >512K 跳長文費率。用 RAG 控制 prompt 大小，長對話做滾動摘要。
5. **M3 接法驗證**：若走 Workers AI 綁定，先確認 function calling 支援度，不足則改直連 API。
6. **角色分工**：M3＝執行期助理（runtime）；Claude Code＝開發期工具（build time，只支援 Anthropic 模型）。別搞混。
7. **命理庫成熟度**：紫微/八字成熟；西洋占星星曆最不確定，列最後並先驗證。

---

## 11. 待你決策的事項（回家分析時可先想）

- AI 助理接法選 **Workers AI 綁定** 還是 **直連 MiniMax API**？（看你要不要完整 function calling）
- 哪些工具動作要設「二次確認」？（建議：所有寫入金錢/刪除類）
- M3 的 **thinking 開或關**？（開＝推理強但慢且貴；關＝快，適合一般對話）
- AI 記憶要 RAG（Vectorize）還是先靠大 context 硬塞？（建議 RAG，省錢且可擴）
- 前端要不要做成手機可用（PWA）？
- 命理解讀要每日自動排程產出，還是手動觸發？
- 通知走哪個管道（LINE / Telegram / email）？

---

*規劃書 v2.0 結束。建議順序：Phase 0 + Phase 1 先把「淨值總覽」跑起來；Phase 1 之後即可先做 AI 助理「唯讀版」驗證 M3 接法，最有成就感也最能提早享受到自然語言查詢。*
