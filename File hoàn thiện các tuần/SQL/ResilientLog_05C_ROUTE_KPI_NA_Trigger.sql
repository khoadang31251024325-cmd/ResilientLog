-- ResilientLog | PostgreSQL 16 + PostGIS 3.4
-- Script 05C: ROUTE_KPI cross-table N/A eligibility guard.
-- PDM source: ResilientLog_Physical_Data_Model(20261205-145921).xml
--
-- PDM rule:
-- Validate N/A when either:
--   (a) the selected avoidance set is empty, OR
--   (b) CANDIDATE_ROUTE.Exposure_Status is
--       NOT_EVALUATED / NO_MATCHING_HISTORICAL_RECORD
--       for the same (Snapshot_ID, Route_ID).
--
-- The avoidance set is linked through:
-- ROUTE_KPI.Snapshot_ID -> CANDIDATE_SNAPSHOT.Reroute_Run_ID
-- -> AVOID_EDGE_SET_AUDIT (same Session_ID + Reroute_Run_ID).
--
-- This script does not alter tables, columns, constraints, indexes, FR/NFR,
-- or application logic. It only creates/replaces one trigger function/trigger.
-- It does not calculate KPI values or change any row automatically.

BEGIN;

-- ---------------------------------------------------------------------------
-- PREFLIGHT: verify every referenced table and column before installing.
-- ---------------------------------------------------------------------------
DO $preflight$
DECLARE
    missing_items TEXT;
BEGIN
    WITH required(table_name, column_name) AS (
        VALUES
          ('ROUTE_KPI','Route_KPI_ID'),
          ('ROUTE_KPI','Session_ID'),
          ('ROUTE_KPI','Route_ID'),
          ('ROUTE_KPI','Snapshot_ID'),
          ('ROUTE_KPI','Planned_Avoidance_Status'),
          ('ROUTE_KPI','Is_Not_Applicable'),
          ('CANDIDATE_SNAPSHOT','Snapshot_ID'),
          ('CANDIDATE_SNAPSHOT','Session_ID'),
          ('CANDIDATE_SNAPSHOT','Reroute_Run_ID'),
          ('CANDIDATE_ROUTE','Snapshot_ID'),
          ('CANDIDATE_ROUTE','Route_ID'),
          ('CANDIDATE_ROUTE','Exposure_Status'),
          ('AVOID_EDGE_SET_AUDIT','Session_ID'),
          ('AVOID_EDGE_SET_AUDIT','Reroute_Run_ID'),
          ('AVOID_EDGE_SET_AUDIT','Avoid_Edge_Count')
    ),
    missing AS (
        SELECT r.table_name || '.' || r.column_name AS item
        FROM required r
        LEFT JOIN information_schema.columns c
          ON c.table_schema = 'public'
         AND c.table_name = r.table_name
         AND c.column_name = r.column_name
        WHERE c.column_name IS NULL
    )
    SELECT string_agg(item, ', ' ORDER BY item)
      INTO missing_items
      FROM missing;

    IF missing_items IS NOT NULL THEN
        RAISE EXCEPTION
          '05C PREFLIGHT FAILED. Missing required columns: %',
          missing_items;
    END IF;
END
$preflight$;

-- ---------------------------------------------------------------------------
-- Function: permit N/A only when one of the PDM cross-table conditions holds.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_route_kpi_na_eligibility()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
DECLARE
    eligible_empty_avoid_set BOOLEAN := FALSE;
    eligible_exposure_status BOOLEAN := FALSE;
    snapshot_session VARCHAR(20);
    snapshot_run_id VARCHAR(30);
