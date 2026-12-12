-- Pre-aggregated pageview counts: one row per day x path x country.
-- Day is computed in UTC+7 (Hanoi) by the tracking function.
CREATE TABLE IF NOT EXISTS pageviews (
  date    TEXT NOT NULL,
  path    TEXT NOT NULL,
  country TEXT NOT NULL,
  count   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (date, path, country)
);
