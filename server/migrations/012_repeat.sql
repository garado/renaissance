ALTER TABLE tasks ADD COLUMN repeat TEXT CHECK (repeat IS NULL OR repeat GLOB '[1-9][dwmy]' OR repeat GLOB '[1-9][0-9][dwmy]');
ALTER TABLE tasks ADD COLUMN repeat_from TEXT NOT NULL DEFAULT 'due' CHECK (repeat_from IN ('due', 'done'));
ALTER TABLE tasks ADD COLUMN repeat_next_id TEXT;
