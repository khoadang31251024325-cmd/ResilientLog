-- ResilientLog 06F.4-PREFLIGHT – Dijkstra Readiness
-- READ-ONLY. Does not install extensions, create tables, or modify graph data.
-- Graph version: OSM_BinhTan_20261207
-- Run the whole file in pgAdmin. It returns 3 independent result sets.

-- RESULT A: Is pgRouting installed and is pgr_dijkstra available?
SELECT
    e.extname AS extension_name,
    e.extversion AS extension_version,
    CASE WHEN e.extname = 'pgrouting' THEN 'INSTALLED' ELSE 'NOT_INSTALLED' END AS status
FROM pg_extension e
WHERE e.extname IN ('postgis', 'pgrouting')
ORDER BY e.extname;

SELECT
    to_regprocedure('pgr_dijkstra(text,bigint,bigint,boolean)') IS NOT NULL
        AS pgr_dijkstra_signature_available,
    to_regprocedure('pgr_dijkstra(text,bigint,bigint,boolean)')::text
        AS detected_signature;

-- RESULT B: Verify the graph's edge weights and directed edge structure.
SELECT
    COUNT(*) AS edge_count,
    COUNT(*) FILTER (WHERE "Length_m" IS NULL) AS null_length_count,
    COUNT(*) FILTER (WHERE "Length_m" <= 0) AS nonpositive_length_count,
    COUNT(*) FILTER (WHERE "From_Node_ID" = "To_Node_ID") AS self_loop_count,
    COUNT(*) FILTER (WHERE "Oneway" IS TRUE) AS oneway_true_count,
    COUNT(*) FILTER (WHERE "Oneway" IS FALSE) AS oneway_false_count,
    COUNT(*) FILTER (WHERE "Geometry" IS NULL) AS null_geometry_count,
    COUNT(*) FILTER (WHERE ST_SRID("Geometry") <> 4326) AS wrong_srid_count,
    COUNT(*) FILTER (WHERE GeometryType("Geometry") <> 'LINESTRING') AS wrong_geometry_type_count
FROM public."OSM_EDGE"
WHERE "Graph_Version" = 'OSM_BinhTan_20261207';

-- RESULT C: Two-way smoke-test pair candidates from 06F.3.
-- These are screening nodes only; do not treat them as approved public POI gates.
SELECT *
FROM (VALUES
    ('TEST-01', 'Bến xe rank 2 -> AEON rank 1', 5797843855::bigint, 4550471205::bigint),
    ('TEST-02', 'AEON rank 1 -> Bến xe rank 2', 4550471205::bigint, 5797843855::bigint),
    ('TEST-03', 'Bến xe rank 3 -> AEON rank 1', 6727634678::bigint, 4550471205::bigint),
    ('TEST-04', 'AEON rank 1 -> Bến xe rank 3', 4550471205::bigint, 6727634678::bigint)
) AS t(test_id, test_description, start_node_id, end_node_id)
ORDER BY test_id;

-- IMPORTANT INTERPRETATION:
-- 06F.3 established candidate-to-candidate directed reachability in the
-- imported edge rows. It did not calculate shortest paths or verify POI gates.
-- If pgRouting is absent, implement Dijkstra in the Python backend; do not
-- install extensions or alter the database without an explicit decision.
