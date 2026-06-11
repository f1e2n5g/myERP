-- M5 E2E: B2B API key + 用量 SQL 級驗證
INSERT OR REPLACE INTO b2b_api_keys (id, customer_id, name, key_prefix, key_hash, scopes_json, rate_limit_per_min, monthly_quota, status, created_at, metadata_json)
VALUES ('b2b_test_1', 'broker-acme', 'Acme POC key', 'erp_live', 'abc123def456', '["evaluate-position","quote"]', 600, 50000, 'active', '2026-06-11T00:00:00Z', '{"contact":"alice@acme.com"}');

INSERT OR REPLACE INTO b2b_api_keys (id, customer_id, name, key_prefix, key_hash, scopes_json, rate_limit_per_min, monthly_quota, status, created_at, metadata_json)
VALUES ('b2b_test_2', 'broker-beta', 'Beta POC key', 'erp_live', 'xyz789', '["iv-black-scholes"]', 600, 50000, 'active', '2026-06-11T00:00:00Z', '{}');

-- 用量
INSERT OR REPLACE INTO b2b_usage_counters (id, key_id, metric, period, value, updated_at)
VALUES ('b2b_test_1:call:2026-06', 'b2b_test_1', 'call', '2026-06', 7, '2026-06-11T00:00:00Z');

SELECT '--- M5 T1: API key 列表(不含 key_hash) ---' AS step;
SELECT id, customer_id, name, key_prefix, status, rate_limit_per_min, monthly_quota FROM b2b_api_keys;
SELECT '--- M5 T2: 用量 ---' AS step;
SELECT key_id, metric, period, value FROM b2b_usage_counters;
SELECT '--- M5 T3: customer 隔離(broker-acme 看不到 broker-beta 的 key) ---' AS step;
SELECT count(*) AS acme_keys FROM b2b_api_keys WHERE customer_id = 'broker-acme';
SELECT count(*) AS beta_keys FROM b2b_api_keys WHERE customer_id = 'broker-beta';
SELECT '--- M5 T4: revoke 後 status 變 ---' AS step;
UPDATE b2b_api_keys SET status = 'revoked' WHERE id = 'b2b_test_1';
SELECT id, status FROM b2b_api_keys WHERE id = 'b2b_test_1';
SELECT '--- 還原 ---' AS step;
DELETE FROM b2b_usage_counters WHERE key_id IN ('b2b_test_1', 'b2b_test_2');
DELETE FROM b2b_api_keys WHERE id IN ('b2b_test_1', 'b2b_test_2');
