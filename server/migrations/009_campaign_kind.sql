ALTER TABLE campaigns ADD COLUMN kind TEXT NOT NULL DEFAULT 'project' CHECK (kind IN ('project', 'ongoing'));
