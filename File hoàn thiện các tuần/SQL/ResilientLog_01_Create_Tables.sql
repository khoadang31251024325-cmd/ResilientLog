-- ResilientLog | Physical Data Model | PostgreSQL 16 + PostGIS 3.4
-- Script 01: Create base tables, columns, data types, NOT NULL and PRIMARY KEY only.
-- Source: ResilientLog_Physical_Data_Model(20261205-145921).xml
-- Derived/view-only attributes are intentionally excluded from physical tables.
-- Foreign keys, UNIQUE/CHECK constraints, indexes and triggers are handled in later scripts.
-- IMPORTANT: identifiers are quoted to preserve the exact mixed-case PDM names.

BEGIN;

CREATE TABLE "public"."SOURCE_CATALOG" (
    "Source_ID" VARCHAR(20) NOT NULL,
    "Vai_tro" VARCHAR(60) NOT NULL,
    "Tieu_de_nguon" TEXT NOT NULL,
    "Don_vi_bao" VARCHAR(100),
    "Ngay_dang" DATE,
    "URL_day_du" TEXT NOT NULL,
    "Trang_thai_truy_cap" VARCHAR(120) NOT NULL,
    "Ngay_truy_cap" DATE NOT NULL,
    "Tom_tat_bang_chung_da_kiem" TEXT,
    "Ghi_chu_su_dung" TEXT,
    CONSTRAINT "PK_SOURCE_CATALOG" PRIMARY KEY ("Source_ID")
);

CREATE TABLE "public"."DATASET_VERSION" (
    "Dataset_Version" VARCHAR(30) NOT NULL,
    "Release_Date" DATE NOT NULL,
    "Workbook_File" VARCHAR(255) NOT NULL,
    "Description" TEXT,
    CONSTRAINT "PK_DATASET_VERSION" PRIMARY KEY ("Dataset_Version")
);

CREATE TABLE "public"."FLOOD_EVENT" (
    "Event_ID" VARCHAR(20) NOT NULL,
    "STT_goc" SMALLINT,
    "Vi_tri_goc" VARCHAR(200) NOT NULL,
    "Khu_vuc_goc" VARCHAR(100),
    "Ngay_su_kien" DATE,
    "Nguyen_nhan_goc" VARCHAR(120),
    "Loai_su_kien_chuan_hoa" VARCHAR(60) NOT NULL,
    "Muc_ngap_goc_cm" VARCHAR(60),
    "Do_sau_min_cm" NUMERIC(6,2),
    "Do_sau_max_cm" NUMERIC(6,2),
    "Dien_giai_do_sau" TEXT,
    "Mo_ta_muc_ngap_theo_nguon_goc" TEXT,
    "Thoi_gian_ngap_goc" VARCHAR(80),
    "Thoi_gian_min_h" NUMERIC(6,2),
    "Thoi_gian_max_h" NUMERIC(6,2),
    "Pham_vi_ngap_goc" TEXT,
    "Vi_tri_dinh_danh_de_xuat" VARCHAR(200),
    "Location_ID" VARCHAR(20) NOT NULL,
    "Nguon_goc" VARCHAR(120),
    "Ngay_dang_goc" DATE,
    "URL_nguon_chinh" TEXT,
    "Kiem_chung_nguon" VARCHAR(80),
    "Noi_dung_nguon_xac_nhan" TEXT,
    "URL_doi_chieu_ben_ngoai" TEXT,
    "Noi_dung_doi_chieu" TEXT,
    "Check_vi_tri" VARCHAR(60),
    "Do_chinh_xac_khong_gian" VARCHAR(60),
    "Trang_thai_gan_canh_OSM" VARCHAR(60),
    "Can_nguoi_dung_kiem_tra" VARCHAR(20),
    "Viec_can_kiem_tra_thu_cong" TEXT,
    "Ghi_chu_chuan_hoa" TEXT,
    "Source_ID" VARCHAR(20) NOT NULL,
    "Muc_bang_chung" VARCHAR(40),
    "Cap_dinh_vi_su_kien" VARCHAR(40),
    "Dataset_Version" VARCHAR(30) NOT NULL,
    CONSTRAINT "PK_FLOOD_EVENT" PRIMARY KEY ("Event_ID")
);

CREATE TABLE "public"."LOCATION" (
    "Location_ID" VARCHAR(20) NOT NULL,
    "Vi_tri_chuan_hoa_de_xuat" VARCHAR(200) NOT NULL,
    "Moc_dinh_vi" VARCHAR(200),
    "Loai_moc" VARCHAR(100),
    "Bang_chung_va_gioi_han" TEXT,
    "Danh_gia_kha_nang_map_match" VARCHAR(160),
    "URL_tim_kiem_OSM" TEXT,
    "Check_vi_tri" VARCHAR(40),
    "Can_kiem_tra_thu_cong" VARCHAR(20) NOT NULL,
    "Huong_dan_kiem_tra" TEXT,
    CONSTRAINT "PK_LOCATION" PRIMARY KEY ("Location_ID")
);

