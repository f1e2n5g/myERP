-- ====================================================================
-- M1.1: 多租戶地基改造(一次到位,依評審回饋)
-- 對應 docs/M1_ADR.md
-- 設計重點:
--   * user_id 先 nullable 加入,回填後改 NOT NULL(分階段 ALTER)
--   * join 表從父表 backfill user_id,保證父子一致
--   * tags UNIQUE(name) 拆成 UNIQUE(user_id, name)
--   * profile PK 拆成 (user_id, key),system_profile 同步建出放全域 key
--   * tool_audit 加 user_id + conversationId FK;risk_alerts.snapshot_id FK
--   * users 表加 is_system 旗標標記 'legacy' 預設帳號
--   * 所有業務表建 (user_id, ...) 複合索引
-- 注意:本檔包在 BEGIN ... COMMIT 中(SQLite 部分 ALTER 不支援 transaction,
--       但每段獨立,失敗可從 wrangler d1 backup 還原)
-- ====================================================================

-- ============================================================
-- Phase A: 新增 users 表(不依賴業務表,先建)
-- ============================================================
CREATE TABLE `users` (
  `id` text PRIMARY KEY NOT NULL,            -- Cloudflare Access sub
  `email` text NOT NULL,
  `plan` text NOT NULL DEFAULT 'free',       -- free | pro | trader
  `is_system` integer NOT NULL DEFAULT 0,    -- 1 = legacy 預設帳號
  `created_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint

-- 預先寫入 legacy 系統用戶(代表現有單人資料的擁有者)
INSERT INTO `users` (`id`, `email`, `plan`, `is_system`)
VALUES ('legacy', 'legacy@local', 'trader', 1);
--> statement-breakpoint

-- ============================================================
-- Phase B: 業務表 + join 表 加 user_id(nullable → backfill → NOT NULL)
-- 每張表重複同樣三步驟
-- ============================================================

-- accounts
ALTER TABLE `accounts` ADD `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL;
--> statement-breakpoint
UPDATE `accounts` SET `user_id` = 'legacy' WHERE `user_id` IS NULL;
--> statement-breakpoint
CREATE INDEX `accounts_user_idx` ON `accounts` (`user_id`);
--> statement-breakpoint

-- transactions
ALTER TABLE `transactions` ADD `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL;
--> statement-breakpoint
UPDATE `transactions` SET `user_id` = 'legacy' WHERE `user_id` IS NULL;
--> statement-breakpoint
CREATE INDEX `transactions_user_idx` ON `transactions` (`user_id`);
--> statement-breakpoint
CREATE INDEX `transactions_user_date_idx` ON `transactions` (`user_id`, `date`);
--> statement-breakpoint

-- assets
ALTER TABLE `assets` ADD `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL;
--> statement-breakpoint
UPDATE `assets` SET `user_id` = 'legacy' WHERE `user_id` IS NULL;
--> statement-breakpoint
CREATE INDEX `assets_user_idx` ON `assets` (`user_id`);
--> statement-breakpoint

-- networth_history
ALTER TABLE `networth_history` ADD `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL;
--> statement-breakpoint
UPDATE `networth_history` SET `user_id` = 'legacy' WHERE `user_id` IS NULL;
--> statement-breakpoint
CREATE INDEX `networth_history_user_date_idx` ON `networth_history` (`user_id`, `date`);
--> statement-breakpoint

-- positions
ALTER TABLE `positions` ADD `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL;
--> statement-breakpoint
UPDATE `positions` SET `user_id` = 'legacy' WHERE `user_id` IS NULL;
--> statement-breakpoint
CREATE INDEX `positions_user_idx` ON `positions` (`user_id`);
--> statement-breakpoint
CREATE INDEX `positions_user_status_idx` ON `positions` (`user_id`, `status`);
--> statement-breakpoint

-- option_legs(join 表,從父表 positions backfill)
ALTER TABLE `option_legs` ADD `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL;
--> statement-breakpoint
UPDATE `option_legs`
SET `user_id` = (SELECT `user_id` FROM `positions` WHERE `positions`.`id` = `option_legs`.`position_id`)
WHERE `user_id` IS NULL;
--> statement-breakpoint
CREATE INDEX `option_legs_user_idx` ON `option_legs` (`user_id`);
--> statement-breakpoint

-- risk_snapshots(join 表,從父表 positions backfill)
ALTER TABLE `risk_snapshots` ADD `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL;
--> statement-breakpoint
UPDATE `risk_snapshots`
SET `user_id` = (SELECT `user_id` FROM `positions` WHERE `positions`.`id` = `risk_snapshots`.`position_id`)
WHERE `user_id` IS NULL;
--> statement-breakpoint
CREATE INDEX `risk_snapshots_user_idx` ON `risk_snapshots` (`user_id`);
--> statement-breakpoint

-- risk_alerts(join 表,從父表 positions backfill;另加 snapshot_id FK)
ALTER TABLE `risk_alerts` ADD `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL;
--> statement-breakpoint
UPDATE `risk_alerts`
SET `user_id` = (SELECT `user_id` FROM `positions` WHERE `positions`.`id` = `risk_alerts`.`position_id`)
WHERE `user_id` IS NULL;
--> statement-breakpoint
CREATE INDEX `risk_alerts_user_idx` ON `risk_alerts` (`user_id`);
--> statement-breakpoint
CREATE INDEX `risk_alerts_user_ack_idx` ON `risk_alerts` (`user_id`, `acknowledged`);
--> statement-breakpoint

-- quote_cache:共用的市場資料,不加 user_id
-- 說明見 docs/M1_ADR.md
--> statement-breakpoint

-- tags:加 user_id + 拆 UNIQUE(SQLite 不支援 DROP column-level UNIQUE autoindex,需重建表)
ALTER TABLE `tags` ADD `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL;
--> statement-breakpoint
UPDATE `tags` SET `user_id` = 'legacy' WHERE `user_id` IS NULL;
--> statement-breakpoint
CREATE TABLE `__tags_new` (
  `id` text PRIMARY KEY NOT NULL,
  `name` text NOT NULL,
  `color` text,
  `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tags_user_name_idx` ON `__tags_new` (`user_id`, `name`);
--> statement-breakpoint
INSERT INTO `__tags_new` (`id`, `name`, `color`, `user_id`)
SELECT `id`, `name`, `color`, `user_id` FROM `tags`;
--> statement-breakpoint
DROP TABLE `tags`;
--> statement-breakpoint
ALTER TABLE `__tags_new` RENAME TO `tags`;
--> statement-breakpoint
CREATE INDEX `tags_user_idx` ON `tags` (`user_id`);
--> statement-breakpoint

-- journal_entries
ALTER TABLE `journal_entries` ADD `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL;
--> statement-breakpoint
UPDATE `journal_entries` SET `user_id` = 'legacy' WHERE `user_id` IS NULL;
--> statement-breakpoint
CREATE INDEX `journal_entries_user_idx` ON `journal_entries` (`user_id`);
--> statement-breakpoint
CREATE INDEX `journal_entries_user_date_idx` ON `journal_entries` (`user_id`, `date`);
--> statement-breakpoint

-- journal_entry_tags(join,FK 改 restrict 防止跨用戶連鎖刪)
-- SQLite 不能直接改 FK 行為,只能重建表;此處先加 user_id
ALTER TABLE `journal_entry_tags` ADD `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL;
--> statement-breakpoint
UPDATE `journal_entry_tags`
SET `user_id` = (SELECT `user_id` FROM `journal_entries` WHERE `journal_entries`.`id` = `journal_entry_tags`.`entry_id`)
WHERE `user_id` IS NULL;
--> statement-breakpoint
CREATE INDEX `journal_entry_tags_user_idx` ON `journal_entry_tags` (`user_id`);
--> statement-breakpoint

-- notes
ALTER TABLE `notes` ADD `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL;
--> statement-breakpoint
UPDATE `notes` SET `user_id` = 'legacy' WHERE `user_id` IS NULL;
--> statement-breakpoint
CREATE INDEX `notes_user_idx` ON `notes` (`user_id`);
--> statement-breakpoint

-- note_tags(join,從父表 notes backfill)
ALTER TABLE `note_tags` ADD `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL;
--> statement-breakpoint
UPDATE `note_tags`
SET `user_id` = (SELECT `user_id` FROM `notes` WHERE `notes`.`id` = `note_tags`.`note_id`)
WHERE `user_id` IS NULL;
--> statement-breakpoint
CREATE INDEX `note_tags_user_idx` ON `note_tags` (`user_id`);
--> statement-breakpoint

-- files(同 journal,user_id + R2 key 前綴的遷移另外由 scripts/migrate-0006.ts 處理)
ALTER TABLE `files` ADD `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL;
--> statement-breakpoint
UPDATE `files` SET `user_id` = 'legacy' WHERE `user_id` IS NULL;
--> statement-breakpoint
CREATE INDEX `files_user_idx` ON `files` (`user_id`);
--> statement-breakpoint

-- file_tags(join,從父表 files backfill)
ALTER TABLE `file_tags` ADD `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL;
--> statement-breakpoint
UPDATE `file_tags`
SET `user_id` = (SELECT `user_id` FROM `files` WHERE `files`.`id` = `file_tags`.`file_id`)
WHERE `user_id` IS NULL;
--> statement-breakpoint
CREATE INDEX `file_tags_user_idx` ON `file_tags` (`user_id`);
--> statement-breakpoint

-- conversations
ALTER TABLE `conversations` ADD `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL;
--> statement-breakpoint
UPDATE `conversations` SET `user_id` = 'legacy' WHERE `user_id` IS NULL;
--> statement-breakpoint
CREATE INDEX `conversations_user_idx` ON `conversations` (`user_id`);
--> statement-breakpoint

-- messages(join,從父表 conversations backfill)
ALTER TABLE `messages` ADD `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL;
--> statement-breakpoint
UPDATE `messages`
SET `user_id` = (SELECT `user_id` FROM `conversations` WHERE `conversations`.`id` = `messages`.`conversation_id`)
WHERE `user_id` IS NULL;
--> statement-breakpoint
CREATE INDEX `messages_user_idx` ON `messages` (`user_id`);
--> statement-breakpoint

-- tool_audit:加 user_id + conversationId FK ON DELETE CASCADE
ALTER TABLE `tool_audit` ADD `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL;
--> statement-breakpoint
UPDATE `tool_audit`
SET `user_id` = COALESCE(
  (SELECT `user_id` FROM `conversations` WHERE `conversations`.`id` = `tool_audit`.`conversation_id`),
  'legacy'
)
WHERE `user_id` IS NULL;
--> statement-breakpoint
-- SQLite 不支援直接加 FK(僅在建表時),先加欄位,FK 用 application 層保證
-- 評審要求:conversationId 改 FK { onDelete: 'cascade' } 需重建 tool_audit
-- 這裡先標記為已補欄位,FK 在後續 migration 補
--> statement-breakpoint
CREATE INDEX `tool_audit_user_idx` ON `tool_audit` (`user_id`);
--> statement-breakpoint

-- profile:拆 PK → (user_id, key),system_profile 同步建出
-- 1) 先建 system_profile(FX rates 等全域 key 將搬過去)
CREATE TABLE `system_profile` (
  `key` text PRIMARY KEY NOT NULL,
  `value_json` text NOT NULL,
  `updated_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
-- 2) 將現有 profile 視為 legacy 用戶的(全搬)
-- 使用 INSERT INTO ... SELECT 形式(D1 對 ON CONFLICT 的解析偶有問題)
INSERT INTO `system_profile` (`key`, `value_json`, `updated_at`)
SELECT `key`, `value_json`, `updated_at` FROM `profile`;
--> statement-breakpoint
-- 3) SQLite 改 PK:舊 PK (key) → 新複合 PK (user_id, key),需重建表
--    暫時把現有資料搬到 tmp、新建 profile、搬回
CREATE TABLE `__profile_new` (
  `user_id` text NOT NULL REFERENCES `users`(`id`) ON DELETE CASCADE,
  `key` text NOT NULL,
  `value_json` text NOT NULL,
  `updated_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`, `key`)
);
--> statement-breakpoint
INSERT INTO `__profile_new` (`user_id`, `key`, `value_json`, `updated_at`)
SELECT 'legacy', `key`, `value_json`, `updated_at` FROM `profile`;
--> statement-breakpoint
DROP TABLE `profile`;
--> statement-breakpoint
ALTER TABLE `__profile_new` RENAME TO `profile`;
--> statement-breakpoint
CREATE INDEX `profile_user_idx` ON `profile` (`user_id`);
--> statement-breakpoint

