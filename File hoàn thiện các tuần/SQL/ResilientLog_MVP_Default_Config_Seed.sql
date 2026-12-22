-- ResilientLog | MVP default reference configuration | v1
-- PostgreSQL 16 + PostGIS 3.4
--
-- IMPORTANT:
-- This script inserts reference/configuration rows only.
-- It does NOT change schema, graph data, scenarios, sessions, routes, or history.
-- Assumptions are explicitly marked below and must be reviewed before execution.
-- Existing IDs with different values cause ROLLBACK; no overwrite is performed.
--
-- Confirmed design anchors:
--   Algorithm: Dijkstra baseline + Yen candidates (RL_DIJKSTRA_YEN_MVP_1)
--   Route cost basis: OSM_EDGE.Length_m (distance-first; no invented road speeds)
--   Warning_Distance_m = 300; Yen_K = 3
--
-- MVP assumptions (not confirmed design facts):
--   Map-match confidence threshold = 0.500
--   Simulation speed = 30 km/h
--   GPS update interval = 5 s; step distance = 25 m
--   Debounce = 10 s; cooldown = 60 s
--   Jaccard threshold = 0.800
--   GPS accuracy threshold = 50 m; sample max age = 15 s
--   Avoidance scope = SELECTED_SCENARIO; exposure scope = CANDIDATE_ROUTE
--   Ranking tie-break = total distance ascending, then Route_ID ascending
--
-- Run in pgAdmin Query Tool. If any precondition/constraint fails, the transaction
-- rolls back. Review the returned messages before proceeding.

BEGIN;

DO $seed$
DECLARE
    v_count integer;
