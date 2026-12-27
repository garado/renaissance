ALTER TABLE campaigns ADD COLUMN horizon TEXT CHECK (horizon IS NULL OR horizon IN ('week', 'month', 'quarter', 'year', 'five_years'));