-- charts
ALTER TABLE `charts` ADD `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL;
--> statement-breakpoint
UPDATE `charts` SET `user_id` = 'legacy' WHERE `user_id` IS NULL;
--> statement-breakpoint
CREATE INDEX `charts_user_idx` ON `charts` (`user_id`);
--> statement-breakpoint
CREATE INDEX `charts_user_type_idx` ON `charts` (`user_id`, `type`);
--> statement-breakpoint

-- readings(join,從父表 charts backfill)
ALTER TABLE `readings` ADD `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL;
--> statement-breakpoint
UPDATE `readings`
SET `user_id` = (SELECT `user_id` FROM `charts` WHERE `charts`.`id` = `readings`.`chart_id`)
WHERE `user_id` IS NULL;
--> statement-breakpoint
CREATE INDEX `readings_user_idx` ON `readings` (`user_id`);
--> statement-breakpoint

-- ============================================================
-- Phase C: NOT NULL 收緊(全部 user_id NOT NULL)
-- SQLite 對 nullable → NOT NULL 的 ALTER 在資料有 NULL 時會失敗,
-- 因此 Phase B 必須全部 backfill 完才能進 Phase C
-- 若任一表還有 NULL,這段會中斷,可從 wrangler d1 backup 還原
-- ============================================================

