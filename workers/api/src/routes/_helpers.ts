// 共用 helper:給所有 sub-route 用
// 解析 + 驗證 body;失敗回 400 + issues;拋出非 SchemaError 讓外層 onError 接手
import { SchemaError } from '@erp/types';

export function parseOr400<T>(fn: (i: unknown) => T, input: unknown): T | Response {
  try {
    return fn(input);
  } catch (e) {
    if (e instanceof SchemaError) {
      return new Response(JSON.stringify({ error: 'validation_failed', issues: e.issues }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    throw e;
  }
}

// 從 Hono context 拿 userId(shortcut)
export function uid(c: { get: (k: 'user') => { sub: string } }): string {
  return c.get('user').sub;
}
