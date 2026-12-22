/*
 ResilientLog - Script 04C: CHECK + Trigger Preflight Audit
 PostgreSQL 16 + PostGIS 3.4 | READ-ONLY

 Purpose:
 1) Export the exact CHECK constraint names/definitions/validation state.
 2) Inventory columns for tables involved in PDM cross-row / trigger rules.
 3) Inventory existing indexes and user triggers on those tables.

 This script performs SELECT only. It does not create, alter, or delete anything.
 Run the whole script in pgAdmin (F5). Export each result grid as CSV if needed.
*/

-- RESULT 1: Exact CHECK inventory (business tables only)
SELECT
    n.nspname AS schema_name,
    t.relname AS table_name,
    c.conname AS constraint_name,
    pg_get_constraintdef(c.oid, true) AS definition,
    c.convalidated AS is_validated,
    c.connoinherit AS no_inherit
FROM pg_constraint c
JOIN pg_class t ON t.oid = c.conrelid
JOIN pg_namespace n ON n.oid = t.relnamespace
WHERE n.nspname = 'public'
  AND t.relkind = 'r'
  AND t.relname <> 'spatial_ref_sys'
  AND c.contype = 'c'
ORDER BY t.relname, c.conname;

-- RESULT 2: Column inventory for tables participating in PDM trigger/service rules
WITH target_tables(table_name) AS (
    VALUES
      ('DELIVERY_SESSION'), ('GPS_SAMPLE'), ('PARAMETER_SNAPSHOT'),
      ('CANDIDATE_SNAPSHOT'), ('CANDIDATE_ROUTE'), ('ROUTE'),
      ('ROUTE_EDGE'), ('ROUTE_DECISION_LOG'), ('SELECTED_ROUTE_RECORD'),
      ('REROUTE_TRIGGER'), ('REROUTE_RUN'), ('ROUTE_KPI'),
      ('HISTORICAL_MAPPING'), ('AVOID_EDGE_SET_AUDIT'), ('AVOID_EDGE_SET_ITEM')
)
SELECT
    c.table_name,
    c.ordinal_position,
    c.column_name,
    c.data_type,
    c.udt_name,
    c.is_nullable,
    c.character_maximum_length,
    c.numeric_precision,
    c.numeric_scale
FROM information_schema.columns c
JOIN target_tables x ON x.table_name = c.table_name
WHERE c.table_schema = 'public'
ORDER BY c.table_name, c.ordinal_position;

-- RESULT 3: Index inventory for the same target tables
WITH target_tables(table_name) AS (
    VALUES
      ('DELIVERY_SESSION'), ('GPS_SAMPLE'), ('PARAMETER_SNAPSHOT'),
      ('CANDIDATE_SNAPSHOT'), ('CANDIDATE_ROUTE'), ('ROUTE'),
      ('ROUTE_EDGE'), ('ROUTE_DECISION_LOG'), ('SELECTED_ROUTE_RECORD'),
      ('REROUTE_TRIGGER'), ('REROUTE_RUN'), ('ROUTE_KPI'),
      ('HISTORICAL_MAPPING'), ('AVOID_EDGE_SET_AUDIT'), ('AVOID_EDGE_SET_ITEM')
)
SELECT
    t.relname AS table_name,
    i.relname AS index_name,
    ix.indisprimary AS is_primary,
    ix.indisunique AS is_unique,
    ix.indisvalid AS is_valid,
    pg_get_indexdef(ix.indexrelid) AS index_definition
FROM pg_index ix
JOIN pg_class t ON t.oid = ix.indrelid
JOIN pg_class i ON i.oid = ix.indexrelid
JOIN pg_namespace n ON n.oid = t.relnamespace
JOIN target_tables x ON x.table_name = t.relname
WHERE n.nspname = 'public'
ORDER BY t.relname, i.relname;

-- RESULT 4: Existing non-internal triggers on the same tables
WITH target_tables(table_name) AS (
    VALUES
      ('DELIVERY_SESSION'), ('GPS_SAMPLE'), ('PARAMETER_SNAPSHOT'),
      ('CANDIDATE_SNAPSHOT'), ('CANDIDATE_ROUTE'), ('ROUTE'),
      ('ROUTE_EDGE'), ('ROUTE_DECISION_LOG'), ('SELECTED_ROUTE_RECORD'),
      ('REROUTE_TRIGGER'), ('REROUTE_RUN'), ('ROUTE_KPI'),
      ('HISTORICAL_MAPPING'), ('AVOID_EDGE_SET_AUDIT'), ('AVOID_EDGE_SET_ITEM')
)
SELECT
    t.relname AS table_name,
    tr.tgname AS trigger_name,
    pg_get_triggerdef(tr.oid, true) AS trigger_definition,
    tr.tgenabled AS enabled_state
FROM pg_trigger tr
JOIN pg_class t ON t.oid = tr.tgrelid
JOIN pg_namespace n ON n.oid = t.relnamespace
JOIN target_tables x ON x.table_name = t.relname
WHERE n.nspname = 'public'
  AND NOT tr.tgisinternal
ORDER BY t.relname, tr.tgname;

-- RESULT 5: Summary counts
SELECT
    (SELECT COUNT(*)
     FROM pg_constraint c
     JOIN pg_class t ON t.oid = c.conrelid
     JOIN pg_namespace n ON n.oid = t.relnamespace
     WHERE n.nspname = 'public' AND t.relkind = 'r'
       AND t.relname <> 'spatial_ref_sys' AND c.contype = 'c') AS total_check_constraints,
    (SELECT COUNT(DISTINCT c.conrelid)
     FROM pg_constraint c
     JOIN pg_class t ON t.oid = c.conrelid
     JOIN pg_namespace n ON n.oid = t.relnamespace
     WHERE n.nspname = 'public' AND t.relkind = 'r'
       AND t.relname <> 'spatial_ref_sys' AND c.contype = 'c') AS tables_with_check,
    (SELECT COUNT(*)
     FROM pg_trigger tr
     JOIN pg_class t ON t.oid = tr.tgrelid
     JOIN pg_namespace n ON n.oid = t.relnamespace
     WHERE n.nspname = 'public' AND NOT tr.tgisinternal) AS user_triggers_in_public;
