-- ResilientLog | Script 02B: bổ sung các UNIQUE/partial UNIQUE còn thiếu theo PDM
-- Điều kiện: Script 01 và Script 02 FIXED đã chạy thành công.
-- Script này KHÔNG tạo FK, CHECK hoặc trigger.
-- PostgreSQL 16 hỗ trợ partial unique indexes.

BEGIN;

-- 1) Chống ghi trùng cảnh báo trong cùng một Session và Alert Cycle.
CREATE UNIQUE INDEX uq_alert_log_session_key_cycle
    ON public."ALERT_LOG" ("Session_ID", "Alert_Key", "Alert_Cycle_ID");

-- 2) Không cho phép hai mapping LOCATION_SCENARIO_EDGE trùng cùng khóa nghiệp vụ.
CREATE UNIQUE INDEX uq_hist_mapping_location_scenario_edge
    ON public."HISTORICAL_MAPPING" (
        "Location_ID", "Scenario_ID", "Component_No", "Graph_Version",
        "Dataset_Version", "MapMatch_Rule_Version", "Edge_ID", "Direction_Applicability"
    )
    WHERE "Mapping_Scope" = 'LOCATION_SCENARIO_EDGE'
      AND "Edge_ID" IS NOT NULL;

-- 3) Không cho phép hai mapping EVENT_EDGE trùng cùng khóa nghiệp vụ.
CREATE UNIQUE INDEX uq_hist_mapping_event_edge
    ON public."HISTORICAL_MAPPING" (
        "Historical_Event_ID", "Graph_Version", "Dataset_Version",
        "MapMatch_Rule_Version", "Edge_ID", "Direction_Applicability"
    )
    WHERE "Mapping_Scope" = 'EVENT_EDGE'
      AND "Edge_ID" IS NOT NULL;

-- 4) Tối đa một candidate CURRENT đang hiển thị trong mỗi Snapshot.
CREATE UNIQUE INDEX uq_candidate_route_one_visible_current
    ON public."CANDIDATE_ROUTE" ("Snapshot_ID")
    WHERE "Route_Type" = 'CURRENT'
      AND "Is_Visible" = TRUE;

COMMIT;

-- Kiểm tra các index vừa tạo.
SELECT indexname, tablename, indexdef
FROM pg_indexes
WHERE schemaname = 'public'
  AND indexname IN (
      'uq_alert_log_session_key_cycle',
      'uq_hist_mapping_location_scenario_edge',
      'uq_hist_mapping_event_edge',
      'uq_candidate_route_one_visible_current'
  )
ORDER BY indexname;
