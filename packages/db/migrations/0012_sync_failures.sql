-- Diary ↔ ERP sync: failure tracking
CREATE TABLE IF NOT EXISTS sync_failures (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  op          TEXT    NOT NULL,
  entry_id    INTEGER,
  direction   TEXT    NOT NULL,
  payload     TEXT    NOT NULL,
  error       TEXT,
  attempts    INTEGER DEFAULT 0,
  next_retry  TEXT,
  created_at  TEXT    DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_failures_next_retry ON sync_failures(next_retry);
