-- Core schema. IDs are ULIDs (TEXT). Timestamps are UTC ISO 8601 (TEXT).
-- Dates are local YYYY-MM-DD (TEXT). Nothing is hard-deleted.

CREATE TABLE fronts (
  id              TEXT PRIMARY KEY,
  slug            TEXT NOT NULL UNIQUE,
  name            TEXT NOT NULL,
  description     TEXT,
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused')),
  position        REAL NOT NULL,
  last_touched_at TEXT,
  version         INTEGER NOT NULL DEFAULT 1,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
) STRICT;

CREATE TABLE campaigns (
  id           TEXT PRIMARY KEY,
  front_id     TEXT NOT NULL REFERENCES fronts (id),
  name         TEXT NOT NULL,
  description  TEXT,
  status       TEXT NOT NULL DEFAULT 'next'
               CHECK (status IN ('active', 'next', 'someday', 'done', 'dropped')),
  due_on       TEXT,
  position     REAL NOT NULL,
  started_at   TEXT,
  completed_at TEXT,
  version      INTEGER NOT NULL DEFAULT 1,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
) STRICT;
CREATE INDEX campaigns_front ON campaigns (front_id, position);
CREATE INDEX campaigns_status ON campaigns (status);

-- Secondary fronts of a campaign ("tags").
CREATE TABLE campaign_fronts (
  campaign_id TEXT NOT NULL REFERENCES campaigns (id),
  front_id    TEXT NOT NULL REFERENCES fronts (id),
  PRIMARY KEY (campaign_id, front_id)
) STRICT;

CREATE TABLE tasks (
  id           TEXT PRIMARY KEY,
  campaign_id  TEXT REFERENCES campaigns (id), -- NULL = inbox
  title        TEXT NOT NULL,
  notes        TEXT,
  status       TEXT NOT NULL DEFAULT 'todo'
               CHECK (status IN ('todo', 'started', 'done', 'dropped')),
  scheduled_on TEXT,
  due_on       TEXT,
  position     REAL NOT NULL,
  started_at   TEXT,
  completed_at TEXT,
  version      INTEGER NOT NULL DEFAULT 1,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
) STRICT;
CREATE INDEX tasks_campaign ON tasks (campaign_id, position);
CREATE INDEX tasks_status ON tasks (status);
CREATE INDEX tasks_scheduled ON tasks (scheduled_on);

-- Exact record of every change made through this system. Append-only.
-- Outside activity (e.g. from a data aggregator) belongs in its own table, not here.
CREATE TABLE events (
  seq         INTEGER PRIMARY KEY AUTOINCREMENT,
  id          TEXT NOT NULL UNIQUE,
  at          TEXT NOT NULL,
  source      TEXT NOT NULL,
  batch_id    TEXT,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('front', 'campaign', 'task')),
  entity_id   TEXT NOT NULL,
  action      TEXT NOT NULL
              CHECK (action IN ('created', 'updated', 'status_changed', 'moved', 'reordered')),
  front_id    TEXT,
  campaign_id TEXT,
  data        TEXT NOT NULL -- JSON
) STRICT;
CREATE INDEX events_at ON events (at);
CREATE INDEX events_entity ON events (entity_id, seq);
CREATE INDEX events_front ON events (front_id, seq);
CREATE INDEX events_campaign ON events (campaign_id, seq);
CREATE INDEX events_batch ON events (batch_id);

-- One bearer token per client. The client name becomes the event source.
CREATE TABLE clients (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  token_hash TEXT NOT NULL UNIQUE, -- sha256 hex
  created_at TEXT NOT NULL,
  revoked_at TEXT
) STRICT;

CREATE TRIGGER events_no_update BEFORE UPDATE ON events
BEGIN SELECT RAISE(ABORT, 'events are append-only'); END;
CREATE TRIGGER events_no_delete BEFORE DELETE ON events
BEGIN SELECT RAISE(ABORT, 'events are append-only'); END;
