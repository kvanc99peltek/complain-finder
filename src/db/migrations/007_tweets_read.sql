-- Every tweet a search returns is billed by X, seen before or not, so the
-- monthly budget counts these rather than tweets_detected.
ALTER TABLE daily_metrics ADD COLUMN tweets_read INTEGER NOT NULL DEFAULT 0;
