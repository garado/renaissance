-- counters can measure time (minutes of the campaign's work logs) and count per week or over the last N days.
-- period's CHECK can't be altered, so the table is rebuilt. work_logs points at it, so the
-- foreign keys are checked at commit, once the rows are back.
PRAGMA defer_foreign_keys = ON;

CREATE TABLE counters_old AS SELECT * FROM counters;
DROP TABLE counters;
CREATE TABLE counters (
  id          TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns (id),
  name        TEXT NOT NULL,
  measure     TEXT NOT NULL DEFAULT 'count' CHECK (measure IN ('count', 'time')),
  target      REAL CHECK (target IS NULL OR target > 0),
  period      TEXT NOT NULL DEFAULT 'total' CHECK (period IN ('total', 'week', 'month', 'year', 'rolling')),
  window_days INTEGER CHECK ((period = 'rolling') = (window_days IS NOT NULL) AND (window_days IS NULL OR window_days BETWEEN 1 AND 365)),
  position    REAL NOT NULL,
  version     INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  deleted_at  TEXT
) STRICT;
INSERT INTO counters (id, campaign_id, name, target, period, position, version, created_at, updated_at, deleted_at)
  SELECT id, campaign_id, name, target, period, position, version, created_at, updated_at, deleted_at FROM counters_old;
DROP TABLE counters_old;
CREATE INDEX counters_campaign ON counters (campaign_id);
