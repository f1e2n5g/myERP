-- Seed system_profile.fx.rates.v1 with rates from user's CSV
DELETE FROM system_profile WHERE "key"='fx.rates.v1';
INSERT INTO system_profile ("key", value_json, created_at, updated_at)
VALUES (
  'fx.rates.v1',
  '{"TWD":1,"USD":31.6525,"USDT":31.6525,"JPY":0.21,"EUR":35,"HKD":4.0391,"GBP":41,"CNY":4.6735}',
  datetime('now'),
  datetime('now')
);
SELECT "key", value_json FROM system_profile WHERE "key"='fx.rates.v1';
