-- Phase 3: 日誌、知識、檔案
CREATE TABLE `tags` (
  `id` text PRIMARY KEY NOT NULL,
  `name` text NOT NULL UNIQUE,
  `color` text
);
--> statement-breakpoint
CREATE TABLE `journal_entries` (
  `id` text PRIMARY KEY NOT NULL,
  `date` text NOT NULL,
  `content_md` text NOT NULL,
  `mood` integer,
  `weather` text,
  `created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
  `updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE INDEX `journal_date_idx` ON `journal_entries` (`date`);
--> statement-breakpoint
CREATE TABLE `journal_entry_tags` (
  `entry_id` text NOT NULL,
  `tag_id` text NOT NULL,
  FOREIGN KEY (`entry_id`) REFERENCES `journal_entries`(`id`) ON UPDATE no action ON DELETE cascade,
  FOREIGN KEY (`tag_id`) REFERENCES `tags`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `journal_tag_pk` ON `journal_entry_tags` (`entry_id`, `tag_id`);
--> statement-breakpoint
CREATE TABLE `notes` (
  `id` text PRIMARY KEY NOT NULL,
  `title` text NOT NULL,
  `content_md` text NOT NULL,
  `created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
  `updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE INDEX `notes_title_idx` ON `notes` (`title`);
--> statement-breakpoint
CREATE TABLE `note_tags` (
  `note_id` text NOT NULL,
  `tag_id` text NOT NULL,
  FOREIGN KEY (`note_id`) REFERENCES `notes`(`id`) ON UPDATE no action ON DELETE cascade,
  FOREIGN KEY (`tag_id`) REFERENCES `tags`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `note_tag_pk` ON `note_tags` (`note_id`, `tag_id`);
--> statement-breakpoint
CREATE TABLE `files` (
  `id` text PRIMARY KEY NOT NULL,
  `r2_key` text NOT NULL UNIQUE,
  `filename` text NOT NULL,
  `mime` text NOT NULL,
  `size` integer NOT NULL,
  `linked_module` text,
  `linked_id` text,
  `created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE INDEX `files_module_idx` ON `files` (`linked_module`, `linked_id`);
--> statement-breakpoint
CREATE TABLE `file_tags` (
  `file_id` text NOT NULL,
  `tag_id` text NOT NULL,
  FOREIGN KEY (`file_id`) REFERENCES `files`(`id`) ON UPDATE no action ON DELETE cascade,
  FOREIGN KEY (`tag_id`) REFERENCES `tags`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `file_tag_pk` ON `file_tags` (`file_id`, `tag_id`);
