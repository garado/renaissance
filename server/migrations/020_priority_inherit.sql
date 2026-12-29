-- a task can follow its campaign's priority; a campaign can make all its tasks follow it
ALTER TABLE tasks ADD COLUMN priority_inherit INTEGER NOT NULL DEFAULT 0 CHECK (priority_inherit IN (0, 1));
ALTER TABLE campaigns ADD COLUMN tasks_inherit_priority INTEGER NOT NULL DEFAULT 0 CHECK (tasks_inherit_priority IN (0, 1));
