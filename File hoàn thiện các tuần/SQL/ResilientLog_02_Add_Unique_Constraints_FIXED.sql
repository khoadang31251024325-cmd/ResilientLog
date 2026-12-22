-- ResilientLog - Script 02: Add UNIQUE constraints required by the PDM
-- Prerequisite: Script 01 (49 business tables + primary keys) has completed.
-- Scope: Only explicit UNIQUE keys in the PDM needed as candidate keys / FK targets.
-- Does NOT create FOREIGN KEYs, CHECK rules, triggers, or alter existing columns/data.

BEGIN;

ALTER TABLE public."RANKING_RULE"
    ADD CONSTRAINT uq_ranking_rule_id_version
    UNIQUE ("Ranking_Rule_ID", "Rule_Version");

ALTER TABLE public."PARAMETER_SNAPSHOT"
    ADD CONSTRAINT uq_parameter_snapshot_session_id
    UNIQUE ("Session_ID", "Parameter_Snapshot_ID");

ALTER TABLE public."PARAMETER_SNAPSHOT"
    ADD CONSTRAINT uq_parameter_snapshot_session_param_run
    UNIQUE ("Session_ID", "Parameter_Snapshot_ID", "Reroute_Run_ID");

ALTER TABLE public."PARAMETER_SNAPSHOT"
    ADD CONSTRAINT uq_parameter_snapshot_reroute_run
    UNIQUE ("Reroute_Run_ID");

ALTER TABLE public."OSM_EDGE"
    ADD CONSTRAINT uq_osm_edge_graph_from_to_key
    UNIQUE ("Graph_Version", "From_Node_ID", "To_Node_ID", "Edge_Key");

ALTER TABLE public."HISTORICAL_MAPPING"
    ADD CONSTRAINT uq_historical_mapping_id_graph_edge
    UNIQUE ("Mapping_ID", "Graph_Version", "Edge_ID");

ALTER TABLE public."REROUTE_TRIGGER"
    ADD CONSTRAINT uq_reroute_trigger_session_id
    UNIQUE ("Session_ID", "Reroute_Trigger_ID");

ALTER TABLE public."REROUTE_TRIGGER"
    ADD CONSTRAINT uq_reroute_trigger_alert_log
    UNIQUE ("Alert_Log_ID");

ALTER TABLE public."ROUTE_DECISION_LOG"
    ADD CONSTRAINT uq_route_decision_session_id
    UNIQUE ("Session_ID", "Decision_Log_ID");

ALTER TABLE public."AVOID_EDGE_SET_AUDIT"
    ADD CONSTRAINT uq_avoid_edge_audit_reroute_run
    UNIQUE ("Reroute_Run_ID");

ALTER TABLE public."ROUTE"
    ADD CONSTRAINT uq_route_session_route
    UNIQUE ("Session_ID", "Route_ID");

ALTER TABLE public."ROUTE"
    ADD CONSTRAINT uq_route_session_route_graph
    UNIQUE ("Session_ID", "Route_ID", "Graph_Version");

ALTER TABLE public."CANDIDATE_SNAPSHOT"
    ADD CONSTRAINT uq_candidate_snapshot_session_id
    UNIQUE ("Session_ID", "Snapshot_ID");

ALTER TABLE public."CANDIDATE_SNAPSHOT"
    ADD CONSTRAINT uq_candidate_snapshot_reroute_run
    UNIQUE ("Reroute_Run_ID");

ALTER TABLE public."CANDIDATE_ROUTE"
    ADD CONSTRAINT uq_candidate_route_snapshot_route
    UNIQUE ("Snapshot_ID", "Route_ID");

ALTER TABLE public."SELECTED_ROUTE_RECORD"
    ADD CONSTRAINT uq_selected_route_record_decision
    UNIQUE ("Decision_Log_ID");

ALTER TABLE public."GPS_SAMPLE"
    ADD CONSTRAINT uq_gps_sample_session_step
    UNIQUE ("Session_ID", "Step_No");

ALTER TABLE public."GPS_SAMPLE"
    ADD CONSTRAINT uq_gps_sample_session_sample
    UNIQUE ("Session_ID", "GPS_Sample_ID");

ALTER TABLE public."VIRTUAL_ORIGIN"
    ADD CONSTRAINT uq_virtual_origin_gps_sample
    UNIQUE ("GPS_Sample_ID");

ALTER TABLE public."REROUTE_RUN"
    ADD CONSTRAINT uq_reroute_run_session_id
    UNIQUE ("Session_ID", "Reroute_Run_ID");

-- PDM partial UNIQUE: at most one BASELINE route per Session.
CREATE UNIQUE INDEX uq_route_one_baseline_per_session
    ON public."ROUTE" ("Session_ID")
    WHERE "Route_Kind" = 'BASELINE';

COMMIT;

-- Verification: should show 20 table UNIQUE constraints + 1 partial unique index.
SELECT
    'UNIQUE constraints' AS item,
    COUNT(*) AS total
FROM information_schema.table_constraints
WHERE constraint_schema = 'public'
  AND constraint_type = 'UNIQUE'
  AND table_name <> 'spatial_ref_sys';

SELECT indexname, tablename, indexdef
FROM pg_indexes
WHERE schemaname = 'public'
  AND indexname LIKE 'uq_%'
ORDER BY tablename, indexname;
