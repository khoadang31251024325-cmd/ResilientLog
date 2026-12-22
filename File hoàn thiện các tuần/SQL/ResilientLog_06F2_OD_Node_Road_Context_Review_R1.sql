-- ResilientLog 06F.2-R1 – OD Candidate Node Road-Context Review
-- FIX: Each result is a self-contained SQL statement; CTE scope does not leak between statements.
-- READ-ONLY. No permanent table is created or modified.
-- Graph version: OSM_BinhTan_20261207
-- 27 candidate nodes (top 3 for each of 9 coordinate-ready POIs) from 06F.1 output.
-- Screening only: nearest OSM node is NOT verified public gate; Routing_enabled is unchanged.

-- RESULT A: candidate-node degree and incident-road summary.
WITH candidate_nodes(place_id, place_name, rank_no, node_id, poi_distance_m) AS (
    VALUES
        ('OD-001', 'Bến xe Miền Tây', 1, 2361894769, 39.67),
        ('OD-001', 'Bến xe Miền Tây', 2, 5797843855, 56.12),
        ('OD-001', 'Bến xe Miền Tây', 3, 6727634678, 58.08),
        ('OD-002', 'AEON MALL Bình Tân', 1, 4550471205, 58.29),
        ('OD-002', 'AEON MALL Bình Tân', 2, 8370254701, 74.22),
        ('OD-002', 'AEON MALL Bình Tân', 3, 6732723993, 113.98),
        ('OD-003', 'Co.opmart Bình Tân', 1, 6727462368, 39.99),
        ('OD-003', 'Co.opmart Bình Tân', 2, 1802527550, 41.47),
        ('OD-003', 'Co.opmart Bình Tân', 3, 366391313, 46.15),
        ('OD-004', 'GO! An Lạc', 1, 5752826307, 112.67),
        ('OD-004', 'GO! An Lạc', 2, 11400936454, 115.11),
        ('OD-004', 'GO! An Lạc', 3, 14280758479, 120.67),
        ('OD-005', 'Bệnh viện Triều An', 1, 12440271209, 64.32),
        ('OD-005', 'Bệnh viện Triều An', 2, 12440271212, 68.95),
        ('OD-005', 'Bệnh viện Triều An', 3, 5797843904, 72.40),
        ('OD-006', 'Bệnh viện Quốc tế City (CIH)', 1, 5794893641, 46.33),
        ('OD-006', 'Bệnh viện Quốc tế City (CIH)', 2, 11101344342, 49.38),
        ('OD-006', 'Bệnh viện Quốc tế City (CIH)', 3, 1802527648, 56.23),
        ('OD-008', 'Chợ An Lạc', 1, 6727055481, 35.37),
        ('OD-008', 'Chợ An Lạc', 2, 5075577064, 36.04),
        ('OD-008', 'Chợ An Lạc', 3, 6727055480, 38.22),
        ('OD-010', 'Khu công nghiệp Tân Tạo – mốc khu vực', 1, 5795251629, 16.50),
        ('OD-010', 'Khu công nghiệp Tân Tạo – mốc khu vực', 2, 5795251630, 31.49),
        ('OD-010', 'Khu công nghiệp Tân Tạo – mốc khu vực', 3, 5795251628, 56.63),
        ('OD-013', 'Bệnh viện Đa khoa Quốc Ánh', 1, 2928721702, 34.52),
        ('OD-013', 'Bệnh viện Đa khoa Quốc Ánh', 2, 2446661507, 37.01),
        ('OD-013', 'Bệnh viện Đa khoa Quốc Ánh', 3, 6712843007, 37.42)
),
incident_edges AS (
    SELECT
        c.place_id, c.place_name, c.rank_no, c.node_id, c.poi_distance_m,
        e."Edge_ID", e."From_Node_ID", e."To_Node_ID", e."OSM_Way_ID",
        e."Road_Name", e."Road_Type", e."Length_m", e."Oneway",
        CASE
            WHEN e."From_Node_ID" = c.node_id AND e."To_Node_ID" = c.node_id THEN 'SELF_LOOP'
            WHEN e."From_Node_ID" = c.node_id THEN 'OUTGOING_FROM_NODE'
            WHEN e."To_Node_ID" = c.node_id THEN 'INCOMING_TO_NODE'
        END AS incidence
    FROM candidate_nodes c
    LEFT JOIN public."OSM_EDGE" e
      ON e."Graph_Version" = 'OSM_BinhTan_20261207'
     AND (e."From_Node_ID" = c.node_id OR e."To_Node_ID" = c.node_id)
)
SELECT
    c.place_id, c.place_name, c.rank_no, c.node_id, c.poi_distance_m,
    COUNT(i."Edge_ID") AS incident_edge_count,
    COUNT(i."Edge_ID") FILTER (WHERE i.incidence = 'OUTGOING_FROM_NODE') AS outgoing_edge_count,
    COUNT(i."Edge_ID") FILTER (WHERE i.incidence = 'INCOMING_TO_NODE') AS incoming_edge_count,
    COUNT(DISTINCT i."Road_Name") FILTER (WHERE i."Road_Name" IS NOT NULL) AS distinct_named_roads,
    STRING_AGG(DISTINCT NULLIF(i."Road_Name", ''), ' | ' ORDER BY NULLIF(i."Road_Name", '')) AS road_names,
    STRING_AGG(DISTINCT NULLIF(i."Road_Type", ''), ' | ' ORDER BY NULLIF(i."Road_Type", '')) AS road_types
