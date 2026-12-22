-- ResilientLog 06F.1 – Spatial Coverage & OD Candidate Proximity
-- READ-ONLY. No permanent table is created or modified.
-- Graph: OSM_BinhTan_20261207
-- Source: ResilientLog_Dataset_v1.6_OD_Complete_v2_2.xlsx / OD_Place_Candidates
-- Only 9 of 20 candidates have numeric coordinates in this workbook version.
-- The remaining 11 are deliberately excluded; do not infer or invent coordinates.
-- Nearest nodes are screening candidates only, NOT approved gate/node map-matches.
-- Routing_enabled remains unchanged (NO).

WITH od_candidates(place_id, place_name, latitude, longitude, routing_enabled) AS (
    VALUES
        ('OD-001', 'Bến xe Miền Tây', 10.7408020, 106.6189500, 'NO'),
        ('OD-002', 'AEON MALL Bình Tân', 10.7427200, 106.6119730, 'NO'),
        ('OD-003', 'Co.opmart Bình Tân', 10.7535470, 106.6133910, 'NO'),
        ('OD-004', 'GO! An Lạc', 10.7302630, 106.6039460, 'NO'),
        ('OD-005', 'Bệnh viện Triều An', 10.7392000, 106.6171200, 'NO'),
        ('OD-006', 'Bệnh viện Quốc tế City (CIH)', 10.7410059, 106.6091410, 'NO'),
        ('OD-008', 'Chợ An Lạc', 10.7427778, 106.6183333, 'NO'),
        ('OD-010', 'Khu công nghiệp Tân Tạo – mốc khu vực', 10.7420000, 106.5909100, 'NO'),
        ('OD-013', 'Bệnh viện Đa khoa Quốc Ánh', 10.7519610, 106.5932690, 'NO')
),
graph_nodes AS (
    SELECT
        n."Node_ID",
        n."Latitude",
        n."Longitude"
    FROM public."OSM_NODE" n
    WHERE n."Graph_Version" = 'OSM_BinhTan_20261207'
),
graph_extent AS (
    SELECT
        COUNT(*) AS node_count,
        MIN("Latitude") AS min_latitude,
        MAX("Latitude") AS max_latitude,
        MIN("Longitude") AS min_longitude,
        MAX("Longitude") AS max_longitude
    FROM graph_nodes
)
-- Result A: graph spatial extent and OD point coverage.
SELECT
    e.node_count,
    ROUND(e.min_latitude::numeric, 7) AS min_latitude,
    ROUND(e.max_latitude::numeric, 7) AS max_latitude,
    ROUND(e.min_longitude::numeric, 7) AS min_longitude,
    ROUND(e.max_longitude::numeric, 7) AS max_longitude,
    COUNT(o.place_id) AS coordinate_ready_od_count,
    COUNT(*) FILTER (
        WHERE o.latitude BETWEEN e.min_latitude AND e.max_latitude
          AND o.longitude BETWEEN e.min_longitude AND e.max_longitude
    ) AS od_points_inside_graph_bbox,
    COUNT(*) FILTER (
        WHERE NOT (o.latitude BETWEEN e.min_latitude AND e.max_latitude
          AND o.longitude BETWEEN e.min_longitude AND e.max_longitude)
    ) AS od_points_outside_graph_bbox
FROM graph_extent e
CROSS JOIN od_candidates o
GROUP BY e.node_count, e.min_latitude, e.max_latitude,
         e.min_longitude, e.max_longitude;

-- Result B: nearest five graph nodes for each coordinate-ready POI.
-- Distances are geodesic meters (WGS84). This is candidate screening only.
WITH od_candidates(place_id, place_name, latitude, longitude, routing_enabled) AS (
    VALUES
        ('OD-001', 'Bến xe Miền Tây', 10.7408020, 106.6189500, 'NO'),
        ('OD-002', 'AEON MALL Bình Tân', 10.7427200, 106.6119730, 'NO'),
        ('OD-003', 'Co.opmart Bình Tân', 10.7535470, 106.6133910, 'NO'),
        ('OD-004', 'GO! An Lạc', 10.7302630, 106.6039460, 'NO'),
        ('OD-005', 'Bệnh viện Triều An', 10.7392000, 106.6171200, 'NO'),
        ('OD-006', 'Bệnh viện Quốc tế City (CIH)', 10.7410059, 106.6091410, 'NO'),
        ('OD-008', 'Chợ An Lạc', 10.7427778, 106.6183333, 'NO'),
        ('OD-010', 'Khu công nghiệp Tân Tạo – mốc khu vực', 10.7420000, 106.5909100, 'NO'),
        ('OD-013', 'Bệnh viện Đa khoa Quốc Ánh', 10.7519610, 106.5932690, 'NO')
),
graph_nodes AS (
    SELECT "Node_ID", "Latitude", "Longitude"
    FROM public."OSM_NODE"
    WHERE "Graph_Version" = 'OSM_BinhTan_20261207'
)
SELECT
    o.place_id,
    o.place_name,
    o.routing_enabled,
    nearest.rank_no,
    nearest.node_id AS candidate_node_id,
    nearest.node_latitude,
    nearest.node_longitude,
    ROUND(nearest.distance_m::numeric, 2) AS distance_m,
    CASE
      WHEN nearest.distance_m <= 25 THEN 'VERY_CLOSE_REVIEW_GATE'
      WHEN nearest.distance_m <= 50 THEN 'CLOSE_REVIEW_GATE'
      WHEN nearest.distance_m <= 100 THEN 'POSSIBLE_REVIEW_GATE'
      WHEN nearest.distance_m <= 250 THEN 'FAR_REVIEW_REQUIRED'
      ELSE 'OUTSIDE_250M_REVIEW_REQUIRED'
    END AS screening_band
FROM od_candidates o
CROSS JOIN LATERAL (
    SELECT
        ROW_NUMBER() OVER (
            ORDER BY ST_Distance(
                ST_SetSRID(ST_MakePoint(n."Longitude", n."Latitude"), 4326)::geography,
                ST_SetSRID(ST_MakePoint(o.longitude, o.latitude), 4326)::geography
            )
        ) AS rank_no,
        n."Node_ID" AS node_id,
        n."Latitude" AS node_latitude,
        n."Longitude" AS node_longitude,
        ST_Distance(
            ST_SetSRID(ST_MakePoint(n."Longitude", n."Latitude"), 4326)::geography,
            ST_SetSRID(ST_MakePoint(o.longitude, o.latitude), 4326)::geography
        ) AS distance_m
    FROM graph_nodes n
    ORDER BY ST_Distance(
        ST_SetSRID(ST_MakePoint(n."Longitude", n."Latitude"), 4326)::geography,
        ST_SetSRID(ST_MakePoint(o.longitude, o.latitude), 4326)::geography
    )
    LIMIT 5
) nearest
ORDER BY o.place_id, nearest.rank_no;

-- Result C: count OD candidates without coordinates in the source workbook.
-- This is a source-data completeness check, not a graph/database check.
SELECT
    20 AS workbook_od_candidate_rows,
    9 AS coordinate_ready_rows_used_in_spatial_screen,
    11 AS rows_without_numeric_coordinates_excluded,
    'NO coordinates invented; obtain verified POI/gate coordinates before matching' AS action;

