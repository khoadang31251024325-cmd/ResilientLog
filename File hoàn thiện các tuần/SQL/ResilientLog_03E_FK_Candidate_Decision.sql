-- ResilientLog - Script 03E: Candidate Route, Route Decision, Selected Route Record
-- Basis: PDM table definitions and composite-FK notes.
-- Prerequisites: Scripts 01, 02, 02B, 03B, 03C, 03D completed.
-- Adds only FOREIGN KEY constraints. Does not alter tables, columns, data, or business rules.
-- Safe to re-run by constraint name. If any FK fails, the transaction rolls back.

BEGIN;

DO $rl$
BEGIN
  -- CANDIDATE_ROUTE -> CANDIDATE_SNAPSHOT and ROUTE
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_candidate_route_snapshot' AND conrelid='public."CANDIDATE_ROUTE"'::regclass) THEN
    ALTER TABLE public."CANDIDATE_ROUTE"
      ADD CONSTRAINT fk_candidate_route_snapshot
      FOREIGN KEY ("Snapshot_ID") REFERENCES public."CANDIDATE_SNAPSHOT" ("Snapshot_ID");
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_candidate_route_route' AND conrelid='public."CANDIDATE_ROUTE"'::regclass) THEN
    ALTER TABLE public."CANDIDATE_ROUTE"
      ADD CONSTRAINT fk_candidate_route_route
      FOREIGN KEY ("Route_ID") REFERENCES public."ROUTE" ("Route_ID");
  END IF;

  -- ROUTE_DECISION_LOG -> parent records
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_route_decision_log_session' AND conrelid='public."ROUTE_DECISION_LOG"'::regclass) THEN
    ALTER TABLE public."ROUTE_DECISION_LOG"
      ADD CONSTRAINT fk_route_decision_log_session
      FOREIGN KEY ("Session_ID") REFERENCES public."DELIVERY_SESSION" ("Session_ID");
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_route_decision_log_snapshot' AND conrelid='public."ROUTE_DECISION_LOG"'::regclass) THEN
    ALTER TABLE public."ROUTE_DECISION_LOG"
      ADD CONSTRAINT fk_route_decision_log_snapshot
      FOREIGN KEY ("Snapshot_ID") REFERENCES public."CANDIDATE_SNAPSHOT" ("Snapshot_ID");
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_route_decision_log_selected_route' AND conrelid='public."ROUTE_DECISION_LOG"'::regclass) THEN
    ALTER TABLE public."ROUTE_DECISION_LOG"
      ADD CONSTRAINT fk_route_decision_log_selected_route
      FOREIGN KEY ("Selected_Route_ID") REFERENCES public."ROUTE" ("Route_ID");
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_route_decision_log_active_route' AND conrelid='public."ROUTE_DECISION_LOG"'::regclass) THEN
    ALTER TABLE public."ROUTE_DECISION_LOG"
      ADD CONSTRAINT fk_route_decision_log_active_route
      FOREIGN KEY ("Active_Route_ID") REFERENCES public."ROUTE" ("Route_ID");
  END IF;

  -- Composite FKs enforce same-Session ownership, as specified in the PDM.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_route_decision_log_snapshot_same_session' AND conrelid='public."ROUTE_DECISION_LOG"'::regclass) THEN
    ALTER TABLE public."ROUTE_DECISION_LOG"
      ADD CONSTRAINT fk_route_decision_log_snapshot_same_session
      FOREIGN KEY ("Session_ID", "Snapshot_ID")
      REFERENCES public."CANDIDATE_SNAPSHOT" ("Session_ID", "Snapshot_ID");
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_route_decision_log_selected_route_same_session' AND conrelid='public."ROUTE_DECISION_LOG"'::regclass) THEN
    ALTER TABLE public."ROUTE_DECISION_LOG"
      ADD CONSTRAINT fk_route_decision_log_selected_route_same_session
      FOREIGN KEY ("Session_ID", "Selected_Route_ID")
      REFERENCES public."ROUTE" ("Session_ID", "Route_ID");
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_route_decision_log_active_route_same_session' AND conrelid='public."ROUTE_DECISION_LOG"'::regclass) THEN
    ALTER TABLE public."ROUTE_DECISION_LOG"
      ADD CONSTRAINT fk_route_decision_log_active_route_same_session
      FOREIGN KEY ("Session_ID", "Active_Route_ID")
      REFERENCES public."ROUTE" ("Session_ID", "Route_ID");
  END IF;

  -- SELECTED_ROUTE_RECORD -> parent records
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_selected_route_record_session' AND conrelid='public."SELECTED_ROUTE_RECORD"'::regclass) THEN
    ALTER TABLE public."SELECTED_ROUTE_RECORD"
      ADD CONSTRAINT fk_selected_route_record_session
      FOREIGN KEY ("Session_ID") REFERENCES public."DELIVERY_SESSION" ("Session_ID");
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_selected_route_record_decision' AND conrelid='public."SELECTED_ROUTE_RECORD"'::regclass) THEN
    ALTER TABLE public."SELECTED_ROUTE_RECORD"
      ADD CONSTRAINT fk_selected_route_record_decision
      FOREIGN KEY ("Decision_Log_ID") REFERENCES public."ROUTE_DECISION_LOG" ("Decision_Log_ID");
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_selected_route_record_candidate' AND conrelid='public."SELECTED_ROUTE_RECORD"'::regclass) THEN
    ALTER TABLE public."SELECTED_ROUTE_RECORD"
      ADD CONSTRAINT fk_selected_route_record_candidate
      FOREIGN KEY ("Candidate_ID") REFERENCES public."CANDIDATE_ROUTE" ("Candidate_ID");
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_selected_route_record_selected_route' AND conrelid='public."SELECTED_ROUTE_RECORD"'::regclass) THEN
    ALTER TABLE public."SELECTED_ROUTE_RECORD"
      ADD CONSTRAINT fk_selected_route_record_selected_route
      FOREIGN KEY ("Selected_Route_ID") REFERENCES public."ROUTE" ("Route_ID");
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_selected_route_record_previous_active_route' AND conrelid='public."SELECTED_ROUTE_RECORD"'::regclass) THEN
    ALTER TABLE public."SELECTED_ROUTE_RECORD"
      ADD CONSTRAINT fk_selected_route_record_previous_active_route
      FOREIGN KEY ("Previous_Active_Route_ID") REFERENCES public."ROUTE" ("Route_ID");
  END IF;

  -- Composite FKs enforce same-Session ownership.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_selected_route_record_decision_same_session' AND conrelid='public."SELECTED_ROUTE_RECORD"'::regclass) THEN
    ALTER TABLE public."SELECTED_ROUTE_RECORD"
      ADD CONSTRAINT fk_selected_route_record_decision_same_session
      FOREIGN KEY ("Session_ID", "Decision_Log_ID")
      REFERENCES public."ROUTE_DECISION_LOG" ("Session_ID", "Decision_Log_ID");
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_selected_route_record_selected_route_same_session' AND conrelid='public."SELECTED_ROUTE_RECORD"'::regclass) THEN
    ALTER TABLE public."SELECTED_ROUTE_RECORD"
      ADD CONSTRAINT fk_selected_route_record_selected_route_same_session
      FOREIGN KEY ("Session_ID", "Selected_Route_ID")
      REFERENCES public."ROUTE" ("Session_ID", "Route_ID");
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_selected_route_record_previous_route_same_session' AND conrelid='public."SELECTED_ROUTE_RECORD"'::regclass) THEN
    ALTER TABLE public."SELECTED_ROUTE_RECORD"
      ADD CONSTRAINT fk_selected_route_record_previous_route_same_session
      FOREIGN KEY ("Session_ID", "Previous_Active_Route_ID")
      REFERENCES public."ROUTE" ("Session_ID", "Route_ID");
  END IF;
END
$rl$;

COMMIT;

-- Verification: this batch should contain 17 FK constraints after successful execution.
SELECT conname AS foreign_key_name,
       conrelid::regclass AS child_table,
       confrelid::regclass AS parent_table,
       pg_get_constraintdef(oid) AS definition,
       convalidated AS validated
FROM pg_constraint
WHERE contype='f'
  AND connamespace='public'::regnamespace
  AND conname LIKE ANY (ARRAY[
    'fk_candidate_route_%',
    'fk_route_decision_log_%',
    'fk_selected_route_record_%'
  ])
ORDER BY conrelid::regclass::text, conname;

SELECT COUNT(*) AS total_foreign_keys_in_public
FROM pg_constraint
WHERE contype='f' AND connamespace='public'::regnamespace;
