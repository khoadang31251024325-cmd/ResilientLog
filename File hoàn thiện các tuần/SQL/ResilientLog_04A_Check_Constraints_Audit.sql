/*
  ResilientLog - Script 04A: CHECK Constraints Audit
  PostgreSQL 16 | READ-ONLY

  Purpose:
    1) List CHECK constraints on the 49 ResilientLog business tables.
    2) Show each CHECK definition and validation status.
    3) Include one summary row with counts.

  This script does NOT create, alter, or delete any database object or data.
*/

WITH business_tables AS (
    SELECT c.oid, n.nspname AS schema_name, c.relname AS table_name
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
      AND c.relname <> 'spatial_ref_sys'
),
check_rows AS (
    SELECT
        'CHECK'::text AS result_type,
        bt.schema_name,
        bt.table_name,
        con.conname AS constraint_name,
        pg_get_constraintdef(con.oid, true) AS definition,
        con.convalidated AS is_validated,
        NULL::bigint AS total_business_tables,
        NULL::bigint AS tables_with_check,
        NULL::bigint AS total_check_constraints,
        NULL::bigint AS validated_check_constraints,
        NULL::bigint AS not_validated_check_constraints
    FROM business_tables bt
    JOIN pg_constraint con ON con.conrelid = bt.oid
    WHERE con.contype = 'c'
),
summary_row AS (
    SELECT
        'SUMMARY'::text AS result_type,
        'public'::text AS schema_name,
        NULL::text AS table_name,
        NULL::text AS constraint_name,
        'CHECK constraints on ResilientLog business tables (spatial_ref_sys excluded)'::text AS definition,
        NULL::boolean AS is_validated,
        (SELECT COUNT(*) FROM business_tables) AS total_business_tables,
        (SELECT COUNT(DISTINCT bt.oid)
         FROM business_tables bt
         JOIN pg_constraint con ON con.conrelid = bt.oid
         WHERE con.contype = 'c') AS tables_with_check,
        (SELECT COUNT(*) FROM check_rows) AS total_check_constraints,
        (SELECT COUNT(*) FROM check_rows WHERE is_validated) AS validated_check_constraints,
        (SELECT COUNT(*) FROM check_rows WHERE NOT is_validated) AS not_validated_check_constraints
)
SELECT * FROM summary_row
UNION ALL
SELECT * FROM check_rows
ORDER BY result_type DESC, table_name NULLS FIRST, constraint_name NULLS FIRST;
