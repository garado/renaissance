-- a work log can name several tasks; task_id stays as the first (the one a timer ran on)
ALTER TABLE work_logs ADD COLUMN task_ids TEXT NOT NULL DEFAULT '[]';
UPDATE work_logs SET task_ids = json_array(task_id) WHERE task_id IS NOT NULL;