CREATE TABLE "public"."SCENARIO" (
    "Scenario_ID" VARCHAR(20) NOT NULL,
    "Ten_kich_ban" VARCHAR(200) NOT NULL,
    "Loai_kich_ban" VARCHAR(60) NOT NULL,
    "Vai_tro_trong_MVP" TEXT,
    "Co_so_va_gioi_han" TEXT,
    "Ghi_chu_pham_vi_va_gioi_han" TEXT,
    CONSTRAINT "PK_SCENARIO" PRIMARY KEY ("Scenario_ID")
);

CREATE TABLE "public"."SCENARIO_LOCATION" (
    "Scenario_ID" VARCHAR(20) NOT NULL,
    "Location_ID" VARCHAR(20) NOT NULL,
    CONSTRAINT "PK_SCENARIO_LOCATION" PRIMARY KEY ("Scenario_ID", "Location_ID")
);

CREATE TABLE "public"."SCENARIO_EVENT" (
    "Scenario_ID" VARCHAR(20) NOT NULL,
    "Event_ID" VARCHAR(20) NOT NULL,
    CONSTRAINT "PK_SCENARIO_EVENT" PRIMARY KEY ("Scenario_ID", "Event_ID")
);

CREATE TABLE "public"."SCENARIO_COMPOSITION" (
    "Combined_Scenario_ID" VARCHAR(20) NOT NULL,
    "Component_Scenario_ID" VARCHAR(20) NOT NULL,
    CONSTRAINT "PK_SCENARIO_COMPOSITION" PRIMARY KEY ("Combined_Scenario_ID", "Component_Scenario_ID")
);

CREATE TABLE "public"."SCENARIO_COMPONENT" (
    "Scenario_ID" VARCHAR(20) NOT NULL,
    "Component_No" SMALLINT NOT NULL,
    "Component_Label" VARCHAR(160) NOT NULL,
    "Graph_Version" VARCHAR(30) NOT NULL,
    "Start_Node_ID" BIGINT NOT NULL,
    "End_Node_ID" BIGINT,
    CONSTRAINT "PK_SCENARIO_COMPONENT" PRIMARY KEY ("Scenario_ID", "Component_No")
);

CREATE TABLE "public"."VEHICLE_TYPE" (
    "Vehicle_Type_Code" VARCHAR(20) NOT NULL,
    "Vehicle_Type_Name" VARCHAR(100) NOT NULL,
    "Description" TEXT,
    "Is_Active" BOOLEAN NOT NULL,
    CONSTRAINT "PK_VEHICLE_TYPE" PRIMARY KEY ("Vehicle_Type_Code")
);

CREATE TABLE "public"."CARGO_GROUP" (
    "Cargo_Group_Code" VARCHAR(20) NOT NULL,
    "Cargo_Group_Name" VARCHAR(100) NOT NULL,
    "Description" TEXT,
    "Is_Active" BOOLEAN NOT NULL,
    CONSTRAINT "PK_CARGO_GROUP" PRIMARY KEY ("Cargo_Group_Code")
);

CREATE TABLE "public"."ALGORITHM_VERSION" (
    "Algorithm_Version" VARCHAR(30) NOT NULL,
    "Baseline_Algorithm" VARCHAR(50) NOT NULL,
    "Alternative_Algorithm" VARCHAR(50) NOT NULL,
    "Description" TEXT,
    "Released_At" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "PK_ALGORITHM_VERSION" PRIMARY KEY ("Algorithm_Version")
);

CREATE TABLE "public"."COST_CONFIG" (
    "Cost_Config_ID" VARCHAR(30) NOT NULL,
    "Cost_Model_Version" VARCHAR(30) NOT NULL,
    "Cost_Formula" TEXT NOT NULL,
    "Status" VARCHAR(20) NOT NULL,
    "Created_At" TIMESTAMPTZ NOT NULL,
    "Note" TEXT,
    CONSTRAINT "PK_COST_CONFIG" PRIMARY KEY ("Cost_Config_ID")
);

CREATE TABLE "public"."REFERENCE_SPEED" (
    "Cost_Config_ID" VARCHAR(30) NOT NULL,
    "Highway_Type" VARCHAR(50) NOT NULL,
    "Reference_Speed_kmh" NUMERIC(5,2) NOT NULL,
    CONSTRAINT "PK_REFERENCE_SPEED" PRIMARY KEY ("Cost_Config_ID", "Highway_Type")
);

CREATE TABLE "public"."RANKING_RULE" (
    "Ranking_Rule_ID" VARCHAR(30) NOT NULL,
    "Rule_Version" SMALLINT NOT NULL,
    "Ranking_Strategy" VARCHAR(30) NOT NULL,
    "Tie_Break_Rule" TEXT NOT NULL,
    "Description" TEXT,
    CONSTRAINT "PK_RANKING_RULE" PRIMARY KEY ("Ranking_Rule_ID")
);

