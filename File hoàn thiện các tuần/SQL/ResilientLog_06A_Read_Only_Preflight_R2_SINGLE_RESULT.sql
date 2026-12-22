-- ResilientLog | PostgreSQL 16 + PostGIS 3.4
-- Script 06A-R2: SINGLE RESULT-SET read-only preflight.
-- This version consolidates all audit sections into ONE query so pgAdmin
-- exports one complete CSV instead of only the final result grid.
-- No INSERT / UPDATE / DELETE / DDL. No data is modified.

WITH business_tables AS (
    SELECT c.oid, n.nspname, c.relname, GREATEST(c.reltuples, 0)::bigint AS estimated_rows
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r','p')
      AND c.relname <> 'spatial_ref_sys'
),
table_estimates AS (
    SELECT
        '01_TABLE_ESTIMATES'::text AS section,
        bt.relname::text AS object_name,
        bt.estimated_rows::text AS result,
        'Estimated rows from PostgreSQL statistics; not an exact count'::text AS detail
    FROM business_tables bt
),
core_counts AS (
    SELECT 'DELIVERY_SESSION'::text AS table_name, COUNT(*)::bigint AS row_count FROM public."DELIVERY_SESSION"
    UNION ALL SELECT 'GPS_SAMPLE', COUNT(*) FROM public."GPS_SAMPLE"
    UNION ALL SELECT 'ROUTE', COUNT(*) FROM public."ROUTE"
    UNION ALL SELECT 'ROUTE_EDGE', COUNT(*) FROM public."ROUTE_EDGE"
    UNION ALL SELECT 'OSM_EDGE', COUNT(*) FROM public."OSM_EDGE"
    UNION ALL SELECT 'CANDIDATE_SNAPSHOT', COUNT(*) FROM public."CANDIDATE_SNAPSHOT"
    UNION ALL SELECT 'CANDIDATE_ROUTE', COUNT(*) FROM public."CANDIDATE_ROUTE"
    UNION ALL SELECT 'ROUTE_KPI', COUNT(*) FROM public."ROUTE_KPI"
    UNION ALL SELECT 'PARAMETER_SNAPSHOT', COUNT(*) FROM public."PARAMETER_SNAPSHOT"
    UNION ALL SELECT 'SESSION_STATUS_TRANSITION_LOG', COUNT(*) FROM public."SESSION_STATUS_TRANSITION_LOG"
),
exact_counts AS (
    SELECT
        '02_CORE_EXACT_COUNTS'::text AS section,
        table_name::text AS object_name,
        row_count::text AS result,
        'Exact COUNT(*)'::text AS detail
    FROM core_counts
),
trigger_audit AS (
    SELECT
        '03_TRIGGER_INVENTORY'::text AS section,
        c.relname::text AS object_name,
        t.tgname::text AS result,
        concat(
            'status=', CASE t.tgenabled
                WHEN 'O' THEN 'ENABLED'
                WHEN 'D' THEN 'DISABLED'
                WHEN 'R' THEN 'REPLICA'
                WHEN 'A' THEN 'ALWAYS'
                ELSE 'UNKNOWN'
            END,
            '; deferrable=', t.tgdeferrable,
            '; initially_deferred=', t.tginitdeferred,
            '; definition=', pg_get_triggerdef(t.oid, true)
        ) AS detail
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND NOT t.tgisinternal
),
fk_audit AS (
    SELECT
        '04_FOREIGN_KEY_AUDIT'::text AS section,
        conrelid::regclass::text AS object_name,
        conname::text AS result,
        concat(
            'validated=', convalidated,
            '; deferrable=', condeferrable,
            '; initially_deferred=', condeferred,
            '; definition=', pg_get_constraintdef(oid, true)
        ) AS detail
    FROM pg_constraint
    WHERE contype = 'f'
      AND connamespace = 'public'::regnamespace
),
check_audit AS (
    SELECT
        '05_CHECK_AUDIT'::text AS section,
        conrelid::regclass::text AS object_name,
        conname::text AS result,
        concat(
            'validated=', convalidated,
            '; definition=', pg_get_constraintdef(oid, true)
        ) AS detail
    FROM pg_constraint
    WHERE contype = 'c'
      AND connamespace = 'public'::regnamespace
      AND conrelid <> 'public.spatial_ref_sys'::regclass
),
summary AS (
    SELECT
        '06_SUMMARY'::text AS section,
        'Business tables / user triggers / FK / CHECK'::text AS object_name,
        concat(
            'tables=', (SELECT COUNT(*) FROM business_tables),
            '; user_triggers=', (SELECT COUNT(*) FROM trigger_audit),
            '; FK=', (SELECT COUNT(*) FROM fk_audit),
            '; CHECK=', (SELECT COUNT(*) FROM check_audit)
        ) AS result,
        'Read-only catalog/data audit; no changes made'::text AS detail
)
SELECT section, object_name, result, detail FROM table_estimates
UNION ALL
SELECT section, object_name, result, detail FROM exact_counts
UNION ALL
SELECT section, object_name, result, detail FROM trigger_audit
UNION ALL
SELECT section, object_name, result, detail FROM fk_audit
UNION ALL
SELECT section, object_name, result, detail FROM check_audit
UNION ALL
SELECT section, object_name, result, detail FROM summary
ORDER BY section, object_name, result;