FROM candidate_nodes c
LEFT JOIN incident_edges i
  ON i.place_id = c.place_id AND i.rank_no = c.rank_no AND i.node_id = c.node_id
GROUP BY c.place_id, c.place_name, c.rank_no, c.node_id, c.poi_distance_m
ORDER BY c.place_id, c.rank_no;

-- RESULT B: detailed incident edges for manual road/gate review.
WITH candidate_nodes(place_id, place_name, rank_no, node_id, poi_distance_m) AS (
    VALUES
        ('OD-001', 'Bến xe Miền Tây', 1, 2361894769, 39.67),
        ('OD-001', 'Bến xe Miền Tây', 2, 5797843855, 56.12),
        ('OD-001', 'Bến xe Miền Tây', 3, 6727634678, 58.08),
        ('OD-002', 'AEON MALL Bình Tân', 1, 4550471205, 58.29),
        ('OD-002', 'AEON MALL Bình Tân', 2, 8370254701, 74.22),
        ('OD-002', 'AEON MALL Bình Tân', 3, 6732723993, 113.98),
        ('OD-003', 'Co.opmart Bình Tân', 1, 6727462368, 39.99),
        ('OD-003', 'Co.opmart Bình Tân', 2, 1802527550, 41.47),
        ('OD-003', 'Co.opmart Bình Tân', 3, 366391313, 46.15),
        ('OD-004', 'GO! An Lạc', 1, 5752826307, 112.67),
        ('OD-004', 'GO! An Lạc', 2, 11400936454, 115.11),
        ('OD-004', 'GO! An Lạc', 3, 14280758479, 120.67),
        ('OD-005', 'Bệnh viện Triều An', 1, 12440271209, 64.32),
        ('OD-005', 'Bệnh viện Triều An', 2, 12440271212, 68.95),
        ('OD-005', 'Bệnh viện Triều An', 3, 5797843904, 72.40),
        ('OD-006', 'Bệnh viện Quốc tế City (CIH)', 1, 5794893641, 46.33),
        ('OD-006', 'Bệnh viện Quốc tế City (CIH)', 2, 11101344342, 49.38),
        ('OD-006', 'Bệnh viện Quốc tế City (CIH)', 3, 1802527648, 56.23),
        ('OD-008', 'Chợ An Lạc', 1, 6727055481, 35.37),
        ('OD-008', 'Chợ An Lạc', 2, 5075577064, 36.04),
        ('OD-008', 'Chợ An Lạc', 3, 6727055480, 38.22),
        ('OD-010', 'Khu công nghiệp Tân Tạo – mốc khu vực', 1, 5795251629, 16.50),
        ('OD-010', 'Khu công nghiệp Tân Tạo – mốc khu vực', 2, 5795251630, 31.49),
        ('OD-010', 'Khu công nghiệp Tân Tạo – mốc khu vực', 3, 5795251628, 56.63),
        ('OD-013', 'Bệnh viện Đa khoa Quốc Ánh', 1, 2928721702, 34.52),
        ('OD-013', 'Bệnh viện Đa khoa Quốc Ánh', 2, 2446661507, 37.01),
        ('OD-013', 'Bệnh viện Đa khoa Quốc Ánh', 3, 6712843007, 37.42)
),
incident_edges AS (
    SELECT
        c.place_id, c.place_name, c.rank_no, c.node_id, c.poi_distance_m,
        e."Edge_ID", e."From_Node_ID", e."To_Node_ID", e."OSM_Way_ID",
        e."Road_Name", e."Road_Type", e."Length_m", e."Oneway",
        CASE
            WHEN e."From_Node_ID" = c.node_id AND e."To_Node_ID" = c.node_id THEN 'SELF_LOOP'
            WHEN e."From_Node_ID" = c.node_id THEN 'OUTGOING_FROM_NODE'
            WHEN e."To_Node_ID" = c.node_id THEN 'INCOMING_TO_NODE'
        END AS incidence
    FROM candidate_nodes c
    LEFT JOIN public."OSM_EDGE" e
      ON e."Graph_Version" = 'OSM_BinhTan_20261207'
     AND (e."From_Node_ID" = c.node_id OR e."To_Node_ID" = c.node_id)
)
SELECT
    place_id, place_name, rank_no, node_id, poi_distance_m, incidence,
    "Edge_ID", "From_Node_ID", "To_Node_ID", "OSM_Way_ID",
    "Road_Name", "Road_Type", "Length_m", "Oneway"