CREATE TABLE "public"."CONFIG_SET" (
    "Config_Version" VARCHAR(30) NOT NULL,
    "Cost_Config_ID" VARCHAR(30) NOT NULL,
    "Ranking_Rule_ID" VARCHAR(30) NOT NULL,
    "Algorithm_Version" VARCHAR(30) NOT NULL,
    "Simulation_Speed_kmh" NUMERIC(5,2) NOT NULL,
    "GPS_Update_Interval_s" NUMERIC(6,2) NOT NULL,
    "Step_Distance_m" NUMERIC(8,2) NOT NULL,
    "Warning_Distance_m" NUMERIC(8,2) NOT NULL,
    "Debounce_s" NUMERIC(6,2) NOT NULL,
    "Cooldown_s" NUMERIC(6,2) NOT NULL,
    "Yen_K" SMALLINT NOT NULL,
    "Jaccard_Threshold" NUMERIC(4,3) NOT NULL,
    "Avoidance_Scope" VARCHAR(40) NOT NULL,
    "Exposure_Evaluation_Scope" VARCHAR(40) NOT NULL,
    "Avoidance_Policy_Version" VARCHAR(30) NOT NULL,
    "Exposure_Rule_Version" VARCHAR(30) NOT NULL,
    "KPI_Threshold_Params" JSONB,
    "Created_At" TIMESTAMPTZ NOT NULL,
    "Description" TEXT,
    "GPS_Accuracy_Threshold_m" NUMERIC(8,2) NOT NULL,
    "GPS_Sample_Max_Age_s" NUMERIC(8,2) NOT NULL,
    CONSTRAINT "PK_CONFIG_SET" PRIMARY KEY ("Config_Version")
);

CREATE TABLE "public"."DELIVERY_SESSION" (
    "Session_ID" VARCHAR(20) NOT NULL,
    "Origin_Node_ID" BIGINT NOT NULL,
    "Destination_Node_ID" BIGINT NOT NULL,
    "Graph_Version" VARCHAR(30) NOT NULL,
    "OD_Version" INTEGER NOT NULL,
    "Scenario_ID" VARCHAR(20) NOT NULL,
    "Vehicle_Type" VARCHAR(20),
    "Cargo_Group" VARCHAR(20),
    "Session_Status" VARCHAR(30) NOT NULL,
    "Confirmation_Status" VARCHAR(30) NOT NULL,
    "Created_At" TIMESTAMPTZ NOT NULL,
    "Confirmed_At" TIMESTAMPTZ,
    "Dataset_Version" VARCHAR(30) NOT NULL,
    "MapMatch_Rule_Version" VARCHAR(30) NOT NULL,
    "Algorithm_Version" VARCHAR(30) NOT NULL,
    "Config_Version" VARCHAR(30) NOT NULL,
    "Baseline_Route_ID" VARCHAR(30),
    "Active_Route_ID" VARCHAR(30),
    "Origin_Selection_Method" VARCHAR(15) NOT NULL,
    "Origin_GPS_Latitude" DOUBLE PRECISION,
    "Origin_GPS_Longitude" DOUBLE PRECISION,
    "Origin_GPS_Timestamp" TIMESTAMPTZ,
    "Origin_GPS_Accuracy_m" NUMERIC(8,2),
    "GPS_Source_Type" VARCHAR(12),
    CONSTRAINT "PK_DELIVERY_SESSION" PRIMARY KEY ("Session_ID")
);

CREATE TABLE "public"."SESSION_SELECTED_EVENT" (
    "Session_ID" VARCHAR(20) NOT NULL,
    "Event_ID" VARCHAR(20) NOT NULL,
    CONSTRAINT "PK_SESSION_SELECTED_EVENT" PRIMARY KEY ("Session_ID", "Event_ID")
);

CREATE TABLE "public"."PARAMETER_SNAPSHOT" (
    "Parameter_Snapshot_ID" VARCHAR(30) NOT NULL,
    "Session_ID" VARCHAR(20) NOT NULL,
    "Reroute_Run_ID" VARCHAR(30),
    "Reroute_Trigger_ID" VARCHAR(30),
    "GPS_Sample_ID" VARCHAR(30),
    "Trigger_Lat" DOUBLE PRECISION,
    "Trigger_Lon" DOUBLE PRECISION,
    "Trigger_Timestamp" TIMESTAMPTZ,
    "Reference_Speed_Used" JSONB NOT NULL,
    "Simulation_Speed_kmh" NUMERIC(5,2) NOT NULL,
    "GPS_Update_Interval_s" NUMERIC(6,2) NOT NULL,
    "Step_Distance_m" NUMERIC(8,2) NOT NULL,
    "Yen_K" SMALLINT NOT NULL,
    "Jaccard_Threshold" NUMERIC(4,3) NOT NULL,
    "Warning_Distance_m" NUMERIC(8,2) NOT NULL,
    "Debounce_s" NUMERIC(6,2) NOT NULL,
    "Cooldown_s" NUMERIC(6,2) NOT NULL,
    "Scenario_ID" VARCHAR(20) NOT NULL,
    "Avoidance_Scope" VARCHAR(40) NOT NULL,
    "Exposure_Evaluation_Scope" VARCHAR(40) NOT NULL,
    "Cost_Config_ID" VARCHAR(30) NOT NULL,
    "Ranking_Rule_ID" VARCHAR(30) NOT NULL,
    "Avoidance_Policy_Version" VARCHAR(30) NOT NULL,
    "Exposure_Rule_Version" VARCHAR(30) NOT NULL,
    "Graph_Version" VARCHAR(30) NOT NULL,
    "Dataset_Version" VARCHAR(30) NOT NULL,
    "MapMatch_Rule_Version" VARCHAR(30) NOT NULL,
    "Algorithm_Version" VARCHAR(30) NOT NULL,
    "Config_Version" VARCHAR(30) NOT NULL,
    "Snapshot_Timestamp" TIMESTAMPTZ NOT NULL,
    "GPS_Source_Type" VARCHAR(12),
    "GPS_Accuracy_Threshold_m" NUMERIC(8,2) NOT NULL,
    "GPS_Sample_Max_Age_s" NUMERIC(8,2) NOT NULL,
    CONSTRAINT "PK_PARAMETER_SNAPSHOT" PRIMARY KEY ("Parameter_Snapshot_ID")
);

