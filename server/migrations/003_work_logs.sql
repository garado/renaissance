-- Work logs: "I worked on <campaign> on <day>", with an optional duration and note.
-- Added by hand, also after the fact. Never hard-deleted: deleted_at marks removal.

CREATE TABLE work_logs (
  id          TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns (id),
  worked_on   TEXT NOT NULL,            -- local YYYY-MM-DD
  minutes     INTEGER CHECK (minutes IS NULL OR minutes > 0),
  note        TEXT,
  deleted_at  TEXT,
  version     INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
) STRICT;
CREATE INDEX work_logs_day ON work_logs (worked_on);
CREATE INDEX work_logs_campaign ON work_logs (campaign_id, worked_on);

-- The event log must accept work_log events and a 'deleted' action. SQLite can't
-- change a CHECK constraint, so the table is rebuilt. Every row and seq is kept.
CREATE TABLE events_new (
  seq         INTEGER PRIMARY KEY AUTOINCREMENT,
  id          TEXT NOT NULL UNIQUE,
  at          TEXT NOT NULL,
  source      TEXT NOT NULL,
  batch_id    TEXT,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('front', 'campaign', 'task', 'work_log')),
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
