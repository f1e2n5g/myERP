-- Phase 4: 命理 - 命盤/解讀
CREATE TABLE `charts` (
  `id` text PRIMARY KEY NOT NULL,
  `type` text NOT NULL, -- bazi | ziwei | astrology
  `name` text NOT NULL,
  `birth_datetime` text NOT NULL,
  `timezone` text DEFAULT 'Asia/Taipei' NOT NULL,
  `location` text,
  `latitude` real,
  `longitude` real,
  `gender` text DEFAULT 'male' NOT NULL,
  `chart_data_json` text NOT NULL,
  `note` text,
  `created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
  `updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE INDEX `charts_type_idx` ON `charts` (`type`);
--> statement-breakpoint
CREATE TABLE `readings` (
  `id` text PRIMARY KEY NOT NULL,
  `chart_id` text NOT NULL,
  `scope` text NOT NULL, -- natal | decade | yearly | monthly | daily | question
  `period` text,
  `title` text NOT NULL,
  `interpretation_md` text NOT NULL,
  `model_used` text,
  `created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
  FOREIGN KEY (`chart_id`) REFERENCES `charts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `readings_chart_idx` ON `readings` (`chart_id`);
--> statement-breakpoint
CREATE INDEX `readings_scope_idx` ON `readings` (`scope`);
