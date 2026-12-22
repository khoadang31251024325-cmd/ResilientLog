-- ResilientLog | Script 06B-1: GPS / SIMULATION test-fixture readiness
-- PostgreSQL 16 + PostGIS 3.4
-- READ-ONLY: no INSERT / UPDATE / DELETE / DDL.
-- Purpose: identify whether valid DEVICE/SIMULATED test sessions can be
-- constructed from existing reference/catalog rows without inventing IDs.

WITH core AS (
    SELECT *
    FROM (VALUES
      ('DELIVERY_SESSION'::text),
      ('GPS_SAMPLE'),
      ('SIMULATION_STATE'),
      ('ROUTE'),
      ('OSM_NODE'),
      ('GRAPH_VERSION'),
      ('SCENARIO'),
      ('DATASET_VERSION'),
      ('MAPMATCH_RULE_VERSION'),
      ('ALGORITHM_VERSION'),
      ('CONFIG_SET'),
      ('VEHICLE_TYPE'),
      ('CARGO_GROUP')
    ) v(table_name)
),
counts AS (
    SELECT
      c.table_name,
      CASE
        WHEN to_regclass(format('public.%I', c.table_name)) IS NULL THEN NULL
        ELSE (xpath('/row/n/text()', query_to_xml(
          format('SELECT COUNT(*) AS n FROM public.%I', c.table_name),
          false, true, ''
        )))[1]::text::bigint
      END AS exact_rows
    FROM core c
),
fk AS (
    SELECT
      conrelid::regclass::text AS child_table,
      confrelid::regclass::text AS parent_table,
      conname,
      pg_get_constraintdef(oid, true) AS definition,
      convalidated
    FROM pg_constraint
    WHERE contype='f'
      AND connamespace='public'::regnamespace
      AND conrelid IN (
        'public."DELIVERY_SESSION"'::regclass,
        'public."GPS_SAMPLE"'::regclass,
        'public."SIMULATION_STATE"'::regclass
      )
),
trigger_functions AS (
    SELECT
      p.proname,
      pg_get_functiondef(p.oid) AS function_definition
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public'
      AND p.proname IN (
        'fn_session_gps_source_immutable',
        'fn_gps_sample_source_match',
        'fn_simulation_state_source_guard'
      )
),
trigger_inventory AS (
    SELECT
      c.relname AS table_name,
      t.tgname AS trigger_name,
      CASE t.tgenabled
        WHEN 'O' THEN 'ENABLED'
        WHEN 'D' THEN 'DISABLED'
        WHEN 'R' THEN 'REPLICA'
        WHEN 'A' THEN 'ALWAYS'
      END AS status,
      p.proname AS function_name
    FROM pg_trigger t
    JOIN pg_class c ON c.oid=t.tgrelid
    JOIN pg_namespace n ON n.oid=c.relnamespace
    JOIN pg_proc p ON p.oid=t.tgfoid
    WHERE n.nspname='public'
      AND NOT t.tgisinternal
      AND t.tgname IN (
        'trg_session_gps_source_immutable',
        'trg_gps_sample_source_match',
        'trg_simulation_state_source_guard'
      )
)
SELECT
  '01_REFERENCE_TABLE_COUNTS'::text AS section,
  table_name AS object_name,
  COALESCE(exact_rows::text, 'TABLE_NOT_FOUND') AS result,
  'Exact COUNT(*)'::text AS detail
FROM counts

UNION ALL

SELECT
  '02_CORE_FK_DEPENDENCIES',
  child_table,
  conname,
  concat('parent=',parent_table,
         '; validated=',convalidated,
         '; ',definition)
FROM fk

UNION ALL

SELECT
  '03_GPS_TRIGGER_STATUS',
  table_name,
  trigger_name,
  concat('status=',status,'; function=',function_name)
FROM trigger_inventory

UNION ALL

SELECT
  '04_TRIGGER_FUNCTION_SOURCE',
  proname,
  'FUNCTION_FOUND',
  function_definition
FROM trigger_functions

ORDER BY section, object_name, result;
