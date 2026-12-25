-- A work log can name the task it was for (set by the timer on a task).
ALTER TABLE work_logs ADD COLUMN task_id TEXT REFERENCES tasks (id);
CREATE INDEX work_logs_task ON work_logs (task_id);