CREATE TABLE "public"."PARAMETER_SNAPSHOT_EVENT" (
    "Parameter_Snapshot_ID" VARCHAR(30) NOT NULL,
    "Event_ID" VARCHAR(20) NOT NULL,
    CONSTRAINT "PK_PARAMETER_SNAPSHOT_EVENT" PRIMARY KEY ("Parameter_Snapshot_ID", "Event_ID")
);

CREATE TABLE "public"."GRAPH_VERSION" (
    "Graph_Version" VARCHAR(30) NOT NULL,
    "Snapshot_File" VARCHAR(255) NOT NULL,
    "Snapshot_Hash" CHAR(64) NOT NULL,
    "OSM_Extract_Date" DATE NOT NULL,
    "Region_Bounds" GEOMETRY(Polygon,4326),
    "Is_Directed" BOOLEAN NOT NULL,
    "Node_Count" INTEGER NOT NULL,
    "Edge_Count" INTEGER NOT NULL,
    "Import_Metadata" JSONB,
    "Status" VARCHAR(80),
    "Imported_At" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "PK_GRAPH_VERSION" PRIMARY KEY ("Graph_Version")
);

CREATE TABLE "public"."OSM_NODE" (
    "Graph_Version" VARCHAR(30) NOT NULL,
    "Node_ID" BIGINT NOT NULL,
    "Latitude" DOUBLE PRECISION NOT NULL,
    "Longitude" DOUBLE PRECISION NOT NULL,
    "Street_Count" SMALLINT,
    "Highway_Tag" VARCHAR(50),
    CONSTRAINT "PK_OSM_NODE" PRIMARY KEY ("Graph_Version", "Node_ID")
);

CREATE TABLE "public"."OSM_EDGE" (
    "Graph_Version" VARCHAR(30) NOT NULL,
    "Edge_ID" VARCHAR(50) NOT NULL,
    "From_Node_ID" BIGINT NOT NULL,
    "To_Node_ID" BIGINT NOT NULL,
    "Edge_Key" SMALLINT NOT NULL,
    "OSM_Way_ID" BIGINT,
    "Road_Name" VARCHAR(200),
    "Road_Type" VARCHAR(50),
    "Length_m" NUMERIC(10,2) NOT NULL,
    "Oneway" BOOLEAN NOT NULL,
    "Geometry" GEOMETRY(LineString,4326) NOT NULL,
    CONSTRAINT "PK_OSM_EDGE" PRIMARY KEY ("Graph_Version", "Edge_ID")
);

CREATE TABLE "public"."MAPMATCH_RULE_VERSION" (
    "MapMatch_Rule_Version" VARCHAR(30) NOT NULL,
    "Rule_Description" TEXT,
    "Confidence_Threshold" NUMERIC(4,3) NOT NULL,
    "Created_At" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "PK_MAPMATCH_RULE_VERSION" PRIMARY KEY ("MapMatch_Rule_Version")
);

CREATE TABLE "public"."HISTORICAL_MAPPING" (
    "Mapping_ID" VARCHAR(30) NOT NULL,
    "Mapping_Scope" VARCHAR(30) NOT NULL,
    "Location_ID" VARCHAR(20),
    "Scenario_ID" VARCHAR(20),
    "Historical_Event_ID" VARCHAR(20),
    "Graph_Version" VARCHAR(30) NOT NULL,
    "Edge_ID" VARCHAR(50),
    "OSM_Way_ID" BIGINT,
    "Physical_Segment_ID" VARCHAR(50),
    "Dataset_Version" VARCHAR(30) NOT NULL,
    "MapMatch_Rule_Version" VARCHAR(30) NOT NULL,
    "Confidence" VARCHAR(20) NOT NULL,
    "Graph_Check_Status" VARCHAR(20) NOT NULL,
    "Mapping_Review_Status" VARCHAR(40) NOT NULL,
    "Field_Verification_Status" VARCHAR(30) NOT NULL,
    "Evidence_Ref" TEXT,
    "Evidence_Detail" TEXT,
    "Review_Reason" TEXT,
    "Direction_Applicability" VARCHAR(60) NOT NULL,
    "Component_No" SMALLINT,
    "Sequence_No" INTEGER,
    "Historical_Advisory_Flag" VARCHAR(30) NOT NULL,
    "Flagged_For_Historical_Alert" VARCHAR(10) NOT NULL,
    "Role" VARCHAR(30) NOT NULL,
    "Mapping_Note" TEXT,
    "Reviewed_By" VARCHAR(80),
    "Reviewed_At" TIMESTAMPTZ,
    CONSTRAINT "PK_HISTORICAL_MAPPING" PRIMARY KEY ("Mapping_ID")
);

