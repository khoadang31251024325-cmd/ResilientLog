-- ResilientLog | PostgreSQL 16 + PostGIS 3.4
-- Script 05A: Install core business triggers explicitly described in the PDM.
-- Scope: GPS source immutability/matching, SIMULATION_STATE source guard,
--        CANDIDATE_ROUTE visible display limits + same-session consistency,
--        SELECTED_ROUTE_RECORD SWITCH/SUCCESS consistency.
--
-- This script does NOT modify tables, columns, FR/NFR, indexes, or application logic.
-- It replaces only the named trigger functions/triggers below.
-- Run in database: resilientlog
-- Review the preflight output before executing the installation section.

BEGIN;

-- ---------------------------------------------------------------------------
-- 0. PREFLIGHT: fail before installation if required tables/columns are absent.
-- ---------------------------------------------------------------------------
DO $preflight$
DECLARE
    missing_items TEXT;
BEGIN
    WITH required(table_name, column_name) AS (
        VALUES
          ('DELIVERY_SESSION','Session_ID'),
          ('DELIVERY_SESSION','GPS_Source_Type'),
          ('DELIVERY_SESSION','Session_Status'),
          ('GPS_SAMPLE','Session_ID'),
          ('GPS_SAMPLE','Source_Type'),
          ('SIMULATION_STATE','Session_ID'),
          ('CANDIDATE_SNAPSHOT','Snapshot_ID'),
          ('CANDIDATE_SNAPSHOT','Session_ID'),
          ('CANDIDATE_ROUTE','Candidate_ID'),
          ('CANDIDATE_ROUTE','Snapshot_ID'),
          ('CANDIDATE_ROUTE','Route_ID'),
          ('CANDIDATE_ROUTE','Route_Type'),
          ('CANDIDATE_ROUTE','Is_Visible'),
          ('ROUTE','Route_ID'),
          ('ROUTE','Session_ID'),
          ('SELECTED_ROUTE_RECORD','Session_ID'),
          ('SELECTED_ROUTE_RECORD','Decision_Log_ID'),
          ('SELECTED_ROUTE_RECORD','Candidate_ID'),
          ('SELECTED_ROUTE_RECORD','Selected_Route_ID'),
          ('ROUTE_DECISION_LOG','Decision_Log_ID'),
          ('ROUTE_DECISION_LOG','Session_ID'),
          ('ROUTE_DECISION_LOG','Snapshot_ID'),
          ('ROUTE_DECISION_LOG','Selected_Route_ID'),
          ('ROUTE_DECISION_LOG','Decision'),
          ('ROUTE_DECISION_LOG','Commit_Status')
    ),
    missing AS (
        SELECT r.table_name || '.' || r.column_name AS item
        FROM required r
        LEFT JOIN information_schema.columns c
          ON c.table_schema='public'
         AND c.table_name=r.table_name
         AND c.column_name=r.column_name
        WHERE c.column_name IS NULL
    )
    SELECT string_agg(item, ', ' ORDER BY item) INTO missing_items
    FROM missing;

    IF missing_items IS NOT NULL THEN
        RAISE EXCEPTION
          '05A PREFLIGHT FAILED. Missing required columns: %', missing_items;
    END IF;
END
$preflight$;

-- ---------------------------------------------------------------------------
-- 1. DELIVERY_SESSION: GPS_Source_Type becomes immutable after RUNNING
--    or after the first GPS_SAMPLE exists. Other columns (e.g. Active_Route_ID)
--    are not blocked by this trigger.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_session_gps_source_immutable()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
BEGIN
    IF NEW."GPS_Source_Type" IS DISTINCT FROM OLD."GPS_Source_Type" THEN
        IF OLD."Session_Status" = 'RUNNING'
           OR EXISTS (
               SELECT 1
               FROM public."GPS_SAMPLE" gs
               WHERE gs."Session_ID" = OLD."Session_ID"
           )
        THEN
            RAISE EXCEPTION
              'GPS_Source_Type is immutable after Session RUNNING or after GPS_SAMPLE exists (Session_ID=%).',
              OLD."Session_ID"
              USING ERRCODE = 'check_violation';
        END IF;
    END IF;

    RETURN NEW;
