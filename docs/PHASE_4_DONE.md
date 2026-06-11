# Phase 4 完成報告

> 完成日期:2026-06-11｜對應規劃書 §4.6 命理模組

## 已實作
- DB 雙表 `charts` / `readings` 含索引與 M1.3 多租戶
- 三套計算:bazi(`lunar-javascript`)、ziwei(`iztro`)、astrology(`circular-natal-horoscope-js`)
- 後端 CRUD + API 路由(`/api/charts/*`) + zod 驗證 + 前端 Charts 頁(三種命盤視圖)
- 計算層單元測試
- AI 助理工具:`list_charts` / `get_chart` / `compute_chart_preview` / `list_readings`
- `packages/core/src/mysticalTrends.ts` 純函式:今日流日干支 + 命中柱(三合 / 六沖)
- `workers/cron-daily/src/mysticalDaily.ts` 每日流日骨架(自動建立當日 daily reading 佔位,僅八字)
- seed 一張示例八字
- README P4 改 ✅

## 刻意延後
- **AI 助理寫入解讀 (`save_reading`)** → 等 Phase 5 後續 B 主線(二次確認 UI)上線再開
  - 規範書 §5.5 與 `docs/PHASE_5_NEXT_STEPS.md` §B:寫入類工具必須二次確認
  - 折衷:目前由前端手動新增解讀(已有 UI)
- **紫微/占星的 daily cron 流日推演** → MVP 只跑八字,後續補
- **命理解讀 prompt 模板** → 留到 A 主線(Vectorize 語意搜尋)後一起做(讓 AI 也能語意搜尋命盤內容)
- **跨時區日界** → 暫用 UTC,後續可加 user timezone 偏好
- **真實 LLM 解讀內容** → 本次只建立骨架(markdown 含流日 + 命中柱),完整解讀待寫入工具啟用後由 AI 觸發

## 測試覆蓋
- `packages/core/src/__tests__/mysticalTrends.test.ts`:6 tests(stem/branch equality、三合水局、六沖、部分相關)
- 既有 `mystical.test.ts`:3 tests(bazi/ziwei/astrology)
- 既有 api/auth/dashboard tests 維持 PASS

## 部署注意
- `workers/cron-daily` 觸發時間維持 `7 16 * * *` UTC(台北 00:07)→ 流日解讀會在每日凌晨建立
- 若要當日流日在更早的時間產生,可改為 `0 16 * * *`(台北 00:00)

## 本機測試驗證(2026-06-11)

pnpm dev:api + pnpm dev:web + pnpm db:migrate:local + pnpm db:seed:local 全部跑通。

### 額外修(本機測試才發現)
- `wrangler.jsonc` ars.ENVIRONMENT 從 development 改為 dev
  - 原因:uthMiddleware 雙閘 c.env.ENVIRONMENT === 'dev'(小寫嚴格匹配)
  - 副作用:top-level ars 會被 deploy 套用,等同把 dev 設定推到 prod
  - **後續 M1.4 待辦**: 拆 `[env.dev]` / `[env.staging]` / `[env.production]` 三段,本機雙閘留 dev 段,prod 段不帶 `ALLOW_DEV_AUTH`(對應 M1 ADR 決策 10/15)

### 端到端驗證結果
| 測試 | 結果 |
|---|---|
| GET /api/health (X-Dev-User=legacy) | 200 OK |
| GET /api/charts (legacy) | 200,回傳 seed chart(我(示例))|
| POST /api/charts/seed-chart-bazi-001/recompute | 200,chartData 填入完整四柱(己巳 丙子 丙寅 甲午)+ 五行 + 8 個大運 |
| POST /api/chat 「我有哪些命盤?」 | 200,M3 真實回應,toolCall=list_charts |
| POST /api/chat 「查 seed-chart-bazi-001 大運」 | 200,M3 toolCall=get_chart,正確輸出 8 運 + 目前第 4 運癸酉(2018-2027)|
| cron-daily GET /run | 200,mystical.readingsCreated=1,流日「丙辰」命中 month、day |
| cron-daily GET /run 第二次 | 200,mystical.readingsCreated=0(去重)|

### 操作備忘
- 本機用 `pnpm dev:api`(走 `workers/api/wrangler.jsonc`)時,`wrangler dev` 預設 persist 目錄是 `workers/api/.wrangler/state`(與 `pnpm db:migrate:local` 寫入的根目錄 `.wrangler/state` **不同步**)。
- 解法:用 `npx wrangler dev --persist-to ../../.wrangler/state -c ./wrangler.jsonc`(已在 `workers/api/package.json` 的 dev 指令可考慮加入,但本任務未改 package.json)
- AI key 放 `workers/api/.dev.vars`(不是根 `.dev.vars`)— wrangler 從 config 同目錄讀
