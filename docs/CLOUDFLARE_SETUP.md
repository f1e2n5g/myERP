# Cloudflare 設定 SOP

## 一次性設定(首次部署前必做)

### 1. 登入 wrangler

```bash
npx wrangler login
# 會開瀏覽器,授權你的 Cloudflare 帳號
```

### 2. 建立 D1 資料庫

```bash
npx wrangler d1 create erp-db
```

複製輸出中的 `database_id`,貼到根目錄 `wrangler.jsonc`:

```jsonc
"d1_databases": [
  {
    "binding": "DB",
    "database_name": "erp-db",
    "database_id": "貼上你的ID",
    "migrations_dir": "packages/db/migrations"
  }
]
```

### 3. 建立 KV 命名空間

```bash
npx wrangler kv namespace create CACHE
```

把 `id` 貼到 `wrangler.jsonc` 的 KV 段落(預設未啟用,需先在 jsonc 加回 `kv_namespaces` 陣列,見註解)。

### 4. 建立 R2 桶(Phase 3 之後才會用到,先建好)

```bash
npx wrangler r2 bucket create erp-files
```

### 5. 套用 D1 migration

```bash
# 本機(用 Miniflare 模擬)
pnpm db:migrate:local

# 部署到 Cloudflare
pnpm db:migrate:remote
```

### 6. 匯入範例資料(可選,本機用)

```bash
pnpm db:seed:local
```

## 設定 Cloudflare Access(登入保護)

> 單人系統用 Zero Trust 即可,免費,免自寫認證。

1. 進 Cloudflare Dashboard → **Zero Trust** → **Access** → **Applications**
2. **Add an application** → **Self-hosted**
3. 填入:
   - Name: `Personal ERP`
   - Domain: `你的網域` (例如 `erp.example.com`)
   - 設定 Session duration: e.g. 30 天
4. **Policies** → 新增一條:
   - Name: `owner-only`
   - Action: **Allow**
   - Include → **Emails** → 填你的 email
5. 儲存

之後只有你的 email 能登入。

## Secrets(敏感金鑰)

```bash
# 設定範例(每個 Worker 都要設一次)
cd workers/api
npx wrangler secret put MARKET_API_KEY
npx wrangler secret put TELEGRAM_BOT_TOKEN
```

設定後不會出現在 wrangler.jsonc 或 git,只能在 Dashboard 看到。

## 部署

### API Worker

```bash
cd workers/api
npx wrangler deploy
```

部署完會得到一個 `*.workers.dev` 網址。

### 前端 Pages

兩種方式:

**(A) Pages 直接連 Git(推薦)**
1. Cloudflare Dashboard → **Pages** → **Create a project** → **Connect to Git**
2. 選你的 GitHub repo
3. Build settings:
   - Framework preset: **Vite**
   - Build command: `pnpm --filter @erp/web build`
   - Build output: `apps/web/dist`
   - Root directory: `apps/web`
4. 環境變數:不需要(API 走相對路徑 `/api/*`)

**(B) 手動部署**

```bash
pnpm --filter @erp/web build
npx wrangler pages deploy apps/web/dist --project-name=personal-erp
```

### 串接 API 到前端

在 Pages 專案 → **Settings** → **Functions** → 加 Route:

> 不建議這樣做,更乾淨的方式是在前端用 fetch 絕對網址。

前端呼叫 API 改成絕對網址(或在 vite build 時注入 env):

```ts
// apps/web/src/lib/api.ts
const API_BASE = import.meta.env.VITE_API_BASE ?? '';
fetch(`${API_BASE}/api/...`)
```

然後在 Pages 環境變數設:
```
VITE_API_BASE = https://personal-erp-api.你的帳號.workers.dev
```

## 健康檢查

部署後:

```bash
curl https://personal-erp-api.你的帳號.workers.dev/api/health
# 預期: {"ok":true,"ts":"2026-06-10T..."}
```

開瀏覽器到 Pages 網址,看到「總淨值」數字 → Phase 0 + Phase 1 完成。
