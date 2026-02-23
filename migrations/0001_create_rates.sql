CREATE TABLE IF NOT EXISTS rates (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  pair       TEXT    NOT NULL,        -- 'USD/JPY' 形式
  rate       REAL    NOT NULL,
  fetched_at INTEGER NOT NULL         -- Unix timestamp（秒）
);

CREATE INDEX IF NOT EXISTS idx_rates_pair_fetched
  ON rates (pair, fetched_at DESC);
