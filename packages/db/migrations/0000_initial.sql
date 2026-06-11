CREATE TABLE `accounts` (
  `id` text PRIMARY KEY NOT NULL,
  `name` text NOT NULL,
  `bank` text,
  `currency` text NOT NULL,
  `type` text NOT NULL,
  `balance` real DEFAULT 0 NOT NULL,
  `is_archived` integer DEFAULT 0 NOT NULL,
  `created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
  `updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE INDEX `accounts_archived_idx` ON `accounts` (`is_archived`);
--> statement-breakpoint
CREATE TABLE `transactions` (
  `id` text PRIMARY KEY NOT NULL,
  `account_id` text NOT NULL,
  `date` text NOT NULL,
  `amount` real NOT NULL,
  `currency` text NOT NULL,
  `direction` text NOT NULL,
  `category` text NOT NULL,
  `merchant` text,
  `note` text,
  `created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
  FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `tx_account_idx` ON `transactions` (`account_id`);
--> statement-breakpoint
CREATE INDEX `tx_date_idx` ON `transactions` (`date`);
--> statement-breakpoint
CREATE TABLE `assets` (
  `id` text PRIMARY KEY NOT NULL,
  `name` text NOT NULL,
  `category` text NOT NULL,
  `cost` real DEFAULT 0 NOT NULL,
  `acquired_at` text,
  `current_value` real NOT NULL,
  `note` text,
  `created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
  `updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE INDEX `assets_category_idx` ON `assets` (`category`);
--> statement-breakpoint
CREATE TABLE `networth_history` (
  `id` text PRIMARY KEY NOT NULL,
  `date` text NOT NULL,
  `total_value` real NOT NULL,
  `breakdown_json` text NOT NULL,
  `created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
