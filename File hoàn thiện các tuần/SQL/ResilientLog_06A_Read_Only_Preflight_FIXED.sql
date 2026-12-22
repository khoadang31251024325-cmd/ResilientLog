-- ResilientLog | PostgreSQL 16 + PostGIS 3.4
-- Script 06A: READ-ONLY preflight before transactional database tests.
-- This script does not INSERT, UPDATE, DELETE, ALTER, CREATE or DROP anything.
-- Run against database: resilientlog

-- 1) Business-table row counts (49 tables expected; spatial_ref_sys excluded).
WITH business_tables AS (
    SELECT c.oid, n.nspname, c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r','p')
      AND c.relname <> 'spatial_ref_sys'
),
row_counts AS (
    SELECT
        bt.nspname AS schema_name,
        bt.relname AS table_name,
        GREATEST(c.reltuples, 0)::bigint AS estimated_rows
    FROM business_tables bt
    JOIN pg_class c ON c.oid = bt.oid
)
SELECT
    '01_TABLE_ESTIMATES' AS section,
    table_name AS object_name,
    estimated_rows::text AS result,
    'Estimated rows from PostgreSQL statistics; not an exact count' AS detail
FROM row_counts
ORDER BY table_name;

-- 2) Exact counts for core tables used by the first test groups.
-- These counts are exact and read-only.
SELECT '02_CORE_EXACT_COUNTS' AS section,
       x.table_name AS object_name,
       x.row_count::text AS result,
       'Exact COUNT(*)' AS detail
FROM (
    SELECT 'DELIVERY_SESSION' AS table_name, COUNT(*) AS row_count FROM public."DELIVERY_SESSION"
    UNION ALL SELECT 'GPS_SAMPLE', COUNT(*) FROM public."GPS_SAMPLE"
    UNION ALL SELECT 'ROUTE', COUNT(*) FROM public."ROUTE"
    UNION ALL SELECT 'ROUTE_EDGE', COUNT(*) FROM public."ROUTE_EDGE"
    UNION ALL SELECT 'OSM_EDGE', COUNT(*) FROM public."OSM_EDGE"
    UNION ALL SELECT 'CANDIDATE_SNAPSHOT', COUNT(*) FROM public."CANDIDATE_SNAPSHOT"
    UNION ALL SELECT 'CANDIDATE_ROUTE', COUNT(*) FROM public."CANDIDATE_ROUTE"
    UNION ALL SELECT 'ROUTE_KPI', COUNT(*) FROM public."ROUTE_KPI"
    UNION ALL SELECT 'PARAMETER_SNAPSHOT', COUNT(*) FROM public."PARAMETER_SNAPSHOT"
    UNION ALL SELECT 'SESSION_STATUS_TRANSITION_LOG', COUNT(*) FROM public."SESSION_STATUS_TRANSITION_LOG"
) x
ORDER BY x.table_name;

-- 3) Installed user triggers and their firing/deferred properties.
SELECT
    '03_TRIGGER_INVENTORY' AS section,
    c.relname AS object_name,
    t.tgname AS result,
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
ORDER BY c.relname, t.tgname;

-- 4) FK validation status.
SELECT
    '04_FOREIGN_KEY_AUDIT' AS section,
    conrelid::regclass::text AS object_name,
    conname AS result,
    concat(
        'validated=', convalidated,
        '; deferrable=', condeferrable,
        '; initially_deferred=', condeferred,
        '; definition=', pg_get_constraintdef(oid, true)
    ) AS detail
FROM pg_constraint
WHERE contype = 'f'
  AND connamespace = 'public'::regnamespace
ORDER BY conrelid::regclass::text, conname;

-- 5) CHECK constraint validation status.
SELECT
    '05_CHECK_AUDIT' AS section,
    conrelid::regclass::text AS object_name,
    conname AS result,
    concat(
        'validated=', convalidated,
        '; definition=', pg_get_constraintdef(oid, true)
    ) AS detail
FROM pg_constraint
WHERE contype = 'c'
  AND connamespace = 'public'::regnamespace
  AND conrelid <> 'public.spatial_ref_sys'::regclass
ORDER BY conrelid::regclass::text, conname;

-- 6) Summary counts.
SELECT
    '06_SUMMARY' AS section,
    'Business tables / user triggers / FK / CHECK' AS object_name,
    concat(
        'tables=', (SELECT COUNT(*) FROM pg_class c
                    JOIN pg_namespace n ON n.oid=c.relnamespace
                    WHERE n.nspname='public' AND c.relkind IN ('r','p')
                      AND c.relname <> 'spatial_ref_sys'),
        '; user_triggers=', (SELECT COUNT(*) FROM pg_trigger t
                    JOIN pg_class c ON c.oid=t.tgrelid
                    JOIN pg_namespace n ON n.oid=c.relnamespace
                    WHERE n.nspname='public' AND NOT t.tgisinternal),
        '; FK=', (SELECT COUNT(*) FROM pg_constraint
                    WHERE contype='f' AND connamespace='public'::regnamespace),
        '; CHECK=', (SELECT COUNT(*) FROM pg_constraint
                    WHERE contype='c' AND connamespace='public'::regnamespace
                      AND conrelid <> 'public.spatial_ref_sys'::regclass)
    ) AS result,
    'Read-only catalog/data audit; no changes made' AS detail;