END
$fn$;

DROP TRIGGER IF EXISTS "trg_session_gps_source_immutable"
ON public."DELIVERY_SESSION";

CREATE TRIGGER "trg_session_gps_source_immutable"
BEFORE UPDATE OF "GPS_Source_Type"
ON public."DELIVERY_SESSION"
FOR EACH ROW
EXECUTE FUNCTION public.fn_session_gps_source_immutable();

-- ---------------------------------------------------------------------------
-- 2. GPS_SAMPLE: sample source must match the locked source of its Session.
--    A NULL Session.GPS_Source_Type is rejected (source not yet selected).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_gps_sample_source_match()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
DECLARE
    session_source VARCHAR;
BEGIN
    SELECT ds."GPS_Source_Type"
      INTO session_source
      FROM public."DELIVERY_SESSION" ds
     WHERE ds."Session_ID" = NEW."Session_ID"
     FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
          'GPS_SAMPLE references unknown Session_ID=%', NEW."Session_ID"
          USING ERRCODE = 'foreign_key_violation';
    END IF;

    IF session_source IS NULL THEN
        RAISE EXCEPTION
          'GPS_Source_Type must be selected before inserting GPS_SAMPLE (Session_ID=%).',
          NEW."Session_ID"
          USING ERRCODE = 'check_violation';
    END IF;

    IF NEW."Source_Type" IS DISTINCT FROM session_source THEN
        RAISE EXCEPTION
          'GPS_SAMPLE.Source_Type (%) must match DELIVERY_SESSION.GPS_Source_Type (%) for Session_ID=%.',
          NEW."Source_Type", session_source, NEW."Session_ID"
          USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END
$fn$;

DROP TRIGGER IF EXISTS "trg_gps_sample_source_match"
ON public."GPS_SAMPLE";

CREATE TRIGGER "trg_gps_sample_source_match"
BEFORE INSERT OR UPDATE OF "Session_ID", "Source_Type"
ON public."GPS_SAMPLE"
FOR EACH ROW
EXECUTE FUNCTION public.fn_gps_sample_source_match();

-- ---------------------------------------------------------------------------
-- 3. SIMULATION_STATE: only SIMULATED Sessions may create simulation state.
--    The trigger intentionally does not synthesize or alter simulation data.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_simulation_state_source_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
DECLARE
    session_source VARCHAR;
BEGIN
    SELECT ds."GPS_Source_Type"
      INTO session_source
      FROM public."DELIVERY_SESSION" ds
     WHERE ds."Session_ID" = NEW."Session_ID"
     FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
          'SIMULATION_STATE references unknown Session_ID=%', NEW."Session_ID"
          USING ERRCODE = 'foreign_key_violation';
    END IF;

    IF session_source IS DISTINCT FROM 'SIMULATED' THEN
        RAISE EXCEPTION
          'SIMULATION_STATE is allowed only for SIMULATED Sessions (Session_ID=%).',
          NEW."Session_ID"
          USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END
$fn$;

DROP TRIGGER IF EXISTS "trg_simulation_state_source_guard"
ON public."SIMULATION_STATE";

CREATE TRIGGER "trg_simulation_state_source_guard"
BEFORE INSERT OR UPDATE OF "Session_ID"
ON public."SIMULATION_STATE"
FOR EACH ROW
EXECUTE FUNCTION public.fn_simulation_state_source_guard();

-- ---------------------------------------------------------------------------
-- 4. CANDIDATE_ROUTE: same Session across Snapshot and Route; visible limits:
--    <= 1 CURRENT, <= 2 ALTERNATIVE, <= 3 visible rows per Snapshot.
--    Per-Snapshot transaction advisory lock serializes concurrent writes.
--    Existing partial unique index for CURRENT remains in place.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_candidate_route_snapshot_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
DECLARE
    snapshot_session VARCHAR;
    route_session VARCHAR;
    current_count INTEGER;
    alternative_count INTEGER;
    visible_count INTEGER;
    lock_key BIGINT;
    excluded_candidate_id VARCHAR;
