-- RESILIENTLOG | SCRIPT 03F - REMAINING OPERATIONAL / AUDIT / KPI FOREIGN KEYS
-- Based on PDM table definitions and the existing Script 01-03E schema.
-- Adds only FK constraints. No table/column/data changes.
-- Nullable FK columns are naturally skipped by PostgreSQL when any referencing column is NULL.
-- Run in pgAdmin Query Tool against resilientlog.

BEGIN;

DO $fk$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_session_selected_event_session' AND conrelid = 'public."SESSION_SELECTED_EVENT"'::regclass) THEN
    ALTER TABLE public."SESSION_SELECTED_EVENT" ADD CONSTRAINT fk_session_selected_event_session FOREIGN KEY ("Session_ID") REFERENCES public."DELIVERY_SESSION" ("Session_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_session_selected_event_event' AND conrelid = 'public."SESSION_SELECTED_EVENT"'::regclass) THEN
    ALTER TABLE public."SESSION_SELECTED_EVENT" ADD CONSTRAINT fk_session_selected_event_event FOREIGN KEY ("Event_ID") REFERENCES public."FLOOD_EVENT" ("Event_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_parameter_snapshot_event_snapshot' AND conrelid = 'public."PARAMETER_SNAPSHOT_EVENT"'::regclass) THEN
    ALTER TABLE public."PARAMETER_SNAPSHOT_EVENT" ADD CONSTRAINT fk_parameter_snapshot_event_snapshot FOREIGN KEY ("Parameter_Snapshot_ID") REFERENCES public."PARAMETER_SNAPSHOT" ("Parameter_Snapshot_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_parameter_snapshot_event_event' AND conrelid = 'public."PARAMETER_SNAPSHOT_EVENT"'::regclass) THEN
    ALTER TABLE public."PARAMETER_SNAPSHOT_EVENT" ADD CONSTRAINT fk_parameter_snapshot_event_event FOREIGN KEY ("Event_ID") REFERENCES public."FLOOD_EVENT" ("Event_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_status_transition_session' AND conrelid = 'public."SESSION_STATUS_TRANSITION_LOG"'::regclass) THEN
    ALTER TABLE public."SESSION_STATUS_TRANSITION_LOG" ADD CONSTRAINT fk_status_transition_session FOREIGN KEY ("Session_ID") REFERENCES public."DELIVERY_SESSION" ("Session_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_status_transition_graph_version' AND conrelid = 'public."SESSION_STATUS_TRANSITION_LOG"'::regclass) THEN
    ALTER TABLE public."SESSION_STATUS_TRANSITION_LOG" ADD CONSTRAINT fk_status_transition_graph_version FOREIGN KEY ("Graph_Version") REFERENCES public."GRAPH_VERSION" ("Graph_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_status_transition_config_version' AND conrelid = 'public."SESSION_STATUS_TRANSITION_LOG"'::regclass) THEN
    ALTER TABLE public."SESSION_STATUS_TRANSITION_LOG" ADD CONSTRAINT fk_status_transition_config_version FOREIGN KEY ("Config_Version") REFERENCES public."CONFIG_SET" ("Config_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_metric_log_session' AND conrelid = 'public."METRIC_LOG"'::regclass) THEN
    ALTER TABLE public."METRIC_LOG" ADD CONSTRAINT fk_metric_log_session FOREIGN KEY ("Session_ID") REFERENCES public."DELIVERY_SESSION" ("Session_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_metric_log_route' AND conrelid = 'public."METRIC_LOG"'::regclass) THEN
    ALTER TABLE public."METRIC_LOG" ADD CONSTRAINT fk_metric_log_route FOREIGN KEY ("Route_ID") REFERENCES public."ROUTE" ("Route_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_metric_log_snapshot' AND conrelid = 'public."METRIC_LOG"'::regclass) THEN
    ALTER TABLE public."METRIC_LOG" ADD CONSTRAINT fk_metric_log_snapshot FOREIGN KEY ("Snapshot_ID") REFERENCES public."CANDIDATE_SNAPSHOT" ("Snapshot_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_metric_log_gps_sample' AND conrelid = 'public."METRIC_LOG"'::regclass) THEN
    ALTER TABLE public."METRIC_LOG" ADD CONSTRAINT fk_metric_log_gps_sample FOREIGN KEY ("GPS_Sample_ID") REFERENCES public."GPS_SAMPLE" ("GPS_Sample_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_metric_log_reroute_trigger' AND conrelid = 'public."METRIC_LOG"'::regclass) THEN
    ALTER TABLE public."METRIC_LOG" ADD CONSTRAINT fk_metric_log_reroute_trigger FOREIGN KEY ("Reroute_Trigger_ID") REFERENCES public."REROUTE_TRIGGER" ("Reroute_Trigger_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_metric_log_graph_version' AND conrelid = 'public."METRIC_LOG"'::regclass) THEN
    ALTER TABLE public."METRIC_LOG" ADD CONSTRAINT fk_metric_log_graph_version FOREIGN KEY ("Graph_Version") REFERENCES public."GRAPH_VERSION" ("Graph_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_metric_log_config_version' AND conrelid = 'public."METRIC_LOG"'::regclass) THEN
    ALTER TABLE public."METRIC_LOG" ADD CONSTRAINT fk_metric_log_config_version FOREIGN KEY ("Config_Version") REFERENCES public."CONFIG_SET" ("Config_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_metric_log_reroute_run' AND conrelid = 'public."METRIC_LOG"'::regclass) THEN
    ALTER TABLE public."METRIC_LOG" ADD CONSTRAINT fk_metric_log_reroute_run FOREIGN KEY ("Reroute_Run_ID") REFERENCES public."REROUTE_RUN" ("Reroute_Run_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_metric_log_route_same_session' AND conrelid = 'public."METRIC_LOG"'::regclass) THEN
    ALTER TABLE public."METRIC_LOG" ADD CONSTRAINT fk_metric_log_route_same_session FOREIGN KEY ("Session_ID", "Route_ID") REFERENCES public."ROUTE" ("Session_ID", "Route_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_metric_log_snapshot_same_session' AND conrelid = 'public."METRIC_LOG"'::regclass) THEN
    ALTER TABLE public."METRIC_LOG" ADD CONSTRAINT fk_metric_log_snapshot_same_session FOREIGN KEY ("Session_ID", "Snapshot_ID") REFERENCES public."CANDIDATE_SNAPSHOT" ("Session_ID", "Snapshot_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_metric_log_gps_same_session' AND conrelid = 'public."METRIC_LOG"'::regclass) THEN
    ALTER TABLE public."METRIC_LOG" ADD CONSTRAINT fk_metric_log_gps_same_session FOREIGN KEY ("Session_ID", "GPS_Sample_ID") REFERENCES public."GPS_SAMPLE" ("Session_ID", "GPS_Sample_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_metric_log_trigger_same_session' AND conrelid = 'public."METRIC_LOG"'::regclass) THEN
    ALTER TABLE public."METRIC_LOG" ADD CONSTRAINT fk_metric_log_trigger_same_session FOREIGN KEY ("Session_ID", "Reroute_Trigger_ID") REFERENCES public."REROUTE_TRIGGER" ("Session_ID", "Reroute_Trigger_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_metric_log_run_same_session' AND conrelid = 'public."METRIC_LOG"'::regclass) THEN
    ALTER TABLE public."METRIC_LOG" ADD CONSTRAINT fk_metric_log_run_same_session FOREIGN KEY ("Session_ID", "Reroute_Run_ID") REFERENCES public."REROUTE_RUN" ("Session_ID", "Reroute_Run_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_alert_log_session' AND conrelid = 'public."ALERT_LOG"'::regclass) THEN
    ALTER TABLE public."ALERT_LOG" ADD CONSTRAINT fk_alert_log_session FOREIGN KEY ("Session_ID") REFERENCES public."DELIVERY_SESSION" ("Session_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_alert_log_gps_sample' AND conrelid = 'public."ALERT_LOG"'::regclass) THEN
    ALTER TABLE public."ALERT_LOG" ADD CONSTRAINT fk_alert_log_gps_sample FOREIGN KEY ("GPS_Sample_ID") REFERENCES public."GPS_SAMPLE" ("GPS_Sample_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_alert_log_mapping' AND conrelid = 'public."ALERT_LOG"'::regclass) THEN
    ALTER TABLE public."ALERT_LOG" ADD CONSTRAINT fk_alert_log_mapping FOREIGN KEY ("Mapping_ID") REFERENCES public."HISTORICAL_MAPPING" ("Mapping_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_alert_log_historical_event' AND conrelid = 'public."ALERT_LOG"'::regclass) THEN
    ALTER TABLE public."ALERT_LOG" ADD CONSTRAINT fk_alert_log_historical_event FOREIGN KEY ("Historical_Event_ID") REFERENCES public."FLOOD_EVENT" ("Event_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_alert_log_graph_edge' AND conrelid = 'public."ALERT_LOG"'::regclass) THEN
    ALTER TABLE public."ALERT_LOG" ADD CONSTRAINT fk_alert_log_graph_edge FOREIGN KEY ("Graph_Version", "Edge_ID") REFERENCES public."OSM_EDGE" ("Graph_Version", "Edge_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_alert_log_graph_version' AND conrelid = 'public."ALERT_LOG"'::regclass) THEN
    ALTER TABLE public."ALERT_LOG" ADD CONSTRAINT fk_alert_log_graph_version FOREIGN KEY ("Graph_Version") REFERENCES public."GRAPH_VERSION" ("Graph_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_alert_log_gps_same_session' AND conrelid = 'public."ALERT_LOG"'::regclass) THEN
    ALTER TABLE public."ALERT_LOG" ADD CONSTRAINT fk_alert_log_gps_same_session FOREIGN KEY ("Session_ID", "GPS_Sample_ID") REFERENCES public."GPS_SAMPLE" ("Session_ID", "GPS_Sample_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_avoid_audit_session' AND conrelid = 'public."AVOID_EDGE_SET_AUDIT"'::regclass) THEN
    ALTER TABLE public."AVOID_EDGE_SET_AUDIT" ADD CONSTRAINT fk_avoid_audit_session FOREIGN KEY ("Session_ID") REFERENCES public."DELIVERY_SESSION" ("Session_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_avoid_audit_trigger' AND conrelid = 'public."AVOID_EDGE_SET_AUDIT"'::regclass) THEN
    ALTER TABLE public."AVOID_EDGE_SET_AUDIT" ADD CONSTRAINT fk_avoid_audit_trigger FOREIGN KEY ("Reroute_Trigger_ID") REFERENCES public."REROUTE_TRIGGER" ("Reroute_Trigger_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_avoid_audit_scenario' AND conrelid = 'public."AVOID_EDGE_SET_AUDIT"'::regclass) THEN
    ALTER TABLE public."AVOID_EDGE_SET_AUDIT" ADD CONSTRAINT fk_avoid_audit_scenario FOREIGN KEY ("Scenario_ID") REFERENCES public."SCENARIO" ("Scenario_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_avoid_audit_graph_version' AND conrelid = 'public."AVOID_EDGE_SET_AUDIT"'::regclass) THEN
    ALTER TABLE public."AVOID_EDGE_SET_AUDIT" ADD CONSTRAINT fk_avoid_audit_graph_version FOREIGN KEY ("Graph_Version") REFERENCES public."GRAPH_VERSION" ("Graph_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_avoid_audit_run' AND conrelid = 'public."AVOID_EDGE_SET_AUDIT"'::regclass) THEN
    ALTER TABLE public."AVOID_EDGE_SET_AUDIT" ADD CONSTRAINT fk_avoid_audit_run FOREIGN KEY ("Reroute_Run_ID") REFERENCES public."REROUTE_RUN" ("Reroute_Run_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_avoid_audit_run_same_session' AND conrelid = 'public."AVOID_EDGE_SET_AUDIT"'::regclass) THEN
    ALTER TABLE public."AVOID_EDGE_SET_AUDIT" ADD CONSTRAINT fk_avoid_audit_run_same_session FOREIGN KEY ("Session_ID", "Reroute_Run_ID") REFERENCES public."REROUTE_RUN" ("Session_ID", "Reroute_Run_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_avoid_audit_trigger_same_session' AND conrelid = 'public."AVOID_EDGE_SET_AUDIT"'::regclass) THEN
    ALTER TABLE public."AVOID_EDGE_SET_AUDIT" ADD CONSTRAINT fk_avoid_audit_trigger_same_session FOREIGN KEY ("Session_ID", "Reroute_Trigger_ID") REFERENCES public."REROUTE_TRIGGER" ("Session_ID", "Reroute_Trigger_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_avoid_item_audit' AND conrelid = 'public."AVOID_EDGE_SET_ITEM"'::regclass) THEN
    ALTER TABLE public."AVOID_EDGE_SET_ITEM" ADD CONSTRAINT fk_avoid_item_audit FOREIGN KEY ("Audit_ID") REFERENCES public."AVOID_EDGE_SET_AUDIT" ("Audit_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_avoid_item_graph_edge' AND conrelid = 'public."AVOID_EDGE_SET_ITEM"'::regclass) THEN
    ALTER TABLE public."AVOID_EDGE_SET_ITEM" ADD CONSTRAINT fk_avoid_item_graph_edge FOREIGN KEY ("Graph_Version", "Edge_ID") REFERENCES public."OSM_EDGE" ("Graph_Version", "Edge_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_avoid_item_mapping' AND conrelid = 'public."AVOID_EDGE_SET_ITEM"'::regclass) THEN
    ALTER TABLE public."AVOID_EDGE_SET_ITEM" ADD CONSTRAINT fk_avoid_item_mapping FOREIGN KEY ("Mapping_ID") REFERENCES public."HISTORICAL_MAPPING" ("Mapping_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_avoid_item_mapping_graph_edge' AND conrelid = 'public."AVOID_EDGE_SET_ITEM"'::regclass) THEN
    ALTER TABLE public."AVOID_EDGE_SET_ITEM" ADD CONSTRAINT fk_avoid_item_mapping_graph_edge FOREIGN KEY ("Mapping_ID", "Graph_Version", "Edge_ID") REFERENCES public."HISTORICAL_MAPPING" ("Mapping_ID", "Graph_Version", "Edge_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_route_kpi_session' AND conrelid = 'public."ROUTE_KPI"'::regclass) THEN
    ALTER TABLE public."ROUTE_KPI" ADD CONSTRAINT fk_route_kpi_session FOREIGN KEY ("Session_ID") REFERENCES public."DELIVERY_SESSION" ("Session_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_route_kpi_route_same_session' AND conrelid = 'public."ROUTE_KPI"'::regclass) THEN
    ALTER TABLE public."ROUTE_KPI" ADD CONSTRAINT fk_route_kpi_route_same_session FOREIGN KEY ("Session_ID", "Route_ID") REFERENCES public."ROUTE" ("Session_ID", "Route_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_route_kpi_snapshot_same_session' AND conrelid = 'public."ROUTE_KPI"'::regclass) THEN
    ALTER TABLE public."ROUTE_KPI" ADD CONSTRAINT fk_route_kpi_snapshot_same_session FOREIGN KEY ("Session_ID", "Snapshot_ID") REFERENCES public."CANDIDATE_SNAPSHOT" ("Session_ID", "Snapshot_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_traversed_edge_route_kpi' AND conrelid = 'public."TRAVERSED_EDGE"'::regclass) THEN
    ALTER TABLE public."TRAVERSED_EDGE" ADD CONSTRAINT fk_traversed_edge_route_kpi FOREIGN KEY ("Route_KPI_ID") REFERENCES public."ROUTE_KPI" ("Route_KPI_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_traversed_edge_graph_edge' AND conrelid = 'public."TRAVERSED_EDGE"'::regclass) THEN
    ALTER TABLE public."TRAVERSED_EDGE" ADD CONSTRAINT fk_traversed_edge_graph_edge FOREIGN KEY ("Graph_Version", "Edge_ID") REFERENCES public."OSM_EDGE" ("Graph_Version", "Edge_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_traversed_edge_entered_gps' AND conrelid = 'public."TRAVERSED_EDGE"'::regclass) THEN
    ALTER TABLE public."TRAVERSED_EDGE" ADD CONSTRAINT fk_traversed_edge_entered_gps FOREIGN KEY ("Entered_GPS_Sample_ID") REFERENCES public."GPS_SAMPLE" ("GPS_Sample_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_kpi_report_session' AND conrelid = 'public."KPI_REPORT_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."KPI_REPORT_SNAPSHOT" ADD CONSTRAINT fk_kpi_report_session FOREIGN KEY ("Session_ID") REFERENCES public."DELIVERY_SESSION" ("Session_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_kpi_report_parameter_snapshot' AND conrelid = 'public."KPI_REPORT_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."KPI_REPORT_SNAPSHOT" ADD CONSTRAINT fk_kpi_report_parameter_snapshot FOREIGN KEY ("Parameter_Snapshot_ID") REFERENCES public."PARAMETER_SNAPSHOT" ("Parameter_Snapshot_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_kpi_report_graph_version' AND conrelid = 'public."KPI_REPORT_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."KPI_REPORT_SNAPSHOT" ADD CONSTRAINT fk_kpi_report_graph_version FOREIGN KEY ("Graph_Version") REFERENCES public."GRAPH_VERSION" ("Graph_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_kpi_report_dataset_version' AND conrelid = 'public."KPI_REPORT_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."KPI_REPORT_SNAPSHOT" ADD CONSTRAINT fk_kpi_report_dataset_version FOREIGN KEY ("Dataset_Version") REFERENCES public."DATASET_VERSION" ("Dataset_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_kpi_report_mapmatch_version' AND conrelid = 'public."KPI_REPORT_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."KPI_REPORT_SNAPSHOT" ADD CONSTRAINT fk_kpi_report_mapmatch_version FOREIGN KEY ("MapMatch_Rule_Version") REFERENCES public."MAPMATCH_RULE_VERSION" ("MapMatch_Rule_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_kpi_report_algorithm_version' AND conrelid = 'public."KPI_REPORT_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."KPI_REPORT_SNAPSHOT" ADD CONSTRAINT fk_kpi_report_algorithm_version FOREIGN KEY ("Algorithm_Version") REFERENCES public."ALGORITHM_VERSION" ("Algorithm_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_kpi_report_config_version' AND conrelid = 'public."KPI_REPORT_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."KPI_REPORT_SNAPSHOT" ADD CONSTRAINT fk_kpi_report_config_version FOREIGN KEY ("Config_Version") REFERENCES public."CONFIG_SET" ("Config_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_kpi_report_parameter_same_session' AND conrelid = 'public."KPI_REPORT_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."KPI_REPORT_SNAPSHOT" ADD CONSTRAINT fk_kpi_report_parameter_same_session FOREIGN KEY ("Session_ID", "Parameter_Snapshot_ID") REFERENCES public."PARAMETER_SNAPSHOT" ("Session_ID", "Parameter_Snapshot_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_kpi_report_metric_snapshot' AND conrelid = 'public."KPI_REPORT_METRIC"'::regclass) THEN
    ALTER TABLE public."KPI_REPORT_METRIC" ADD CONSTRAINT fk_kpi_report_metric_snapshot FOREIGN KEY ("Report_Snapshot_ID") REFERENCES public."KPI_REPORT_SNAPSHOT" ("Report_Snapshot_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_kpi_report_metric_definition' AND conrelid = 'public."KPI_REPORT_METRIC"'::regclass) THEN
    ALTER TABLE public."KPI_REPORT_METRIC" ADD CONSTRAINT fk_kpi_report_metric_definition FOREIGN KEY ("KPI_ID") REFERENCES public."KPI_DEFINITION" ("KPI_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_replay_package_session' AND conrelid = 'public."REPLAY_PACKAGE"'::regclass) THEN
    ALTER TABLE public."REPLAY_PACKAGE" ADD CONSTRAINT fk_replay_package_session FOREIGN KEY ("Session_ID") REFERENCES public."DELIVERY_SESSION" ("Session_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_replay_package_parameter_snapshot' AND conrelid = 'public."REPLAY_PACKAGE"'::regclass) THEN
    ALTER TABLE public."REPLAY_PACKAGE" ADD CONSTRAINT fk_replay_package_parameter_snapshot FOREIGN KEY ("Parameter_Snapshot_ID") REFERENCES public."PARAMETER_SNAPSHOT" ("Parameter_Snapshot_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_replay_package_graph_version' AND conrelid = 'public."REPLAY_PACKAGE"'::regclass) THEN
    ALTER TABLE public."REPLAY_PACKAGE" ADD CONSTRAINT fk_replay_package_graph_version FOREIGN KEY ("Graph_Version") REFERENCES public."GRAPH_VERSION" ("Graph_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_replay_package_dataset_version' AND conrelid = 'public."REPLAY_PACKAGE"'::regclass) THEN
    ALTER TABLE public."REPLAY_PACKAGE" ADD CONSTRAINT fk_replay_package_dataset_version FOREIGN KEY ("Dataset_Version") REFERENCES public."DATASET_VERSION" ("Dataset_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_replay_package_mapmatch_version' AND conrelid = 'public."REPLAY_PACKAGE"'::regclass) THEN
    ALTER TABLE public."REPLAY_PACKAGE" ADD CONSTRAINT fk_replay_package_mapmatch_version FOREIGN KEY ("MapMatch_Rule_Version") REFERENCES public."MAPMATCH_RULE_VERSION" ("MapMatch_Rule_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_replay_package_algorithm_version' AND conrelid = 'public."REPLAY_PACKAGE"'::regclass) THEN
    ALTER TABLE public."REPLAY_PACKAGE" ADD CONSTRAINT fk_replay_package_algorithm_version FOREIGN KEY ("Algorithm_Version") REFERENCES public."ALGORITHM_VERSION" ("Algorithm_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_replay_package_config_version' AND conrelid = 'public."REPLAY_PACKAGE"'::regclass) THEN
    ALTER TABLE public."REPLAY_PACKAGE" ADD CONSTRAINT fk_replay_package_config_version FOREIGN KEY ("Config_Version") REFERENCES public."CONFIG_SET" ("Config_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_replay_package_parameter_same_session' AND conrelid = 'public."REPLAY_PACKAGE"'::regclass) THEN
    ALTER TABLE public."REPLAY_PACKAGE" ADD CONSTRAINT fk_replay_package_parameter_same_session FOREIGN KEY ("Session_ID", "Parameter_Snapshot_ID") REFERENCES public."PARAMETER_SNAPSHOT" ("Session_ID", "Parameter_Snapshot_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_route_edge_route' AND conrelid = 'public."ROUTE_EDGE"'::regclass) THEN
    ALTER TABLE public."ROUTE_EDGE" ADD CONSTRAINT fk_route_edge_route FOREIGN KEY ("Route_ID") REFERENCES public."ROUTE" ("Route_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_route_edge_graph_edge' AND conrelid = 'public."ROUTE_EDGE"'::regclass) THEN
    ALTER TABLE public."ROUTE_EDGE" ADD CONSTRAINT fk_route_edge_graph_edge FOREIGN KEY ("Graph_Version", "Edge_ID") REFERENCES public."OSM_EDGE" ("Graph_Version", "Edge_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_route_edge_original_graph_edge' AND conrelid = 'public."ROUTE_EDGE"'::regclass) THEN
    ALTER TABLE public."ROUTE_EDGE" ADD CONSTRAINT fk_route_edge_original_graph_edge FOREIGN KEY ("Graph_Version", "Original_Edge_ID") REFERENCES public."OSM_EDGE" ("Graph_Version", "Edge_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_snapshot_selected_event_snapshot' AND conrelid = 'public."SNAPSHOT_SELECTED_EVENT"'::regclass) THEN
    ALTER TABLE public."SNAPSHOT_SELECTED_EVENT" ADD CONSTRAINT fk_snapshot_selected_event_snapshot FOREIGN KEY ("Snapshot_ID") REFERENCES public."CANDIDATE_SNAPSHOT" ("Snapshot_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_snapshot_selected_event_event' AND conrelid = 'public."SNAPSHOT_SELECTED_EVENT"'::regclass) THEN
    ALTER TABLE public."SNAPSHOT_SELECTED_EVENT" ADD CONSTRAINT fk_snapshot_selected_event_event FOREIGN KEY ("Event_ID") REFERENCES public."FLOOD_EVENT" ("Event_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_snapshot_mapping_ref_snapshot' AND conrelid = 'public."SNAPSHOT_MAPPING_REF"'::regclass) THEN
    ALTER TABLE public."SNAPSHOT_MAPPING_REF" ADD CONSTRAINT fk_snapshot_mapping_ref_snapshot FOREIGN KEY ("Snapshot_ID") REFERENCES public."CANDIDATE_SNAPSHOT" ("Snapshot_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_snapshot_mapping_ref_mapping' AND conrelid = 'public."SNAPSHOT_MAPPING_REF"'::regclass) THEN
    ALTER TABLE public."SNAPSHOT_MAPPING_REF" ADD CONSTRAINT fk_snapshot_mapping_ref_mapping FOREIGN KEY ("Mapping_ID") REFERENCES public."HISTORICAL_MAPPING" ("Mapping_ID");
  END IF;
END $fk$;

COMMIT;

-- Verification: total FK count and constraints added by this script.
SELECT COUNT(*) AS total_foreign_keys_in_public FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid JOIN pg_namespace n ON n.oid=t.relnamespace WHERE n.nspname='public' AND c.contype='f';

SELECT t.relname AS child_table, c.conname AS foreign_key_name, pg_get_constraintdef(c.oid) AS definition FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid JOIN pg_namespace n ON n.oid=t.relnamespace WHERE n.nspname='public' AND c.contype='f' AND c.conname LIKE 'fk_%' ORDER BY t.relname, c.conname;
