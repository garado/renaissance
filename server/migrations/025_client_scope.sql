ALTER TABLE clients ADD COLUMN scope TEXT NOT NULL DEFAULT 'full' CHECK (scope IN ('full', 'data'));
UPDATE clients SET scope = 'data' WHERE name = 'claude';
