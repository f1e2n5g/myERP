-- ====================================================================
-- M2.3: networth_history 加 UNIQUE(user_id, date) 約束,避免 cron 重跑污染
-- M2.1: 預塞 fx_rates 預設值到 system_profile(若使用者還沒塞過)
-- 兩者都用 CREATE ... IF NOT EXISTS 模式(SQLite 對 IF NOT EXISTS on index 支援有限,
--     用 INSERT OR IGNORE 包裝以冪等)
-- ====================================================================

-- 1) UNIQUE 索引:cron 重跑時可刪舊再插
CREATE UNIQUE INDEX IF NOT EXISTS `networth_history_user_date_uniq`
  ON `networth_history` (`user_id`, `date`);
--> statement-breakpoint

-- 2) 預塞 fx_rates 預設值(僅當 system_profile 沒有這個 key 才寫)
INSERT OR IGNORE INTO `system_profile` (`key`, `value_json`, `updated_at`)
VALUES (
  'fx.rates.v1',
  '{"TWD":1,"USD":32.0,"JPY":0.21,"EUR":35.0,"HKD":4.1,"GBP":41.0}',
  CURRENT_TIMESTAMP
);
--> statement-breakpoint
