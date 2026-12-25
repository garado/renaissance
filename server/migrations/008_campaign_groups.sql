-- Campaign groups: a named group of campaigns inside one front (e.g. "Light Phone"
-- under Technical). A campaign is in at most one group, of its own front.

CREATE TABLE campaign_groups (
  id          TEXT PRIMARY KEY,
  front_id    TEXT NOT NULL REFERENCES fronts (id),
  name        TEXT NOT NULL,
  position    REAL NOT NULL,
  deleted_at  TEXT,
  version     INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
) STRICT;
CREATE INDEX campaign_groups_front ON campaign_groups (front_id, position);

ALTER TABLE campaigns ADD COLUMN group_id TEXT REFERENCES campaign_groups (id);
CREATE INDEX campaigns_group ON campaigns (group_id);

-- The event log must accept campaign_group events. SQLite can't change a CHECK
-- constraint, so the table is rebuilt (as in 003). Every row and seq is kept.
CREATE TABLE events_new (
  seq         INTEGER PRIMARY KEY AUTOINCREMENT,
  id          TEXT NOT NULL UNIQUE,
  at          TEXT NOT NULL,
  source      TEXT NOT NULL,
  batch_id    TEXT,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('front', 'campaign', 'campaign_group', 'task', 'work_log')),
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
