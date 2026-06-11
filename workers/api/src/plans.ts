// M3.2: 三層方案定價與限制
// 設計:plan config 集中於此檔,rateLimit.ts 與 /api/plan 共用
export type Plan = 'free' | 'pro' | 'trader';

export interface PlanConfig {
  id: Plan;
  name: string;
  // NT$ 月費(M3.2 草案,實際價格 M3 部署前定)
  priceTwd: number;
  // 美元月費(美股/國際市場)
  priceUsd: number;
  // 每分鐘 rate limit
  ratePerMin: number;
  // 月用量上限
  monthlyLimits: {
    aiCall: number;     // AI 助理每月呼叫次數
    cronRun: number;    // cron 風控每月觸發次數
    quoteApi: number;   // 報價 API 月呼叫
    ragQuery: number;   // 語意搜尋月查詢
  };
  // 方案特色(給前端顯示)
  features: string[];
}

export const PLANS: Record<Plan, PlanConfig> = {
  free: {
    id: 'free',
    name: 'Free',
    priceTwd: 0,
    priceUsd: 0,
    ratePerMin: 60,
    monthlyLimits: {
      aiCall: 100,
      cronRun: 0,
      quoteApi: 200,
      ragQuery: 50,
    },
    features: [
      '1 帳戶群組',
      '記帳 + 淨值',
      'AI 助理每月 100 則',
      '無自動盯盤',
    ],
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    priceTwd: 149,
    priceUsd: 4.99,
    ratePerMin: 600,
    monthlyLimits: {
      aiCall: 2000,
      cronRun: 720,  // ~每日 24 次
      quoteApi: 5000,
      ragQuery: 500,
    },
    features: [
      '全模組',
      'Cron 風控盯盤',
      'AI 助理每月 2,000 則(公平使用)',
      '通知推播',
    ],
  },
  trader: {
    id: 'trader',
    name: 'Trader',
    priceTwd: 399,
    priceUsd: 12.99,
    ratePerMin: 2000,
    monthlyLimits: {
      aiCall: 10000,
      cronRun: 4320, // 每日 144 次
      quoteApi: 50000,
      ragQuery: 5000,
    },
    features: [
      '全模組',
      '期權風控進階(多策略、Greeks 儀表板、回測)',
      '即時報價',
      'API access',
      'AI 助理每月 10,000 則',
    ],
  },
};

export const PLAN_LIST: PlanConfig[] = [PLANS.free, PLANS.pro, PLANS.trader];

/** 從字串抓 plan(預設 free) */
export function parsePlan(s: string | null | undefined): Plan {
  if (s === 'pro' || s === 'trader') return s;
  return 'free';
}
