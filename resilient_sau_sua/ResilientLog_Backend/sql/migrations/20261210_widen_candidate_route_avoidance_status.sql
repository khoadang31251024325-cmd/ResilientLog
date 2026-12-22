-- The longest valid status is STILL_CONTAINS_SELECTED_HISTORICAL_EDGES (40 chars).
-- Keep the existing column and CHECK constraint; widen only the stored value.
BEGIN;

ALTER TABLE public."CANDIDATE_ROUTE"
    ALTER COLUMN "Avoidance_Status" TYPE VARCHAR(40);

COMMIT;
