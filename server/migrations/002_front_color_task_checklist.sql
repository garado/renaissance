-- Fronts get a colour (#rrggbb) for their labels; tasks get a checklist (JSON array of {text, done}).

ALTER TABLE fronts ADD COLUMN color TEXT NOT NULL DEFAULT '#9a9a9a';
ALTER TABLE tasks ADD COLUMN checklist TEXT NOT NULL DEFAULT '[]';

-- Give existing fronts the default palette, in board order. Same palette as FRONT_PALETTE in service.ts.
WITH ordered AS (
  SELECT id, (ROW_NUMBER() OVER (ORDER BY position, created_at) - 1) % 8 AS i FROM fronts
)
UPDATE fronts SET color = (
  SELECT CASE ordered.i
    WHEN 0 THEN '#e06c75' WHEN 1 THEN '#e5a04b' WHEN 2 THEN '#d8c25a' WHEN 3 THEN '#7fb87f'
    WHEN 4 THEN '#5fb3b3' WHEN 5 THEN '#6f9fd8' WHEN 6 THEN '#a689d9' ELSE '#d97fb3' END
  FROM ordered WHERE ordered.id = fronts.id
);