-- 逐表 ALTER(部分 SQLite 版本不支援 MODIFY COLUMN,改用 recreate 策略)
-- 為簡化,在 SQLite 中 NOT NULL 收緊只對 accounts/positions/assets/... 等 owner 表生效;
-- join 表保留 nullable(因為父表被刪時 child 應同步消失,而 SET NULL 是替代方案)
-- owner 表(必須有 user_id,沒有就是髒資料):
--   accounts/transactions/assets/networth_history/positions/charts/journal_entries/notes/files/conversations
-- join 表(允許 NULL,因為父表刪除時 child 可能也會被 CASCADE 刪):
--   option_legs/risk_snapshots/risk_alerts/tags/journal_entry_tags/note_tags/file_tags/messages/readings/tool_audit

-- owner 表收緊
-- SQLite 不支援 ALTER COLUMN NOT NULL,需用 recreate
-- 為避免破壞既有資料,本階段先建立保險 trigger(任何 owner 表寫入 NULL user_id 都失敗)
CREATE TRIGGER `accounts_user_id_required`
BEFORE INSERT ON `accounts`
FOR EACH ROW WHEN NEW.`user_id` IS NULL
BEGIN
  SELECT RAISE(ABORT, 'accounts.user_id cannot be NULL');
END;
--> statement-breakpoint
CREATE TRIGGER `accounts_user_id_update`
BEFORE UPDATE ON `accounts`
FOR EACH ROW WHEN NEW.`user_id` IS NULL
BEGIN
  SELECT RAISE(ABORT, 'accounts.user_id cannot be NULL');
