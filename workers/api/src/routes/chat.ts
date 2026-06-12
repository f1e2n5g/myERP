// Phase 5: AI 助理(對話/訊息/chat/confirm)
import { Hono } from 'hono';
import * as assistant from '../assistant.js';
import { parseChatRequest } from '@erp/types';
import { parseOr400, uid } from './_helpers.js';
import type { Env } from '../types.js';
import type { AuthVariables } from '../middleware/auth.js';

const app = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

app.get('/api/chat/conversations', async (c) => {
  const data = await assistant.listConversations(c.env.DB, uid(c));
  return c.json({ data });
});

app.get('/api/chat/conversations/:id/messages', async (c) => {
  const userId = uid(c);
  const data = await assistant.getMessages(c.env.DB, userId, c.req.param('id'));
  return c.json({ data });
});

app.post('/api/chat', async (c) => {
  const userId = uid(c);
  const parsed = parseOr400(parseChatRequest, await c.req.json());
  if (parsed instanceof Response) return parsed;
  try {
    const result = await assistant.chat(c.env, parsed, userId);
    return c.json({ data: result });
  } catch (e) {
    return c.json({ error: String(e) }, 500);
  }
});

// Phase 5.5: AI 工具確認/拒絕
app.post('/api/chat/confirm', async (c) => {
  const userId = uid(c);
  const body = await c.req.json<{ token: string; approved: boolean }>();
  if (!body.token) return c.json({ ok: false, error: 'missing token' }, 400);
  const result = await assistant.confirmTool(c.env, userId, body.token, body.approved);
  return c.json({ ok: true, data: result });
});

export default app;
