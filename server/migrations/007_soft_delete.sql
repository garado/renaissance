-- Deleting a task or campaign (for mistakes; "dropped" stays a real decision) sets
-- deleted_at. Deleted items are hidden everywhere but kept, so a delete can be undone.
ALTER TABLE tasks ADD COLUMN deleted_at TEXT;
ALTER TABLE campaigns ADD COLUMN deleted_at TEXT;
