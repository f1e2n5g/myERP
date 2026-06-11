# MiniMax M3 規格驗證清單

> ⚠️ **本檔為規格驗證用,不預設 M3 的所有功能都成立。**
> 在把 AI 助理層接上 M3 之前,需要逐項驗證。

## 來源不明

規劃書描述的 MiniMax M3 規格,本助手無法從公開資訊驗證。
請把以下項目的**官方文件原文**貼出來,我才能給你整合建議。

## 需驗證的規格清單

打 ✅ 表示已從官方文件/實測確認;打 ❌ 表示不符或找不到。

### A. 基礎能力

- [ ] **A1** 模型名稱確為 "MiniMax M3" (不是 MiniMax M2、Llama 3、Qwen、Claude、GPT 哪個)
- [ ] **A2** 1M token context(規劃書說最低保證 512K) — 實際可用 context 上限多少?
- [ ] **A3** "MSA 架構" 是什麼?(非 LLM 領域標準術語,需要官方解釋)
- [ ] **A4** 是否支援多模態(文字/圖片/影片)?影像輸入 token 計算方式?
- [ ] **A5** thinking 開關的 API 欄位名是什麼?(例如 `reasoning_effort` / `thinking` / `enable_thinking`?)

### B. API 相容性

- [ ] **B1** OpenAI 格式相容 — 確認 `/v1/chat/completions` 端點可呼叫
- [ ] **B2** Anthropic 格式相容 — 確認 `/v1/messages` 端點可呼叫
- [ ] **B3** 兩個格式的 tool calling schema 是否真的都支援?
- [ ] **B4** 兩個格式的 streaming 是否都支援?
- [ ] **B5** 兩個格式的 system prompt 行為是否一致?

### C. Workers AI 綁定(規劃書 5.1 的方案 B)

- [ ] **C1** Workers AI 模型清單中是否真的有 `minimax/m3` 這個 slug?
- [ ] **C2** Workers AI 綁定是否支援 tool calling / function calling?
- [ ] **C3** Workers AI 綁定是否支援 1M context,或 Workers 有自己的上限?
- [ ] **C4** Workers AI 綁定的成本/計價方式?
- [ ] **C5** 如不支援 tool calling,需用方案 A(直連 API),用 OpenAI SDK 改 base_url 是否可?

### D. Function Calling 細節

- [ ] **D1** 工具定義是否相容 OpenAI `tools` 格式?
- [ ] **D2** 是否支援 parallel tool calls(一次回傳多個 tool_use)?
- [ ] **D3** 是否支援 `tool_choice: "required"` / `"none"` / 指定工具?
- [ ] **D4** tool call 結果回灌後,模型是否能正確使用結果?
- [ ] **D5** 結構化輸出(JSON schema 強制 response shape)是否支援?

### E. 成本/限制

- [ ] **E1** input ≤ 512K 與 > 512K 的費率各是多少(USD / 1M tokens)?
- [ ] **E2** output 費率?
- [ ] **E3** rate limit (RPM / TPM)?
- [ ] **E4** 是否提供 free tier / 試用金?

## 驗證步驟

### Step 1: curl 最小測試

拿到 API key 後,選一個端點試:

```bash
# 假設 base_url 是 https://api.minimax.example/v1
curl https://api.minimax.example/v1/chat/completions \
  -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "M3",
    "messages": [{"role": "user", "content": "ping"}],
    "max_tokens": 50
  }'
```

回應應該是 JSON `{"choices":[{"message":{"content":"..."}}]}`。

### Step 2: 測 tool calling

```bash
curl https://api.minimax.example/v1/chat/completions \
  -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "M3",
    "messages": [{"role": "user", "content": "現在我有多少帳戶?"}],
    "tools": [{
      "type": "function",
      "function": {
        "name": "list_accounts",
        "description": "列出所有銀行帳戶",
        "parameters": {"type": "object", "properties": {}}
      }
    }],
    "tool_choice": "auto"
  }'
```

回應應該包含 `tool_calls` 欄位。

### Step 3: 用 `scripts/verify-m3.mjs` 跑(本倉庫提供)

```bash
MINIMAX_API_KEY=sk-xxx node scripts/verify-m3.mjs
```

回報結果(成功/失敗訊息)給我,我會給整合建議。

## 整合方案決策樹

```
A1 ✅ 且 C2 ✅
  └─ 走 Workers AI 綁定(env.AI.run('minimax/m3', ...))
     └─ 簡單,key 由 Cloudflare 管

A1 ✅ 但 C2 ❌
  └─ 走直連 API
     └─ 在 Worker 內 fetch,key 放 Secret

A1 ❌(找不到 M3)
  └─ 退回選用既有 LLM:
     - Claude 3.5/4 (規劃書原本的開發期模型)
     - GPT-4o (function calling 最成熟)
     - Llama 3.3 70B (Workers AI 內建,免費)
     - DeepSeek V3 (便宜,1M context,中文強)
```

## 我的猜測(尚未驗證)

> 規格若有 70% 與現有 LLM 雷同,我會建議直接用**有公開文件可查的模型**(Claude/GPT/DeepSeek),把 AI 助理層的 5.1 段重寫,避免被未驗證規格卡住。

| 規劃書說的 | 我的猜測可能是 |
|---|---|
| 1M context | DeepSeek V3 / Llama 3.x / Gemini 1.5 Pro |
| Workers AI 綁定 | Workers AI 確實有 `@cf/meta/llama-3.3-70b-instruct-fp8-fast` 等 |
| function calling | Claude / GPT / DeepSeek 全都支援 |
| "MSA 架構" | 行銷用語,實際只是某個 transformer 變體 |

請先把 M3 的官方連結/API 文件貼出來,我才能給你精確的整合程式碼。
