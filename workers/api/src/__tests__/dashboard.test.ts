// API Worker 整合測試的 placeholder
// 真正的整合測試需要 miniflare 模擬 D1,本倉庫先聚焦 vitest 純函數測試(在 @erp/core 內)
// 之後可改用 @cloudflare/vitest-pool-workers 跑這層
import { describe, it, expect } from 'vitest';

describe('routes shape', () => {
  it('routes module 應有預設匯出', async () => {
    const mod = await import('../routes.js');
    expect(mod.default).toBeDefined();
  });
});
