-- A counter belongs to a campaign: "books", target 12 a year. Work logs count toward it with an amount.
CREATE TABLE counters (
  id          TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns (id),
  name        TEXT NOT NULL,
  target      REAL CHECK (target IS NULL OR target > 0),
  period      TEXT NOT NULL DEFAULT 'total' CHECK (period IN ('total', 'year', 'month')),
  position    REAL NOT NULL,
  version     INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  deleted_at  TEXT
) STRICT;
CREATE INDEX counters_campaign ON counters (campaign_id);

ALTER TABLE work_logs ADD COLUMN counter_id TEXT REFERENCES counters (id);
ALTER TABLE work_logs ADD COLUMN amount REAL CHECK (amount IS NULL OR amount <> 0);
CREATE INDEX work_logs_counter ON work_logs (counter_id);

-- events get a 'counter' entity type (rebuilt as in 014)
CREATE TABLE events_new (
  seq         INTEGER PRIMARY KEY AUTOINCREMENT,
  id          TEXT NOT NULL UNIQUE,
  at          TEXT NOT NULL,
  source      TEXT NOT NULL,
  batch_id    TEXT,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('front', 'campaign', 'campaign_group', 'task', 'work_log', 'habit', 'counter')),
  entity_id   TEXT NOT NULL,
  action      TEXT NOT NULL
              CHECK (action IN ('created', 'updated', 'status_changed', 'moved', 'reordered', 'deleted')),
  front_id    TEXT,
  campaign_id TEXT,
  data        TEXT NOT NULL -- JSON
) STRICT;
INSERT INTO events_new (seq, id, at, source, batch_id, entity_type, entity_id, action, front_id, campaign_id, data)
  SELECT seq, id, at, source, batch_id, entity_type, entity_id, action, front_id, campaign_id, data FROM events;
DROP TABLE events;
ALTER TABLE events_new RENAME TO events;

CREATE INDEX events_at ON events (at);
CREATE INDEX events_entity ON events (entity_id, seq);
CREATE INDEX events_front ON events (front_id, seq);
CREATE INDEX events_campaign ON events (campaign_id, seq);
CREATE INDEX events_batch ON events (batch_id);

CREATE TRIGGER events_no_update BEFORE UPDATE ON events
BEGIN SELECT RAISE(ABORT, 'events are append-only'); END;
CREATE TRIGGER events_no_delete BEFORE DELETE ON events
BEGIN SELECT RAISE(ABORT, 'events are append-only'); END;
