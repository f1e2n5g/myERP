-- 範例 seed: 3 個帳戶 + 5 筆交易 + 2 個資產
-- 執行: pnpm db:seed:local
-- 僅供本機測試,正式環境請勿匯入

INSERT INTO accounts (id, name, bank, currency, type, balance) VALUES
  ('acc-1', '台新活儲', '台新銀行', 'TWD', 'savings', 250000),
  ('acc-2', '中國信託信用卡', '中國信託', 'TWD', 'credit', -12500),
  ('acc-3', 'Chase Checking', 'Chase', 'USD', 'checking', 5800);

INSERT INTO transactions (id, account_id, date, amount, currency, direction, category, merchant, note) VALUES
  ('tx-1', 'acc-1', '2026-06-01', 65000, 'TWD', 'income', 'salary', '公司', '6月薪資'),
  ('tx-2', 'acc-1', '2026-06-03', 3200, 'TWD', 'expense', 'food', '全聯', '週採買'),
  ('tx-3', 'acc-2', '2026-06-05', 1200, 'TWD', 'expense', 'food', '餐廳', '晚餐'),
  ('tx-4', 'acc-1', '2026-06-08', 15000, 'TWD', 'expense', 'housing', '房東', '6月房租'),
  ('tx-5', 'acc-2', '2026-06-09', 850, 'TWD', 'expense', 'transport', 'Uber', '出差');

INSERT INTO assets (id, name, category, cost, acquired_at, current_value, note) VALUES
  ('asset-1', '台北市中正區套房', 'real_estate', 8500000, '2018-03-15', 11500000, '自住'),
  ('asset-2', 'Toyota Camry 2020', 'vehicle', 1100000, '2020-08-01', 650000, NULL);
