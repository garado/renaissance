-- a task can be scheduled for several dates or ranges; scheduled_on keeps the first
ALTER TABLE tasks ADD COLUMN schedule TEXT NOT NULL DEFAULT '[]';
UPDATE tasks SET schedule = json_array(scheduled_on) WHERE scheduled_on IS NOT NULL;
