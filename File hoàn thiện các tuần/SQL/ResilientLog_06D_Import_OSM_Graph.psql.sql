-- RESILIENTLOG | 06D - CONTROLLED OSM GRAPH IMPORT
-- PostgreSQL 16 + PostGIS 3.4
-- Graph version: OSM_BinhTan_20261207
-- Source GraphML SHA-256: 5d538c68593c4c2428adf3e37f6c60069be43f95209e4520f52f361e3dc3e126
-- Source counts: 17,993 nodes; 34,443 directed edges
--
-- IMPORTANT:
--   1) Run with psql (not pgAdmin Query Tool), because this script uses \copy.
--   2) Keep both normalized CSV files in /mnt/data, or edit the two \copy paths.
--   3) This script aborts if the Graph_Version already exists or preflight fails.
--   4) It inserts only GRAPH_VERSION, OSM_NODE, OSM_EDGE. No existing rows are updated.
--   5) Run against database resilientlog after Scripts 01-05 have been installed.

\set ON_ERROR_STOP on
BEGIN;

CREATE TEMP TABLE stg_osm_node (
    "Graph_Version" VARCHAR(30) NOT NULL,
    "Node_ID" BIGINT NOT NULL,
    "Latitude" DOUBLE PRECISION NOT NULL,
    "Longitude" DOUBLE PRECISION NOT NULL,
    "Street_Count" SMALLINT,
    "Highway_Tag" VARCHAR(50)
) ON COMMIT DROP;

CREATE TEMP TABLE stg_osm_edge (
    "Graph_Version" VARCHAR(30) NOT NULL,
    "Edge_ID" VARCHAR(50) NOT NULL,
    "From_Node_ID" BIGINT NOT NULL,
    "To_Node_ID" BIGINT NOT NULL,
    "Edge_Key" SMALLINT NOT NULL,
    "OSM_Way_ID" BIGINT,
    "Road_Name" VARCHAR(200),
    "Road_Type" VARCHAR(50),
    "Length_m" NUMERIC(10,2) NOT NULL,
    "Oneway" BOOLEAN NOT NULL,
    "Geometry_WKT" TEXT NOT NULL
) ON COMMIT DROP;

\copy stg_osm_node FROM '/mnt/data/ResilientLog_06D_OSM_NODE_Import.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy stg_osm_edge FROM '/mnt/data/ResilientLog_06D_OSM_EDGE_Import.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')

DO $preflight$
DECLARE
    n_count BIGINT;
    e_count BIGINT;
    bad BIGINT;
BEGIN
    IF to_regclass('public."GRAPH_VERSION"') IS NULL
       OR to_regclass('public."OSM_NODE"') IS NULL
       OR to_regclass('public."OSM_EDGE"') IS NULL THEN
        RAISE EXCEPTION 'Required target tables GRAPH_VERSION / OSM_NODE / OSM_EDGE do not exist.';
    END IF;

    IF EXISTS (SELECT 1 FROM public."GRAPH_VERSION" WHERE "Graph_Version" = 'OSM_BinhTan_20261207') THEN
        RAISE EXCEPTION 'Graph_Version OSM_BinhTan_20261207 already exists. Import stopped; do not overwrite.';
    END IF;

    SELECT count(*) INTO n_count FROM stg_osm_node;
    SELECT count(*) INTO e_count FROM stg_osm_edge;
    IF n_count <> 17993 OR e_count <> 34443 THEN
        RAISE EXCEPTION 'CSV row count mismatch: nodes %, edges %.', n_count, e_count;
    END IF;

    SELECT count(*) INTO bad
    FROM (
        SELECT "Node_ID" FROM stg_osm_node GROUP BY "Node_ID" HAVING count(*) <> 1
    ) d;
    IF bad > 0 THEN RAISE EXCEPTION 'Duplicate Node_ID rows: %', bad; END IF;

    SELECT count(*) INTO bad
    FROM (
        SELECT "Edge_ID" FROM stg_osm_edge GROUP BY "Edge_ID" HAVING count(*) <> 1
    ) d;
    IF bad > 0 THEN RAISE EXCEPTION 'Duplicate Edge_ID rows: %', bad; END IF;

    SELECT count(*) INTO bad
    FROM stg_osm_edge e
    LEFT JOIN stg_osm_node f ON f."Node_ID" = e."From_Node_ID"
    LEFT JOIN stg_osm_node t ON t."Node_ID" = e."To_Node_ID"
    WHERE f."Node_ID" IS NULL OR t."Node_ID" IS NULL;
    IF bad > 0 THEN RAISE EXCEPTION 'Edges with missing endpoints: %', bad; END IF;

    SELECT count(*) INTO bad
    FROM stg_osm_node
    WHERE "Graph_Version" <> 'OSM_BinhTan_20261207'
       OR "Latitude" NOT BETWEEN -90 AND 90
       OR "Longitude" NOT BETWEEN -180 AND 180;
    IF bad > 0 THEN RAISE EXCEPTION 'Invalid node graph version or coordinates: %', bad; END IF;

    SELECT count(*) INTO bad
    FROM stg_osm_edge
    WHERE "Graph_Version" <> 'OSM_BinhTan_20261207'
       OR "Length_m" <= 0
       OR "From_Node_ID" = "To_Node_ID"
       OR "Edge_ID" <> ("From_Node_ID"::text || '-' || "To_Node_ID"::text || '-' || "Edge_Key"::text)
       OR ST_SRID(ST_GeomFromText("Geometry_WKT", 4326)) <> 4326
       OR GeometryType(ST_GeomFromText("Geometry_WKT", 4326)) <> 'LINESTRING';
    IF bad > 0 THEN RAISE EXCEPTION 'Invalid edge attributes / WKT geometry: %', bad; END IF;
