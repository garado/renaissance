-- A habit belongs to a campaign: something done N times a week, tracked by day.
CREATE TABLE habits (
  id          TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns (id),
  name        TEXT NOT NULL,
  per_week    INTEGER NOT NULL CHECK (per_week BETWEEN 1 AND 7),
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'archived')),
  position    REAL NOT NULL,
  version     INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  deleted_at  TEXT
) STRICT;
CREATE INDEX habits_campaign ON habits (campaign_id);

-- one row per day the habit was done
CREATE TABLE habit_checks (
  habit_id   TEXT NOT NULL REFERENCES habits (id),
  day        TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (habit_id, day)
) STRICT;

-- events get a 'habit' entity type; the CHECK can't be altered, so the table is rebuilt (as in 008)
CREATE TABLE events_new (
  seq         INTEGER PRIMARY KEY AUTOINCREMENT,
  id          TEXT NOT NULL UNIQUE,
  at          TEXT NOT NULL,
  source      TEXT NOT NULL,
  batch_id    TEXT,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('front', 'campaign', 'campaign_group', 'task', 'work_log', 'habit')),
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
