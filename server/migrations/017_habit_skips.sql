-- a habit_checks row is either a done day or a skipped one (neither done nor missed)
ALTER TABLE habit_checks ADD COLUMN skipped INTEGER NOT NULL DEFAULT 0 CHECK (skipped IN (0, 1));
