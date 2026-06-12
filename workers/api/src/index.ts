// 對外 entry: /api/* 走 Hono,其餘走 Static Assets(SPA fallback)
// 顯式分支:避免 routes.ts 頂層的 cors/auth/rateLimit middleware 對靜態檔案請求也跑
import app from './routes.js';
import type { Env } from './types.js';
import { runScheduledSync } from './sync.js';
import { runRepush } from './cron/repush.js';

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      return app.fetch(request, env, ctx);
    }
    return env.ASSETS.fetch(request);
  },

  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runScheduledSync(env, ctx));
    ctx.waitUntil(runRepush(env));
  },
};
