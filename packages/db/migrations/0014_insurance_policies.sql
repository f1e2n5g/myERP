-- Insurance policies (壽險保費明細)
-- 補充 fixed_expenses 無法表達的保險公司/保單名稱等欄位
CREATE TABLE IF NOT EXISTS insurance_policies (
  id              TEXT PRIMARY KEY,
  user_id         TEXT REFERENCES users(id) ON DELETE SET NULL,
  company         TEXT NOT NULL,
  policy_name     TEXT NOT NULL,
  annual_premium  REAL NOT NULL,
  next_due_date   TEXT,
  active          INTEGER NOT NULL DEFAULT 1,
  note            TEXT,
  created_at      TEXT DEFAULT (datetime('now')),
  updated_at      TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS insurance_policies_user_idx ON insurance_policies(user_id);
