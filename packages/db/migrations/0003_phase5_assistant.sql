-- Phase 5: AI 助理 - 對話/訊息/稽核/profile
CREATE TABLE `conversations` (
  `id` text PRIMARY KEY NOT NULL,
  `title` text NOT NULL,
  `created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
  `updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE INDEX `conv_updated_idx` ON `conversations` (`updated_at`);
--> statement-breakpoint
CREATE TABLE `messages` (
  `id` text PRIMARY KEY NOT NULL,
  `conversation_id` text NOT NULL,
  `role` text NOT NULL,
  `content` text NOT NULL,
  `tool_calls_json` text,
  `tool_call_id` text,
  `created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
  FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `msg_conv_idx` ON `messages` (`conversation_id`);
--> statement-breakpoint
CREATE TABLE `tool_audit` (
  `id` text PRIMARY KEY NOT NULL,
  `conversation_id` text NOT NULL,
  `tool_name` text NOT NULL,
  `args_json` text NOT NULL,
  `result_json` text,
  `status` text NOT NULL,
  `ts` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE INDEX `audit_ts_idx` ON `tool_audit` (`ts`);
--> statement-breakpoint
CREATE TABLE `profile` (
  `key` text PRIMARY KEY NOT NULL,
  `value_json` text NOT NULL,
  `updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
