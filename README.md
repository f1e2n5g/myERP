# 個人 ERP 系統

> 單人使用、長期自建、模組化、雲端 git 驅動更新、自然語言操作。
> 規劃書: [`個人ERP系統_架構規劃書.md`](./個人ERP系統_架構規劃書.md)

## 進度

- [x] **Phase 0** 地基 (monorepo、wrangler、Hono、React Vite、D1 連線)
- [x] **Phase 1** 淨值總覽 (帳戶/交易/資產 CRUD + 儀表板)
- [x] **Phase 2** 投資/期權風控 (部位 + 多腿 + BS + 風險規則 + 快照/告警 + Yahoo 報價 + 真實 option chain + IV)
- [x] **Phase 2.5** cron-market 自動盤中風控
- [x] **Phase 3** 日誌 + 知識 + 檔案 (R2 上傳 + 標籤正規化)
- [x] **Phase 4** 命理(八字/紫微/占星 CRUD + 計算 + AI 工具 + cron-daily 流日骨架)
- [x] **Phase 5** AI 助理層(唯讀 + tool calling,需 M3 規格驗證;含對話滾動摘要)
- [x] **Phase 6** 整合儀表板(30 天淨值曲線 + 跨模組快覽 + AI 對話抽屜)
- [x] **Phase 6.5** cron-daily 每日淨值快照(讓 30 天線圖變真實);wrangler v4 + jsonc 統一

## 倉庫結構

```
.
├── apps/
│   └── web/                 # React + Vite 前端
├── workers/
│   └── api/                 # Hono API Worker
├── packages/
│   ├── core/                # 淨值計算、貨幣轉換、共用邏輯
│   ├── db/                  # Drizzle ORM + D1 schema + migrations
│   └── types/               # 共用 TS 型別
├── docs/
│   └── CLOUDFLARE_SETUP.md  # Cloudflare 資源建立 SOP
├── wrangler.jsonc           # Worker 綁定 (D1 / KV / R2)
└── pnpm-workspace.yaml
```

## 本機啟動(第一次)

### 1. 安裝依賴

```bash
pnpm install
```

### 2. 建立 Cloudflare 資源(一次性)

照 [`docs/CLOUDFLARE_SETUP.md`](./docs/CLOUDFLARE_SETUP.md) 把 D1 / KV / R2 建好,把 `database_id` / `id` 填入 `wrangler.jsonc`。

### 3. 套用本機 D1 schema

```bash
pnpm db:migrate:local
pnpm db:seed:local   # 匯入範例資料(可選)
```

### 4. 啟動 dev

```bash
# 兩個 terminal
pnpm dev:api    # wrangler dev,port 8787
pnpm dev:web    # vite,port 5173
```

開 `http://localhost:5173`,看到「總淨值」數字 → 完成。

## 部署

詳見 [`docs/CLOUDFLARE_SETUP.md`](./docs/CLOUDFLARE_SETUP.md)。

```bash
# 推上 GitHub → Cloudflare Pages 自動 build & deploy
git push origin main
```

```bash
# API Worker 部署
cd workers/api
npx wrangler deploy
```

## 測試

```bash
pnpm test
```

## 常用指令

| 指令 | 用途 |
|---|---|
| `pnpm dev:api` | 啟動 API Worker 本機 dev |
| `pnpm dev:web` | 啟動前端 dev server |
| `pnpm build` | 全部 packages 打包 |
| `pnpm test` | 跑全部 vitest |
| `pnpm typecheck` | TypeScript 型別檢查 |
| `pnpm db:generate` | 從 schema 產生 migration |
| `pnpm db:migrate:local` | 套用 D1 migration 到本機 |
| `pnpm db:migrate:remote` | 套用 D1 migration 到 Cloudflare |
| `pnpm db:seed:local` | 匯入範例資料到本機 |
| `pnpm db:studio` | 開啟 Drizzle Studio |

## 安全提醒

- ✅ Cloudflare Access 只允許你一個 email
- ✅ API 金鑰走 Wrangler Secrets,**不進 git**
- ⚠️ D1 dump 備份請定期 `wrangler d1 export` 存到 R2 / 本地
- ⚠️ 寫入類操作(交易/資產)目前**無二次確認**,Phase 5 之前只有你在用,風險低

## 下一步建議

1. 在 Cloudflare 建立 D1 + KV,把 `wrangler.jsonc` 補上 ID
2. 跑 `pnpm install && pnpm db:migrate:local && pnpm db:seed:local`
3. 開 `pnpm dev:api` + `pnpm dev:web` 看到儀表板
4. 手動建立幾個帳戶/資產,確認淨值會跟著動
5. 開 GitHub repo,接 Pages 自動部署
6. 設定 Cloudflare Access
7. 驗證完地基 → 進 Phase 2 投資風控

---

*這是個人專案。所有資料屬於你,系統設計優先資料主權與長期可維護性。*
