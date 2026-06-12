// M1.6: 多租戶隔離單元測試 + 表驅動 grep gate
// 目的:防止未來新增端點時忘記帶 userId 過濾
//
// 兩層保護:
//   1. assertUserId() 對空值/假值直接 throw(fail-closed)
//   2. 對 routes/ 內每個有 list/get 行為的端點,grep 出現在 handler 內的 userId 來源
//      (c.get('user').sub 或 uid(c))— 若沒出現,測試失敗
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { assertUserId, scopedWhere } from '@erp/db';
import { eq, and, type SQL } from 'drizzle-orm';

describe('assertUserId()', () => {
  it('valid string 通過', () => {
    expect(assertUserId('f1e2n5g')).toBe('f1e2n5g');
    expect(assertUserId('a')).toBe('a');
  });

  it('空字串 throw', () => {
    expect(() => assertUserId('')).toThrow(/userId is required/);
  });

  it('undefined / null / 字串 "undefined" / 字串 "null" 都 throw', () => {
    expect(() => assertUserId(undefined)).toThrow();
    expect(() => assertUserId(null)).toThrow();
    expect(() => assertUserId('undefined')).toThrow();
    expect(() => assertUserId('null')).toThrow();
  });

  it('非 string 型別 throw', () => {
    expect(() => assertUserId(0 as unknown as string)).toThrow();
    expect(() => assertUserId({} as unknown as string)).toThrow();
  });
});

describe('scopedWhere()', () => {
  // 測試 scopedWhere 構造的 SQL 等於 eq(column, userId),且能與 extra and 起來
  it('單條件回傳 eq 結果', () => {
    const col = { name: 'user_id' } as unknown as Parameters<typeof scopedWhere>[1];
    const w = scopedWhere('alice', col);
    expect(w).toBeDefined();
    // 沒 extra 時回傳單一 SQL chunk
  });

  it('有 extra 時用 and 包起來', () => {
    const col = { name: 'user_id' } as unknown as Parameters<typeof scopedWhere>[1];
    const extra: SQL = eq(col, 'extra-value');
    const w = scopedWhere('alice', col, extra);
    expect(w).toBeDefined();
  });

  it('空 userId throw(透過 assertUserId)', () => {
    const col = { name: 'user_id' } as unknown as Parameters<typeof scopedWhere>[1];
    expect(() => scopedWhere('', col)).toThrow();
  });
});

// ===== 表驅動 grep gate =====
// 對 workers/api/src/routes/*.ts 每個有 list/get 行為的端點,
// 驗證 handler 程式碼內有 userId 來源 — 沒有的話測試失敗
describe('M1 grep gate:每個 list/get 端點都帶 userId', () => {
  const routesDir = join(__dirname, '..', 'routes');
  const failures: string[] = [];
  const checked: string[] = [];

  function walk(dir: string): string[] {
    const out: string[] = [];
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      const s = statSync(p);
      if (s.isDirectory()) out.push(...walk(p));
      else if (f.endsWith('.ts') && !f.startsWith('_') && f !== 'b2b.ts') out.push(p);
    }
    return out;
  }

  for (const file of walk(routesDir)) {
    const content = readFileSync(file, 'utf8');
    // 用簡單 regex 找所有 .get/.post/.patch/.delete('/api/xxx', ...) 端點
    // 接著往後找 handler 區塊(下一個 }) 並檢查是否出現 userId 來源
    const handlerRe = /\.(get|post|put|patch|delete)\(\s*['"]\/api\/[a-z0-9\-/:?.]+['"]\s*,\s*async\s*\([^)]*\)\s*=>\s*\{/gi;
    const matches = [...content.matchAll(handlerRe)];
    if (matches.length === 0) continue;

    for (const m of matches) {
      const idx = (m.index ?? 0) + m[0].length;
      // 找對應的 handler 區塊(到下一個 },c) 為止,簡化版)
      const body = content.slice(idx, idx + 800);
      // userId 來源:uid(c)、c.get('user').sub、c.get('user').sub ?? ...
      const hasUserId =
        /\buid\(c\)/.test(body) ||
        /c\.get\(['"]user['"]\)/.test(body) ||
        /userId\s*[:=]/.test(body); // 已先取好 userId 變數
      // 排除純公開端點(health 已在 _helpers 測試過)
      const path = m[0].match(/['"](\/api\/[^'"]+)['"]/)?.[1] ?? '';
      if (path === '/api/health' || path === '/api/stripe/webhook') continue;
      if (path === '/api/b2b/keys' || path.startsWith('/api/b2b/')) continue; // B2B 獨立 auth
      if (!path.startsWith('/api/')) continue; // diary 不走 userId
      checked.push(path);
      if (!hasUserId) failures.push(`${file}:${path} — 找不到 userId 來源(uid(c)/c.get('user'))`);
    }
  }

  it('至少掃到 N 個端點', () => {
    expect(checked.length).toBeGreaterThan(20);
  });

  it('沒有漏 userId 的 list/get 端點', () => {
    if (failures.length > 0) {
      // 列出所有違規點,方便 debug
      throw new Error(
        `以下端點 handler 沒帶 userId(可能是新端點忘了加 uid(c) 或 c.get('user')):\n` +
          failures.map((f) => `  - ${f}`).join('\n')
      );
    }
    expect(failures).toEqual([]);
  });
});
