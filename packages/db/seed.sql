-- Phase 4 seed:一張範例八字(中性示例,請打開前端按「重算」補 chart_data_json)
-- birth_datetime 為中性示例,實際使用請替換為真實出生時間
INSERT OR REPLACE INTO `charts` (
  `id`, `user_id`, `type`, `name`, `birth_datetime`, `timezone`, `location`,
  `latitude`, `longitude`, `gender`, `chart_data_json`, `note`,
  `created_at`, `updated_at`
) VALUES (
  'seed-chart-bazi-001', 'legacy', 'bazi', '我(示例)',
  '1990-01-01T12:00:00.000Z', 'Asia/Taipei', '台北',
  25.033, 121.5654, 'male',
  '{}',
  '請至前端命理頁打開此命盤按「重新計算」補上 chart_data_json',
  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
);
