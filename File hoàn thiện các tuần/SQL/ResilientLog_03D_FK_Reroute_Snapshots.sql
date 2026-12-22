-- RESILIENTLOG | SCRIPT 03D - REROUTE, PARAMETER SNAPSHOT & CANDIDATE SNAPSHOT FKs
-- PostgreSQL 16 + PostGIS 3.4
-- Source: PDM ResilientLog_Physical_Data_Model (20261205-145921)
-- Prerequisites: Scripts 01, 02, 02B, 03B and 03C completed.
-- Scope: REROUTE_TRIGGER, REROUTE_RUN, PARAMETER_SNAPSHOT, CANDIDATE_SNAPSHOT.
-- Does not alter tables, columns, data, algorithms, or existing constraints.
-- Keeps Active_Route_ID_At_Generation VARCHAR(80), as designed in Script 01.
-- Composite FKs enforce same-session / same-run consistency as specified in PDM.
-- Re-runnable by constraint name. Transaction rolls back the whole batch on any error.

BEGIN;

DO $rl$
BEGIN
  -- REROUTE_TRIGGER: parent session, GPS sample, and alert.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_reroute_trigger_session' AND conrelid='public."REROUTE_TRIGGER"'::regclass) THEN
    ALTER TABLE public."REROUTE_TRIGGER" ADD CONSTRAINT fk_reroute_trigger_session
      FOREIGN KEY ("Session_ID") REFERENCES public."DELIVERY_SESSION" ("Session_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_reroute_trigger_gps_sample' AND conrelid='public."REROUTE_TRIGGER"'::regclass) THEN
    ALTER TABLE public."REROUTE_TRIGGER" ADD CONSTRAINT fk_reroute_trigger_gps_sample
      FOREIGN KEY ("GPS_Sample_ID") REFERENCES public."GPS_SAMPLE" ("GPS_Sample_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_reroute_trigger_alert_log' AND conrelid='public."REROUTE_TRIGGER"'::regclass) THEN
    ALTER TABLE public."REROUTE_TRIGGER" ADD CONSTRAINT fk_reroute_trigger_alert_log
      FOREIGN KEY ("Alert_Log_ID") REFERENCES public."ALERT_LOG" ("Alert_Log_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_reroute_trigger_gps_same_session' AND conrelid='public."REROUTE_TRIGGER"'::regclass) THEN
    ALTER TABLE public."REROUTE_TRIGGER" ADD CONSTRAINT fk_reroute_trigger_gps_same_session
      FOREIGN KEY ("Session_ID", "GPS_Sample_ID")
      REFERENCES public."GPS_SAMPLE" ("Session_ID", "GPS_Sample_ID");
  END IF;

  -- REROUTE_RUN: direct references plus same-session composite references.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_reroute_run_session' AND conrelid='public."REROUTE_RUN"'::regclass) THEN
    ALTER TABLE public."REROUTE_RUN" ADD CONSTRAINT fk_reroute_run_session
      FOREIGN KEY ("Session_ID") REFERENCES public."DELIVERY_SESSION" ("Session_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_reroute_run_trigger' AND conrelid='public."REROUTE_RUN"'::regclass) THEN
    ALTER TABLE public."REROUTE_RUN" ADD CONSTRAINT fk_reroute_run_trigger
      FOREIGN KEY ("Reroute_Trigger_ID") REFERENCES public."REROUTE_TRIGGER" ("Reroute_Trigger_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_reroute_run_gps_sample' AND conrelid='public."REROUTE_RUN"'::regclass) THEN
    ALTER TABLE public."REROUTE_RUN" ADD CONSTRAINT fk_reroute_run_gps_sample
      FOREIGN KEY ("GPS_Sample_ID") REFERENCES public."GPS_SAMPLE" ("GPS_Sample_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_reroute_run_gps_same_session' AND conrelid='public."REROUTE_RUN"'::regclass) THEN
    ALTER TABLE public."REROUTE_RUN" ADD CONSTRAINT fk_reroute_run_gps_same_session
      FOREIGN KEY ("Session_ID", "GPS_Sample_ID")
      REFERENCES public."GPS_SAMPLE" ("Session_ID", "GPS_Sample_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_reroute_run_trigger_same_session' AND conrelid='public."REROUTE_RUN"'::regclass) THEN
    ALTER TABLE public."REROUTE_RUN" ADD CONSTRAINT fk_reroute_run_trigger_same_session
      FOREIGN KEY ("Session_ID", "Reroute_Trigger_ID")
      REFERENCES public."REROUTE_TRIGGER" ("Session_ID", "Reroute_Trigger_ID");
  END IF;

  -- PARAMETER_SNAPSHOT: direct references declared in the PDM.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_parameter_snapshot_session' AND conrelid='public."PARAMETER_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."PARAMETER_SNAPSHOT" ADD CONSTRAINT fk_parameter_snapshot_session
      FOREIGN KEY ("Session_ID") REFERENCES public."DELIVERY_SESSION" ("Session_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_parameter_snapshot_trigger' AND conrelid='public."PARAMETER_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."PARAMETER_SNAPSHOT" ADD CONSTRAINT fk_parameter_snapshot_trigger
      FOREIGN KEY ("Reroute_Trigger_ID") REFERENCES public."REROUTE_TRIGGER" ("Reroute_Trigger_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_parameter_snapshot_gps_sample' AND conrelid='public."PARAMETER_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."PARAMETER_SNAPSHOT" ADD CONSTRAINT fk_parameter_snapshot_gps_sample
      FOREIGN KEY ("GPS_Sample_ID") REFERENCES public."GPS_SAMPLE" ("GPS_Sample_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_parameter_snapshot_scenario' AND conrelid='public."PARAMETER_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."PARAMETER_SNAPSHOT" ADD CONSTRAINT fk_parameter_snapshot_scenario
      FOREIGN KEY ("Scenario_ID") REFERENCES public."SCENARIO" ("Scenario_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_parameter_snapshot_cost_config' AND conrelid='public."PARAMETER_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."PARAMETER_SNAPSHOT" ADD CONSTRAINT fk_parameter_snapshot_cost_config
      FOREIGN KEY ("Cost_Config_ID") REFERENCES public."COST_CONFIG" ("Cost_Config_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_parameter_snapshot_ranking_rule' AND conrelid='public."PARAMETER_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."PARAMETER_SNAPSHOT" ADD CONSTRAINT fk_parameter_snapshot_ranking_rule
      FOREIGN KEY ("Ranking_Rule_ID") REFERENCES public."RANKING_RULE" ("Ranking_Rule_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_parameter_snapshot_graph_version' AND conrelid='public."PARAMETER_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."PARAMETER_SNAPSHOT" ADD CONSTRAINT fk_parameter_snapshot_graph_version
      FOREIGN KEY ("Graph_Version") REFERENCES public."GRAPH_VERSION" ("Graph_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_parameter_snapshot_dataset_version' AND conrelid='public."PARAMETER_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."PARAMETER_SNAPSHOT" ADD CONSTRAINT fk_parameter_snapshot_dataset_version
      FOREIGN KEY ("Dataset_Version") REFERENCES public."DATASET_VERSION" ("Dataset_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_parameter_snapshot_mapmatch_version' AND conrelid='public."PARAMETER_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."PARAMETER_SNAPSHOT" ADD CONSTRAINT fk_parameter_snapshot_mapmatch_version
      FOREIGN KEY ("MapMatch_Rule_Version") REFERENCES public."MAPMATCH_RULE_VERSION" ("MapMatch_Rule_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_parameter_snapshot_algorithm_version' AND conrelid='public."PARAMETER_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."PARAMETER_SNAPSHOT" ADD CONSTRAINT fk_parameter_snapshot_algorithm_version
      FOREIGN KEY ("Algorithm_Version") REFERENCES public."ALGORITHM_VERSION" ("Algorithm_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_parameter_snapshot_config_version' AND conrelid='public."PARAMETER_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."PARAMETER_SNAPSHOT" ADD CONSTRAINT fk_parameter_snapshot_config_version
      FOREIGN KEY ("Config_Version") REFERENCES public."CONFIG_SET" ("Config_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_parameter_snapshot_reroute_run' AND conrelid='public."PARAMETER_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."PARAMETER_SNAPSHOT" ADD CONSTRAINT fk_parameter_snapshot_reroute_run
      FOREIGN KEY ("Reroute_Run_ID") REFERENCES public."REROUTE_RUN" ("Reroute_Run_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_parameter_snapshot_gps_same_session' AND conrelid='public."PARAMETER_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."PARAMETER_SNAPSHOT" ADD CONSTRAINT fk_parameter_snapshot_gps_same_session
      FOREIGN KEY ("Session_ID", "GPS_Sample_ID")
      REFERENCES public."GPS_SAMPLE" ("Session_ID", "GPS_Sample_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_parameter_snapshot_trigger_same_session' AND conrelid='public."PARAMETER_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."PARAMETER_SNAPSHOT" ADD CONSTRAINT fk_parameter_snapshot_trigger_same_session
      FOREIGN KEY ("Session_ID", "Reroute_Trigger_ID")
      REFERENCES public."REROUTE_TRIGGER" ("Session_ID", "Reroute_Trigger_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_parameter_snapshot_run_same_session' AND conrelid='public."PARAMETER_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."PARAMETER_SNAPSHOT" ADD CONSTRAINT fk_parameter_snapshot_run_same_session
      FOREIGN KEY ("Session_ID", "Reroute_Run_ID")
      REFERENCES public."REROUTE_RUN" ("Session_ID", "Reroute_Run_ID");
  END IF;

  -- CANDIDATE_SNAPSHOT: direct references declared in the PDM.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_candidate_snapshot_session' AND conrelid='public."CANDIDATE_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."CANDIDATE_SNAPSHOT" ADD CONSTRAINT fk_candidate_snapshot_session
      FOREIGN KEY ("Session_ID") REFERENCES public."DELIVERY_SESSION" ("Session_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_candidate_snapshot_gps_sample' AND conrelid='public."CANDIDATE_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."CANDIDATE_SNAPSHOT" ADD CONSTRAINT fk_candidate_snapshot_gps_sample
      FOREIGN KEY ("GPS_Sample_ID") REFERENCES public."GPS_SAMPLE" ("GPS_Sample_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_candidate_snapshot_trigger' AND conrelid='public."CANDIDATE_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."CANDIDATE_SNAPSHOT" ADD CONSTRAINT fk_candidate_snapshot_trigger
      FOREIGN KEY ("Reroute_Trigger_ID") REFERENCES public."REROUTE_TRIGGER" ("Reroute_Trigger_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_candidate_snapshot_destination_node' AND conrelid='public."CANDIDATE_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."CANDIDATE_SNAPSHOT" ADD CONSTRAINT fk_candidate_snapshot_destination_node
      FOREIGN KEY ("Graph_Version", "Destination_Node_ID")
      REFERENCES public."OSM_NODE" ("Graph_Version", "Node_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_candidate_snapshot_parameter_snapshot' AND conrelid='public."CANDIDATE_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."CANDIDATE_SNAPSHOT" ADD CONSTRAINT fk_candidate_snapshot_parameter_snapshot
      FOREIGN KEY ("Parameter_Snapshot_ID") REFERENCES public."PARAMETER_SNAPSHOT" ("Parameter_Snapshot_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_candidate_snapshot_ranking_rule' AND conrelid='public."CANDIDATE_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."CANDIDATE_SNAPSHOT" ADD CONSTRAINT fk_candidate_snapshot_ranking_rule
      FOREIGN KEY ("Ranking_Rule_ID") REFERENCES public."RANKING_RULE" ("Ranking_Rule_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_candidate_snapshot_cost_config' AND conrelid='public."CANDIDATE_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."CANDIDATE_SNAPSHOT" ADD CONSTRAINT fk_candidate_snapshot_cost_config
      FOREIGN KEY ("Cost_Config_ID") REFERENCES public."COST_CONFIG" ("Cost_Config_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_candidate_snapshot_active_route' AND conrelid='public."CANDIDATE_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."CANDIDATE_SNAPSHOT" ADD CONSTRAINT fk_candidate_snapshot_active_route
      FOREIGN KEY ("Active_Route_ID_At_Generation") REFERENCES public."ROUTE" ("Route_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_candidate_snapshot_scenario' AND conrelid='public."CANDIDATE_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."CANDIDATE_SNAPSHOT" ADD CONSTRAINT fk_candidate_snapshot_scenario
      FOREIGN KEY ("Scenario_ID") REFERENCES public."SCENARIO" ("Scenario_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_candidate_snapshot_dataset_version' AND conrelid='public."CANDIDATE_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."CANDIDATE_SNAPSHOT" ADD CONSTRAINT fk_candidate_snapshot_dataset_version
      FOREIGN KEY ("Dataset_Version") REFERENCES public."DATASET_VERSION" ("Dataset_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_candidate_snapshot_mapmatch_version' AND conrelid='public."CANDIDATE_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."CANDIDATE_SNAPSHOT" ADD CONSTRAINT fk_candidate_snapshot_mapmatch_version
      FOREIGN KEY ("MapMatch_Rule_Version") REFERENCES public."MAPMATCH_RULE_VERSION" ("MapMatch_Rule_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_candidate_snapshot_algorithm_version' AND conrelid='public."CANDIDATE_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."CANDIDATE_SNAPSHOT" ADD CONSTRAINT fk_candidate_snapshot_algorithm_version
      FOREIGN KEY ("Algorithm_Version") REFERENCES public."ALGORITHM_VERSION" ("Algorithm_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_candidate_snapshot_config_version' AND conrelid='public."CANDIDATE_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."CANDIDATE_SNAPSHOT" ADD CONSTRAINT fk_candidate_snapshot_config_version
      FOREIGN KEY ("Config_Version") REFERENCES public."CONFIG_SET" ("Config_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_candidate_snapshot_current_origin_node' AND conrelid='public."CANDIDATE_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."CANDIDATE_SNAPSHOT" ADD CONSTRAINT fk_candidate_snapshot_current_origin_node
      FOREIGN KEY ("Graph_Version", "Current_Origin_Node_ID")
      REFERENCES public."OSM_NODE" ("Graph_Version", "Node_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_candidate_snapshot_current_virtual_origin' AND conrelid='public."CANDIDATE_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."CANDIDATE_SNAPSHOT" ADD CONSTRAINT fk_candidate_snapshot_current_virtual_origin
      FOREIGN KEY ("Current_Origin_Virtual_Origin_ID") REFERENCES public."VIRTUAL_ORIGIN" ("Virtual_Origin_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_candidate_snapshot_reroute_run' AND conrelid='public."CANDIDATE_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."CANDIDATE_SNAPSHOT" ADD CONSTRAINT fk_candidate_snapshot_reroute_run
      FOREIGN KEY ("Reroute_Run_ID") REFERENCES public."REROUTE_RUN" ("Reroute_Run_ID");
  END IF;

  -- CANDIDATE_SNAPSHOT: enforce session/run consistency using PDM candidate keys.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_candidate_snapshot_run_same_session' AND conrelid='public."CANDIDATE_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."CANDIDATE_SNAPSHOT" ADD CONSTRAINT fk_candidate_snapshot_run_same_session
      FOREIGN KEY ("Session_ID", "Reroute_Run_ID")
      REFERENCES public."REROUTE_RUN" ("Session_ID", "Reroute_Run_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_candidate_snapshot_parameter_run_same_session' AND conrelid='public."CANDIDATE_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."CANDIDATE_SNAPSHOT" ADD CONSTRAINT fk_candidate_snapshot_parameter_run_same_session
      FOREIGN KEY ("Session_ID", "Parameter_Snapshot_ID", "Reroute_Run_ID")
      REFERENCES public."PARAMETER_SNAPSHOT" ("Session_ID", "Parameter_Snapshot_ID", "Reroute_Run_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_candidate_snapshot_gps_same_session' AND conrelid='public."CANDIDATE_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."CANDIDATE_SNAPSHOT" ADD CONSTRAINT fk_candidate_snapshot_gps_same_session
      FOREIGN KEY ("Session_ID", "GPS_Sample_ID")
      REFERENCES public."GPS_SAMPLE" ("Session_ID", "GPS_Sample_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_candidate_snapshot_trigger_same_session' AND conrelid='public."CANDIDATE_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."CANDIDATE_SNAPSHOT" ADD CONSTRAINT fk_candidate_snapshot_trigger_same_session
      FOREIGN KEY ("Session_ID", "Reroute_Trigger_ID")
      REFERENCES public."REROUTE_TRIGGER" ("Session_ID", "Reroute_Trigger_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_candidate_snapshot_active_route_session_graph' AND conrelid='public."CANDIDATE_SNAPSHOT"'::regclass) THEN
    ALTER TABLE public."CANDIDATE_SNAPSHOT" ADD CONSTRAINT fk_candidate_snapshot_active_route_session_graph
      FOREIGN KEY ("Session_ID", "Active_Route_ID_At_Generation", "Graph_Version")
      REFERENCES public."ROUTE" ("Session_ID", "Route_ID", "Graph_Version");
  END IF;
END
$rl$;

COMMIT;

-- Verification: list this batch's constraints and cumulative FK count.
SELECT conname AS foreign_key_name,
       conrelid::regclass AS child_table,
       confrelid::regclass AS parent_table,
       pg_get_constraintdef(oid) AS definition,
       convalidated AS validated,
       condeferrable AS deferrable,
       condeferred AS initially_deferred
FROM pg_constraint
WHERE contype='f'
  AND connamespace='public'::regnamespace
  AND conname LIKE ANY (ARRAY[
    'fk_reroute_trigger_%', 'fk_reroute_run_%',
    'fk_parameter_snapshot_%', 'fk_candidate_snapshot_%'
  ])
ORDER BY conrelid::regclass::text, conname;

SELECT COUNT(*) AS total_foreign_keys_in_public
FROM pg_constraint
WHERE contype='f' AND connamespace='public'::regnamespace;
