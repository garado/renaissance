-- Timers: a work log can have a start and end time. A log with started_at set
-- and ended_at NULL is a running timer (at most one, enforced in the service).
ALTER TABLE work_logs ADD COLUMN started_at TEXT;
ALTER TABLE work_logs ADD COLUMN ended_at TEXT;
CREATE INDEX work_logs_running ON work_logs (ended_at) WHERE started_at IS NOT NULL AND ended_at IS NULL;
