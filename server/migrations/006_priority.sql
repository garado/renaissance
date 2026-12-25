-- Priority for tasks and campaigns: high, med, low, or NULL (not set).
ALTER TABLE tasks ADD COLUMN priority TEXT CHECK (priority IS NULL OR priority IN ('high', 'med', 'low'));
ALTER TABLE campaigns ADD COLUMN priority TEXT CHECK (priority IS NULL OR priority IN ('high', 'med', 'low'));
