-- Diary ↔ ERP sync: observation log
CREATE TABLE IF NOT EXISTS sync_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  entry_id    INTEGER,
  op          TEXT,
  direction   TEXT,
  status      TEXT,
  latency_ms  INTEGER,
  message     TEXT,
  created_at  TEXT DEFAULT (datetime('now'))
);
