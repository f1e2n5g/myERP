-- ====================================================================
-- M3.1: subscriptions + usage_counters 表
-- subscriptions:每位 user 最多一筆 active sub,FK 到 users
-- usage_counters:每 (user, metric, period) 一筆(period 為 YYYY-MM 字串)
-- ====================================================================

CREATE TABLE `subscriptions` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text NOT NULL REFERENCES `users`(`id`) ON DELETE CASCADE,
  `stripe_customer_id` text,
  `stripe_subscription_id` text,
  `status` text NOT NULL, -- trialing | active | past_due | canceled | incomplete
  `plan` text NOT NULL,   -- free | pro | trader
  `current_period_start` text,
  `current_period_end` text,
  `cancel_at_period_end` integer NOT NULL DEFAULT 0,
  `created_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE UNIQUE INDEX `subscriptions_user_uniq` ON `subscriptions` (`user_id`);
--> statement-breakpoint
CREATE INDEX `subscriptions_stripe_customer_idx` ON `subscriptions` (`stripe_customer_id`);
--> statement-breakpoint

CREATE TABLE `usage_counters` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text NOT NULL REFERENCES `users`(`id`) ON DELETE CASCADE,
  `metric` text NOT NULL,  -- ai_call | cron_run | quote_api | rag_query
  `period` text NOT NULL,  -- YYYY-MM
  `value` integer NOT NULL DEFAULT 0,
  `updated_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE UNIQUE INDEX `usage_counters_user_metric_period_uniq`
  ON `usage_counters` (`user_id`, `metric`, `period`);
--> statement-breakpoint
CREATE INDEX `usage_counters_period_idx` ON `usage_counters` (`period`);
