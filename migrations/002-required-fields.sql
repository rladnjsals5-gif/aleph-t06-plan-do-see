-- Run once on existing T06 D1 after backup. No existing value is overwritten.
-- Historical planned_end remains NULL until an actual end is entered by the user.
ALTER TABLE plans ADD COLUMN planned_end TEXT;
ALTER TABLE plan_revisions ADD COLUMN planned_end TEXT;
ALTER TABLE tasks ADD COLUMN tag TEXT NOT NULL DEFAULT '';
