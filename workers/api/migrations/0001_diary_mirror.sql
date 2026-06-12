-- Diary ↔ ERP sync: mirror table
CREATE TABLE IF NOT EXISTS diary_entries_mirror (
  id                 INTEGER PRIMARY KEY,
  entry_date         TEXT    NOT NULL,
  raw_content        TEXT    DEFAULT '',
  mood               TEXT    DEFAULT '',
  title              TEXT    DEFAULT '',
  tags               TEXT    DEFAULT '',
  photo_keys_json    TEXT    DEFAULT '[]',
  ai_summary         TEXT,
  energy_score       INTEGER,
  word_count         INTEGER DEFAULT 0,
  created_at         TEXT    NOT NULL,
  source_updated_at  TEXT    NOT NULL,
  mirrored_at        TEXT    NOT NULL,
  is_dirty           INTEGER DEFAULT 0,
  UNIQUE(id)
);

CREATE INDEX IF NOT EXISTS idx_mirror_date      ON diary_entries_mirror(entry_date DESC);
CREATE INDEX IF NOT EXISTS idx_mirror_updated   ON diary_entries_mirror(source_updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_mirror_dirty     ON diary_entries_mirror(is_dirty) WHERE is_dirty = 1;
