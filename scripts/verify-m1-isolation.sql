-- M1.6 E2E: 多租戶隔離 SQL 級驗證
-- 這是 dev D1 file 的真實測試
INSERT OR IGNORE INTO users (id, email, plan) VALUES ('alice', 'alice@test.com', 'pro');
INSERT OR IGNORE INTO users (id, email, plan) VALUES ('bob', 'bob@test.com', 'free');

INSERT OR REPLACE INTO accounts (id, user_id, name, currency, type, balance, is_archived, created_at, updated_at)
VALUES
  ('acc-alice-1', 'alice', 'Alice A', 'USD', 'checking', 100, 0, '2026-06-11T00:00:00Z', '2026-06-11T00:00:00Z'),
  ('acc-alice-2', 'alice', 'Alice B', 'USD', 'savings', 200, 0, '2026-06-11T00:00:00Z', '2026-06-11T00:00:00Z'),
  ('acc-alice-3', 'alice', 'Alice C', 'USD', 'investment', 300, 0, '2026-06-11T00:00:00Z', '2026-06-11T00:00:00Z');
INSERT OR REPLACE INTO accounts (id, user_id, name, currency, type, balance, is_archived, created_at, updated_at)
VALUES ('acc-bob-1', 'bob', 'Bob A', 'TWD', 'checking', 50000, 0, '2026-06-11T00:00:00Z', '2026-06-11T00:00:00Z');

SELECT '--- alice accounts ---' AS step;
SELECT id, name, user_id FROM accounts WHERE user_id = 'alice';
SELECT '--- bob accounts ---' AS step;
SELECT id, name, user_id FROM accounts WHERE user_id = 'bob';
SELECT '--- bob 試圖讀 alice 帳戶(應 0) ---' AS step;
SELECT count(*) AS leak_count FROM accounts WHERE id = 'acc-alice-1' AND user_id = 'bob';
SELECT '--- EXPLAIN QUERY PLAN accounts WHERE user_id (用 user_id 索引) ---' AS step;
EXPLAIN QUERY PLAN SELECT * FROM accounts WHERE user_id = 'alice' AND is_archived = 0;
SELECT '--- EXPLAIN transactions (user_id, date) 複合索引 ---' AS step;
EXPLAIN QUERY PLAN SELECT * FROM transactions WHERE user_id = 'alice' AND date = '2026-06-11';
SELECT '--- EXPLAIN positions (user_id, status) 複合索引 ---' AS step;
EXPLAIN QUERY PLAN SELECT * FROM positions WHERE user_id = 'alice' AND status = 'open';
SELECT '--- EXPLAIN journal_entries (user_id, date) 複合索引 ---' AS step;
EXPLAIN QUERY PLAN SELECT * FROM journal_entries WHERE user_id = 'alice' AND date = '2026-06-11';
SELECT '--- EXPLAIN tags (user_id, name) UNIQUE ---' AS step;
EXPLAIN QUERY PLAN SELECT * FROM tags WHERE user_id = 'alice' AND name = 'work';