END
$preflight$;

INSERT INTO public."GRAPH_VERSION" (
    "Graph_Version", "Snapshot_File", "Snapshot_Hash", "OSM_Extract_Date",
    "Region_Bounds", "Is_Directed", "Node_Count", "Edge_Count",
    "Import_Metadata", "Status", "Imported_At"
)
VALUES (
    'OSM_BinhTan_20261207',
    'OSM_BinhTan_20261207.graphml',
    '5d538c68593c4c2428adf3e37f6c60069be43f95209e4520f52f361e3dc3e126',
    DATE '2026-12-07',
    ST_GeomFromText('POLYGON((106.5743592 10.6969469,106.6408718 10.6969469,106.6408718 10.767494,106.5743592 10.767494,106.5743592 10.6969469))', 4326),
    TRUE,
    17993,
    34443,
    jsonb_build_object(
        'source', 'OSMnx GraphML + Node_List.csv + Edge_List.csv',
        'source_graphml_sha256', '5d538c68593c4c2428adf3e37f6c60069be43f95209e4520f52f361e3dc3e126',
        'node_csv', 'ResilientLog_06D_OSM_NODE_Import.csv',
        'edge_csv', 'ResilientLog_06D_OSM_EDGE_Import.csv',
        'geometry_source_column', 'Edge_List.csv.geometry',
        'geometry_srid', 4326,
        'import_method', 'staging_then_validated_insert',
        'note', 'Reconstructed OSM snapshot; not asserted identical to any missing historical GraphML.'
    ),
    'IMPORTED',
    CURRENT_TIMESTAMP
);

INSERT INTO public."OSM_NODE" (
    "Graph_Version", "Node_ID", "Latitude", "Longitude", "Street_Count", "Highway_Tag"
)
SELECT
    "Graph_Version", "Node_ID", "Latitude", "Longitude", "Street_Count", "Highway_Tag"
FROM stg_osm_node
ORDER BY "Node_ID";

INSERT INTO public."OSM_EDGE" (
    "Graph_Version", "Edge_ID", "From_Node_ID", "To_Node_ID", "Edge_Key",
    "OSM_Way_ID", "Road_Name", "Road_Type", "Length_m", "Oneway", "Geometry"
)
SELECT
    "Graph_Version", "Edge_ID", "From_Node_ID", "To_Node_ID", "Edge_Key",
    "OSM_Way_ID", "Road_Name", "Road_Type", "Length_m", "Oneway",
    ST_GeomFromText("Geometry_WKT", 4326)::geometry(LineString,4326)
FROM stg_osm_edge
ORDER BY "Edge_ID";

DO $verify$
DECLARE
    n_count BIGINT;
    e_count BIGINT;
    bad BIGINT;
BEGIN
    SELECT count(*) INTO n_count FROM public."OSM_NODE" WHERE "Graph_Version" = 'OSM_BinhTan_20261207';
    SELECT count(*) INTO e_count FROM public."OSM_EDGE" WHERE "Graph_Version" = 'OSM_BinhTan_20261207';
    IF n_count <> 17993 OR e_count <> 34443 THEN
        RAISE EXCEPTION 'Post-insert count mismatch: nodes %, edges %.', n_count, e_count;
    END IF;

    SELECT count(*) INTO bad
    FROM public."OSM_EDGE" e
    LEFT JOIN public."OSM_NODE" f
      ON f."Graph_Version" = e."Graph_Version" AND f."Node_ID" = e."From_Node_ID"
    LEFT JOIN public."OSM_NODE" t
      ON t."Graph_Version" = e."Graph_Version" AND t."Node_ID" = e."To_Node_ID"
    WHERE e."Graph_Version" = 'OSM_BinhTan_20261207'
      AND (f."Node_ID" IS NULL OR t."Node_ID" IS NULL);
    IF bad > 0 THEN RAISE EXCEPTION 'Post-insert endpoint validation failed: %', bad; END IF;

    SELECT count(*) INTO bad
    FROM public."OSM_EDGE"
    WHERE "Graph_Version" = 'OSM_BinhTan_20261207'
      AND (ST_SRID("Geometry") <> 4326 OR GeometryType("Geometry") <> 'LINESTRING' OR ST_IsEmpty("Geometry") OR NOT ST_IsValid("Geometry"));
    IF bad > 0 THEN RAISE EXCEPTION 'Post-insert geometry validation failed: %', bad; END IF;
END
$verify$;

COMMIT;

-- Final read-only verification
SELECT "Graph_Version", "Node_Count", "Edge_Count", "Status", "Snapshot_Hash"
FROM public."GRAPH_VERSION"
WHERE "Graph_Version" = 'OSM_BinhTan_20261207';

SELECT 'OSM_NODE' AS table_name, count(*) AS actual_rows
FROM public."OSM_NODE" WHERE "Graph_Version" = 'OSM_BinhTan_20261207'
UNION ALL
SELECT 'OSM_EDGE', count(*)
FROM public."OSM_EDGE" WHERE "Graph_Version" = 'OSM_BinhTan_20261207';

SELECT
    count(*) AS edge_count,
    count(*) FILTER (WHERE ST_SRID("Geometry") = 4326) AS srid_4326_count,
    count(*) FILTER (WHERE GeometryType("Geometry") = 'LINESTRING' AND ST_IsValid("Geometry")) AS valid_linestring_count
FROM public."OSM_EDGE"
WHERE "Graph_Version" = 'OSM_BinhTan_20261207';
