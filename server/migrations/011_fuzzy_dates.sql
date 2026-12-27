ALTER TABLE campaigns DROP COLUMN horizon;
ALTER TABLE campaigns ADD COLUMN scheduled_on TEXT;
