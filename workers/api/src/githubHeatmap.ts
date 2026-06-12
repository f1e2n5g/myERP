// ⑤ 百日衝刺:GitHub 提交熱力圖(接真實 GitHub API)
//  - 有設 GITHUB_TOKEN → 用 GraphQL contributionsCollection(完整貢獻日曆)
//  - 沒 token → 退回公開 REST events(近 90 天 Push/PR/commit 事件,免授權但有限)
import type { Env } from './types.js';

export interface HeatmapDay {
  date: string; // YYYY-MM-DD
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface GithubHeatmap {
  username: string;
  source: 'graphql' | 'events';
  totalContributions: number;
  days: HeatmapDay[];
}

function levelOf(count: number): HeatmapDay['level'] {
  if (count <= 0) return 0;
  if (count < 3) return 1;
  if (count < 6) return 2;
  if (count < 10) return 3;
  return 4;
}

const UA = 'personal-erp/1.0 (+cloudflare-worker)';

async function viaGraphql(username: string, token: string): Promise<GithubHeatmap> {
  const query = `query($login:String!){user(login:$login){contributionsCollection{contributionCalendar{totalContributions weeks{contributionDays{date contributionCount}}}}}}`;
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': UA },
    body: JSON.stringify({ query, variables: { login: username } }),
  });
  if (!res.ok) throw new Error(`github graphql ${res.status}: ${(await res.text()).slice(0, 160)}`);
  const json = (await res.json()) as {
    data?: { user?: { contributionsCollection?: { contributionCalendar?: { totalContributions: number; weeks: Array<{ contributionDays: Array<{ date: string; contributionCount: number }> }> } } } };
    errors?: Array<{ message: string }>;
  };
  if (json.errors?.length) throw new Error(`github graphql: ${json.errors[0]!.message}`);
  const cal = json.data?.user?.contributionsCollection?.contributionCalendar;
  if (!cal) throw new Error('github graphql: user not found');
  const days: HeatmapDay[] = [];
  for (const w of cal.weeks) {
    for (const d of w.contributionDays) {
      days.push({ date: d.date, count: d.contributionCount, level: levelOf(d.contributionCount) });
    }
  }
  return { username, source: 'graphql', totalContributions: cal.totalContributions, days };
}

async function viaEvents(username: string, token?: string): Promise<GithubHeatmap> {
  const headers: Record<string, string> = { 'User-Agent': UA, Accept: 'application/vnd.github+json' };
  if (token) headers.Authorization = `bearer ${token}`;
  const res = await fetch(`https://api.github.com/users/${encodeURIComponent(username)}/events?per_page=100`, { headers });
  if (!res.ok) throw new Error(`github events ${res.status}: ${(await res.text()).slice(0, 160)}`);
  const events = (await res.json()) as Array<{ type: string; created_at: string; payload?: { commits?: unknown[]; size?: number } }>;
  const byDate = new Map<string, number>();
  for (const e of events) {
    const date = e.created_at.slice(0, 10);
    const weight = e.type === 'PushEvent' ? (e.payload?.commits?.length ?? e.payload?.size ?? 1) : 1;
    byDate.set(date, (byDate.get(date) ?? 0) + weight);
  }
  // 補滿近 90 天(含 0 貢獻日),讓熱力圖連續
  const days: HeatmapDay[] = [];
  let total = 0;
  const today = new Date();
  for (let i = 89; i >= 0; i--) {
    const d = new Date(today.getTime() - i * 86400000);
    const date = d.toISOString().slice(0, 10);
    const count = byDate.get(date) ?? 0;
    total += count;
    days.push({ date, count, level: levelOf(count) });
  }
  return { username, source: 'events', totalContributions: total, days };
}

export async function fetchGithubHeatmap(env: Env, username: string): Promise<GithubHeatmap> {
  const token = env.GITHUB_TOKEN;
  if (token) {
    try {
      return await viaGraphql(username, token);
    } catch (e) {
      console.warn(`[github] graphql failed, fallback to events: ${String(e)}`);
    }
  }
  return viaEvents(username, token);
}
