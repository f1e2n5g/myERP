// Cloudflare Worker 環境型別
export interface Env {
  DB: D1Database;
  DIARY_DB?: D1Database;
  DIARY_OWNER_USER_ID?: string;
  KV: KVNamespace;
  CACHE?: KVNamespace;
  STORAGE?: R2Bucket;
  // Diary sync R2 bindings
  DIARY_R2?: R2Bucket;
  ERP_R2?: R2Bucket;
  AI?: Ai;
  MEMORY?: Vectorize;
  // Workers Static Assets(SPA)
  ASSETS: Fetcher;
  ENVIRONMENT?: string;
  ALLOWED_ORIGINS?: string;
  // M1.2: Cloudflare Access JWT
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  ALLOW_DEV_AUTH?: string;
  // AI 助理
  ANTHROPIC_API_KEY?: string;
  ANTHROPIC_MODEL?: string;
  MINIMAX_API_KEY?: string;
  MINIMAX_BASE_URL?: string;
  MINIMAX_MODEL?: string;
  // ⑤ 百日衝刺:GitHub 貢獻熱力圖(GraphQL 需要 token)
  GITHUB_TOKEN?: string;
  // M3: Stripe billing
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_PRICE_PRO?: string;
  STRIPE_PRICE_TRADER?: string;
}
