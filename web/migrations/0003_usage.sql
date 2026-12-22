-- Tokens used, by month and feature. `source` is 'site', or the desktop app that
-- shared them; an app sends its totals, which replace what it sent before.
CREATE TABLE usage (
  user_id TEXT NOT NULL,
  month TEXT NOT NULL,
  feature TEXT NOT NULL,
  source TEXT NOT NULL,
  calls INTEGER NOT NULL DEFAULT 0,
  input INTEGER NOT NULL DEFAULT 0,
  cache_write INTEGER NOT NULL DEFAULT 0,
  cache_read INTEGER NOT NULL DEFAULT 0,
  output INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, month, feature, source)
) WITHOUT ROWID;

-- 1: may see everyone's usage. Only set by hand (README, "The website").
ALTER TABLE users ADD COLUMN owner INTEGER NOT NULL DEFAULT 0;