BEGIN
    SELECT cs."Session_ID"
      INTO snapshot_session
      FROM public."CANDIDATE_SNAPSHOT" cs
     WHERE cs."Snapshot_ID" = NEW."Snapshot_ID";

    IF NOT FOUND THEN
        RAISE EXCEPTION
          'Unknown Snapshot_ID=% in CANDIDATE_ROUTE.', NEW."Snapshot_ID"
          USING ERRCODE = 'foreign_key_violation';
    END IF;

    SELECT r."Session_ID"
      INTO route_session
      FROM public."ROUTE" r
     WHERE r."Route_ID" = NEW."Route_ID";

    IF NOT FOUND THEN
        RAISE EXCEPTION
          'Unknown Route_ID=% in CANDIDATE_ROUTE.', NEW."Route_ID"
          USING ERRCODE = 'foreign_key_violation';
    END IF;

    IF snapshot_session IS DISTINCT FROM route_session THEN
        RAISE EXCEPTION
          'CANDIDATE_ROUTE Snapshot and Route must belong to the same Session (Snapshot_ID=%).',
          NEW."Snapshot_ID"
          USING ERRCODE = 'check_violation';
    END IF;

    IF NEW."Is_Visible" IS TRUE THEN
        lock_key := hashtextextended(NEW."Snapshot_ID"::text, 0);
        PERFORM pg_advisory_xact_lock(lock_key);
        IF TG_OP = 'UPDATE' THEN
            excluded_candidate_id := OLD."Candidate_ID";
        ELSE
            excluded_candidate_id := NULL;
        END IF;

        SELECT
            count(*) FILTER (WHERE cr."Route_Type" = 'CURRENT'),
            count(*) FILTER (WHERE cr."Route_Type" = 'ALTERNATIVE'),
            count(*)
          INTO current_count, alternative_count, visible_count
          FROM public."CANDIDATE_ROUTE" cr
         WHERE cr."Snapshot_ID" = NEW."Snapshot_ID"
           AND cr."Is_Visible" IS TRUE
           AND cr."Candidate_ID" IS DISTINCT FROM excluded_candidate_id;

        current_count := COALESCE(current_count, 0);
        alternative_count := COALESCE(alternative_count, 0);
        visible_count := COALESCE(visible_count, 0);

        IF NEW."Route_Type" = 'CURRENT' AND current_count >= 1 THEN
            RAISE EXCEPTION
              'A Snapshot may contain at most one visible CURRENT candidate (Snapshot_ID=%).',
              NEW."Snapshot_ID"
              USING ERRCODE = 'check_violation';
        END IF;

        IF NEW."Route_Type" = 'ALTERNATIVE' AND alternative_count >= 2 THEN
            RAISE EXCEPTION
              'A Snapshot may contain at most two visible ALTERNATIVE candidates (Snapshot_ID=%).',
              NEW."Snapshot_ID"
              USING ERRCODE = 'check_violation';
        END IF;

        IF visible_count >= 3 THEN
            RAISE EXCEPTION
              'A Snapshot may contain at most three visible candidates in total (Snapshot_ID=%).',
              NEW."Snapshot_ID"
              USING ERRCODE = 'check_violation';
        END IF;
    END IF;

    RETURN NEW;
END
$fn$;

DROP TRIGGER IF EXISTS "trg_candidate_route_snapshot_guard"
ON public."CANDIDATE_ROUTE";

CREATE TRIGGER "trg_candidate_route_snapshot_guard"
BEFORE INSERT OR UPDATE OF "Snapshot_ID", "Route_ID", "Route_Type", "Is_Visible"
ON public."CANDIDATE_ROUTE"
FOR EACH ROW
EXECUTE FUNCTION public.fn_candidate_route_snapshot_guard();

-- ---------------------------------------------------------------------------
-- 5. SELECTED_ROUTE_RECORD: record only for an ACCEPTED SWITCH with SUCCESS;
--    Candidate must belong to the decision's Snapshot and Session and must
--    reference the same selected Route. This does not perform the route switch.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_selected_route_record_switch_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
DECLARE
    decision_row RECORD;
    candidate_row RECORD;
