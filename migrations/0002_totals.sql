-- Running total kept in a single row so /api/track never scans pageviews.
CREATE TABLE IF NOT EXISTS totals (
  id    INTEGER PRIMARY KEY CHECK (id = 1),
  total INTEGER NOT NULL DEFAULT 0
);

INSERT OR IGNORE INTO totals (id, total)
SELECT 1, COALESCE(SUM(count), 0) FROM pageviews;