BEGIN
    -- Only evaluate rows that claim N/A.
    IF NEW."Is_Not_Applicable" IS NOT TRUE
       AND NEW."Planned_Avoidance_Status" IS DISTINCT FROM 'N/A'
    THEN
        RETURN NEW;
    END IF;

    -- Without Snapshot_ID, neither PDM cross-table path can be verified.
    IF NEW."Snapshot_ID" IS NULL THEN
        RAISE EXCEPTION
          'ROUTE_KPI N/A requires a Snapshot_ID so its PDM eligibility can be verified (Route_KPI_ID=%).',
          NEW."Route_KPI_ID"
          USING ERRCODE = 'check_violation';
    END IF;

    -- Resolve the exact snapshot/run pair and ensure Session consistency.
    SELECT cs."Session_ID", cs."Reroute_Run_ID"
      INTO snapshot_session, snapshot_run_id
      FROM public."CANDIDATE_SNAPSHOT" cs
     WHERE cs."Snapshot_ID" = NEW."Snapshot_ID";

    IF NOT FOUND THEN
        RAISE EXCEPTION
          'ROUTE_KPI references unknown Snapshot_ID=%.',
          NEW."Snapshot_ID"
          USING ERRCODE = 'foreign_key_violation';
    END IF;

    IF snapshot_session IS DISTINCT FROM NEW."Session_ID" THEN
        RAISE EXCEPTION
          'ROUTE_KPI Session_ID must match CANDIDATE_SNAPSHOT for Snapshot_ID=%.',
          NEW."Snapshot_ID"
          USING ERRCODE = 'check_violation';
    END IF;

    -- Condition (a): the Avoid_Edge_Set for this exact reroute run is empty.
    SELECT EXISTS (
        SELECT 1
          FROM public."AVOID_EDGE_SET_AUDIT" aa
         WHERE aa."Session_ID" = NEW."Session_ID"
           AND aa."Reroute_Run_ID" = snapshot_run_id
           AND aa."Avoid_Edge_Count" = 0
    )
    INTO eligible_empty_avoid_set;

    -- Condition (b): exposure is not evaluated or has no matching historical record
    -- for this exact (Snapshot_ID, Route_ID).
    SELECT EXISTS (
        SELECT 1
          FROM public."CANDIDATE_ROUTE" cr
         WHERE cr."Snapshot_ID" = NEW."Snapshot_ID"
           AND cr."Route_ID" = NEW."Route_ID"
           AND cr."Exposure_Status" IN (
               'NOT_EVALUATED',
               'NO_MATCHING_HISTORICAL_RECORD'
           )
    )
    INTO eligible_exposure_status;

    IF NOT (eligible_empty_avoid_set OR eligible_exposure_status) THEN
        RAISE EXCEPTION
          'ROUTE_KPI N/A is not eligible: neither empty Avoid_Edge_Set nor an allowed CANDIDATE_ROUTE Exposure_Status exists for Snapshot_ID=%, Route_ID=%.',
          NEW."Snapshot_ID", NEW."Route_ID"
          USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END
$fn$;

DROP TRIGGER IF EXISTS "trg_route_kpi_na_eligibility"
ON public."ROUTE_KPI";

CREATE TRIGGER "trg_route_kpi_na_eligibility"
BEFORE INSERT OR UPDATE OF
    "Session_ID",
    "Route_ID",
    "Snapshot_ID",
    "Planned_Avoidance_Status",
    "Is_Not_Applicable"
ON public."ROUTE_KPI"
FOR EACH ROW
EXECUTE FUNCTION public.fn_route_kpi_na_eligibility();

-- ---------------------------------------------------------------------------
-- POST-INSTALL AUDIT
-- ---------------------------------------------------------------------------
SELECT
    c.relname AS table_name,
    t.tgname AS trigger_name,
    CASE t.tgenabled
        WHEN 'O' THEN 'ENABLED'
        WHEN 'D' THEN 'DISABLED'
        WHEN 'R' THEN 'REPLICA'
        WHEN 'A' THEN 'ALWAYS'
    END AS trigger_status,
    pg_get_triggerdef(t.oid, true) AS trigger_definition
FROM pg_trigger t
JOIN pg_class c ON c.oid = t.tgrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND NOT t.tgisinternal
  AND t.tgname = 'trg_route_kpi_na_eligibility';

COMMIT;