CREATE TABLE "public"."SESSION_STATUS_TRANSITION_LOG" (
    "Transition_ID" VARCHAR(30) NOT NULL,
    "Session_ID" VARCHAR(20) NOT NULL,
    "Previous_Status" VARCHAR(25),
    "New_Status" VARCHAR(25) NOT NULL,
    "Source_Event" VARCHAR(60) NOT NULL,
    "Reason" TEXT,
    "Event_Timestamp" TIMESTAMPTZ NOT NULL,
    "Elapsed_ms" NUMERIC(12,3),
    "Graph_Version" VARCHAR(30),
    "Config_Version" VARCHAR(30),
    CONSTRAINT "PK_SESSION_STATUS_TRANSITION_LOG" PRIMARY KEY ("Transition_ID")
);

CREATE TABLE "public"."METRIC_LOG" (
    "Metric_Log_ID" VARCHAR(30) NOT NULL,
    "Session_ID" VARCHAR(20) NOT NULL,
    "Metric_Type" VARCHAR(40) NOT NULL,
    "Route_ID" VARCHAR(30),
    "Snapshot_ID" VARCHAR(30),
    "GPS_Sample_ID" VARCHAR(30),
    "Reroute_Trigger_ID" VARCHAR(30),
    "Started_At" TIMESTAMPTZ NOT NULL,
    "Finished_At" TIMESTAMPTZ NOT NULL,
    "Elapsed_ms" NUMERIC(12,3) NOT NULL,
    "Yen_K" SMALLINT,
    "Jaccard_Threshold" NUMERIC(4,3),
    "Graph_Version" VARCHAR(30) NOT NULL,
    "Config_Version" VARCHAR(30) NOT NULL,
    "Machine_Config" JSONB,
    "Note" TEXT,
    "Reroute_Run_ID" VARCHAR(30),
    CONSTRAINT "PK_METRIC_LOG" PRIMARY KEY ("Metric_Log_ID")
);

CREATE TABLE "public"."ALERT_LOG" (
    "Alert_Log_ID" VARCHAR(30) NOT NULL,
    "Session_ID" VARCHAR(20) NOT NULL,
    "GPS_Sample_ID" VARCHAR(30) NOT NULL,
    "Alert_Cycle_ID" VARCHAR(40) NOT NULL,
    "Alert_Key" VARCHAR(160) NOT NULL,
    "Alert_Evaluation_Status" VARCHAR(25) NOT NULL,
    "Alert_State" VARCHAR(30),
    "Alert_Type" VARCHAR(35),
    "Alert_Delivery_Status" VARCHAR(25) NOT NULL,
    "Alert_Subject_Type" VARCHAR(30),
    "Alert_Subject_ID" VARCHAR(50),
    "Mapping_ID" VARCHAR(30),
    "Historical_Event_ID" VARCHAR(20),
    "Graph_Version" VARCHAR(30) NOT NULL,
    "Edge_ID" VARCHAR(50),
    "GPS_MapMatch_Status" VARCHAR(30) NOT NULL,
    "Alert_Distance_m" NUMERIC(10,2),
    "Warning_Distance_m_Used" NUMERIC(8,2) NOT NULL,
    "Alert_Text" TEXT,
    "Review_Message" TEXT,
    "Source_Date" DATE,
    "Created_At" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "PK_ALERT_LOG" PRIMARY KEY ("Alert_Log_ID")
);

CREATE TABLE "public"."REROUTE_TRIGGER" (
    "Reroute_Trigger_ID" VARCHAR(30) NOT NULL,
    "Session_ID" VARCHAR(20) NOT NULL,
    "GPS_Sample_ID" VARCHAR(30) NOT NULL,
    "Alert_Log_ID" VARCHAR(30) NOT NULL,
    "Alert_State" VARCHAR(30) NOT NULL,
    "Trigger_Status" VARCHAR(30) NOT NULL,
    "Created_At" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "PK_REROUTE_TRIGGER" PRIMARY KEY ("Reroute_Trigger_ID")
);

CREATE TABLE "public"."ROUTE_DECISION_LOG" (
    "Decision_Log_ID" VARCHAR(30) NOT NULL,
    "Session_ID" VARCHAR(20) NOT NULL,
    "Snapshot_ID" VARCHAR(30) NOT NULL,
    "Decision" VARCHAR(15) NOT NULL,
    "Selected_Route_ID" VARCHAR(30),
    "Active_Route_ID" VARCHAR(30) NOT NULL,
    "Decision_Status" VARCHAR(30) NOT NULL,
    "Commit_Status" VARCHAR(30) NOT NULL,
    "Rejection_Reason" TEXT,
    "Decision_Timestamp" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "PK_ROUTE_DECISION_LOG" PRIMARY KEY ("Decision_Log_ID")
);

CREATE TABLE "public"."AVOID_EDGE_SET_AUDIT" (
    "Audit_ID" VARCHAR(30) NOT NULL,
    "Session_ID" VARCHAR(20) NOT NULL,
    "Reroute_Trigger_ID" VARCHAR(30),
    "Reroute_Run_ID" VARCHAR(30) NOT NULL,
    "Scenario_ID" VARCHAR(20) NOT NULL,
    "Graph_Version" VARCHAR(30) NOT NULL,
    "Avoidance_Scope" VARCHAR(40) NOT NULL,
    "Avoidance_Policy_Version" VARCHAR(30) NOT NULL,
    "Avoid_Edge_Count" INTEGER NOT NULL,
    "Created_At" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "PK_AVOID_EDGE_SET_AUDIT" PRIMARY KEY ("Audit_ID")
);

