-- ResilientLog | PostgreSQL 16 + PostGIS 3.4
-- Script 05D: Deferred ROUTE_EDGE sequence continuity constraint trigger.
-- PDM rule: To_Node(i) = From_Node(i+1).
-- Cross-row rule: implemented as a DEFERRABLE INITIALLY DEFERRED constraint trigger.
-- No tables, columns, indexes, FKs, CHECKs, FR/NFR, or application logic are changed.
--
-- Deliberately not enforced here: sequence starts at 1/gap-free numbering,
-- route origin/destination endpoint matching, or aggregate route distance/cost.
-- Those are not part of the specific continuity rule cited in the PDM tooltip.

BEGIN;

DO $preflight$
DECLARE missing_items TEXT;
BEGIN
    WITH required(table_name, column_name) AS (
        VALUES
          ('ROUTE_EDGE','Route_ID'),
          ('ROUTE_EDGE','Sequence_No'),
          ('ROUTE_EDGE','Graph_Version'),
          ('ROUTE_EDGE','Edge_ID'),
          ('OSM_EDGE','Graph_Version'),
          ('OSM_EDGE','Edge_ID'),
          ('OSM_EDGE','From_Node_ID'),
          ('OSM_EDGE','To_Node_ID')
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
        RAISE EXCEPTION '05D PREFLIGHT FAILED. Missing columns: %', missing_items;
    END IF;
END
$preflight$;

CREATE OR REPLACE FUNCTION public.fn_route_edge_continuity()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
DECLARE
    affected_route_id VARCHAR(30);
    broken_sequence INTEGER;
    actual_to_node BIGINT;
    next_from_node BIGINT;
BEGIN
    IF TG_OP IN ('UPDATE','DELETE') THEN
        affected_route_id := OLD."Route_ID";

        WITH ordered_edges AS (
            SELECT re."Sequence_No",
                   oe."To_Node_ID" AS to_node_id,
                   LEAD(oe."From_Node_ID") OVER (ORDER BY re."Sequence_No") AS next_from_node_id
            FROM public."ROUTE_EDGE" re
            JOIN public."OSM_EDGE" oe
              ON oe."Graph_Version"=re."Graph_Version"
             AND oe."Edge_ID"=re."Edge_ID"
            WHERE re."Route_ID"=affected_route_id
        )
        SELECT "Sequence_No", to_node_id, next_from_node_id
          INTO broken_sequence, actual_to_node, next_from_node
        FROM ordered_edges
        WHERE next_from_node_id IS NOT NULL
          AND to_node_id IS DISTINCT FROM next_from_node_id
        ORDER BY "Sequence_No"
        LIMIT 1;

        IF FOUND THEN
            RAISE EXCEPTION
              'ROUTE_EDGE continuity violation for Route_ID=% after sequence %: To_Node_ID (%) does not equal next From_Node_ID (%).',
              affected_route_id, broken_sequence, actual_to_node, next_from_node
              USING ERRCODE='check_violation';
        END IF;
    END IF;

    IF TG_OP IN ('INSERT','UPDATE') THEN
        affected_route_id := NEW."Route_ID";

        WITH ordered_edges AS (
            SELECT re."Sequence_No",
                   oe."To_Node_ID" AS to_node_id,
                   LEAD(oe."From_Node_ID") OVER (ORDER BY re."Sequence_No") AS next_from_node_id
            FROM public."ROUTE_EDGE" re
            JOIN public."OSM_EDGE" oe
              ON oe."Graph_Version"=re."Graph_Version"
             AND oe."Edge_ID"=re."Edge_ID"
            WHERE re."Route_ID"=affected_route_id
        )
        SELECT "Sequence_No", to_node_id, next_from_node_id
          INTO broken_sequence, actual_to_node, next_from_node
        FROM ordered_edges
        WHERE next_from_node_id IS NOT NULL
          AND to_node_id IS DISTINCT FROM next_from_node_id
        ORDER BY "Sequence_No"
        LIMIT 1;

        IF FOUND THEN
            RAISE EXCEPTION
              'ROUTE_EDGE continuity violation for Route_ID=% after sequence %: To_Node_ID (%) does not equal next From_Node_ID (%).',
              affected_route_id, broken_sequence, actual_to_node, next_from_node
              USING ERRCODE='check_violation';
        END IF;
    END IF;

    RETURN NULL;
END
$fn$;

DROP TRIGGER IF EXISTS "ctrg_route_edge_continuity" ON public."ROUTE_EDGE";

CREATE CONSTRAINT TRIGGER "ctrg_route_edge_continuity"
AFTER INSERT OR UPDATE OR DELETE ON public."ROUTE_EDGE"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION public.fn_route_edge_continuity();

SELECT
    c.relname AS table_name,
    t.tgname AS trigger_name,
    CASE t.tgenabled
      WHEN 'O' THEN 'ENABLED'
      WHEN 'D' THEN 'DISABLED'
      WHEN 'R' THEN 'REPLICA'
      WHEN 'A' THEN 'ALWAYS'
    END AS trigger_status,
    t.tgdeferrable AS is_deferrable,
    t.tginitdeferred AS initially_deferred,
    pg_get_triggerdef(t.oid,true) AS trigger_definition
FROM pg_trigger t
JOIN pg_class c ON c.oid=t.tgrelid
JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public'
  AND NOT t.tgisinternal
  AND t.tgname='ctrg_route_edge_continuity';

COMMIT;