BEGIN
    -- Required tables must exist.
    IF to_regclass('public."COST_CONFIG"') IS NULL
       OR to_regclass('public."RANKING_RULE"') IS NULL
       OR to_regclass('public."MAPMATCH_RULE_VERSION"') IS NULL
       OR to_regclass('public."CONFIG_SET"') IS NULL
       OR to_regclass('public."ALGORITHM_VERSION"') IS NULL THEN
        RAISE EXCEPTION 'One or more required ResilientLog reference tables are missing.';
    END IF;

    -- Required algorithm reference must already exist.
    SELECT COUNT(*) INTO v_count
    FROM public."ALGORITHM_VERSION"
    WHERE "Algorithm_Version" = 'RL_DIJKSTRA_YEN_MVP_1'
      AND "Baseline_Algorithm" = 'DIJKSTRA'
      AND "Alternative_Algorithm" = 'YEN';

    IF v_count <> 1 THEN
        RAISE EXCEPTION
          'Expected exactly one RL_DIJKSTRA_YEN_MVP_1 (DIJKSTRA + YEN); found %.', v_count;
    END IF;

    -- Prevent silently reusing IDs with different values.
    IF EXISTS (
        SELECT 1 FROM public."COST_CONFIG"
        WHERE "Cost_Config_ID" = 'RL_DISTANCE_MVP_1'
          AND (
            "Cost_Model_Version" IS DISTINCT FROM 'DISTANCE_V1'
            OR "Cost_Formula" IS DISTINCT FROM
               'Route cost is the sum of OSM_EDGE.Length_m for the route; distance is the optimization weight. Estimated travel time is a separate simulation/display metric.'
            OR "Status" IS DISTINCT FROM 'FIXED'
          )
    ) THEN
        RAISE EXCEPTION 'RL_DISTANCE_MVP_1 exists with different values; review manually.';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public."MAPMATCH_RULE_VERSION"
        WHERE "MapMatch_Rule_Version" = 'RL_MAPMATCH_MVP_1'
          AND "Confidence_Threshold" IS DISTINCT FROM 0.500
    ) THEN
        RAISE EXCEPTION 'RL_MAPMATCH_MVP_1 exists with a different threshold; review manually.';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public."RANKING_RULE"
        WHERE "Ranking_Rule_ID" = 'RL_LEXICOGRAPHIC_MVP_1'
          AND (
            "Rule_Version" IS DISTINCT FROM 1
            OR "Ranking_Strategy" IS DISTINCT FROM 'LEXICOGRAPHIC_V1'
            OR "Tie_Break_Rule" IS DISTINCT FROM
               'Order by total route distance ascending; if tied, order by Route_ID ascending.'
          )
    ) THEN
        RAISE EXCEPTION 'RL_LEXICOGRAPHIC_MVP_1 exists with different values; review manually.';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public."CONFIG_SET"
        WHERE "Config_Version" = 'RL_CONFIG_MVP_1'
          AND (
            "Cost_Config_ID" IS DISTINCT FROM 'RL_DISTANCE_MVP_1'
            OR "Ranking_Rule_ID" IS DISTINCT FROM 'RL_LEXICOGRAPHIC_MVP_1'
            OR "Algorithm_Version" IS DISTINCT FROM 'RL_DIJKSTRA_YEN_MVP_1'
          )
    ) THEN
        RAISE EXCEPTION 'RL_CONFIG_MVP_1 exists with different references; review manually.';
    END IF;

    -- Cost model: preserve distance-based routing. No road-class speed values are fabricated.
    INSERT INTO public."COST_CONFIG"
      ("Cost_Config_ID", "Cost_Model_Version", "Cost_Formula",
       "Status", "Created_At", "Note")
    SELECT
      'RL_DISTANCE_MVP_1',
      'DISTANCE_V1',
      'Route cost is the sum of OSM_EDGE.Length_m for the route; distance is the optimization weight. Estimated travel time is a separate simulation/display metric.',
      'FIXED',
      TIMESTAMPTZ '2026-12-10 00:00:00+07',
      'MVP assumption: distance-only routing cost, aligned with OSM_EDGE.Length_m. No road-class reference speeds are seeded.'
    WHERE NOT EXISTS (
      SELECT 1 FROM public."COST_CONFIG"
      WHERE "Cost_Config_ID" = 'RL_DISTANCE_MVP_1'
    );

    -- Map matching threshold: explicit MVP assumption, not a value established by Dataset v1.6.
    INSERT INTO public."MAPMATCH_RULE_VERSION"
      ("MapMatch_Rule_Version", "Rule_Description", "Confidence_Threshold", "Created_At")
    SELECT
      'RL_MAPMATCH_MVP_1',
      'MVP provisional map-match rule. Confidence threshold 0.500 is an operational starting assumption and must be calibrated with GPS/map-match test cases.',
      0.500,
      TIMESTAMPTZ '2026-12-10 00:00:00+07'
    WHERE NOT EXISTS (
      SELECT 1 FROM public."MAPMATCH_RULE_VERSION"
      WHERE "MapMatch_Rule_Version" = 'RL_MAPMATCH_MVP_1'
    );

    -- Allowed strategy is constrained by the existing CHECK constraint.
    INSERT INTO public."RANKING_RULE"
      ("Ranking_Rule_ID", "Rule_Version", "Ranking_Strategy",
       "Tie_Break_Rule", "Description")
    SELECT
      'RL_LEXICOGRAPHIC_MVP_1',
      1,
      'LEXICOGRAPHIC_V1',
      'Order by total route distance ascending; if tied, order by Route_ID ascending.',
      'MVP deterministic ranking rule. Distance-first ordering; tie-break by stable route identifier.'
    WHERE NOT EXISTS (
      SELECT 1 FROM public."RANKING_RULE"
      WHERE "Ranking_Rule_ID" = 'RL_LEXICOGRAPHIC_MVP_1'
    );

    -- CONFIG_SET links only to references checked/inserted above.
    -- Numeric and scope values below are MVP assumptions, not verified Driver Connected settings.
    INSERT INTO public."CONFIG_SET" (
      "Config_Version", "Cost_Config_ID", "Ranking_Rule_ID", "Algorithm_Version",
      "Simulation_Speed_kmh", "GPS_Update_Interval_s", "Step_Distance_m",
      "Warning_Distance_m", "Debounce_s", "Cooldown_s", "Yen_K",
      "Jaccard_Threshold", "Avoidance_Scope", "Exposure_Evaluation_Scope",
      "Avoidance_Policy_Version", "Exposure_Rule_Version", "KPI_Threshold_Params",
      "Created_At", "Description", "GPS_Accuracy_Threshold_m", "GPS_Sample_Max_Age_s"
    )
    SELECT
      'RL_CONFIG_MVP_1',
      'RL_DISTANCE_MVP_1',
      'RL_LEXICOGRAPHIC_MVP_1',
      'RL_DIJKSTRA_YEN_MVP_1',
      30.00,
      5.00,
      25.00,
      300.00,
      10.00,
      60.00,
      3,
      0.800,
      'SELECTED_SCENARIO',
      'CANDIDATE_ROUTE',
      'AVOIDANCE_MVP_V1',
      'EXPOSURE_MVP_V1',
      '{"note":"MVP placeholder thresholds; do not interpret as validated performance targets."}'::jsonb,
      TIMESTAMPTZ '2026-12-10 00:00:00+07',
      'MVP provisional configuration. Warning distance 300 m and Yen K=3 follow the current working settings; other operational parameters are explicit assumptions requiring later calibration.',
      50.00,
      15.00
    WHERE NOT EXISTS (
      SELECT 1 FROM public."CONFIG_SET"
      WHERE "Config_Version" = 'RL_CONFIG_MVP_1'
    );
END
$seed$;

COMMIT;

-- Read-only verification
SELECT 'COST_CONFIG' AS table_name, COUNT(*) AS rows
FROM public."COST_CONFIG" WHERE "Cost_Config_ID" = 'RL_DISTANCE_MVP_1'
UNION ALL
SELECT 'MAPMATCH_RULE_VERSION', COUNT(*)
FROM public."MAPMATCH_RULE_VERSION" WHERE "MapMatch_Rule_Version" = 'RL_MAPMATCH_MVP_1'
UNION ALL
SELECT 'RANKING_RULE', COUNT(*)
FROM public."RANKING_RULE" WHERE "Ranking_Rule_ID" = 'RL_LEXICOGRAPHIC_MVP_1'
UNION ALL
SELECT 'CONFIG_SET', COUNT(*)
FROM public."CONFIG_SET" WHERE "Config_Version" = 'RL_CONFIG_MVP_1';
