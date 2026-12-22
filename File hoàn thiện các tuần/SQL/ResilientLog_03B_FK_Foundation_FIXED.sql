-- RESILIENTLOG | SCRIPT 03B - FOUNDATION FOREIGN KEYS
-- PostgreSQL 16 + PostGIS 3.4
-- Source: Physical Data Model (20261205-145921), table tooltips.
-- Scope: foundational/reference relationships only. No table/column/data changes.
-- Does NOT include circular DELIVERY_SESSION <-> ROUTE references or workflow FKs.
-- Safe to re-run: each constraint is added only when its name is absent.

BEGIN;

DO $rl$
BEGIN
  -- FLOOD_EVENT -> reference/master tables
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_flood_event_location' AND conrelid='public."FLOOD_EVENT"'::regclass) THEN
    ALTER TABLE public."FLOOD_EVENT" ADD CONSTRAINT fk_flood_event_location FOREIGN KEY ("Location_ID") REFERENCES public."LOCATION" ("Location_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_flood_event_source_catalog' AND conrelid='public."FLOOD_EVENT"'::regclass) THEN
    ALTER TABLE public."FLOOD_EVENT" ADD CONSTRAINT fk_flood_event_source_catalog FOREIGN KEY ("Source_ID") REFERENCES public."SOURCE_CATALOG" ("Source_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_flood_event_dataset_version' AND conrelid='public."FLOOD_EVENT"'::regclass) THEN
    ALTER TABLE public."FLOOD_EVENT" ADD CONSTRAINT fk_flood_event_dataset_version FOREIGN KEY ("Dataset_Version") REFERENCES public."DATASET_VERSION" ("Dataset_Version");
  END IF;

  -- SCENARIO junction tables
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_scenario_location_scenario' AND conrelid='public."SCENARIO_LOCATION"'::regclass) THEN
    ALTER TABLE public."SCENARIO_LOCATION" ADD CONSTRAINT fk_scenario_location_scenario FOREIGN KEY ("Scenario_ID") REFERENCES public."SCENARIO" ("Scenario_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_scenario_location_location' AND conrelid='public."SCENARIO_LOCATION"'::regclass) THEN
    ALTER TABLE public."SCENARIO_LOCATION" ADD CONSTRAINT fk_scenario_location_location FOREIGN KEY ("Location_ID") REFERENCES public."LOCATION" ("Location_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_scenario_event_scenario' AND conrelid='public."SCENARIO_EVENT"'::regclass) THEN
    ALTER TABLE public."SCENARIO_EVENT" ADD CONSTRAINT fk_scenario_event_scenario FOREIGN KEY ("Scenario_ID") REFERENCES public."SCENARIO" ("Scenario_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_scenario_event_flood_event' AND conrelid='public."SCENARIO_EVENT"'::regclass) THEN
    ALTER TABLE public."SCENARIO_EVENT" ADD CONSTRAINT fk_scenario_event_flood_event FOREIGN KEY ("Event_ID") REFERENCES public."FLOOD_EVENT" ("Event_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_scenario_composition_combined' AND conrelid='public."SCENARIO_COMPOSITION"'::regclass) THEN
    ALTER TABLE public."SCENARIO_COMPOSITION" ADD CONSTRAINT fk_scenario_composition_combined FOREIGN KEY ("Combined_Scenario_ID") REFERENCES public."SCENARIO" ("Scenario_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_scenario_composition_component' AND conrelid='public."SCENARIO_COMPOSITION"'::regclass) THEN
    ALTER TABLE public."SCENARIO_COMPOSITION" ADD CONSTRAINT fk_scenario_composition_component FOREIGN KEY ("Component_Scenario_ID") REFERENCES public."SCENARIO" ("Scenario_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_scenario_component_scenario' AND conrelid='public."SCENARIO_COMPONENT"'::regclass) THEN
    ALTER TABLE public."SCENARIO_COMPONENT" ADD CONSTRAINT fk_scenario_component_scenario FOREIGN KEY ("Scenario_ID") REFERENCES public."SCENARIO" ("Scenario_ID");
  END IF;

  -- COST_CONFIG and reference/configuration tables
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_reference_speed_cost_config' AND conrelid='public."REFERENCE_SPEED"'::regclass) THEN
    ALTER TABLE public."REFERENCE_SPEED" ADD CONSTRAINT fk_reference_speed_cost_config FOREIGN KEY ("Cost_Config_ID") REFERENCES public."COST_CONFIG" ("Cost_Config_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_config_set_cost_config' AND conrelid='public."CONFIG_SET"'::regclass) THEN
    ALTER TABLE public."CONFIG_SET" ADD CONSTRAINT fk_config_set_cost_config FOREIGN KEY ("Cost_Config_ID") REFERENCES public."COST_CONFIG" ("Cost_Config_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_config_set_ranking_rule' AND conrelid='public."CONFIG_SET"'::regclass) THEN
    ALTER TABLE public."CONFIG_SET" ADD CONSTRAINT fk_config_set_ranking_rule FOREIGN KEY ("Ranking_Rule_ID") REFERENCES public."RANKING_RULE" ("Ranking_Rule_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_config_set_algorithm_version' AND conrelid='public."CONFIG_SET"'::regclass) THEN
    ALTER TABLE public."CONFIG_SET" ADD CONSTRAINT fk_config_set_algorithm_version FOREIGN KEY ("Algorithm_Version") REFERENCES public."ALGORITHM_VERSION" ("Algorithm_Version");
  END IF;

  -- OSM graph foundations
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_osm_node_graph_version' AND conrelid='public."OSM_NODE"'::regclass) THEN
    ALTER TABLE public."OSM_NODE" ADD CONSTRAINT fk_osm_node_graph_version FOREIGN KEY ("Graph_Version") REFERENCES public."GRAPH_VERSION" ("Graph_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_osm_edge_graph_version' AND conrelid='public."OSM_EDGE"'::regclass) THEN
    ALTER TABLE public."OSM_EDGE" ADD CONSTRAINT fk_osm_edge_graph_version FOREIGN KEY ("Graph_Version") REFERENCES public."GRAPH_VERSION" ("Graph_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_osm_edge_from_node' AND conrelid='public."OSM_EDGE"'::regclass) THEN
    ALTER TABLE public."OSM_EDGE" ADD CONSTRAINT fk_osm_edge_from_node FOREIGN KEY ("Graph_Version", "From_Node_ID") REFERENCES public."OSM_NODE" ("Graph_Version", "Node_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_osm_edge_to_node' AND conrelid='public."OSM_EDGE"'::regclass) THEN
    ALTER TABLE public."OSM_EDGE" ADD CONSTRAINT fk_osm_edge_to_node FOREIGN KEY ("Graph_Version", "To_Node_ID") REFERENCES public."OSM_NODE" ("Graph_Version", "Node_ID");
  END IF;

  -- Scenario components refer to graph nodes in the same graph version
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_scenario_component_start_node' AND conrelid='public."SCENARIO_COMPONENT"'::regclass) THEN
    ALTER TABLE public."SCENARIO_COMPONENT" ADD CONSTRAINT fk_scenario_component_start_node FOREIGN KEY ("Graph_Version", "Start_Node_ID") REFERENCES public."OSM_NODE" ("Graph_Version", "Node_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_scenario_component_end_node' AND conrelid='public."SCENARIO_COMPONENT"'::regclass) THEN
    ALTER TABLE public."SCENARIO_COMPONENT" ADD CONSTRAINT fk_scenario_component_end_node FOREIGN KEY ("Graph_Version", "End_Node_ID") REFERENCES public."OSM_NODE" ("Graph_Version", "Node_ID");
  END IF;

  -- HISTORICAL_MAPPING reference tables (the edge/component FKs are included here too)
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_historical_mapping_location' AND conrelid='public."HISTORICAL_MAPPING"'::regclass) THEN
    ALTER TABLE public."HISTORICAL_MAPPING" ADD CONSTRAINT fk_historical_mapping_location FOREIGN KEY ("Location_ID") REFERENCES public."LOCATION" ("Location_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_historical_mapping_scenario' AND conrelid='public."HISTORICAL_MAPPING"'::regclass) THEN
    ALTER TABLE public."HISTORICAL_MAPPING" ADD CONSTRAINT fk_historical_mapping_scenario FOREIGN KEY ("Scenario_ID") REFERENCES public."SCENARIO" ("Scenario_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_historical_mapping_event' AND conrelid='public."HISTORICAL_MAPPING"'::regclass) THEN
    ALTER TABLE public."HISTORICAL_MAPPING" ADD CONSTRAINT fk_historical_mapping_event FOREIGN KEY ("Historical_Event_ID") REFERENCES public."FLOOD_EVENT" ("Event_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_historical_mapping_graph_edge' AND conrelid='public."HISTORICAL_MAPPING"'::regclass) THEN
    ALTER TABLE public."HISTORICAL_MAPPING" ADD CONSTRAINT fk_historical_mapping_graph_edge FOREIGN KEY ("Graph_Version", "Edge_ID") REFERENCES public."OSM_EDGE" ("Graph_Version", "Edge_ID");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_historical_mapping_scenario_component' AND conrelid='public."HISTORICAL_MAPPING"'::regclass) THEN
    ALTER TABLE public."HISTORICAL_MAPPING" ADD CONSTRAINT fk_historical_mapping_scenario_component FOREIGN KEY ("Scenario_ID", "Component_No") REFERENCES public."SCENARIO_COMPONENT" ("Scenario_ID", "Component_No");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_historical_mapping_graph_version' AND conrelid='public."HISTORICAL_MAPPING"'::regclass) THEN
    ALTER TABLE public."HISTORICAL_MAPPING" ADD CONSTRAINT fk_historical_mapping_graph_version FOREIGN KEY ("Graph_Version") REFERENCES public."GRAPH_VERSION" ("Graph_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_historical_mapping_dataset_version' AND conrelid='public."HISTORICAL_MAPPING"'::regclass) THEN
    ALTER TABLE public."HISTORICAL_MAPPING" ADD CONSTRAINT fk_historical_mapping_dataset_version FOREIGN KEY ("Dataset_Version") REFERENCES public."DATASET_VERSION" ("Dataset_Version");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_historical_mapping_mapmatch_version' AND conrelid='public."HISTORICAL_MAPPING"'::regclass) THEN
    ALTER TABLE public."HISTORICAL_MAPPING" ADD CONSTRAINT fk_historical_mapping_mapmatch_version FOREIGN KEY ("MapMatch_Rule_Version") REFERENCES public."MAPMATCH_RULE_VERSION" ("MapMatch_Rule_Version");
  END IF;
END
$rl$;

COMMIT;

-- Verification: expected 28 constraints from this foundation batch.
SELECT conname AS foreign_key_name,
       conrelid::regclass AS child_table,
       confrelid::regclass AS parent_table,
       pg_get_constraintdef(oid) AS definition,
       convalidated AS validated
FROM pg_constraint
WHERE contype='f'
  AND connamespace='public'::regnamespace
ORDER BY conrelid::regclass::text, conname;

SELECT COUNT(*) AS total_foreign_keys_in_public
FROM pg_constraint
WHERE contype='f' AND connamespace='public'::regnamespace;
