-- a work log without a campaign is a journal entry. NOT NULL can't be dropped in place, so the table is rebuilt.
PRAGMA defer_foreign_keys = ON;

CREATE TABLE work_logs_old AS SELECT * FROM work_logs;
DROP TABLE work_logs;
CREATE TABLE work_logs (
  id          TEXT PRIMARY KEY,
  campaign_id TEXT REFERENCES campaigns (id),
  worked_on   TEXT NOT NULL,            -- local YYYY-MM-DD
  minutes     INTEGER CHECK (minutes IS NULL OR minutes > 0),
  note        TEXT,
  deleted_at  TEXT,
  version     INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  started_at  TEXT,
  ended_at    TEXT,
  task_id     TEXT REFERENCES tasks (id),
  counter_id  TEXT REFERENCES counters (id),
  amount      REAL CHECK (amount IS NULL OR amount <> 0)
) STRICT;
INSERT INTO work_logs (id, campaign_id, worked_on, minutes, note, deleted_at, version, created_at, updated_at, started_at, ended_at, task_id, counter_id, amount)
  SELECT id, campaign_id, worked_on, minutes, note, deleted_at, version, created_at, updated_at, started_at, ended_at, task_id, counter_id, amount FROM work_logs_old;
DROP TABLE work_logs_old;
CREATE INDEX work_logs_day ON work_logs (worked_on);
CREATE INDEX work_logs_campaign ON work_logs (campaign_id, worked_on);
CREATE INDEX work_logs_running ON work_logs (ended_at) WHERE started_at IS NOT NULL AND ended_at IS NULL;
CREATE INDEX work_logs_task ON work_logs (task_id);
CREATE INDEX work_logs_counter ON work_logs (counter_id);
