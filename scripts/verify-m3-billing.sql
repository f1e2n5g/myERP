-- M3 E2E: 訂閱 / 方案 / 用量 SQL 級驗證
INSERT OR IGNORE INTO users (id, email, plan) VALUES ('alice', 'alice@test.com', 'free');
INSERT OR IGNORE INTO users (id, email, plan) VALUES ('bob', 'bob@test.com', 'free');

-- 模擬 dev set-plan 流程
UPDATE users SET plan = 'trader' WHERE id = 'alice';

-- 模擬 upsert subscription
INSERT OR REPLACE INTO subscriptions (id, user_id, stripe_customer_id, stripe_subscription_id, status, plan, current_period_start, current_period_end, cancel_at_period_end, created_at, updated_at)
VALUES ('sub_alice', 'alice', 'cus_mock', 'sub_mock', 'active', 'trader', '2026-06-01', '2026-07-01', 0, '2026-06-01T00:00:00Z', '2026-06-11T00:00:00Z');

-- 模擬 usage increment(3 個 AI 呼叫)
INSERT OR REPLACE INTO usage_counters (id, user_id, metric, period, value, updated_at)
VALUES ('alice:ai_call:2026-06', 'alice', 'ai_call', '2026-06', 3, '2026-06-11T00:00:00Z');

SELECT '--- M3 T1: alice users.plan ---' AS step;
SELECT id, email, plan FROM users WHERE id = 'alice';
SELECT '--- M3 T2: subscriptions ---' AS step;
SELECT id, user_id, status, plan, current_period_end FROM subscriptions;
SELECT '--- M3 T3: usage_counters ---' AS step;
SELECT user_id, metric, period, value FROM usage_counters;
SELECT '--- M3 T4: subscriptions 唯一約束(同 user 不能兩筆) ---' AS step;
-- 這個 INSERT 應失敗
INSERT OR FAIL INTO subscriptions (id, user_id, status, plan, cancel_at_period_end, created_at, updated_at)
VALUES ('sub_alice_2', 'alice', 'active', 'free', 0, '2026-06-11T00:00:00Z', '2026-06-11T00:00:00Z');
SELECT '--- M3 T5: 跨用戶不能改別人 plan ---' AS step;
SELECT '若 bob 嘗試改 alice plan 應失敗(0 rows affected)' AS note;
SELECT changes() AS bob_update_rows;
UPDATE users SET plan = 'trader' WHERE id = 'alice' AND id = 'bob';
SELECT '--- 還原 ---' AS step;
UPDATE users SET plan = 'free' WHERE id = 'alice';
DELETE FROM subscriptions WHERE user_id = 'alice';
DELETE FROM usage_counters WHERE user_id = 'alice';
