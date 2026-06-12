-- ====================================================================
-- 0010 戰情指揮中心(Command Center)
-- 模組:① Dashboard 升級 ③ 玄學決策 ④ 關係經營 ⑤ 自我修煉 + 壯壯現金流
-- 所有業務表帶 user_id(多租戶不變式),FK ON DELETE SET NULL 與既有風格一致
-- ====================================================================

-- ① 里程碑 / 倒數 / 重要日期 / 關係時間軸
CREATE TABLE `milestones` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL,
  `title` text NOT NULL,
  `date` text NOT NULL,                       -- 目標日 YYYY-MM-DD
  `category` text NOT NULL DEFAULT 'other',   -- reunion|training|finance|relationship|cooldown|anniversary|other
  `icon` text,
  `pinned` integer NOT NULL DEFAULT 0,        -- 釘選到 Dashboard 倒數
  `note` text,
  `created_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE INDEX `milestones_user_idx` ON `milestones` (`user_id`);
--> statement-breakpoint
CREATE INDEX `milestones_user_date_idx` ON `milestones` (`user_id`, `date`);
--> statement-breakpoint

-- ① 今日待辦關鍵任務(Top-3)
CREATE TABLE `tasks` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL,
  `title` text NOT NULL,
  `date` text NOT NULL,                       -- YYYY-MM-DD
  `done` integer NOT NULL DEFAULT 0,
  `priority` integer NOT NULL DEFAULT 0,      -- 數字越大越優先
  `note` text,
  `created_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE INDEX `tasks_user_date_idx` ON `tasks` (`user_id`, `date`);
--> statement-breakpoint

-- ⑤ 每日追蹤(每位 user 每日一列):水量/健身/體重體脂/能量情緒/補劑勾選
CREATE TABLE `daily_logs` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL,
  `date` text NOT NULL,                       -- YYYY-MM-DD
  `water_ml` integer NOT NULL DEFAULT 0,
  `workout_done` integer NOT NULL DEFAULT 0,
  `workout_part` text,                        -- chest|legs|back|...
  `weight_kg` real,
  `body_fat_pct` real,
  `energy` integer,                           -- 1-5
  `mood` integer,                             -- 1-5
  `supplements_json` text NOT NULL DEFAULT '[]', -- [{ "name": "護肝片", "done": true }]
  `note` text,
  `created_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE UNIQUE INDEX `daily_logs_user_date_uniq` ON `daily_logs` (`user_id`, `date`);
--> statement-breakpoint

-- ⑤ 紀律計數器:NoFap / 連續打卡 / 物理冷卻
CREATE TABLE `streaks` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL,
  `key` text NOT NULL,                        -- nofap|checkin|cold_shower|custom
  `label` text NOT NULL,
  `start_date` text NOT NULL,                 -- 目前連續起算日 YYYY-MM-DD
  `best_days` integer NOT NULL DEFAULT 0,
  `last_reset_date` text,
  `note` text,
  `created_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE INDEX `streaks_user_idx` ON `streaks` (`user_id`);
--> statement-breakpoint

-- ②④ 提醒:補劑/保費/帳單/關心/重要日期(target_person 區分本人與壯壯)
CREATE TABLE `reminders` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL,
  `title` text NOT NULL,
  `type` text NOT NULL DEFAULT 'other',       -- supplement|premium|bill|care|important_date|other
  `cadence` text NOT NULL DEFAULT 'once',     -- daily|weekly|monthly|once
  `due_date` text,                            -- once/年度錨點 YYYY-MM-DD
  `target_person` text NOT NULL DEFAULT 'self', -- self|zhuang
  `last_done_date` text,
  `active` integer NOT NULL DEFAULT 1,
  `note` text,
  `created_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE INDEX `reminders_user_active_idx` ON `reminders` (`user_id`, `active`);
--> statement-breakpoint

-- ② 固定支出:保費時間軸/月度固定開銷/跨海匯款(target_person 區分)
CREATE TABLE `fixed_expenses` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL,
  `name` text NOT NULL,
  `amount` real NOT NULL,
  `currency` text NOT NULL DEFAULT 'TWD',
  `cadence` text NOT NULL DEFAULT 'monthly',  -- monthly|quarterly|yearly|once
  `category` text NOT NULL DEFAULT 'other',   -- insurance|rent|subscription|remittance|utility|other
  `due_day` integer,                          -- 每月幾號(monthly)
  `next_due_date` text,                       -- 下次到期 YYYY-MM-DD
  `target_person` text NOT NULL DEFAULT 'self',
  `active` integer NOT NULL DEFAULT 1,
  `note` text,
  `created_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE INDEX `fixed_expenses_user_active_idx` ON `fixed_expenses` (`user_id`, `active`);
--> statement-breakpoint

-- ③ 決策日誌 + 事後驗證(AI 評分)
CREATE TABLE `decisions` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL,
  `title` text NOT NULL,
  `date` text NOT NULL,
  `rational_md` text NOT NULL DEFAULT '',     -- 理性分析
  `mystical_md` text NOT NULL DEFAULT '',     -- 命理依據
  `choice` text NOT NULL DEFAULT '',
  `expected_outcome` text NOT NULL DEFAULT '',
  `status` text NOT NULL DEFAULT 'pending',   -- pending|verified
  `actual_outcome` text,
  `accuracy_score` integer,                   -- 0-100(AI 評)
  `ai_review_md` text,
  `reviewed_at` text,
  `created_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE INDEX `decisions_user_date_idx` ON `decisions` (`user_id`, `date`);
--> statement-breakpoint

-- ⑤ 百日衝刺目標(證照/GitHub/Python 里程碑)
CREATE TABLE `sprint_goals` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL,
  `title` text NOT NULL,
  `category` text NOT NULL DEFAULT 'other',   -- cert|github|python|fitness|other
  `target_date` text,
  `progress` integer NOT NULL DEFAULT 0,      -- 0-100
  `status` text NOT NULL DEFAULT 'active',    -- active|done|paused
  `note` text,
  `created_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE INDEX `sprint_goals_user_idx` ON `sprint_goals` (`user_id`);
--> statement-breakpoint

-- 壯壯專區現金流(簡化版帳本:收入/支出 → 餘額由 opening + 累計推算)
CREATE TABLE `partner_ledger` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL,
  `date` text NOT NULL,
  `direction` text NOT NULL,                  -- income|expense
  `amount` real NOT NULL,
  `currency` text NOT NULL DEFAULT 'TWD',
  `category` text NOT NULL DEFAULT 'other',
  `note` text,
  `created_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE INDEX `partner_ledger_user_date_idx` ON `partner_ledger` (`user_id`, `date`);
--> statement-breakpoint

-- ④ 關心訊息草稿庫
CREATE TABLE `care_messages` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL,
  `content` text NOT NULL,
  `category` text NOT NULL DEFAULT 'general', -- morning|night|comfort|flirt|general
  `used_count` integer NOT NULL DEFAULT 0,
  `last_used_at` text,
  `created_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE INDEX `care_messages_user_idx` ON `care_messages` (`user_id`);
