-- Stock / ETF / Crypto holdings(跟 positions 期權策略分開)
-- 從資產管理系統 CSV 匯入:台股/美股/混合 ETF/加密貨幣
CREATE TABLE IF NOT EXISTS holdings (
  id              TEXT PRIMARY KEY,
  user_id         TEXT REFERENCES users(id) ON DELETE SET NULL,
  market          TEXT NOT NULL,           -- 'TW' | 'US' | 'MIXED' | 'CRYPTO'
  symbol          TEXT NOT NULL,            -- 0050 / GOOG / BTC
  name            TEXT NOT NULL,
  asset_class     TEXT NOT NULL,             -- 'stock' | 'etf' | 'crypto' | 'cash_equiv'
  quantity        REAL NOT NULL DEFAULT 0,
  cost_basis      REAL NOT NULL DEFAULT 0,   -- 平均成本
  cost_basis_ccy  TEXT NOT NULL DEFAULT 'TWD',
  current_price   REAL,
  market_value    REAL NOT NULL DEFAULT 0,   -- 現值(TWD)
  market_value_ccy TEXT NOT NULL DEFAULT 'TWD',
  pnl             REAL NOT NULL DEFAULT 0,   -- 未實現損益
  pnl_pct         REAL,
  account         TEXT,                       -- 'Firstrade' / '國泰證券' / 'Pionex' 等
  note            TEXT,
  as_of_date      TEXT,                       -- 報價日期 YYYY-MM-DD
  created_at      TEXT DEFAULT (datetime('now')),
  updated_at      TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS holdings_user_idx ON holdings(user_id);
CREATE INDEX IF NOT EXISTS holdings_market_idx ON holdings(market);
CREATE INDEX IF NOT EXISTS holdings_symbol_idx ON holdings(symbol);
