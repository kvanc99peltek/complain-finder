-- Reddit posts from the daily scan. Leads go out in one digest a day, not one
-- alert each, so digested_at replaces the tweets table's alert columns.
CREATE TABLE IF NOT EXISTS reddit_posts (
  id TEXT PRIMARY KEY,
  url TEXT NOT NULL,
  subreddit TEXT,
  author TEXT,
  title TEXT NOT NULL,
  text TEXT,
  posted_at TEXT,
  search_group TEXT NOT NULL,
  search_query TEXT NOT NULL,
  is_lead INTEGER,
  topic TEXT,
  fit TEXT,
  lead TEXT,
  reasoning TEXT,
  status TEXT NOT NULL DEFAULT 'new',
  attempts INTEGER NOT NULL DEFAULT 0,
  digested_at TEXT,
  detected_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_reddit_posts_status ON reddit_posts(status);
