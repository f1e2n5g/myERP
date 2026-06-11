-- Phase 2: 期權部位、風險快照、告警、報價快取
CREATE TABLE `positions` (
  `id` text PRIMARY KEY NOT NULL,
  `symbol` text NOT NULL,
  `strategy` text NOT NULL,
  `status` text DEFAULT 'open' NOT NULL,
  `opened_at` text NOT NULL,
  `closed_at` text,
  `net_premium` real NOT NULL,
  `contracts` integer DEFAULT 1 NOT NULL,
  `underlying_price_at_open` real,
  `note` text,
  `created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE INDEX `positions_symbol_idx` ON `positions` (`symbol`);
--> statement-breakpoint
CREATE INDEX `positions_status_idx` ON `positions` (`status`);
--> statement-breakpoint
CREATE TABLE `option_legs` (
  `id` text PRIMARY KEY NOT NULL,
  `position_id` text NOT NULL,
  `leg_index` integer NOT NULL,
  `action` text NOT NULL,
  `option_type` text NOT NULL,
  `strike` real NOT NULL,
  `expiry` text NOT NULL,
  `premium` real NOT NULL,
  `quantity` integer DEFAULT 1 NOT NULL,
  FOREIGN KEY (`position_id`) REFERENCES `positions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `legs_position_idx` ON `option_legs` (`position_id`);
--> statement-breakpoint
CREATE TABLE `risk_snapshots` (
  `id` text PRIMARY KEY NOT NULL,
  `position_id` text NOT NULL,
  `ts` text NOT NULL,
  `underlying_price` real NOT NULL,
  `net_pnl` real NOT NULL,
  `margin_requirement` real DEFAULT 0 NOT NULL,
  `margin_ratio` real DEFAULT 0 NOT NULL,
  `dte` integer NOT NULL,
  `breached_rules` text DEFAULT '[]' NOT NULL,
  `legs_json` text NOT NULL,
  FOREIGN KEY (`position_id`) REFERENCES `positions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `snapshots_position_idx` ON `risk_snapshots` (`position_id`);
--> statement-breakpoint
CREATE INDEX `snapshots_ts_idx` ON `risk_snapshots` (`ts`);
--> statement-breakpoint
CREATE TABLE `risk_alerts` (
  `id` text PRIMARY KEY NOT NULL,
  `position_id` text NOT NULL,
  `ts` text NOT NULL,
  `severity` text NOT NULL,
  `rule` text NOT NULL,
  `message` text NOT NULL,
  `snapshot_id` text,
  `acknowledged` integer DEFAULT 0 NOT NULL,
  FOREIGN KEY (`position_id`) REFERENCES `positions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `alerts_position_idx` ON `risk_alerts` (`position_id`);
--> statement-breakpoint
CREATE INDEX `alerts_ts_idx` ON `risk_alerts` (`ts`);
--> statement-breakpoint
CREATE INDEX `alerts_ack_idx` ON `risk_alerts` (`acknowledged`);
--> statement-breakpoint
CREATE TABLE `quote_cache` (
  `symbol` text PRIMARY KEY NOT NULL,
  `price` real NOT NULL,
  `source` text NOT NULL,
  `ts` text NOT NULL,
  `raw` text
);
