-- RESILIENTLOG | SCRIPT 03G - FOREIGN KEY AUDIT (READ ONLY)
-- PostgreSQL 16 | Run against database resilientlog
-- Does NOT create, alter, or delete any object or data.
-- One result set: one row per business table plus a TOTAL row.

WITH business_tables AS (
    SELECT c.oid, c.relname AS table_name
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
      AND c.relname <> 'spatial_ref_sys'
), fk_stats AS (
    SELECT
        t.oid AS table_oid,
        COUNT(f.oid)::int AS fk_total,
        COUNT(f.oid) FILTER (WHERE f.convalidated)::int AS fk_validated,
        COUNT(f.oid) FILTER (WHERE NOT f.convalidated)::int AS fk_not_validated,
        COUNT(f.oid) FILTER (WHERE f.condeferrable)::int AS fk_deferrable,
        STRING_AGG(f.conname, '; ' ORDER BY f.conname) AS fk_names
    FROM business_tables t
    LEFT JOIN pg_constraint f
      ON f.conrelid = t.oid
     AND f.contype = 'f'
    GROUP BY t.oid
), report AS (
    SELECT
        t.table_name,
        s.fk_total,
        s.fk_validated,
        s.fk_not_validated,
        s.fk_deferrable,
        COALESCE(s.fk_names, '') AS fk_names,
        CASE
          WHEN s.fk_not_validated > 0 THEN 'CHECK_NOT_VALIDATED'
          WHEN s.fk_total = 0 THEN 'NO_FK_REVIEW_AGAINST_PDM'
          ELSE 'FK_VALIDATED'
        END AS audit_status,
        0 AS sort_order
    FROM business_tables t
    JOIN fk_stats s ON s.table_oid = t.oid
    UNION ALL
    SELECT
        '*** TOTAL ***',
        COALESCE(SUM(s.fk_total),0)::int,
        COALESCE(SUM(s.fk_validated),0)::int,
        COALESCE(SUM(s.fk_not_validated),0)::int,
        COALESCE(SUM(s.fk_deferrable),0)::int,
        '',
        CASE WHEN COALESCE(SUM(s.fk_not_validated),0) = 0
             THEN 'ALL_EXISTING_FK_VALIDATED'
             ELSE 'HAS_NOT_VALIDATED_FK' END,
        1
    FROM fk_stats s
)
SELECT table_name, fk_total, fk_validated, fk_not_validated,
       fk_deferrable, audit_status, fk_names
FROM report
ORDER BY sort_order, table_name;