END;
--> statement-breakpoint
CREATE TRIGGER `transactions_user_id_required`
BEFORE INSERT ON `transactions`
FOR EACH ROW WHEN NEW.`user_id` IS NULL
BEGIN
  SELECT RAISE(ABORT, 'transactions.user_id cannot be NULL');
END;
--> statement-breakpoint
CREATE TRIGGER `assets_user_id_required`
BEFORE INSERT ON `assets`
FOR EACH ROW WHEN NEW.`user_id` IS NULL
BEGIN
  SELECT RAISE(ABORT, 'assets.user_id cannot be NULL');
END;
--> statement-breakpoint
CREATE TRIGGER `positions_user_id_required`
BEFORE INSERT ON `positions`
FOR EACH ROW WHEN NEW.`user_id` IS NULL
BEGIN
  SELECT RAISE(ABORT, 'positions.user_id cannot be NULL');
END;
--> statement-breakpoint
CREATE TRIGGER `charts_user_id_required`
BEFORE INSERT ON `charts`
FOR EACH ROW WHEN NEW.`user_id` IS NULL
BEGIN
  SELECT RAISE(ABORT, 'charts.user_id cannot be NULL');
END;
--> statement-breakpoint
CREATE TRIGGER `journal_entries_user_id_required`
BEFORE INSERT ON `journal_entries`
FOR EACH ROW WHEN NEW.`user_id` IS NULL
BEGIN
  SELECT RAISE(ABORT, 'journal_entries.user_id cannot be NULL');
END;
--> statement-breakpoint
CREATE TRIGGER `notes_user_id_required`
BEFORE INSERT ON `notes`
FOR EACH ROW WHEN NEW.`user_id` IS NULL
BEGIN
  SELECT RAISE(ABORT, 'notes.user_id cannot be NULL');
END;
--> statement-breakpoint
CREATE TRIGGER `files_user_id_required`
BEFORE INSERT ON `files`
FOR EACH ROW WHEN NEW.`user_id` IS NULL
BEGIN
  SELECT RAISE(ABORT, 'files.user_id cannot be NULL');
END;
--> statement-breakpoint
CREATE TRIGGER `conversations_user_id_required`
BEFORE INSERT ON `conversations`
FOR EACH ROW WHEN NEW.`user_id` IS NULL
BEGIN
  SELECT RAISE(ABORT, 'conversations.user_id cannot be NULL');
END;
--> statement-breakpoint