CREATE TABLE "public"."AVOID_EDGE_SET_ITEM" (
    "Audit_ID" VARCHAR(30) NOT NULL,
    "Graph_Version" VARCHAR(30) NOT NULL,
    "Edge_ID" VARCHAR(50) NOT NULL,
    "Mapping_ID" VARCHAR(30) NOT NULL,
    CONSTRAINT "PK_AVOID_EDGE_SET_ITEM" PRIMARY KEY ("Audit_ID", "Graph_Version", "Edge_ID")
);

CREATE TABLE "public"."ROUTE_KPI" (
    "Route_KPI_ID" VARCHAR(30) NOT NULL,
    "Session_ID" VARCHAR(20) NOT NULL,
    "Route_ID" VARCHAR(30) NOT NULL,
    "Snapshot_ID" VARCHAR(30),
    "Planned_Avoidance_Status" VARCHAR(30),
    "Selected_Historical_Edges_Avoided" INTEGER,
    "Selected_Historical_Edges_Total" INTEGER,
    "Simulated_Time_s" NUMERIC(12,2),
    "Is_Not_Applicable" BOOLEAN NOT NULL,
    "NA_Reason" TEXT,
    "Created_At" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "PK_ROUTE_KPI" PRIMARY KEY ("Route_KPI_ID")
);

CREATE TABLE "public"."TRAVERSED_EDGE" (
    "Route_KPI_ID" VARCHAR(30) NOT NULL,
    "Sequence_No" INTEGER NOT NULL,
    "Graph_Version" VARCHAR(30) NOT NULL,
    "Edge_ID" VARCHAR(50) NOT NULL,
    "Entered_GPS_Sample_ID" VARCHAR(30),
    CONSTRAINT "PK_TRAVERSED_EDGE" PRIMARY KEY ("Route_KPI_ID", "Sequence_No")
);

CREATE TABLE "public"."KPI_DEFINITION" (
    "KPI_ID" VARCHAR(20) NOT NULL,
    "Chi_so" VARCHAR(120) NOT NULL,
    "Dinh_nghia" TEXT NOT NULL,
    "Bao_cao" VARCHAR(120),
    "Trang_thai" VARCHAR(40) NOT NULL,
    "Luu_y" TEXT,
    CONSTRAINT "PK_KPI_DEFINITION" PRIMARY KEY ("KPI_ID")
);

CREATE TABLE "public"."KPI_REPORT_SNAPSHOT" (
    "Report_Snapshot_ID" VARCHAR(30) NOT NULL,
    "Session_ID" VARCHAR(20) NOT NULL,
    "Report_Format" VARCHAR(30) NOT NULL,
    "Generated_At" TIMESTAMPTZ NOT NULL,
    "Parameter_Snapshot_ID" VARCHAR(30) NOT NULL,
    "Graph_Version" VARCHAR(30) NOT NULL,
    "Dataset_Version" VARCHAR(30) NOT NULL,
    "MapMatch_Rule_Version" VARCHAR(30) NOT NULL,
    "Algorithm_Version" VARCHAR(30) NOT NULL,
    "Config_Version" VARCHAR(30) NOT NULL,
    "Machine_Config" JSONB,
    "File_Path" TEXT NOT NULL,
    CONSTRAINT "PK_KPI_REPORT_SNAPSHOT" PRIMARY KEY ("Report_Snapshot_ID")
);

CREATE TABLE "public"."KPI_REPORT_METRIC" (
    "Report_Snapshot_ID" VARCHAR(30) NOT NULL,
    "KPI_ID" VARCHAR(20) NOT NULL,
    "Metric_Value" NUMERIC(14,4),
    "Unit" VARCHAR(30),
    "Run_Count" INTEGER,
    "P50" NUMERIC(12,3),
    "P95" NUMERIC(12,3),
    "Is_Not_Applicable" BOOLEAN NOT NULL,
    "Note" TEXT,
    CONSTRAINT "PK_KPI_REPORT_METRIC" PRIMARY KEY ("Report_Snapshot_ID", "KPI_ID")
);

CREATE TABLE "public"."REPLAY_PACKAGE" (
    "Replay_Package_ID" VARCHAR(30) NOT NULL,
    "Session_ID" VARCHAR(20) NOT NULL,
    "Created_At" TIMESTAMPTZ NOT NULL,
    "Parameter_Snapshot_ID" VARCHAR(30) NOT NULL,
    "Graph_Version" VARCHAR(30) NOT NULL,
    "Dataset_Version" VARCHAR(30) NOT NULL,
    "MapMatch_Rule_Version" VARCHAR(30) NOT NULL,
    "Algorithm_Version" VARCHAR(30) NOT NULL,
    "Config_Version" VARCHAR(30) NOT NULL,
    "Evidence_Ref" TEXT,
    "Validation_Result" VARCHAR(30) NOT NULL,
    "Validation_Detail" TEXT,
    "Package_Path" TEXT NOT NULL,
    "Checksum" CHAR(64) NOT NULL,
    CONSTRAINT "PK_REPLAY_PACKAGE" PRIMARY KEY ("Replay_Package_ID")
);

