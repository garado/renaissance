-- a campaign can say its tasks go by its dates instead of their own
ALTER TABLE campaigns ADD COLUMN tasks_inherit_dates INTEGER NOT NULL DEFAULT 0 CHECK (tasks_inherit_dates IN (0, 1));
