-- RESILIENTLOG | SCRIPT 03C - SESSION, ROUTE, GPS AND VIRTUAL ORIGIN FOREIGN KEYS
-- PostgreSQL 16 + PostGIS 3.4
-- Source: PDM ResilientLog_Physical_Data_Model (20261205-145921), exact table tooltips.
-- Prerequisites: Script 01, Script 02, Script 02B, Script 03B completed.
-- Scope: DELIVERY_SESSION, ROUTE, GPS_SAMPLE, VIRTUAL_ORIGIN, SIMULATION_STATE.
-- No table/column/data changes. Keeps Active_Route_ID_At_Generation VARCHAR(80).
-- The DELIVERY_SESSION <-> ROUTE cycle is DEFERRABLE INITIALLY DEFERRED as required by PDM.
-- Safe to re-run by constraint name.

BEGIN;

DO $rl$
BEGIN
  -- DELIVERY_SESSION -> graph nodes (same Graph_Version)
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_delivery_session_origin_node' AND conrelid='public."DELIVERY_SESSION"'::regclass) THEN
    ALTER TABLE public."DELIVERY_SESSION"
      ADD CONSTRAINT fk_delivery_session_origin_node
      FOREIGN KEY ("Graph_Version", "Origin_Node_ID")
      REFERENCES public."OSM_NODE" ("Graph_Version", "Node_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_delivery_session_destination_node' AND conrelid='public."DELIVERY_SESSION"'::regclass) THEN
    ALTER TABLE public."DELIVERY_SESSION"
      ADD CONSTRAINT fk_delivery_session_destination_node
      FOREIGN KEY ("Graph_Version", "Destination_Node_ID")
      REFERENCES public."OSM_NODE" ("Graph_Version", "Node_ID");
  END IF;

  -- DELIVERY_SESSION -> master/configuration tables
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_delivery_session_scenario' AND conrelid='public."DELIVERY_SESSION"'::regclass) THEN
    ALTER TABLE public."DELIVERY_SESSION" ADD CONSTRAINT fk_delivery_session_scenario
      FOREIGN KEY ("Scenario_ID") REFERENCES public."SCENARIO" ("Scenario_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_delivery_session_vehicle_type' AND conrelid='public."DELIVERY_SESSION"'::regclass) THEN
    ALTER TABLE public."DELIVERY_SESSION" ADD CONSTRAINT fk_delivery_session_vehicle_type
      FOREIGN KEY ("Vehicle_Type") REFERENCES public."VEHICLE_TYPE" ("Vehicle_Type_Code");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_delivery_session_cargo_group' AND conrelid='public."DELIVERY_SESSION"'::regclass) THEN
    ALTER TABLE public."DELIVERY_SESSION" ADD CONSTRAINT fk_delivery_session_cargo_group
      FOREIGN KEY ("Cargo_Group") REFERENCES public."CARGO_GROUP" ("Cargo_Group_Code");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_delivery_session_dataset_version' AND conrelid='public."DELIVERY_SESSION"'::regclass) THEN
    ALTER TABLE public."DELIVERY_SESSION" ADD CONSTRAINT fk_delivery_session_dataset_version
      FOREIGN KEY ("Dataset_Version") REFERENCES public."DATASET_VERSION" ("Dataset_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_delivery_session_mapmatch_version' AND conrelid='public."DELIVERY_SESSION"'::regclass) THEN
    ALTER TABLE public."DELIVERY_SESSION" ADD CONSTRAINT fk_delivery_session_mapmatch_version
      FOREIGN KEY ("MapMatch_Rule_Version") REFERENCES public."MAPMATCH_RULE_VERSION" ("MapMatch_Rule_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_delivery_session_algorithm_version' AND conrelid='public."DELIVERY_SESSION"'::regclass) THEN
    ALTER TABLE public."DELIVERY_SESSION" ADD CONSTRAINT fk_delivery_session_algorithm_version
      FOREIGN KEY ("Algorithm_Version") REFERENCES public."ALGORITHM_VERSION" ("Algorithm_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_delivery_session_config_version' AND conrelid='public."DELIVERY_SESSION"'::regclass) THEN
    ALTER TABLE public."DELIVERY_SESSION" ADD CONSTRAINT fk_delivery_session_config_version
      FOREIGN KEY ("Config_Version") REFERENCES public."CONFIG_SET" ("Config_Version");
  END IF;

  -- ROUTE -> DELIVERY_SESSION. This is one side of the PDM circular relationship.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_route_delivery_session' AND conrelid='public."ROUTE"'::regclass) THEN
    ALTER TABLE public."ROUTE" ADD CONSTRAINT fk_route_delivery_session
      FOREIGN KEY ("Session_ID") REFERENCES public."DELIVERY_SESSION" ("Session_ID")
      DEFERRABLE INITIALLY DEFERRED;
  END IF;

  -- ROUTE -> graph nodes and route configuration
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_route_origin_node' AND conrelid='public."ROUTE"'::regclass) THEN
    ALTER TABLE public."ROUTE" ADD CONSTRAINT fk_route_origin_node
      FOREIGN KEY ("Graph_Version", "Origin_Node_ID")
      REFERENCES public."OSM_NODE" ("Graph_Version", "Node_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_route_destination_node' AND conrelid='public."ROUTE"'::regclass) THEN
    ALTER TABLE public."ROUTE" ADD CONSTRAINT fk_route_destination_node
      FOREIGN KEY ("Graph_Version", "Destination_Node_ID")
      REFERENCES public."OSM_NODE" ("Graph_Version", "Node_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_route_origin_virtual_origin' AND conrelid='public."ROUTE"'::regclass) THEN
    ALTER TABLE public."ROUTE" ADD CONSTRAINT fk_route_origin_virtual_origin
      FOREIGN KEY ("Origin_Virtual_Origin_ID") REFERENCES public."VIRTUAL_ORIGIN" ("Virtual_Origin_ID")
      DEFERRABLE INITIALLY DEFERRED;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_route_cost_config' AND conrelid='public."ROUTE"'::regclass) THEN
    ALTER TABLE public."ROUTE" ADD CONSTRAINT fk_route_cost_config
      FOREIGN KEY ("Cost_Config_ID") REFERENCES public."COST_CONFIG" ("Cost_Config_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_route_algorithm_version' AND conrelid='public."ROUTE"'::regclass) THEN
    ALTER TABLE public."ROUTE" ADD CONSTRAINT fk_route_algorithm_version
      FOREIGN KEY ("Algorithm_Version") REFERENCES public."ALGORITHM_VERSION" ("Algorithm_Version");
  END IF;

  -- DELIVERY_SESSION -> ROUTE (single-column references, explicitly documented in PDM).
  -- These are the other side of the circular dependency and are deferred.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_delivery_session_baseline_route' AND conrelid='public."DELIVERY_SESSION"'::regclass) THEN
    ALTER TABLE public."DELIVERY_SESSION" ADD CONSTRAINT fk_delivery_session_baseline_route
      FOREIGN KEY ("Baseline_Route_ID") REFERENCES public."ROUTE" ("Route_ID")
      DEFERRABLE INITIALLY DEFERRED;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_delivery_session_active_route' AND conrelid='public."DELIVERY_SESSION"'::regclass) THEN
    ALTER TABLE public."DELIVERY_SESSION" ADD CONSTRAINT fk_delivery_session_active_route
      FOREIGN KEY ("Active_Route_ID") REFERENCES public."ROUTE" ("Route_ID")
      DEFERRABLE INITIALLY DEFERRED;
  END IF;

  -- DELIVERY_SESSION -> ROUTE same-session composite references (PDM candidate key).
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_delivery_session_baseline_route_same_session' AND conrelid='public."DELIVERY_SESSION"'::regclass) THEN
    ALTER TABLE public."DELIVERY_SESSION" ADD CONSTRAINT fk_delivery_session_baseline_route_same_session
      FOREIGN KEY ("Session_ID", "Baseline_Route_ID")
      REFERENCES public."ROUTE" ("Session_ID", "Route_ID")
      DEFERRABLE INITIALLY DEFERRED;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_delivery_session_active_route_same_session' AND conrelid='public."DELIVERY_SESSION"'::regclass) THEN
    ALTER TABLE public."DELIVERY_SESSION" ADD CONSTRAINT fk_delivery_session_active_route_same_session
      FOREIGN KEY ("Session_ID", "Active_Route_ID")
      REFERENCES public."ROUTE" ("Session_ID", "Route_ID")
      DEFERRABLE INITIALLY DEFERRED;
  END IF;

  -- GPS_SAMPLE -> session, route (same session + graph), graph and map-match version.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_gps_sample_delivery_session' AND conrelid='public."GPS_SAMPLE"'::regclass) THEN
    ALTER TABLE public."GPS_SAMPLE" ADD CONSTRAINT fk_gps_sample_delivery_session
      FOREIGN KEY ("Session_ID") REFERENCES public."DELIVERY_SESSION" ("Session_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_gps_sample_route_same_session_graph' AND conrelid='public."GPS_SAMPLE"'::regclass) THEN
    ALTER TABLE public."GPS_SAMPLE" ADD CONSTRAINT fk_gps_sample_route_same_session_graph
      FOREIGN KEY ("Session_ID", "Route_ID", "Graph_Version")
      REFERENCES public."ROUTE" ("Session_ID", "Route_ID", "Graph_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_gps_sample_current_edge' AND conrelid='public."GPS_SAMPLE"'::regclass) THEN
    ALTER TABLE public."GPS_SAMPLE" ADD CONSTRAINT fk_gps_sample_current_edge
      FOREIGN KEY ("Graph_Version", "Current_Edge_ID")
      REFERENCES public."OSM_EDGE" ("Graph_Version", "Edge_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_gps_sample_matched_node' AND conrelid='public."GPS_SAMPLE"'::regclass) THEN
    ALTER TABLE public."GPS_SAMPLE" ADD CONSTRAINT fk_gps_sample_matched_node
      FOREIGN KEY ("Graph_Version", "Matched_Node_ID")
      REFERENCES public."OSM_NODE" ("Graph_Version", "Node_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_gps_sample_graph_version' AND conrelid='public."GPS_SAMPLE"'::regclass) THEN
    ALTER TABLE public."GPS_SAMPLE" ADD CONSTRAINT fk_gps_sample_graph_version
      FOREIGN KEY ("Graph_Version") REFERENCES public."GRAPH_VERSION" ("Graph_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_gps_sample_mapmatch_version' AND conrelid='public."GPS_SAMPLE"'::regclass) THEN
    ALTER TABLE public."GPS_SAMPLE" ADD CONSTRAINT fk_gps_sample_mapmatch_version
      FOREIGN KEY ("MapMatch_Rule_Version") REFERENCES public."MAPMATCH_RULE_VERSION" ("MapMatch_Rule_Version");
  END IF;

  -- VIRTUAL_ORIGIN -> GPS_SAMPLE and original graph edge.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_virtual_origin_gps_sample' AND conrelid='public."VIRTUAL_ORIGIN"'::regclass) THEN
    ALTER TABLE public."VIRTUAL_ORIGIN" ADD CONSTRAINT fk_virtual_origin_gps_sample
      FOREIGN KEY ("GPS_Sample_ID") REFERENCES public."GPS_SAMPLE" ("GPS_Sample_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_virtual_origin_original_edge' AND conrelid='public."VIRTUAL_ORIGIN"'::regclass) THEN
    ALTER TABLE public."VIRTUAL_ORIGIN" ADD CONSTRAINT fk_virtual_origin_original_edge
      FOREIGN KEY ("Graph_Version", "Original_Edge_ID")
      REFERENCES public."OSM_EDGE" ("Graph_Version", "Edge_ID");
  END IF;

  -- SIMULATION_STATE -> session and last GPS sample (both simple and same-session composite).
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_simulation_state_delivery_session' AND conrelid='public."SIMULATION_STATE"'::regclass) THEN
    ALTER TABLE public."SIMULATION_STATE" ADD CONSTRAINT fk_simulation_state_delivery_session
      FOREIGN KEY ("Session_ID") REFERENCES public."DELIVERY_SESSION" ("Session_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_simulation_state_last_gps_sample' AND conrelid='public."SIMULATION_STATE"'::regclass) THEN
    ALTER TABLE public."SIMULATION_STATE" ADD CONSTRAINT fk_simulation_state_last_gps_sample
      FOREIGN KEY ("Last_GPS_Sample_ID") REFERENCES public."GPS_SAMPLE" ("GPS_Sample_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_simulation_state_last_gps_same_session' AND conrelid='public."SIMULATION_STATE"'::regclass) THEN
    ALTER TABLE public."SIMULATION_STATE" ADD CONSTRAINT fk_simulation_state_last_gps_same_session
      FOREIGN KEY ("Session_ID", "Last_GPS_Sample_ID")
      REFERENCES public."GPS_SAMPLE" ("Session_ID", "GPS_Sample_ID");
  END IF;
END
$rl$;

COMMIT;

-- Verification: all FK constraints in this batch, plus cumulative FK count.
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
  AND conname LIKE 'fk_delivery_session_%'
   OR (contype='f' AND connamespace='public'::regnamespace AND conname LIKE 'fk_route_%')
   OR (contype='f' AND connamespace='public'::regnamespace AND conname LIKE 'fk_gps_sample_%')
   OR (contype='f' AND connamespace='public'::regnamespace AND conname LIKE 'fk_virtual_origin_%')
   OR (contype='f' AND connamespace='public'::regnamespace AND conname LIKE 'fk_simulation_state_%')
ORDER BY conrelid::regclass::text, conname;

SELECT COUNT(*) AS total_foreign_keys_in_public
FROM pg_constraint
WHERE contype='f' AND connamespace='public'::regnamespace;
