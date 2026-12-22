-- ResilientLog | Script 03A-1: consolidated FK preflight (READ ONLY)
-- PostgreSQL 16 + PostGIS 3.4
-- One result set only, so pgAdmin shows all checks in one grid.
-- Does NOT modify tables, rows, indexes, or constraints.

WITH expected_keys(table_name, key_columns, purpose) AS (
  VALUES
  ('OSM_NODE', ARRAY['Graph_Version','Node_ID']::text[], 'OSM node composite key'),
  ('OSM_EDGE', ARRAY['Graph_Version','Edge_ID']::text[], 'OSM edge composite key'),
  ('OSM_EDGE', ARRAY['Graph_Version','From_Node_ID','To_Node_ID','Edge_Key']::text[], 'OSM edge natural unique key'),
  ('SCENARIO_COMPONENT', ARRAY['Scenario_ID','Component_No']::text[], 'Scenario component composite PK'),
  ('ROUTE', ARRAY['Route_ID']::text[], 'Route PK'),
  ('ROUTE', ARRAY['Session_ID','Route_ID']::text[], 'Same-session route key'),
  ('ROUTE', ARRAY['Session_ID','Route_ID','Graph_Version']::text[], 'Same-session graph-version route key'),
  ('ROUTE_EDGE', ARRAY['Route_ID','Sequence_No']::text[], 'Route edge composite PK'),
  ('DELIVERY_SESSION', ARRAY['Session_ID']::text[], 'Session PK'),
  ('SCENARIO', ARRAY['Scenario_ID']::text[], 'Scenario PK'),
  ('LOCATION', ARRAY['Location_ID']::text[], 'Location PK'),
  ('FLOOD_EVENT', ARRAY['Event_ID']::text[], 'Flood event PK'),
  ('SOURCE_CATALOG', ARRAY['Source_ID']::text[], 'Source catalog PK'),
  ('DATASET_VERSION', ARRAY['Dataset_Version']::text[], 'Dataset version PK'),
  ('GRAPH_VERSION', ARRAY['Graph_Version']::text[], 'Graph version PK'),
  ('MAPMATCH_RULE_VERSION', ARRAY['MapMatch_Rule_Version']::text[], 'Map-match version PK'),
  ('CONFIG_SET', ARRAY['Config_Version']::text[], 'Config set PK'),
  ('ALGORITHM_VERSION', ARRAY['Algorithm_Version']::text[], 'Algorithm version PK'),
  ('COST_CONFIG', ARRAY['Cost_Config_ID']::text[], 'Cost config PK'),
  ('RANKING_RULE', ARRAY['Ranking_Rule_ID']::text[], 'Ranking rule PK'),
  ('RANKING_RULE', ARRAY['Ranking_Rule_ID','Rule_Version']::text[], 'Ranking rule version unique key'),
  ('VEHICLE_TYPE', ARRAY['Vehicle_Type_Code']::text[], 'Vehicle type PK'),
  ('CARGO_GROUP', ARRAY['Cargo_Group_Code']::text[], 'Cargo group PK'),
  ('VIRTUAL_ORIGIN', ARRAY['Virtual_Origin_ID']::text[], 'Virtual origin PK'),
  ('VIRTUAL_ORIGIN', ARRAY['GPS_Sample_ID']::text[], 'One virtual origin per GPS sample'),
  ('GPS_SAMPLE', ARRAY['GPS_Sample_ID']::text[], 'GPS sample PK'),
  ('GPS_SAMPLE', ARRAY['Session_ID','GPS_Sample_ID']::text[], 'Same-session GPS key'),
  ('REROUTE_TRIGGER', ARRAY['Reroute_Trigger_ID']::text[], 'Reroute trigger PK'),
  ('REROUTE_TRIGGER', ARRAY['Session_ID','Reroute_Trigger_ID']::text[], 'Same-session trigger key'),
  ('REROUTE_TRIGGER', ARRAY['Alert_Log_ID']::text[], 'One trigger per alert'),
  ('REROUTE_RUN', ARRAY['Reroute_Run_ID']::text[], 'Reroute run PK'),
  ('REROUTE_RUN', ARRAY['Session_ID','Reroute_Run_ID']::text[], 'Same-session reroute run key'),
  ('PARAMETER_SNAPSHOT', ARRAY['Parameter_Snapshot_ID']::text[], 'Parameter snapshot PK'),
  ('PARAMETER_SNAPSHOT', ARRAY['Session_ID','Parameter_Snapshot_ID']::text[], 'Same-session parameter key'),
  ('PARAMETER_SNAPSHOT', ARRAY['Session_ID','Parameter_Snapshot_ID','Reroute_Run_ID']::text[], 'Same-session same-run parameter key'),
  ('CANDIDATE_SNAPSHOT', ARRAY['Snapshot_ID']::text[], 'Candidate snapshot PK'),
  ('CANDIDATE_SNAPSHOT', ARRAY['Session_ID','Snapshot_ID']::text[], 'Same-session snapshot key'),
  ('CANDIDATE_ROUTE', ARRAY['Candidate_ID']::text[], 'Candidate route PK'),
  ('CANDIDATE_ROUTE', ARRAY['Snapshot_ID','Route_ID']::text[], 'Snapshot-route unique key'),
  ('ROUTE_DECISION_LOG', ARRAY['Decision_Log_ID']::text[], 'Decision log PK'),
  ('ROUTE_DECISION_LOG', ARRAY['Session_ID','Decision_Log_ID']::text[], 'Same-session decision key'),
  ('SELECTED_ROUTE_RECORD', ARRAY['Selected_Record_ID']::text[], 'Selected record PK'),
  ('SELECTED_ROUTE_RECORD', ARRAY['Decision_Log_ID']::text[], 'One selected record per decision'),
  ('HISTORICAL_MAPPING', ARRAY['Mapping_ID']::text[], 'Historical mapping PK'),
  ('HISTORICAL_MAPPING', ARRAY['Mapping_ID','Graph_Version','Edge_ID']::text[], 'Mapping graph-edge unique key'),
  ('AVOID_EDGE_SET_AUDIT', ARRAY['Audit_ID']::text[], 'Avoid edge audit PK'),
  ('AVOID_EDGE_SET_AUDIT', ARRAY['Reroute_Run_ID']::text[], 'One audit per reroute run'),
  ('ALERT_LOG', ARRAY['Alert_Log_ID']::text[], 'Alert log PK'),
  ('ROUTE_KPI', ARRAY['Route_KPI_ID']::text[], 'Route KPI PK'),
  ('KPI_REPORT_SNAPSHOT', ARRAY['Report_Snapshot_ID']::text[], 'KPI report snapshot PK'),
  ('KPI_DEFINITION', ARRAY['KPI_ID']::text[], 'KPI definition PK')
), actual_unique_keys AS (
  SELECT t.relname AS table_name,
         array_agg(a.attname::text ORDER BY k.ord) AS key_columns,
         ix.indpred IS NOT NULL AS is_partial,
         i.relname AS index_name
  FROM pg_index ix
  JOIN pg_class t ON t.oid=ix.indrelid
  JOIN pg_namespace n ON n.oid=t.relnamespace
  JOIN pg_class i ON i.oid=ix.indexrelid
  CROSS JOIN LATERAL unnest(ix.indkey) WITH ORDINALITY AS k(attnum,ord)
  JOIN pg_attribute a ON a.attrelid=t.oid AND a.attnum=k.attnum
  WHERE n.nspname='public' AND ix.indisunique AND ix.indisvalid AND ix.indisready
    AND ix.indexprs IS NULL AND k.ord<=ix.indnkeyatts
  GROUP BY t.relname, ix.indpred, i.relname, ix.indexrelid
), key_audit AS (
  SELECT 'UNIQUE_TARGET'::text AS check_group, e.table_name,
         array_to_string(e.key_columns, ', ') AS checked_item,
         CASE WHEN EXISTS (
           SELECT 1 FROM actual_unique_keys a
           WHERE a.table_name=e.table_name AND a.key_columns=e.key_columns AND NOT a.is_partial
         ) THEN 'OK' ELSE 'MISSING' END AS status,
         (SELECT string_agg(a.index_name, ', ' ORDER BY a.index_name)
          FROM actual_unique_keys a
          WHERE a.table_name=e.table_name AND a.key_columns=e.key_columns AND NOT a.is_partial) AS detail,
         e.purpose
  FROM expected_keys e
), col_audit AS (
  SELECT 'REQUIRED_COLUMN'::text, e.table_name, e.column_name,
         CASE WHEN c.column_name IS NULL THEN 'MISSING' ELSE 'OK' END,
         COALESCE(c.data_type,'') || CASE WHEN c.character_maximum_length IS NOT NULL THEN ' ('||c.character_maximum_length||')' ELSE '' END,
         'Column required by PDM FK relationships'
  FROM (VALUES
    ('CANDIDATE_SNAPSHOT','Active_Route_ID_At_Generation'),('CANDIDATE_SNAPSHOT','Session_ID'),('CANDIDATE_SNAPSHOT','Graph_Version'),
    ('ROUTE','Session_ID'),('ROUTE','Route_ID'),('ROUTE','Graph_Version'),
    ('GPS_SAMPLE','Session_ID'),('GPS_SAMPLE','GPS_Sample_ID'),('GPS_SAMPLE','Route_ID'),('GPS_SAMPLE','Graph_Version'),
    ('PARAMETER_SNAPSHOT','Session_ID'),('PARAMETER_SNAPSHOT','Parameter_Snapshot_ID'),('PARAMETER_SNAPSHOT','Reroute_Run_ID'),
    ('REROUTE_RUN','Session_ID'),('REROUTE_RUN','Reroute_Run_ID'),('REROUTE_RUN','GPS_Sample_ID'),('REROUTE_RUN','Reroute_Trigger_ID'),
    ('REROUTE_TRIGGER','Session_ID'),('REROUTE_TRIGGER','Reroute_Trigger_ID'),('REROUTE_TRIGGER','GPS_Sample_ID'),
    ('ROUTE_DECISION_LOG','Session_ID'),('ROUTE_DECISION_LOG','Decision_Log_ID'),('ROUTE_DECISION_LOG','Selected_Route_ID'),('ROUTE_DECISION_LOG','Active_Route_ID'),
    ('SELECTED_ROUTE_RECORD','Session_ID'),('SELECTED_ROUTE_RECORD','Decision_Log_ID'),('SELECTED_ROUTE_RECORD','Selected_Route_ID'),('SELECTED_ROUTE_RECORD','Previous_Active_Route_ID'),
    ('DELIVERY_SESSION','Session_ID'),('DELIVERY_SESSION','Baseline_Route_ID'),('DELIVERY_SESSION','Active_Route_ID'),
    ('OSM_NODE','Graph_Version'),('OSM_NODE','Node_ID'),('OSM_EDGE','Graph_Version'),('OSM_EDGE','Edge_ID')
  ) AS e(table_name,column_name)
  LEFT JOIN information_schema.columns c ON c.table_schema='public' AND c.table_name=e.table_name AND c.column_name=e.column_name
), fk_audit AS (
  SELECT 'CURRENT_FK_COUNT'::text, 'public'::text, 'Foreign key constraints',
         CASE WHEN COUNT(*)=0 THEN 'OK' ELSE 'INFO' END,
         COUNT(*)::text, 'Expected 0 before Script 03'
  FROM information_schema.table_constraints
  WHERE constraint_schema='public' AND constraint_type='FOREIGN KEY'
)
SELECT * FROM key_audit
UNION ALL SELECT * FROM col_audit
UNION ALL SELECT * FROM fk_audit
ORDER BY 1,2,3;
