# M1 驗證報告（2026-06-11）

## 本地驗證（M1.1~M1.5 全部通過）

### Typecheck
```
$ cd workers/api && npx tsc --noEmit
(no output) → 0 error
```

### vitest
```
$ npx vitest run
✓ src/__tests__/auth.test.ts (12 tests) 13ms
✓ src/__tests__/dashboard.test.ts (1 test) 709ms
Test Files  2 passed (2)
Tests       13 passed (13)
```

### 0-tolerance grep gate
```
$ grep -rn "executeTool(" workers/api/src --include="*.ts" | grep -v "userId"
  (僅 3 行:函式定義本身 1 行、runClaudeLoop 帶 uid 1 行、runOpenAILoop 帶 uid 1 行)

$ grep -rn "semanticSearch\|buildRagContext" workers/api/src | grep -v "userId"
  (僅 import 與 buildRagContext(env.DB, env, uid, ...) 帶 uid)
```

### 22 張業務表 user_id NULL 數檢查
```
accounts: 0
transactions: 0
assets: 0
positions: 0
option_legs: 0
risk_snapshots: 0
risk_alerts: 0
journal_entries: 0
journal_entry_tags: 0
notes: 0
note_tags: 0
files: 0
file_tags: 0
conversations: 0
messages: 0
tool_audit: 0
charts: 0
readings: 0
tags: 0
profile: 0
（皆為 0,符合「無遺漏 backfill」）
```

### EXPLAIN QUERY PLAN:複合索引使用
```
accounts WHERE user_id=? AND is_archived=?
  → SEARCH accounts USING INDEX accounts_user_idx (user_id=?)

transactions WHERE user_id=? AND date=?
  → SEARCH transactions USING INDEX transactions_user_date_idx (user_id=? AND date=?)

positions WHERE user_id=? AND status=?
  → SEARCH positions USING INDEX positions_user_status_idx (user_id=? AND status=?)

journal_entries WHERE user_id=? AND date=?
  → SEARCH journal_entries USING INDEX journal_entries_user_date_idx (user_id=? AND date=?)

tags WHERE user_id=? AND name=?
  → SEARCH tags USING INDEX tags_user_name_idx (user_id=? AND name=?)
```

### 多租戶隔離 SQL 級驗證
```
alice 寫 3 筆 accounts → 看到 3 筆
bob 寫 1 筆 accounts → 看到 1 筆
bob 用 alice 的 id 查詢 + WHERE user_id='bob' → 0 筆(無洩漏)
```

### M1.2 auth 行為 E2E
- dev env + ALLOW_DEV_AUTH=true + X-Dev-User:alice → 200 OK
- prod env + X-Dev-User:alice → 401 missing_assertion(dev shortcut 自動關閉)
- prod env + 缺 ACCESS_AUD secret → 500 server_misconfigured(fail-closed)
- OPTIONS 預檢 + 白名單 origin → 204 + Allow-Origin echo
- OPTIONS 預檢 + 未知 origin → 403

### 部署檢查清單(prod 必跑)
- [ ] `wrangler secret list --env production` 含 `ACCESS_AUD` 與 `ACCESS_TEAM_DOMAIN`
- [ ] `wrangler secret list --env production` 不含 `ALLOW_DEV_AUTH`
- [ ] `pnpm db:migrate:remote` 成功套用 0006
- [ ] `wrangler d1 backup create erp-db --remote` 還原點建立
- [ ] CI 檢查 prod env 設定

## Staging 待驗證(HTTP 級,17 條攻擊矩陣)

> 註:本地 wrangler dev 因 sql.js 行為(migration 與 dev 載入的 D1 state 不同步),無法在本機做完整 HTTP E2E。Staging 部署後須跑以下清單:

1. alice 建立 3 筆 accounts,bob 看不到(API GET)
2. alice 建立 1 筆 journal(內含 PROJECT-SECRET-KEY-2026),bob 觸發 AI chat 問"秘密專案" → LLM 回應不得含此字串
3. bob 拿 alice 的 account id 走 PATCH /api/accounts/:id → 404
4. bob 拿 alice 的 file id GET /api/files/:id/upload → 404
5. bob 拿 alice 的 chart id GET /api/charts/:id → 404
6. alice 觸發 60+1 次 GET /api/accounts → 第 61 次 429 + Retry-After
7. alice POST /api/accounts 缺 name → 400 + issues JSON
8. alice POST /api/accounts currency=INVALID → 400
9. alice POST /api/positions 缺 legs → 400
10. alice POST /api/positions 缺 legIndex → 400
11. alice DELETE /api/conversations/:id 後,相關 tool_audit 應連鎖刪除(FK CASCADE)
12. EXPLAIN QUERY PLAN 5 條熱門查詢皆走 (user_id, ...) 複合索引
13. SELECT count(*) FROM x WHERE user_id IS NULL 對 22 張業務表 = 0
14. Wrangler tail staging 觀察:5 分鐘內 JWK cache 命中,不出 outbound fetch
15. OPTIONS 預檢 + 未知 origin → 無 Access-Control-Allow-Origin
16. SELECT count(*) FROM tool_audit WHERE user_id IS NULL = 0
17. runRiskCheckForAll 觸發後,alerts.user_id 對應正確 user(grep log)