BEGIN
    SELECT
        dl."Session_ID",
        dl."Snapshot_ID",
        dl."Selected_Route_ID",
        dl."Decision",
        dl."Commit_Status"
      INTO decision_row
      FROM public."ROUTE_DECISION_LOG" dl
     WHERE dl."Decision_Log_ID" = NEW."Decision_Log_ID";

    IF NOT FOUND THEN
        RAISE EXCEPTION
          'Unknown Decision_Log_ID=% in SELECTED_ROUTE_RECORD.',
          NEW."Decision_Log_ID"
          USING ERRCODE = 'foreign_key_violation';
    END IF;

    IF decision_row."Decision" IS DISTINCT FROM 'SWITCH'
       OR decision_row."Commit_Status" IS DISTINCT FROM 'SUCCESS'
    THEN
        RAISE EXCEPTION
          'SELECTED_ROUTE_RECORD requires an ACCEPTED SWITCH with Commit_Status=SUCCESS (Decision_Log_ID=%).',
          NEW."Decision_Log_ID"
          USING ERRCODE = 'check_violation';
    END IF;

    IF NEW."Session_ID" IS DISTINCT FROM decision_row."Session_ID"
       OR NEW."Selected_Route_ID" IS DISTINCT FROM decision_row."Selected_Route_ID"
    THEN
        RAISE EXCEPTION
          'SELECTED_ROUTE_RECORD Session_ID/Selected_Route_ID must match ROUTE_DECISION_LOG (Decision_Log_ID=%).',
          NEW."Decision_Log_ID"
          USING ERRCODE = 'check_violation';
    END IF;

    SELECT cs."Session_ID", cr."Route_ID"
      INTO candidate_row
      FROM public."CANDIDATE_ROUTE" cr
      JOIN public."CANDIDATE_SNAPSHOT" cs
        ON cs."Snapshot_ID" = cr."Snapshot_ID"
     WHERE cr."Candidate_ID" = NEW."Candidate_ID"
       AND cr."Snapshot_ID" = decision_row."Snapshot_ID";

    IF NOT FOUND THEN
        RAISE EXCEPTION
          'Candidate_ID=% must belong to the Snapshot referenced by Decision_Log_ID=%.',
          NEW."Candidate_ID", NEW."Decision_Log_ID"
          USING ERRCODE = 'check_violation';
    END IF;

    IF candidate_row."Session_ID" IS DISTINCT FROM decision_row."Session_ID"
       OR candidate_row."Route_ID" IS DISTINCT FROM NEW."Selected_Route_ID"
    THEN
        RAISE EXCEPTION
          'Selected Candidate must belong to the same Session and Selected_Route as the Decision_Log_ID=%.',
          NEW."Decision_Log_ID"
          USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END
$fn$;

DROP TRIGGER IF EXISTS "trg_selected_route_record_switch_guard"
ON public."SELECTED_ROUTE_RECORD";

CREATE TRIGGER "trg_selected_route_record_switch_guard"
BEFORE INSERT OR UPDATE OF
    "Session_ID", "Decision_Log_ID", "Candidate_ID", "Selected_Route_ID"
ON public."SELECTED_ROUTE_RECORD"
FOR EACH ROW
EXECUTE FUNCTION public.fn_selected_route_record_switch_guard();

-- ---------------------------------------------------------------------------
-- 6. POST-INSTALL AUDIT: list the triggers installed by this script.
-- ---------------------------------------------------------------------------
SELECT
    n.nspname AS schema_name,
    c.relname AS table_name,
    t.tgname AS trigger_name,
    pg_get_triggerdef(t.oid, true) AS trigger_definition,
    t.tgenabled AS enabled_state
FROM pg_trigger t
JOIN pg_class c ON c.oid = t.tgrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND NOT t.tgisinternal
  AND t.tgname IN (
      'trg_session_gps_source_immutable',
      'trg_gps_sample_source_match',
      'trg_simulation_state_source_guard',
      'trg_candidate_route_snapshot_guard',
      'trg_selected_route_record_switch_guard'
  )
ORDER BY c.relname, t.tgname;

COMMIT;
