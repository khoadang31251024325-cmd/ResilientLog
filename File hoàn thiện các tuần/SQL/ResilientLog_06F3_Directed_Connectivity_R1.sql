-- ResilientLog 06F.3-R1 – Directed Connectivity of OD Candidate Nodes
-- Graph: OSM_BinhTan_20261207
-- READ-ONLY: one SELECT statement; no permanent or temporary objects are created.
-- Purpose:
--   For each of the 27 screened candidate nodes (3 per each of 9 POIs),
--   determine which candidate nodes of OTHER POIs are reachable by following
--   the directed OSM_EDGE rows exactly as imported.
--
-- Important:
--   1) This checks graph reachability, NOT public-gate verification.
--   2) It does NOT change OD_Place_Candidates.Routing_enabled.
--   3) It does NOT approve any OD candidate for routing.
--   4) UNION (not UNION ALL) prevents cycles from expanding indefinitely.
--   5) Run this file as one query/script in pgAdmin. It has one final result set.

WITH RECURSIVE
candidate_nodes(place_id, place_name, rank_no, node_id, poi_distance_m) AS (
    VALUES
        ('OD-001', 'Bến xe Miền Tây', 1, 2361894769::bigint, 39.67::numeric),
        ('OD-001', 'Bến xe Miền Tây', 2, 5797843855::bigint, 56.12::numeric),
        ('OD-001', 'Bến xe Miền Tây', 3, 6727634678::bigint, 58.08::numeric),
        ('OD-002', 'AEON MALL Bình Tân', 1, 4550471205::bigint, 58.29::numeric),
        ('OD-002', 'AEON MALL Bình Tân', 2, 8370254701::bigint, 74.22::numeric),
        ('OD-002', 'AEON MALL Bình Tân', 3, 6732723993::bigint, 113.98::numeric),
        ('OD-003', 'Co.opmart Bình Tân', 1, 6727462368::bigint, 39.99::numeric),
        ('OD-003', 'Co.opmart Bình Tân', 2, 1802527550::bigint, 41.47::numeric),
        ('OD-003', 'Co.opmart Bình Tân', 3, 366391313::bigint, 46.15::numeric),
        ('OD-004', 'GO! An Lạc', 1, 5752826307::bigint, 112.67::numeric),
        ('OD-004', 'GO! An Lạc', 2, 11400936454::bigint, 115.11::numeric),
        ('OD-004', 'GO! An Lạc', 3, 14280758479::bigint, 120.67::numeric),
        ('OD-005', 'Bệnh viện Triều An', 1, 12440271209::bigint, 64.32::numeric),
        ('OD-005', 'Bệnh viện Triều An', 2, 12440271212::bigint, 68.95::numeric),
        ('OD-005', 'Bệnh viện Triều An', 3, 5797843904::bigint, 72.40::numeric),
        ('OD-006', 'Bệnh viện Quốc tế City (CIH)', 1, 5794893641::bigint, 46.33::numeric),
        ('OD-006', 'Bệnh viện Quốc tế City (CIH)', 2, 11101344342::bigint, 49.38::numeric),
        ('OD-006', 'Bệnh viện Quốc tế City (CIH)', 3, 1802527648::bigint, 56.23::numeric),
        ('OD-008', 'Chợ An Lạc', 1, 6727055481::bigint, 35.37::numeric),
        ('OD-008', 'Chợ An Lạc', 2, 5075577064::bigint, 36.04::numeric),
        ('OD-008', 'Chợ An Lạc', 3, 6727055480::bigint, 38.22::numeric),
        ('OD-010', 'Khu công nghiệp Tân Tạo – mốc khu vực', 1, 5795251629::bigint, 16.50::numeric),
        ('OD-010', 'Khu công nghiệp Tân Tạo – mốc khu vực', 2, 5795251630::bigint, 31.49::numeric),
        ('OD-010', 'Khu công nghiệp Tân Tạo – mốc khu vực', 3, 5795251628::bigint, 56.63::numeric),
        ('OD-013', 'Bệnh viện Đa khoa Quốc Ánh', 1, 2928721702::bigint, 34.52::numeric),
        ('OD-013', 'Bệnh viện Đa khoa Quốc Ánh', 2, 2446661507::bigint, 37.01::numeric),
        ('OD-013', 'Bệnh viện Đa khoa Quốc Ánh', 3, 6712843007::bigint, 37.42::numeric)
),
valid_candidates AS (
    SELECT c.*
    FROM candidate_nodes c
    JOIN public."OSM_NODE" n
      ON n."Graph_Version" = 'OSM_BinhTan_20261207'
     AND n."Node_ID" = c.node_id
),
directed_reachability(origin_place_id, origin_rank_no, origin_node_id, reached_node_id) AS (
    -- Each valid candidate is reachable from itself.
    SELECT
        c.place_id,
        c.rank_no,
        c.node_id,
        c.node_id
    FROM valid_candidates c

    UNION

    -- Follow only the directed From_Node_ID -> To_Node_ID edge records.
    SELECT
        r.origin_place_id,
        r.origin_rank_no,
        r.origin_node_id,
        e."To_Node_ID"
    FROM directed_reachability r
    JOIN public."OSM_EDGE" e
      ON e."Graph_Version" = 'OSM_BinhTan_20261207'
     AND e."From_Node_ID" = r.reached_node_id
    JOIN public."OSM_NODE" next_node
      ON next_node."Graph_Version" = e."Graph_Version"
     AND next_node."Node_ID" = e."To_Node_ID"
),
candidate_reach_summary AS (
    SELECT
        r.origin_place_id,
        r.origin_rank_no,
        r.origin_node_id,
        COUNT(DISTINCT target.place_id)
            FILTER (WHERE target.place_id <> r.origin_place_id) AS reachable_other_poi_count,
        COUNT(DISTINCT target.node_id)
            FILTER (WHERE target.place_id <> r.origin_place_id) AS reachable_other_candidate_count,
        STRING_AGG(
            DISTINCT target.place_id,
            ', ' ORDER BY target.place_id
        ) FILTER (WHERE target.place_id <> r.origin_place_id) AS reachable_other_poi_ids
    FROM directed_reachability r
    LEFT JOIN candidate_nodes target
      ON target.node_id = r.reached_node_id
    GROUP BY r.origin_place_id, r.origin_rank_no, r.origin_node_id
)
SELECT
    c.place_id,
    c.place_name,
    c.rank_no,
    c.node_id,
    c.poi_distance_m,
    CASE WHEN v.node_id IS NULL THEN 'MISSING_FROM_OSM_NODE' ELSE 'FOUND' END AS candidate_node_status,
    COALESCE(s.reachable_other_poi_count, 0) AS reachable_other_poi_count,
    COALESCE(s.reachable_other_candidate_count, 0) AS reachable_other_candidate_count,
    COALESCE(s.reachable_other_poi_ids, 'NONE') AS reachable_other_poi_ids,
    CASE
        WHEN v.node_id IS NULL THEN 'INVALID_CANDIDATE_NODE'
        WHEN COALESCE(s.reachable_other_poi_count, 0) = 8 THEN 'REACHES_ALL_8_OTHER_POIS'
        WHEN COALESCE(s.reachable_other_poi_count, 0) > 0 THEN 'PARTIAL_DIRECTED_REACHABILITY'
        ELSE 'NO_OTHER_POI_CANDIDATE_REACHED'
    END AS directed_connectivity_result,
    'SCREENING_ONLY; PUBLIC GATE VERIFICATION STILL REQUIRED; ROUTING_ENABLED UNCHANGED'
        AS decision
FROM candidate_nodes c
LEFT JOIN valid_candidates v
  ON v.place_id = c.place_id
 AND v.rank_no = c.rank_no
 AND v.node_id = c.node_id
LEFT JOIN candidate_reach_summary s
  ON s.origin_place_id = c.place_id
 AND s.origin_rank_no = c.rank_no
 AND s.origin_node_id = c.node_id
ORDER BY c.place_id, c.rank_no;
