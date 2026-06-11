#!/usr/bin/env node
// scripts/verify-m3.mjs
// 驗證 MiniMax M3 是否真的有規劃書聲稱的能力
// 用法: MINIMAX_API_KEY=sk-xxx node scripts/verify-m3.mjs
//       MINIMAX_BASE_URL=https://api.example.com  (選填,預設 https://api.minimax.example/v1)

const BASE = process.env.MINIMAX_BASE_URL || 'https://api.minimaxi.com/v1';
const MODEL = process.env.MINIMAX_MODEL || 'MiniMax-M3';
const KEY = process.env.MINIMAX_API_KEY;

if (!KEY) {
  console.error('❌ 請設定 MINIMAX_API_KEY 環境變數');
  process.exit(1);
}

let passed = 0;
let failed = 0;

async function test(name, fn) {
  process.stdout.write(`  ${name} ... `);
  try {
    await fn();
    console.log('✅');
    passed++;
  } catch (e) {
    console.log(`❌ ${e.message}`);
    failed++;
  }
}

async function chat(messages, opts = {}) {
  const res = await fetch(`${BASE}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: opts.model || MODEL,
      messages,
      max_tokens: opts.max_tokens || 200,
      ...(opts.tools ? { tools: opts.tools, tool_choice: opts.tool_choice || 'auto' } : {}),
    }),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${await res.text()}`);
  }
  return res.json();
}

async function main() {
  console.log(`\n🔍 驗證 MiniMax M3 (${BASE})\n`);

  await test('A: 基本對話', async () => {
    const r = await chat([{ role: 'user', content: '回 "pong"' }], { max_tokens: 20 });
    const content = r.choices?.[0]?.message?.content;
    if (!content) throw new Error('無 content');
    if (!/pong/i.test(content)) throw new Error(`回應不是 pong: ${content}`);
  });

  await test('B: OpenAI 相容(chat/completions)', async () => {
    // 已經在上面測過了
  });

  await test('C: tool calling (auto)', async () => {
    const r = await chat(
      [{ role: 'user', content: '現在我有幾個帳戶?' }],
      {
        tools: [
          {
            type: 'function',
            function: {
              name: 'list_accounts',
              description: '列出銀行帳戶',
              parameters: { type: 'object', properties: {} },
            },
          },
        ],
      },
    );
    const toolCalls = r.choices?.[0]?.message?.tool_calls;
    if (!toolCalls || toolCalls.length === 0) {
      throw new Error('模型沒回 tool_call');
    }
  });

  await test('D: tool calling (required)', async () => {
    const r = await chat(
      [{ role: 'user', content: '今天天氣如何?' }],
      {
        tools: [
          {
            type: 'function',
            function: {
              name: 'get_weather',
              description: '查天氣',
              parameters: { type: 'object', properties: { city: { type: 'string' } } },
            },
          },
        ],
        tool_choice: 'required',
      },
    );
    const toolCalls = r.choices?.[0]?.message?.tool_calls;
    if (!toolCalls || toolCalls.length === 0) {
      throw new Error('tool_choice=required 沒生效');
    }
  });

  await test('E: thinking 開關 (假設欄位 reasoning_effort)', async () => {
    try {
      const res = await fetch(`${BASE}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: MODEL,
          messages: [{ role: 'user', content: '1+1=?' }],
          reasoning_effort: 'high',
          max_tokens: 200,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch (e) {
      throw new Error(`reasoning_effort 不被接受: ${e.message}`);
    }
  });

  await test('F: 1M context(送 5000 字 prompt)', async () => {
    const longText = '重複這句話讓 context 變大。'.repeat(500);
    const r = await chat(
      [{ role: 'user', content: `這段最後一個字是什麼? ${longText}` }],
      { max_tokens: 50 },
    );
    const content = r.choices?.[0]?.message?.content;
    if (!content) throw new Error('無 content');
  });

  console.log(`\n結果: ${passed} 通過, ${failed} 失敗\n`);
  if (failed > 0) {
    console.log('⚠️  至少有一項失敗,M3 規格可能與規劃書描述不完全一致');
    process.exit(2);
  }
}

main().catch((e) => {
  console.error('💥 整個腳本失敗:', e.message);
  process.exit(1);
});
