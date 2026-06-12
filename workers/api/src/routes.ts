// 頂層 Hono app:把每個領域的 sub-app 掛上
// 拆成 routes/<domain>.ts sub-app,每檔 100~200 行,各自只管該領域
// diary 鏡像路由由 diary/routes.ts 獨立 sub-app 處理
// B2B 獨立 auth 鏈(不掛 userId auth)
import { Hono } from 'hono';
import { authMiddleware, type AuthVariables } from './middleware/auth.js';
import { corsMiddleware } from './middleware/cors.js';
import { rateLimitMiddleware } from './middleware/rateLimit.js';
import type { Env } from './types.js';

import healthRoutes from './routes/health.js';
import billingRoutes from './routes/billing.js';
import accountsRoutes from './routes/accounts.js';
import transactionsRoutes from './routes/transactions.js';
import assetsRoutes from './routes/assets.js';
import positionsRoutes from './routes/positions.js';
import riskRoutes from './routes/risk.js';
import journalRoutes from './routes/journal.js';
import notesRoutes from './routes/notes.js';
import filesRoutes from './routes/files.js';
import chartsRoutes from './routes/charts.js';
import chatRoutes from './routes/chat.js';
import dashboardRoutes from './routes/dashboard.js';
import commandCenterRoutes from './routes/commandCenter.js';
import insuranceRoutes from './routes/insurance.js';
import holdingsRoutes from './routes/holdings.js';
import b2bRoutes from './routes/b2b.js';
import diaryRoutes from './diary/routes.js';

const app = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

// middleware 鏈:cors → auth(JWT / dev 雙閘)→ rate-limit
app.use('/*', corsMiddleware);
app.use('/*', authMiddleware);
app.use('/*', rateLimitMiddleware);

// 個人 SaaS 端點
app.route('/', healthRoutes);
app.route('/', billingRoutes);
app.route('/', accountsRoutes);
app.route('/', transactionsRoutes);
app.route('/', assetsRoutes);
app.route('/', positionsRoutes);
app.route('/', riskRoutes);
app.route('/', journalRoutes);
app.route('/', notesRoutes);
app.route('/', filesRoutes);
app.route('/', chartsRoutes);
app.route('/', chatRoutes);
app.route('/', dashboardRoutes);
app.route('/', commandCenterRoutes);
app.route('/', insuranceRoutes);
app.route('/', holdingsRoutes);

// 鏡像 + B2B
app.route('/api/diary', diaryRoutes);
app.route('/api/b2b', b2bRoutes);

// 全域錯誤處理
app.onError((err, c) => {
  const requestId = crypto.randomUUID();
  const errDetail = err instanceof Error ? err.message : String(err);
  const errStack = err instanceof Error ? err.stack : '';
  console.error(`[api error] ${requestId} ${c.req.method} ${c.req.path}: ${errDetail}\n${errStack}`);
  return c.json({ error: 'internal error', requestId, detail: errDetail }, 500);
});

export default app;