FROM incident_edges
WHERE "Edge_ID" IS NOT NULL
ORDER BY place_id, rank_no, node_id, incidence, "Edge_ID";

-- RESULT C: screening-only count; does not read or change database routing flags.
WITH candidate_nodes(place_id, place_name, rank_no, node_id, poi_distance_m) AS (
    VALUES
        ('OD-001', 'Bến xe Miền Tây', 1, 2361894769, 39.67),
        ('OD-001', 'Bến xe Miền Tây', 2, 5797843855, 56.12),
        ('OD-001', 'Bến xe Miền Tây', 3, 6727634678, 58.08),
        ('OD-002', 'AEON MALL Bình Tân', 1, 4550471205, 58.29),
        ('OD-002', 'AEON MALL Bình Tân', 2, 8370254701, 74.22),
        ('OD-002', 'AEON MALL Bình Tân', 3, 6732723993, 113.98),
        ('OD-003', 'Co.opmart Bình Tân', 1, 6727462368, 39.99),
        ('OD-003', 'Co.opmart Bình Tân', 2, 1802527550, 41.47),
        ('OD-003', 'Co.opmart Bình Tân', 3, 366391313, 46.15),
        ('OD-004', 'GO! An Lạc', 1, 5752826307, 112.67),
        ('OD-004', 'GO! An Lạc', 2, 11400936454, 115.11),
        ('OD-004', 'GO! An Lạc', 3, 14280758479, 120.67),
        ('OD-005', 'Bệnh viện Triều An', 1, 12440271209, 64.32),
        ('OD-005', 'Bệnh viện Triều An', 2, 12440271212, 68.95),
        ('OD-005', 'Bệnh viện Triều An', 3, 5797843904, 72.40),
        ('OD-006', 'Bệnh viện Quốc tế City (CIH)', 1, 5794893641, 46.33),
        ('OD-006', 'Bệnh viện Quốc tế City (CIH)', 2, 11101344342, 49.38),
        ('OD-006', 'Bệnh viện Quốc tế City (CIH)', 3, 1802527648, 56.23),
        ('OD-008', 'Chợ An Lạc', 1, 6727055481, 35.37),
        ('OD-008', 'Chợ An Lạc', 2, 5075577064, 36.04),
        ('OD-008', 'Chợ An Lạc', 3, 6727055480, 38.22),
        ('OD-010', 'Khu công nghiệp Tân Tạo – mốc khu vực', 1, 5795251629, 16.50),
        ('OD-010', 'Khu công nghiệp Tân Tạo – mốc khu vực', 2, 5795251630, 31.49),
        ('OD-010', 'Khu công nghiệp Tân Tạo – mốc khu vực', 3, 5795251628, 56.63),
        ('OD-013', 'Bệnh viện Đa khoa Quốc Ánh', 1, 2928721702, 34.52),
        ('OD-013', 'Bệnh viện Đa khoa Quốc Ánh', 2, 2446661507, 37.01),
        ('OD-013', 'Bệnh viện Đa khoa Quốc Ánh', 3, 6712843007, 37.42)
)
SELECT
    COUNT(DISTINCT place_id) AS screened_poi_count,
    COUNT(*) AS candidate_node_count,
    0::bigint AS candidates_approved_for_routing,
    'SCREENING_ONLY; VERIFY PUBLIC GATE BEFORE ANY OD ENABLEMENT' AS decision
FROM candidate_nodes;
