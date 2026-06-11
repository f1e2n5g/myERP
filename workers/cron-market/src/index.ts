// cron-market: 盤中自動跑風控
// 邏輯直接內嵌(避免跨 Worker 呼叫 API 的額外延遲與失敗模式)
// 之後若 cron 與 api Worker 分開部署,改為 fetch api Worker 即可

import { runRiskCheckForAll } from '../../api/src/risk.js';

export interface Env {
  DB: D1Database;
}

export default {
  // 排程觸發
  async scheduled(
    event: ScheduledController,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<void> {
    console.log(`[cron-market] tick at ${new Date().toISOString()}`);
    try {
      const result = await runRiskCheckForAll(env.DB);
      console.log(
        `[cron-market] positions=${result.positions} snapshots=${result.snapshots} alerts=${result.alerts}`,
      );
      if (result.errors.length > 0) {
        console.warn(`[cron-market] errors: ${result.errors.join('; ')}`);
      }
    } catch (e) {
      console.error(`[cron-market] fatal: ${String(e)}`);
    }
  },

  // 手動觸發(方便本機測試與 dashboard 按鈕)
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/run') {
      const result = await runRiskCheckForAll(env.DB);
      return Response.json({ ok: true, data: result });
    }
    return new Response('cron-market worker', { status: 200 });
  },
};
