# M5 B2B API 商業評估（2026-06-11）

## 目標客戶輪廓

### 主要客群

| 客群 | 規模 | 痛點 | 預算 | 接觸難度 |
|---|---|---|---|---|
| **中小型券商/期貨商** | 50~500 客戶 | 內部風控系統老舊、要 BS 計算 + Greeks 不知道怎麼做 | NT$30k~150k/月 | 中（IT 部門是瓶頸）|
| **理財 app / Robo-Advisor** | 100~10k 用戶 | 給用戶看部位風險分數需要可信賴的模型 | NT$50k~300k/月 | 高（需 POC 與技術整合）|
| **獨立投資社群 / 部落客** | 10~100 用戶 | 想在自己網站嵌入「部位風險評分」widget | NT$5k~30k/月 | 低（自助式）|
| **量化團隊 / 對沖基金** | 5~20 人 | 想要 fast BS pricing API 做策略回測 | NT$20k~100k/月 | 低（API 文件齊全即可）|
| **學術 / 研究機構** | 學者、研究生 | 要做期權學術研究 | 免費 / 引用 | 中 |

### 不適合的客群

- 銀行核心系統（要 SOC2、稽核軌跡、專線連線、簽 NDA+合約 6+ 月，**MVP 階段不適合**）
- 監管機構/交易所（合規與 SLA 需求超出個人 ERP 範圍）

## 護城河：期權風控引擎

| 元件 | 競爭優勢 | 對應端點 |
|---|---|---|
| BS + Greeks + IV 反推 | 完整鏈條,不是單點 | `/api/b2b/evaluate-position` |
| 8 條風控規則 | 開源少見,合規必備 | (整合在 evaluate-position) |
| Yahoo Finance + CachedProvider | 自帶 market data fallback | `/api/b2b/quote` |
| 多策略（Greeks 儀表板、回測）| 自家開發 | (M4 之後加) |

**唯一**護城河是「完整鏈條」——券商找單獨 BS library 不難，但串 BS + Greeks + IV + 風控 + market data + 報價整合很難。

## 定價模式

| 方案 | 價格 | 配額 | 適用 |
|---|---|---|---|
| **Free** | $0 | 1,000 calls/月 | 學術 / 試用 |
| **Startup** | $99/月 | 50,000 calls/月 | 小型理財 app |
| **Growth** | $499/月 | 500,000 calls/月 | 券商 / 量化 |
| **Enterprise** | 自訂 | 自訂 | 銀行 / 簽合約 |

每 call 約成本 ~$0.001 (Workers compute),$499/月收 500k calls 毛利率 > 95%。

## 技術骨架

### 1. API Key 機制

```
b2b_api_keys
- id (uuid)
- customer_id (對應外部客戶 CRM)
- key_prefix (前 8 碼,顯示用,e.g. 'erp_live_a1b2c3d4')
- key_hash (SHA-256 of full key)
- scopes (JSON array, e.g. ["evaluate-position", "quote", "iv"])
- rate_limit_per_min (default 600)
- monthly_quota (default 50000)
- status (active/disabled/revoked)
- last_used_at
- created_at
- expires_at (nullable)
- metadata (JSON: 公司名、聯絡人、POC 狀態)
```

### 2. 隔離模型

- **B2B 與 SaaS 個人用戶完全分離**：B2B 不寫 users/subscriptions/usage_counters 表,有自己的 b2b_api_keys 與 b2b_usage_counters
- **同一個 Worker** 但走不同 middleware 鏈：
  - `/api/*` (現有) → corsMiddleware → authMiddleware (userId) → rateLimitMiddleware
  - `/api/b2b/*` (新) → corsMiddleware → b2bAuthMiddleware (apiKey) → b2bRateLimitMiddleware

### 3. 端點設計（v1）

| 端點 | 用途 | 風險等級 |
|---|---|---|
| `POST /api/b2b/evaluate-position` | 給 legs + spot + liquidity → 回 metrics + 8 條風控規則 | 中（會曝露 Greeks 算法邊界）|
| `POST /api/b2b/quote` | 給 underlying + expiry → 回 option chain + IV | 低（公開市場資料）|
| `POST /api/b2b/iv-black-scholes` | 給 option price → 反推 IV | 低（純計算）|
| `GET /api/b2b/usage` | 查當月用量 | - |
| `POST /api/b2b/keys` | **dev only** 申請 API key | - |

### 4. 速率限制與配額

- 每分鐘 rate limit (per key)：預設 600/min
- 每月 quota (per key)：依方案
- 配額超出回 429 + Retry-After

### 5. SDK 計畫（先有 curl 範例,再產 SDK）

- **Python SDK**（券商/理財 app 工程師最常用）
- **TypeScript SDK**（web 整合用）
- 兩者都先從 OpenAPI spec 自動產生,避免重複維護

## Go-to-Market

1. **第 1 個月**：寫完技術骨架 + OpenAPI doc + 3 個範例（券商、理財 app、量化）
2. **第 2 個月**：在 HackerNews / 幾個期權/理財社群發文,放 $0 Free tier 吸引試用
3. **第 3 個月**：收集 5 個真實 POC 用戶回饋,調整定價與配額
4. **第 4-6 個月**：達成第一個 $499/月付費客戶,作為案例研究

**目標**：6 個月內 3 個付費客戶 = $1,500 MRR（保守）~ $5,000 MRR（樂觀）

## 風險

| 風險 | 機率 | 影響 | 緩解 |
|---|---|---|---|
| 沒有 B2B 客戶買單 | 中 | 整個 M5 投資打水漂 | 先做 1 個 POC 驗證需求 |
| Yahoo Finance 限流導致 SLA 問題 | 中 | 客戶流失 | 已用 CachedProvider + 60s TTL 緩衝 |
| 對手（BS library）價格戰 | 低 | 毛利下降 | 護城河在「完整鏈條」不是單點 |
| API key 外洩 | 中 | 帳單損失 | key hash + monthly quota + 異常告警 |
| 法規風險（券商監管）| 高 | 不能賣銀行 | 限制只賣 SaaS/quant,不做核心系統 |

## 下一步

技術骨架（M5.2 + M5.3）成本低、風險小,**直接做**;商業驗證需等技術就緒後開展。