CREATE TABLE "public"."ROUTE" (
    "Route_ID" VARCHAR(30) NOT NULL,
    "Session_ID" VARCHAR(20) NOT NULL,
    "Route_Kind" VARCHAR(30) NOT NULL,
    "Route_Status" VARCHAR(30) NOT NULL,
    "OD_Version" VARCHAR(30) NOT NULL,
    "Origin_Type" VARCHAR(15) NOT NULL,
    "Graph_Version" VARCHAR(30) NOT NULL,
    "Origin_Node_ID" BIGINT,
    "Origin_Virtual_Origin_ID" VARCHAR(30),
    "Destination_Node_ID" BIGINT NOT NULL,
    "Cost_Config_ID" VARCHAR(30) NOT NULL,
    "Algorithm_Version" VARCHAR(30) NOT NULL,
    "Distance_km" NUMERIC(10,4) NOT NULL,
    "Estimated_Minutes" NUMERIC(10,2) NOT NULL,
    "Total_Cost" NUMERIC(12,4) NOT NULL,
    "Route_Geometry" GEOMETRY(LineString,4326) NOT NULL,
    "Created_At" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "PK_ROUTE" PRIMARY KEY ("Route_ID")
);

CREATE TABLE "public"."ROUTE_EDGE" (
    "Route_ID" VARCHAR(30) NOT NULL,
    "Sequence_No" INTEGER NOT NULL,
    "Graph_Version" VARCHAR(30) NOT NULL,
    "Edge_ID" VARCHAR(50) NOT NULL,
    "Is_Residual_Segment" BOOLEAN NOT NULL,
    "Original_Edge_ID" VARCHAR(50),
    "Segment_Length_m" NUMERIC(10,2) NOT NULL,
    "Segment_Cost_Min" NUMERIC(10,4) NOT NULL,
    CONSTRAINT "PK_ROUTE_EDGE" PRIMARY KEY ("Route_ID", "Sequence_No")
);

CREATE TABLE "public"."CANDIDATE_SNAPSHOT" (
    "Snapshot_ID" VARCHAR(30) NOT NULL,
    "Session_ID" VARCHAR(20) NOT NULL,
    "Reroute_Run_ID" VARCHAR(30) NOT NULL,
    "GPS_Sample_ID" VARCHAR(30) NOT NULL,
    "Reroute_Trigger_ID" VARCHAR(30),
    "Current_Origin_Type" VARCHAR(15) NOT NULL,
    "Current_Origin_Node_ID" BIGINT,
    "Graph_Version" VARCHAR(30) NOT NULL,
    "Destination_Node_ID" BIGINT NOT NULL,
    "Dataset_Version" VARCHAR(30) NOT NULL,
    "MapMatch_Rule_Version" VARCHAR(30) NOT NULL,
    "Algorithm_Version" VARCHAR(30) NOT NULL,
    "Cost_Config_ID" VARCHAR(30) NOT NULL,
    "Config_Version" VARCHAR(30) NOT NULL,
    "Parameter_Snapshot_ID" VARCHAR(30) NOT NULL,
    "Ranking_Rule_ID" VARCHAR(30) NOT NULL,
    "Active_Route_ID_At_Generation" VARCHAR(80),
    "Scenario_ID" VARCHAR(20) NOT NULL,
    "Avoidance_Scope" VARCHAR(40) NOT NULL,
    "Exposure_Evaluation_Scope" VARCHAR(40) NOT NULL,
    "Avoidance_Policy_Version" VARCHAR(30) NOT NULL,
    "Avoid_Search_Result" VARCHAR(30) NOT NULL,
    "Avoid_Search_Reason" TEXT,
    "Created_At" TIMESTAMPTZ NOT NULL,
    "Current_Origin_Virtual_Origin_ID" VARCHAR(30),
    CONSTRAINT "PK_CANDIDATE_SNAPSHOT" PRIMARY KEY ("Snapshot_ID")
);

CREATE TABLE "public"."SNAPSHOT_SELECTED_EVENT" (
    "Snapshot_ID" VARCHAR(30) NOT NULL,
    "Event_ID" VARCHAR(20) NOT NULL,
    CONSTRAINT "PK_SNAPSHOT_SELECTED_EVENT" PRIMARY KEY ("Snapshot_ID", "Event_ID")
);

CREATE TABLE "public"."SNAPSHOT_MAPPING_REF" (
    "Snapshot_ID" VARCHAR(30) NOT NULL,
    "Mapping_ID" VARCHAR(30) NOT NULL,
    CONSTRAINT "PK_SNAPSHOT_MAPPING_REF" PRIMARY KEY ("Snapshot_ID", "Mapping_ID")
);

