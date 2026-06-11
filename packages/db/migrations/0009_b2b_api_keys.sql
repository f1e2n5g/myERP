-- ====================================================================
-- M5.2: B2B API keys + usage counters
-- 與 SaaS 個人用戶完全分離(b2b_api_keys 不引用 users 表)
-- key_hash 為 SHA-256(full_key);key_prefix 為前 8 碼,顯示用
-- ====================================================================

CREATE TABLE `b2b_api_keys` (
  `id` text PRIMARY KEY NOT NULL,
  `customer_id` text NOT NULL,           -- 對應外部 CRM,不在 DB 內 FK
  `name` text NOT NULL,                  -- 客戶自訂識別名(e.g. "券商 POC key")
  `key_prefix` text NOT NULL,            -- 前 8 碼,顯示用
  `key_hash` text NOT NULL UNIQUE,       -- SHA-256 hex of full key
  `scopes_json` text NOT NULL DEFAULT '[]',  -- JSON array of allowed scopes
  `rate_limit_per_min` integer NOT NULL DEFAULT 600,
  `monthly_quota` integer NOT NULL DEFAULT 50000,
  `status` text NOT NULL DEFAULT 'active', -- active | disabled | revoked
  `last_used_at` text,
  `created_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `expires_at` text,
  `metadata_json` text NOT NULL DEFAULT '{}'
);
--> statement-breakpoint
CREATE INDEX `b2b_api_keys_customer_idx` ON `b2b_api_keys` (`customer_id`);
--> statement-breakpoint
CREATE INDEX `b2b_api_keys_status_idx` ON `b2b_api_keys` (`status`);
--> statement-breakpoint

CREATE TABLE `b2b_usage_counters` (
  `id` text PRIMARY KEY NOT NULL,
  `key_id` text NOT NULL REFERENCES `b2b_api_keys`(`id`) ON DELETE CASCADE,
  `metric` text NOT NULL,           -- call | token_estimate
  `period` text NOT NULL,           -- YYYY-MM
  `value` integer NOT NULL DEFAULT 0,
  `updated_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE UNIQUE INDEX `b2b_usage_counters_key_metric_period_uniq`
  ON `b2b_usage_counters` (`key_id`, `metric`, `period`);
--> statement-breakpoint
