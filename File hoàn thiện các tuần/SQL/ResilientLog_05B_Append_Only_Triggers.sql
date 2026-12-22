-- ResilientLog | PostgreSQL 16 + PostGIS 3.4
-- Script 05B: Append-only protection for immutable snapshot/history tables.
-- Source: Physical Data Model dated 2026-12-05.
--
-- Enforces:
--   1) PARAMETER_SNAPSHOT: no UPDATE / DELETE
--   2) CANDIDATE_SNAPSHOT: immutable after INSERT (no UPDATE / DELETE)
--   3) SESSION_STATUS_TRANSITION_LOG: append-only (no UPDATE / DELETE)
--
-- D5 is the base graph dataset/artifact, not a relational table in the
-- 49-table PostgreSQL schema. Its immutability is managed at the dataset/
-- GraphML release level, so this SQL script does not create a D5 trigger.
--
-- No table, column, FK, UNIQUE, CHECK, FR/NFR, or application logic changes.
-- Idempotent: rerunning replaces only the named functions/triggers.

BEGIN;

-- ---------------------------------------------------------------------------
-- PREFLIGHT: required tables must exist in public.
-- ---------------------------------------------------------------------------
DO $preflight$
DECLARE
    missing_tables TEXT;
BEGIN
    WITH required(table_name) AS (
        VALUES
          ('PARAMETER_SNAPSHOT'),
          ('CANDIDATE_SNAPSHOT'),
          ('SESSION_STATUS_TRANSITION_LOG')
    ),
    missing AS (
        SELECT r.table_name
        FROM required r
        WHERE to_regclass(format('public.%I', r.table_name)) IS NULL
    )
    SELECT string_agg(table_name, ', ' ORDER BY table_name)
      INTO missing_tables
      FROM missing;

    IF missing_tables IS NOT NULL THEN
        RAISE EXCEPTION
          '05B PREFLIGHT FAILED. Missing required public tables: %',
          missing_tables;
    END IF;
END
$preflight$;

-- ---------------------------------------------------------------------------
-- Shared function: reject UPDATE and DELETE on append-only tables.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_reject_update_delete_append_only()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
BEGIN
    RAISE EXCEPTION
      'Operation % is not allowed on append-only table %.%',
      TG_OP, TG_TABLE_SCHEMA, TG_TABLE_NAME
      USING ERRCODE = 'check_violation';
END
$fn$;

-- PARAMETER_SNAPSHOT
DROP TRIGGER IF EXISTS "trg_parameter_snapshot_append_only"
ON public."PARAMETER_SNAPSHOT";

CREATE TRIGGER "trg_parameter_snapshot_append_only"
BEFORE UPDATE OR DELETE
ON public."PARAMETER_SNAPSHOT"
FOR EACH ROW
EXECUTE FUNCTION public.fn_reject_update_delete_append_only();

-- CANDIDATE_SNAPSHOT
DROP TRIGGER IF EXISTS "trg_candidate_snapshot_append_only"
ON public."CANDIDATE_SNAPSHOT";

CREATE TRIGGER "trg_candidate_snapshot_append_only"
BEFORE UPDATE OR DELETE
ON public."CANDIDATE_SNAPSHOT"
FOR EACH ROW
EXECUTE FUNCTION public.fn_reject_update_delete_append_only();

-- SESSION_STATUS_TRANSITION_LOG
DROP TRIGGER IF EXISTS "trg_session_status_transition_log_append_only"
ON public."SESSION_STATUS_TRANSITION_LOG";

CREATE TRIGGER "trg_session_status_transition_log_append_only"
BEFORE UPDATE OR DELETE
ON public."SESSION_STATUS_TRANSITION_LOG"
FOR EACH ROW
EXECUTE FUNCTION public.fn_reject_update_delete_append_only();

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
  AND t.tgname IN (
      'trg_parameter_snapshot_append_only',
      'trg_candidate_snapshot_append_only',
      'trg_session_status_transition_log_append_only'
  )
ORDER BY c.relname, t.tgname;

COMMIT;