CREATE TABLE "public"."CANDIDATE_ROUTE" (
    "Candidate_ID" VARCHAR(30) NOT NULL,
    "Snapshot_ID" VARCHAR(30) NOT NULL,
    "Route_ID" VARCHAR(30) NOT NULL,
    "Candidate_Source" VARCHAR(30) NOT NULL,
    "Route_Type" VARCHAR(20) NOT NULL,
    "Avoidance_Status" VARCHAR(30) NOT NULL,
    "Exposure_Status" VARCHAR(30) NOT NULL,
    "Exposure_Length_m" NUMERIC(10,2),
    "Exposure_Ratio" NUMERIC(6,5),
    "Evaluated_Edge_Count" INTEGER,
    "Jaccard_Similarity" NUMERIC(5,4),
    "Is_Duplicate_Filtered" BOOLEAN NOT NULL,
    "Is_Visible" BOOLEAN NOT NULL,
    "Rank" SMALLINT,
    "Route_Label" VARCHAR(80),
    CONSTRAINT "PK_CANDIDATE_ROUTE" PRIMARY KEY ("Candidate_ID")
);

CREATE TABLE "public"."SELECTED_ROUTE_RECORD" (
    "Selected_Record_ID" VARCHAR(30) NOT NULL,
    "Session_ID" VARCHAR(20) NOT NULL,
    "Decision_Log_ID" VARCHAR(30) NOT NULL,
    "Candidate_ID" VARCHAR(30) NOT NULL,
    "Selected_Route_ID" VARCHAR(30) NOT NULL,
    "Previous_Active_Route_ID" VARCHAR(30) NOT NULL,
    "Selected_At" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "PK_SELECTED_ROUTE_RECORD" PRIMARY KEY ("Selected_Record_ID")
);

CREATE TABLE "public"."SIMULATION_STATE" (
    "Session_ID" VARCHAR(20) NOT NULL,
    "Simulation_State" VARCHAR(30) NOT NULL,
    "Last_GPS_Sample_ID" VARCHAR(30),
    "Route_Cursor_Index" INTEGER NOT NULL,
    "Progress_m" NUMERIC(12,2) NOT NULL,
    "Simulated_Elapsed_s" NUMERIC(12,2) NOT NULL,
    "Updated_At" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "PK_SIMULATION_STATE" PRIMARY KEY ("Session_ID")
);

CREATE TABLE "public"."GPS_SAMPLE" (
    "GPS_Sample_ID" VARCHAR(30) NOT NULL,
    "Session_ID" VARCHAR(20) NOT NULL,
    "Step_No" INTEGER NOT NULL,
    "Route_ID" VARCHAR(30) NOT NULL,
    "Graph_Version" VARCHAR(30) NOT NULL,
    "GPS_Sim_Timestamp" TIMESTAMPTZ,
    "GPS_Sim_Lat" DOUBLE PRECISION,
    "GPS_Sim_Lon" DOUBLE PRECISION,
    "Current_Origin_Type" VARCHAR(15),
    "Matched_Node_ID" BIGINT,
    "Current_Edge_ID" VARCHAR(50),
    "Direction" VARCHAR(20),
    "Offset_m" NUMERIC(10,2),
    "Progress" NUMERIC(6,5),
    "Along_Route_Distance_m" NUMERIC(12,2),
    "MapMatch_Confidence" NUMERIC(4,3),
    "GPS_MapMatch_Status" VARCHAR(25) NOT NULL,
    "MapMatch_Rule_Version" VARCHAR(30) NOT NULL,
    "Source_Type" VARCHAR(12) NOT NULL,
    "Sample_Timestamp" TIMESTAMPTZ NOT NULL,
    "Latitude" DOUBLE PRECISION NOT NULL,
    "Longitude" DOUBLE PRECISION NOT NULL,
    "Accuracy_m" NUMERIC(8,2),
    "Received_At" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "PK_GPS_SAMPLE" PRIMARY KEY ("GPS_Sample_ID")
);

CREATE TABLE "public"."VIRTUAL_ORIGIN" (
    "Virtual_Origin_ID" VARCHAR(30) NOT NULL,
    "GPS_Sample_ID" VARCHAR(30) NOT NULL,
    "Graph_Version" VARCHAR(30) NOT NULL,
    "Original_Edge_ID" VARCHAR(50) NOT NULL,
    "Projected_Lat" DOUBLE PRECISION NOT NULL,
    "Projected_Lon" DOUBLE PRECISION NOT NULL,
    "Offset_m" NUMERIC(10,2) NOT NULL,
    "Progress" NUMERIC(6,5) NOT NULL,
    "Direction" VARCHAR(20) NOT NULL,
    "Remaining_Length_m" NUMERIC(10,2) NOT NULL,
    CONSTRAINT "PK_VIRTUAL_ORIGIN" PRIMARY KEY ("Virtual_Origin_ID")
);

CREATE TABLE "public"."REROUTE_RUN" (
    "Reroute_Run_ID" VARCHAR(30) NOT NULL,
    "Session_ID" VARCHAR(20) NOT NULL,
    "Reroute_Trigger_ID" VARCHAR(30),
    "GPS_Sample_ID" VARCHAR(30) NOT NULL,
    "Run_Status" VARCHAR(20) NOT NULL,
    "Started_At" TIMESTAMPTZ NOT NULL,
    "Finished_At" TIMESTAMPTZ,
    CONSTRAINT "PK_REROUTE_RUN" PRIMARY KEY ("Reroute_Run_ID")
);

COMMIT;

-- End of Script 01.