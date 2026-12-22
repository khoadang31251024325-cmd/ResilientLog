import React, { useEffect, useMemo, useRef, useState } from "react";

/**
 * RESILIENTLOG — Aqua Splash v12 (aligned to FR/NFR + CD/DFD + ERD + Dataset + UCD/AD)
 * Preserve the v6 visual system, language selector, and light/dark/system theme.
 * Business rules:
 * - Origin method (DEVICE_GPS / MAP_MANUAL) is distinct from per-session GPS source (DEVICE / SIMULATED).
 * - One GPS source is selected and locked for the whole Session_ID. No silent source switching.
 * - Both GPS sources create the same normalized sample shape and pass quality + map-match checks.
 * - A historical warning is advisory only: Alert_Type=HISTORICAL; Alert_State and Alert_Evaluation_Status are separate.
 * - No driver-generated road-condition reports, community report aggregation, or current-road assertion.
 * - Baseline uses backend Dijkstra. Connected Mode alternatives must be returned by backend Yen (K <= 3 candidates).
 * - Rerouting starts at the current matched GPS position/virtual point and preserves destination and GPS source.
 * - Keep one CURRENT and display at most two ALTERNATIVE routes. KEEP/SWITCH is an explicit user decision.
 * - Demo Preview uses real scenario/node/edge identifiers for reference only. Its route drawing and scripted alerts are labelled illustrative;
 *   no Preview event is represented as a verified map-match or a computed Dijkstra/Yen result.
 * - Connected Mode requires a GraphML/routing adapter. If it is absent or a sample cannot be verified, the UI does not invent a route or alert.
 *
 * Connected adapter contract (all IDs/records below are backend-persisted; UI must not invent DB primary keys):
 * window.ResilientLogAPI.ensureSession({sessionId, originNodeId, destinationNodeId, odVersion, scenarioId, vehicleType?, cargoGroup?, originSelectionMethod, originGps?, datasetVersion})
 *   -> {accepted:true, session:{Session_ID, Origin_Node_ID, Destination_Node_ID, OD_Version, Session_Status:'NEW', Origin_Selection_Method, GPS_Source_Type:null}}
 *      Must be idempotent for the supplied Session_ID; creates/returns the persisted DELIVERY_SESSION row.
 * window.ResilientLogAPI.updateSessionOD({sessionId, originNodeId, destinationNodeId, odVersion, originSelectionMethod, originGps?})
 *   -> {accepted:true, session:{Session_ID, Origin_Node_ID, Destination_Node_ID, OD_Version, Session_Status:'NEW', Confirmation_Status:'PENDING'}, transition:{Transition_ID,Session_ID,Previous_Status,New_Status:'NEW',Source_Event,Reason,Event_Timestamp,Elapsed_ms,Graph_Version,Config_Version}}
 *      Only allowed before GPS tracking enters RUNNING; invalidates prior baseline/active route pointers and records READY/NO_ROUTE -> NEW when needed.
 * window.ResilientLogAPI.resolveConfig({sessionId, requestedConfig, datasetVersion, scenarioId, originNodeId, destinationNodeId})
 *   -> {configVersion, configSnapshot, algorithmVersion, mapMatchRuleVersion, graphVersion, datasetVersion, parameterSnapshotId,
 *       session:{Session_ID,Session_Status:'READY',Confirmation_Status:'CONFIRMED',Graph_Version},
 *       transition:{Transition_ID,Session_ID,Previous_Status:'NEW',New_Status:'READY',Source_Event,Reason,Event_Timestamp,Elapsed_ms,Graph_Version,Config_Version}}
 * window.ResilientLogAPI.resolveOrigin({latitude,longitude,accuracy,timestamp})
 *   -> {verified:true, unique:true, nodeId, label, area}
 * window.ResilientLogAPI.routeBaseDijkstra({sessionId,originNodeId,destinationNodeId,originSelectionMethod,scenarioId,configVersion,datasetVersion,parameterSnapshotId,config})
 *   -> {route:{routeId, geometry, nodeIds, edgeIds, originType, originVirtualOriginId?, destinationNodeId, distanceKm, durationMinutes}, graphVersion, datasetVersion, mapMatchRuleVersion, algorithmVersion, configVersion, parameterSnapshotId}
 * window.ResilientLogAPI.evaluateRouteExposure({sessionId,routeId,edgeIds,scenarioId,graphVersion,datasetVersion,configVersion,parameterSnapshotId})
 *   -> {evaluationStatus:'EVALUATED'|'NOT_EVALUATED', historicalEdges:[only eligibility-gate-approved mappings]}
 * window.ResilientLogAPI.mapMatchGps({sessionId,sample,activeRouteId,graphVersion,configVersion,parameterSnapshotId,config})
 *   -> {gpsSample:{GPS_Sample_ID,Session_ID,Step_No,Route_ID,Graph_Version,Source_Type,Sample_Timestamp,Latitude,Longitude,Accuracy_m,Received_At,GPS_MapMatch_Status,Current_Origin_Type,Matched_Node_ID,Current_Edge_ID,Direction,Offset_m,Progress,Along_Route_Distance_m,MapMatch_Confidence,MapMatch_Rule_Version,GPS_Sim_Timestamp?,GPS_Sim_Lat?,GPS_Sim_Lon?}, virtualOrigin?:{Virtual_Origin_ID,GPS_Sample_ID,Graph_Version,Original_Edge_ID,Projected_Lat,Projected_Lon,Offset_m,Progress,Direction,Remaining_Length_m}, reachedDestination?}
 * window.ResilientLogAPI.evaluateHistorical({sessionId,gpsSample,matchedEdge|null,routeId,warningDistance,scenarioId,configVersion,parameterSnapshotId,config})
 *   -> {alertLog:{Alert_Log_ID,Session_ID,GPS_Sample_ID,Alert_Cycle_ID,Alert_Key,Alert_Evaluation_Status,Alert_State,Alert_Type,Alert_Delivery_Status,Alert_Subject_Type,Alert_Subject_ID,Mapping_ID,Historical_Event_ID,Graph_Version,Edge_ID,GPS_MapMatch_Status,Alert_Distance_m,Warning_Distance_m_Used,Alert_Text,Review_Message,Source_Date,Created_At}, rerouteTriggerId?}
 *      NOT_EVALUATED => Alert_State/Alert_Type NULL + Delivery NOT_SENT + Review_Message; NO_ALERT => Alert_Type NULL + Delivery NOT_SENT; APPROACHING/ON => Alert_Type HISTORICAL + Delivery SENT/SUPPRESSED_DUPLICATE.
 * window.ResilientLogAPI.getEligibleHistoricalEdges({scenarioId,graphVersion,datasetVersion,configVersion})
 *   -> {evaluationStatus:'EVALUATED'|'NOT_EVALUATED',edgeIds:[only full eligibility-gate-approved Edge_IDs]}
 * window.ResilientLogAPI.findAlternativeRoutes({sessionId,algorithm:'YEN',k,originCurrentPosition,destinationNodeId,graphVersion,eligibleHistoricalEdgeIds,rerouteTriggerId,configVersion,config})
 *   -> {currentRoute,routes:[0..2 alternatives],rerouteRunId,parameterSnapshotId,snapshotId,sourceGpsSampleId,candidateFresh:true,rankingRuleVersion,avoidSearchResult,avoidSearchReason}
 *      Every route starts at the current matched NODE/MID_EDGE virtual position and preserves destinationNodeId. One CURRENT + at most two ALTERNATIVE are returned.
 * window.ResilientLogAPI.commitRouteDecision({sessionId,decision,selectedRouteId?,activeRouteId,snapshotId,sourceGpsSampleId,rerouteRunId,parameterSnapshotId,configVersion})
 *   -> {accepted:true,decisionLog:{Decision_Log_ID,Session_ID,Snapshot_ID,Decision,Selected_Route_ID,Active_Route_ID,Decision_Status:'ACCEPTED',Commit_Status:'NOT_REQUIRED'|'SUCCESS',Decision_Timestamp}}
 *      or {accepted:false,decisionLog:{...,Decision_Status:'REJECTED_STALE'|'REJECTED_INVALID',Commit_Status:'FAILED',Rejection_Reason}}
 * window.ResilientLogAPI.startSessionTracking({sessionId,gpsSourceType})
 *   -> {accepted:true, session:{Session_ID,GPS_Source_Type,Session_Status:'RUNNING'}, transition:{Transition_ID,Session_ID,Previous_Status:'READY',New_Status:'RUNNING',Source_Event,Reason,Event_Timestamp,Elapsed_ms,Graph_Version,Config_Version}}
 *      Must atomically lock GPS_Source_Type and move READY -> RUNNING; same source cannot be changed after this call.
 * window.ResilientLogAPI.transitionSessionStatus({sessionId,expectedPreviousStatus,newStatus,sourceEvent,reason,gpsSourceType,graphVersion,configVersion})
 *   -> {accepted:true,session:{Session_ID,Session_Status,GPS_Source_Type},transition:{Transition_ID,Session_ID,Previous_Status,New_Status,Source_Event,Reason,Event_Timestamp,Elapsed_ms,Graph_Version,Config_Version}}
 *      Must atomically update DELIVERY_SESSION.Session_Status and append SESSION_STATUS_TRANSITION_LOG.
 * window.ResilientLogAPI.recordSessionStatusTransition({sessionId,transition}) is a fallback audit adapter for any remaining local transition event; it must also persist the parent Session status atomically.
 *
 * Without the adapter above, Demo Preview is UI-only and explicitly illustrative. localStorage is only a browser draft, never the relational database.
 */

const THEME = {
  aqua: "#21C7C4",
  aquaDark: "#0C8F91",
  aquaDeep: "#08777B",
  ink: "#15383D",
  muted: "#71878A",
  line: "#E4EFEE",
  canvas: "#F4FAF9",
  mint: "#DDF8F4",
  mintSoft: "#EFFBF9",
  orange: "#E99A43",
  orangeSoft: "#FFF4E7",
  red: "#D76B63",
  redSoft: "#FFF0EE",
};

const DATASET_VERSION = "1.5"; // Dataset Enriched content version: 1.5 – 03/11/2026
const VEHICLE_TYPE_OPTIONS = [
  { code: "MOTORBIKE", label: "Xe máy" },
  { code: "BICYCLE", label: "Xe đạp" },
  { code: "CAR", label: "Ô tô" },
  { code: "VAN", label: "Xe tải nhỏ" },
];
const CARGO_GROUP_OPTIONS = [
  { code: "GENERAL", label: "Hàng thông thường" },
  { code: "FOOD", label: "Thực phẩm" },
  { code: "FRAGILE", label: "Hàng dễ vỡ" },
  { code: "OTHER", label: "Khác" },
];

const DEFAULT_CONFIG = {
  warningDistance: 300,
  gpsAccuracyLimit: null,
  gpsMaxAge: null,
  simulatedInterval: 900,
  simulatedStep: 2.5, // Preview-only percentage step; not a physical distance.
  simulatedStepDistanceM: null, // Must be configured for Connected SIMULATED.
  yenK: 3,
  jaccardThreshold: null, // Dataset marks this as pending sensitivity testing.
  referenceSpeedByRoadType: null, // Dataset marks road speeds as not yet finalized.
  debounceSeconds: null,
  cooldownSeconds: null,
};

const POINTS = [
  {
    "nodeId": "11710410699",
    "key": "node-11710410699",
    "title": "Giao lộ Hồ Học Lãm × Võ Văn Kiệt",
    "area": "An Lạc, Bình Tân",
    "short": "Hồ Học Lãm × Võ Văn Kiệt",
    "kind": "Node OSM"
  },
  {
    "nodeId": "366453059",
    "key": "node-366453059",
    "title": "Nút cuối hành lang Võ Văn Kiệt – An Dương Vương",
    "area": "An Lạc, Bình Tân",
    "short": "An Dương Vương",
    "kind": "Node OSM"
  },
  {
    "nodeId": "5735376936",
    "key": "node-5735376936",
    "title": "Đầu hành lang đường Lê Cơ",
    "area": "Bình Tân",
    "short": "Đầu đường Lê Cơ",
    "kind": "Node OSM"
  },
  {
    "nodeId": "6726995505",
    "key": "node-6726995505",
    "title": "Cuối hành lang đường Lê Cơ",
    "area": "Bình Tân",
    "short": "Cuối đường Lê Cơ",
    "kind": "Node OSM"
  },
  {
    "nodeId": "5797451824",
    "key": "node-5797451824",
    "title": "Đầu đoạn đường số 17A trước AEON Mall",
    "area": "Bình Trị Đông B, Bình Tân",
    "short": "Đường số 17A",
    "kind": "Node OSM"
  },
  {
    "nodeId": "11045868731",
    "key": "node-11045868731",
    "title": "Cuối đoạn đường số 17A trước AEON Mall",
    "area": "Bình Trị Đông B, Bình Tân",
    "short": "AEON Mall Bình Tân",
    "kind": "Node OSM"
  },
  {
    "nodeId": "2242412994",
    "key": "node-2242412994",
    "title": "Đầu cụm 1 Quốc lộ 1 gần vòng xoay An Lạc",
    "area": "An Lạc, Bình Tân",
    "short": "QL1 – cụm 1 đầu",
    "kind": "Node OSM"
  },
  {
    "nodeId": "5758104203",
    "key": "node-5758104203",
    "title": "Cuối cụm 1 Quốc lộ 1 gần vòng xoay An Lạc",
    "area": "An Lạc, Bình Tân",
    "short": "QL1 – cụm 1 cuối",
    "kind": "Node OSM"
  },
  {
    "nodeId": "5758104218",
    "key": "node-5758104218",
    "title": "Đầu cụm 2 Quốc lộ 1 gần vòng xoay An Lạc",
    "area": "An Lạc, Bình Tân",
    "short": "QL1 – cụm 2 đầu",
    "kind": "Node OSM"
  },
  {
    "nodeId": "2242412982",
    "key": "node-2242412982",
    "title": "Cuối cụm 2 Quốc lộ 1 gần vòng xoay An Lạc",
    "area": "An Lạc, Bình Tân",
    "short": "QL1 – cụm 2 cuối",
    "kind": "Node OSM"
  }
];
const HISTORICAL_SCENARIOS = {
  "SC-01": {
    "name": "Giao lộ Hồ Học Lãm × Võ Văn Kiệt – vị trí từng ghi nhận ngập",
    "role": "HISTORICAL_ADVISORY",
    "locationId": "LOC-03",
    "startNodeIds": [
      "11710410699"
    ],
    "endNodeIds": [],
    "directedEdgeCount": 3,
    "physicalSegmentCount": 3,
    "lengthM": 25.75,
    "note": "3 cạnh chính quanh node mốc 11710410699; còn 1 nhánh primary_link không tên trong audit chưa đưa vào ứng viên cảnh báo lịch sử; cần xác minh thực địa.",
    "edgeIds": [
      "11710410699-2358218247-0",
      "6786548527-11710410699-0",
      "11710410699-12776948859-0"
    ]
  },
  "SC-02": {
    "name": "Hành lang Võ Văn Kiệt (Hồ Học Lãm → An Dương Vương) – vị trí từng ghi nhận ngập",
    "role": "HISTORICAL_ADVISORY",
    "locationId": "LOC-04",
    "startNodeIds": [
      "11710410699"
    ],
    "endNodeIds": [
      "366453059"
    ],
    "directedEdgeCount": 13,
    "physicalSegmentCount": 13,
    "lengthM": 1125.53,
    "note": "13 cạnh chính Võ Văn Kiệt được chọn làm vùng cảnh báo lịch sử; hành trình ứng viên 15 cạnh/1,155.67 m, gồm 2 connector (30.14 m) được giữ nguyên; node cuối là ứng viên, cần xác nhận.",
    "edgeIds": [
      "11710410699-2358218247-0",
      "1516822789-11710410707-0",
      "11710410707-6786548535-0",
      "6786548535-11775251458-0",
      "11775251458-6786560407-0",
      "6786560407-6786560408-0",
      "6786560408-12782098565-0",
      "12782098565-2358218243-0",
      "2358218243-6740099614-0",
      "6740099614-12782098906-0",
      "12782098906-6712678086-0",
      "6712678086-12782098599-0",
      "12782098599-366453059-0"
    ]
  },
  "SC-03": {
    "name": "Hành lang Lê Cơ (Võ Văn Kiệt → Kinh Dương Vương) – vị trí từng ghi nhận ngập",
    "role": "HISTORICAL_ADVISORY",
    "locationId": "LOC-10",
    "startNodeIds": [
      "5735376936"
    ],
    "endNodeIds": [
      "6726995505"
    ],
    "directedEdgeCount": 39,
    "physicalSegmentCount": 25,
    "lengthM": 885.98,
    "note": "25 Edge theo hành trình trên 25 đoạn vật lý, 885.98 m; 14 đoạn có oneway=False đã bổ sung cạnh ngược chiều. Tổng tác động 39 Edge có hướng; đầu-cuối vẫn cần xác minh thực địa.",
    "edgeIds": [
      "5735376936-5735376937-0",
      "5735376937-4276171693-0",
      "4276171693-6724012232-0",
      "6724012232-6724006529-0",
      "6724006529-6716241091-0",
      "6716241091-1852696989-0",
      "1852696989-6716241090-0",
      "6716241090-1852697004-0",
      "1852697004-1852697018-0",
      "1852697018-1852697038-0",
      "1852697038-1852697051-0",
      "1852697051-8359481483-0",
      "8359481483-10565756902-0",
      "10565756902-5416576527-0",
      "5416576527-9577384063-0",
      "9577384063-4275364012-0",
      "4275364012-4275364011-0",
      "4275364011-4275364010-0",
      "4275364010-4275364009-0",
      "4275364009-9577384069-0",
      "9577384069-4275357755-0",
      "4275357755-4275357754-0",
      "4275357754-4275357753-0",
      "4275357753-4275357752-0",
      "4275357752-6726995505-0",
      "4276171693-5735376937-0",
      "6724012232-4276171693-0",
      "6724006529-6724012232-0",
      "6716241091-6724006529-0",
      "1852696989-6716241091-0",
      "6716241090-1852696989-0",
      "1852697004-6716241090-0",
      "1852697018-1852697004-0",
      "1852697038-1852697018-0",
      "1852697051-1852697038-0",
      "8359481483-1852697051-0",
      "10565756902-8359481483-0",
      "5416576527-10565756902-0",
      "9577384063-5416576527-0"
    ]
  },
  "SC-04": {
    "name": "Đường số 17A trước AEON Mall Bình Tân – vị trí từng ghi nhận ngập",
    "role": "HISTORICAL_ADVISORY",
    "locationId": "LOC-13",
    "startNodeIds": [
      "5797451824"
    ],
    "endNodeIds": [
      "11045868731"
    ],
    "directedEdgeCount": 16,
    "physicalSegmentCount": 8,
    "lengthM": 255.67,
    "note": "16 cạnh có hướng đại diện 8 đoạn vật lý; 1 OSM Way; tổng chiều dài vật lý 255.67 m; phạm vi được chọn từ ứng viên mặt tiền theo ảnh vệ tinh/ranh OSM, cần xác minh thực địa.",
    "edgeIds": [
      "1802527565-6727444994-0",
      "1802527565-11978436047-0",
      "5797451811-6727444993-0",
      "5797451811-5797451824-0",
      "5797451824-5797451811-0",
      "5797544675-11978436047-0",
      "5797544675-6727444993-0",
      "6727444993-5797544675-0",
      "6727444993-5797451811-0",
      "6727444994-6732723993-0",
      "6727444994-1802527565-0",
      "6732723993-11045868731-0",
      "6732723993-6727444994-0",
      "11045868731-6732723993-0",
      "11978436047-1802527565-0",
      "11978436047-5797544675-0"
    ]
  },
  "SC-05": {
    "name": "Quốc lộ 1 gần vòng xoay An Lạc – vị trí từng ghi nhận ngập",
    "role": "HISTORICAL_ADVISORY",
    "locationId": "LOC-09",
    "startNodeIds": [
      "2242412994",
      "5758104218"
    ],
    "endNodeIds": [
      "5758104203",
      "2242412982"
    ],
    "directedEdgeCount": 11,
    "physicalSegmentCount": 11,
    "lengthM": 160.36,
    "note": "11 cạnh một chiều trên 2 cụm riêng: C1 6 cạnh/75.62 m, C2 5 cạnh/84.74 m; đây là phạm vi mô phỏng lựa chọn gần vòng xoay, cần xác minh thực địa.",
    "edgeIds": [
      "2242412994-4066528710-0",
      "4066528710-4066528709-0",
      "4066528709-4066528708-0",
      "4066528708-6739057332-0",
      "6739057332-2242413001-0",
      "2242413001-5758104203-0",
      "5758104218-6739011589-0",
      "6739011589-12591683966-0",
      "12591683966-2212532444-0",
      "2212532444-5735541514-0",
      "5735541514-2242412982-0"
    ]
  },
  "SC-06": {
    "name": "Tổ hợp kiểm thử nhiều vị trí lịch sử: SC-01 + SC-02 + SC-03",
    "role": "COMBINED_HISTORICAL_ADVISORY",
    "locationId": "LOC-03; LOC-04; LOC-10",
    "startNodeIds": [],
    "endNodeIds": [],
    "directedEdgeCount": 54,
    "physicalSegmentCount": 40,
    "lengthM": 2026.06,
    "note": "54 Edge_ID duy nhất trên 40 đoạn vật lý; tổ hợp SC-01, SC-02 và SC-03 để kiểm thử nhiều vị trí lịch sử trong cùng phiên, không có nghĩa các vị trí ngập đồng thời. Hai connector SC-02 vẫn thuộc graph cơ sở nhưng không thuộc tập Edge lịch sử dùng để cảnh báo/né. Tổng chiều dài tính theo đoạn vật lý duy nhất, không cộng hai lần hai chiều.",
    "edgeIds": [
      "11710410699-12776948859-0",
      "11710410699-2358218247-0",
      "6786548527-11710410699-0",
      "10565756902-5416576527-0",
      "10565756902-8359481483-0",
      "11710410707-6786548535-0",
      "11775251458-6786560407-0",
      "12782098565-2358218243-0",
      "12782098599-366453059-0",
      "12782098906-6712678086-0",
      "1516822789-11710410707-0",
      "1852696989-6716241090-0",
      "1852696989-6716241091-0",
      "1852697004-1852697018-0",
      "1852697004-6716241090-0",
      "1852697018-1852697004-0",
      "1852697018-1852697038-0",
      "1852697038-1852697018-0",
      "1852697038-1852697051-0",
      "1852697051-1852697038-0",
      "1852697051-8359481483-0",
      "2358218243-6740099614-0",
      "4275357752-6726995505-0",
      "4275357753-4275357752-0",
      "4275357754-4275357753-0",
      "4275357755-4275357754-0",
      "4275364009-9577384069-0",
      "4275364010-4275364009-0",
      "4275364011-4275364010-0",
      "4275364012-4275364011-0",
      "4276171693-5735376937-0",
      "4276171693-6724012232-0",
      "5416576527-10565756902-0",
      "5416576527-9577384063-0",
      "5735376936-5735376937-0",
      "5735376937-4276171693-0",
      "6712678086-12782098599-0",
      "6716241090-1852696989-0",
      "6716241090-1852697004-0",
      "6716241091-1852696989-0",
      "6716241091-6724006529-0",
      "6724006529-6716241091-0",
      "6724006529-6724012232-0",
      "6724012232-4276171693-0",
      "6724012232-6724006529-0",
      "6740099614-12782098906-0",
      "6786548535-11775251458-0",
      "6786560407-6786560408-0",
      "6786560408-12782098565-0",
      "8359481483-10565756902-0",
      "8359481483-1852697051-0",
      "9577384063-4275364012-0",
      "9577384063-5416576527-0",
      "9577384069-4275357755-0"
    ]
  }
};
const PREVIEW_PATHS = {
  current: [[48, 276], [94, 226], [158, 238], [220, 178], [292, 136], [365, 72]],
  alternative1: [[48, 276], [108, 290], [166, 252], [242, 220], [302, 156], [365, 72]],
  alternative2: [[48, 276], [82, 196], [148, 154], [226, 146], [296, 112], [365, 72]],
};

function makePreviewRoute(id, name, type, points, note) {
  return {
    id, name, type, points, nodeIds: [], edgeIds: [], geometry: null,
    distance: null, km: null, minutes: null, historicalEdges: [], historicalMarkers: [],
    previewOnly: true, note,
  };
}

function buildPreviewRoutes() {
  return [
    makePreviewRoute('PREVIEW-CURRENT', 'Tuyến hiện tại (minh họa)', 'current', PREVIEW_PATHS.current, 'Sơ đồ chỉ minh họa luồng giao diện; chưa chạy Dijkstra trên GraphML.'),
  ];
}

function geometryToCanvasPoints(geometry) {
  if (!Array.isArray(geometry) || geometry.length < 2) return [];
  const valid = geometry.map((p) => Array.isArray(p) ? { latitude: Number(p[1]), longitude: Number(p[0]) } : { latitude: Number(p.latitude), longitude: Number(p.longitude) })
    .filter((p) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude));
  if (valid.length < 2) return [];
  const lats = valid.map((p) => p.latitude), lons = valid.map((p) => p.longitude);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats), minLon = Math.min(...lons), maxLon = Math.max(...lons);
  const width = Math.max(1e-9, maxLon-minLon), height = Math.max(1e-9, maxLat-minLat);
  return valid.map((p) => [35 + ((p.longitude-minLon)/width)*350, 315 - ((p.latitude-minLat)/height)*270]);
}

function interpolateRouteGeometry(geometry, fraction) {
  if (!Array.isArray(geometry) || geometry.length < 2) return null;
  const pts = geometry.map((p) => Array.isArray(p) ? { latitude:Number(p[1]), longitude:Number(p[0]) } : { latitude:Number(p.latitude), longitude:Number(p.longitude) });
  if (pts.some((p) => !Number.isFinite(p.latitude) || !Number.isFinite(p.longitude))) return null;
  const rad = (v) => v * Math.PI / 180;
  const distance = (a,b) => {
    const dLat=rad(b.latitude-a.latitude), dLon=rad(b.longitude-a.longitude);
    const x=Math.sin(dLat/2)**2+Math.cos(rad(a.latitude))*Math.cos(rad(b.latitude))*Math.sin(dLon/2)**2;
    return 6371000*2*Math.atan2(Math.sqrt(x),Math.sqrt(1-x));
  };
  const lengths=pts.slice(1).map((p,i)=>distance(pts[i],p));
  const total=lengths.reduce((a,b)=>a+b,0);
  if (!total) return pts[0];
  let remaining=Math.max(0,Math.min(1,fraction))*total;
  for (let i=0;i<lengths.length;i++) {
    if (remaining<=lengths[i] || i===lengths.length-1) {
      const t=lengths[i] ? remaining/lengths[i] : 0;
      return { latitude:pts[i].latitude+(pts[i+1].latitude-pts[i].latitude)*t, longitude:pts[i].longitude+(pts[i+1].longitude-pts[i].longitude)*t };
    }
    remaining-=lengths[i];
  }
  return pts[pts.length-1];
}

function getTripRoutes(item) {
  return Array.isArray(item?.routeOptions) && item.routeOptions.length ? item.routeOptions : [];
}

function getRouteLabel(route) {
  if (!route) return "Tuyến hiện tại";
  return route.name || "Tuyến hiện tại";
}

function uid(prefix = "RL") {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
}

function formatTime(value) {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "—";
  }
}

function formatDateTime(value) {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  } catch {
    return "—";
  }
}

function Icon({ name = "dot", size = 20, color = "currentColor", strokeWidth = 1.8 }) {
  const base = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: color, strokeWidth, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true };
  const shapes = {
    pin: <><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,
    locate: <><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></>,
    route: <><circle cx="5" cy="19" r="2"/><circle cx="19" cy="5" r="2"/><path d="M7 19h3a4 4 0 0 0 4-4v-2a4 4 0 0 1 4-4h1"/></>,
    arrow: <><path d="M5 12h14M13 6l6 6-6 6"/></>,
    back: <path d="m15 18-6-6 6-6"/>,
    chevron: <path d="m9 18 6-6-6-6"/>,
    check: <path d="m5 12 4 4L19 6"/>,
    close: <><path d="m18 6-12 12M6 6l12 12"/></>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    history: <><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l4 2"/></>,
    alert: <><path d="M10.3 4.3 2.8 18a2 2 0 0 0 1.8 3h14.8a2 2 0 0 0 1.8-3L13.7 4.3a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4m0 3h.01"/></>,
    info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/></>,
    bike: <><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="18.5" cy="17.5" r="3.5"/><path d="m8 17 3-7h3l3 7M10 10h-2m6 0 2-3h2"/></>,
    car: <><path d="m5 11 1.5-4h11L19 11l2 2v5h-3v-2H6v2H3v-5l2-2Z"/><path d="M6 13h12M7 16h.01M17 16h.01"/></>,
    box: <><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="M3 8v9l9 5 9-5V8M12 13v9"/></>,
    package: <><path d="m4 7 8-4 8 4v10l-8 4-8-4V7Z"/><path d="m4 7 8 5 8-5M12 12v9"/></>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1a1.7 1.7 0 0 1-2.4 2.4l-.1-.1a1.7 1.7 0 0 0-2.9 1.2v.2a1.7 1.7 0 0 1-3.4 0v-.2a1.7 1.7 0 0 0-2.9-1.2l-.1.1a1.7 1.7 0 0 1-2.4-2.4l.1-.1A1.7 1.7 0 0 0 4.2 12H4a1.7 1.7 0 0 1 0-3.4h.2a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a1.7 1.7 0 0 1 2.4-2.4l.1.1a1.7 1.7 0 0 0 2.9-1.2V2a1.7 1.7 0 0 1 3.4 0v.2a1.7 1.7 0 0 0 2.9 1.2l.1-.1a1.7 1.7 0 0 1 2.4 2.4l-.1.1a1.7 1.7 0 0 0 1.2 2.9h.2a1.7 1.7 0 0 1 0 3.4h-.2a1.7 1.7 0 0 0-1.2 2.9Z"/></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></>,
    plus: <><path d="M12 5v14M5 12h14"/></>,
    refresh: <><path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.6 9a7 7 0 0 1 11.8-2L20 12M4 12l2.6 5a7 7 0 0 0 11.8-2"/></>,
    nav: <><path d="m3 11 18-8-8 18-2-8-8-2Z"/></>,
    flag: <><path d="M5 21V4m0 0c5-4 9 4 14 0v10c-5 4-9-4-14 0"/></>,
    shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/></>,
    wifi: <><path d="M5 12.5a11 11 0 0 1 14 0M8 15.5a6.5 6.5 0 0 1 8 0M11 18.5a2 2 0 0 1 2 0"/><path d="M12 21h.01"/></>,
    menu: <><path d="M4 6h16M4 12h16M4 18h16"/></>,
    download: <><path d="M12 3v12m-5-5 5 5 5-5M4 20h16"/></>,
    target: <><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v2M22 12h-2M12 22v-2M2 12h2"/></>,
    phone: <><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/></>,
    sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></>,
    moon: <path d="M20.5 14.3A8.5 8.5 0 0 1 9.7 3.5 8.5 8.5 0 1 0 20.5 14.3Z"/>,
    monitor: <><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></>,
    map: <><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Z"/><path d="M9 3v15m6-12v15"/></>,
    checkCircle: <><circle cx="12" cy="12" r="9"/><path d="m8 12 2.5 2.5L16 9"/></>,
    closeCircle: <><circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m0-6-6 6"/></>,
  };
  return <svg {...base}>{shapes[name] || <circle cx="12" cy="12" r="4" />}</svg>;
}

function Button({ children, onClick, variant = "primary", disabled = false, icon, block = false, small = false, type = "button" }) {
  return (
    <button type={type} className={`rl-btn rl-btn-${variant} ${block ? "rl-btn-block" : ""} ${small ? "rl-btn-small" : ""}`} onClick={onClick} disabled={disabled}>
      {icon ? <Icon name={icon} size={small ? 16 : 18} /> : null}<span>{children}</span>
    </button>
  );
}

function Tag({ children, tone = "mint" }) {
  return <span className={`rl-tag rl-tag-${tone}`}>{children}</span>;
}

function FieldTitle({ title, sub, action }) {
  return <div className="rl-field-title"><div><strong>{title}</strong>{sub ? <small>{sub}</small> : null}</div>{action}</div>;
}

function Header({ title, subtitle, onBack, right }) {
  return (
    <header className="rl-header">
      {onBack ? <button className="rl-header-back" onClick={onBack} aria-label="Quay lại"><Icon name="back" /></button> : <div className="rl-mark">R</div>}
      <div className="rl-header-copy"><strong>{title}</strong>{subtitle ? <span>{subtitle}</span> : null}</div>
      {right || <span className="rl-header-live"><i />Trực tuyến</span>}
    </header>
  );
}

function Stepper({ step, language = "vi" }) {
  const items = language === "en" ? ["Start", "Destination", "Confirm"] : ["Điểm đi", "Điểm đến", "Xác nhận"];
  return <div className="rl-stepper">{items.map((item, i) => <div className={`rl-step ${i < step ? "done" : i === step ? "active" : ""}`} key={item}><span>{i < step ? <Icon name="check" size={13} /> : i + 1}</span><small>{item}</small></div>)}</div>;
}

function MapArt({ routeId = "current", progress = 0, showAlternative = false, onHistoricalClick, compact = false, routeOptions = [], startLabel = "Điểm đi", endLabel = "Điểm đến", showHistoricalMarkers = true }) {
  const routes = Array.isArray(routeOptions) && routeOptions.length ? routeOptions.filter(Boolean) : [];
  const route = routes.find((r) => r.id === routeId) || routes[0] || { points: [[60, 300], [160, 140], [360, 140]], historicalMarkers: [] };
  const point = pointAtProgress(route.points, progress / 100);
  const path = pointsToPath(route.points);
  const alternatives = showAlternative ? routes.filter((r) => r.id !== route.id) : [];
  const markers = showHistoricalMarkers ? [...new Map(routes.flatMap((r) => r.historicalMarkers || []).map((m) => [m.id, m])).values()] : [];
  const startPoint = route.points[0];
  const endPoint = route.points[route.points.length - 1];
  return (
    <div className={`rl-map-art ${compact ? "compact" : ""}`}>
      <svg viewBox="0 0 420 350" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Bản đồ tuyến đường mô phỏng theo điểm đi và điểm đến">
        <defs>
          <pattern id="rl-map-dots" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="#D8EAE7" /></pattern>
          <pattern id="rl-park" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M0 12 12 0" stroke="#CDE9DE" strokeWidth="1" /></pattern>
          <filter id="rl-soft-shadow" x="-40%" y="-40%" width="180%" height="180%"><feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#174D4F" floodOpacity=".18" /></filter>
        </defs>
        <rect width="420" height="350" fill="#F1F8F6" />
        <rect width="420" height="350" fill="url(#rl-map-dots)" />
        <g opacity=".95">
          <rect x="10" y="18" width="82" height="54" rx="10" fill="#E2F1E8"/><rect x="10" y="18" width="82" height="54" rx="10" fill="url(#rl-park)"/>
          <rect x="195" y="174" width="88" height="48" rx="10" fill="#E1F0E7"/><rect x="195" y="174" width="88" height="48" rx="10" fill="url(#rl-park)"/>
          <rect x="290" y="18" width="100" height="52" rx="10" fill="#E5F0E9"/><rect x="290" y="18" width="100" height="52" rx="10" fill="url(#rl-park)"/>
          <rect x="15" y="258" width="82" height="65" rx="10" fill="#E7F2E9"/><rect x="15" y="258" width="82" height="65" rx="10" fill="url(#rl-park)"/>
        </g>
        <g fill="none" stroke="#D7E2E3" strokeWidth="31" strokeLinecap="round" strokeLinejoin="round">
          <path d="M60 0V350 M160 0V350 M260 0V350 M360 0V350"/><path d="M0 60H420 M0 140H420 M0 220H420 M0 300H420"/>
        </g>
        <g fill="none" stroke="#FFFFFF" strokeWidth="25" strokeLinecap="round" strokeLinejoin="round">
          <path d="M60 0V350 M160 0V350 M260 0V350 M360 0V350"/><path d="M0 60H420 M0 140H420 M0 220H420 M0 300H420"/>
        </g>
        <g fill="none" stroke="#DCE7E7" strokeWidth="1.3" strokeDasharray="5 8">
          <path d="M60 0V350 M160 0V350 M260 0V350 M360 0V350"/><path d="M0 60H420 M0 140H420 M0 220H420 M0 300H420"/>
        </g>
        {alternatives.map((alt, index) => {
          const color = index === 0 ? "#E99A43" : "#8273D8";
          const dash = index === 0 ? "10 6" : "3 6";
          return <g key={alt.id}>
            <path d={pointsToPath(alt.points)} fill="none" stroke="#FFFFFF" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" opacity=".92"/>
            <path d={pointsToPath(alt.points)} fill="none" stroke={color} strokeWidth="6.5" strokeDasharray={dash} strokeLinecap="round" strokeLinejoin="round" opacity="1"/>
          </g>;
        })}
        <path d={path} fill="none" stroke="#FFFFFF" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />
        <path d={path} fill="none" stroke={THEME.aquaDark} strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" />
        {markers.map((marker) => <g key={marker.id} onClick={onHistoricalClick} style={{ cursor: onHistoricalClick ? "pointer" : "default" }}>
          <circle cx={marker.point[0]} cy={marker.point[1]} r="17" fill="#FFF3E5" stroke="#E5A04D" strokeWidth="2"/>
          <path d={`M${marker.point[0]} ${marker.point[1]-7}v9m0 5h.01`} stroke="#B87522" strokeWidth="2.3" strokeLinecap="round"/>
          <circle cx={marker.point[0]} cy={marker.point[1]} r="24" fill="none" stroke="#E5A04D" strokeDasharray="3 5" strokeWidth="1.5"/>
        </g>)}
        <g filter="url(#rl-soft-shadow)">
          <circle cx={startPoint[0]} cy={startPoint[1]} r="10" fill="#FFFFFF" stroke={THEME.aquaDark} strokeWidth="3"/>
          <circle cx={endPoint[0]} cy={endPoint[1]} r="10" fill="#FFFFFF" stroke="#0E8B91" strokeWidth="3"/>
        </g>
        <g filter="url(#rl-soft-shadow)">
          <circle cx={point[0]} cy={point[1]} r="17" fill={THEME.aqua} fillOpacity=".18"/>
          <circle cx={point[0]} cy={point[1]} r="8" fill={THEME.aquaDark} stroke="#FFFFFF" strokeWidth="3"/>
          <path d={`M${point[0]} ${point[1] - 6}v-11`} stroke={THEME.aquaDark} strokeWidth="2" strokeLinecap="round"/>
        </g>
        <g fill="#42696B" fontSize="9" fontWeight="700">
          <text x={Math.max(10, Math.min(350, startPoint[0] - 26))} y={Math.max(16, startPoint[1] - 17)}>{String(startLabel).slice(0, 18)}</text>
          <text x={Math.max(10, Math.min(350, endPoint[0] - 26))} y={Math.min(340, endPoint[1] + 22)}>{String(endLabel).slice(0, 18)}</text>
        </g>
      </svg>
      <div className="rl-map-legend"><span><i className="legend-current"/>Tuyến hiện tại</span>{showAlternative ? alternatives.map((alt, index) => <span key={alt.id}><i className={index === 0 ? "legend-alt" : "legend-alt-two"}/>{`Phương án ${index + 1}`}</span>) : null}<span><i className="legend-history"/>Vị trí lịch sử</span></div>
    </div>
  );
}

function pointAtProgress(points, progress) {
  const lengths = [];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const dx = points[i][0] - points[i - 1][0];
    const dy = points[i][1] - points[i - 1][1];
    const len = Math.sqrt(dx * dx + dy * dy);
    lengths.push(len);
    total += len;
  }
  let remaining = Math.max(0, Math.min(1, progress)) * total;
  for (let i = 0; i < lengths.length; i++) {
    if (remaining <= lengths[i] || i === lengths.length - 1) {
      const t = lengths[i] === 0 ? 0 : remaining / lengths[i];
      return [
        points[i][0] + (points[i + 1][0] - points[i][0]) * t,
        points[i][1] + (points[i + 1][1] - points[i][1]) * t,
      ];
    }
    remaining -= lengths[i];
  }
  return points[points.length - 1];
}

function pointsToPath(points) {
  return points.map((p, i) => `${i === 0 ? "M" : "L"}${p[0]} ${p[1]}`).join(" ");
}

function getProgressForPoint(points, pos) {
  let best = { distance: Infinity, travelled: 0 };
  let total = 0;
  const lengths = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
  const fullLength = lengths.reduce((a, b) => a + b, 0);
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    const vx = b[0] - a[0], vy = b[1] - a[1];
    const denom = vx * vx + vy * vy;
    const t = denom ? Math.max(0, Math.min(1, ((pos[0] - a[0]) * vx + (pos[1] - a[1]) * vy) / denom)) : 0;
    const px = a[0] + t * vx, py = a[1] + t * vy;
    const distance = Math.hypot(pos[0] - px, pos[1] - py);
    if (distance < best.distance) best = { distance, travelled: total + t * lengths[i] };
    total += lengths[i];
  }
  return fullLength ? Math.max(0, Math.min(1, best.travelled / fullLength)) : 0;
}

function latLonToTile(lat, lon, zoom) {
  const latRad = (lat * Math.PI) / 180;
  const n = Math.pow(2, zoom);
  return {
    x: ((lon + 180) / 360) * n,
    y: ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n,
  };
}

function OsmTileMap({ latitude, longitude, status = "good", accuracy, label, language = "vi" }) {
  const displayLabel = label || (language === "en" ? "Your location" : "Vị trí của bạn");
  const zoom = 16;
  const hasPosition = Number.isFinite(latitude) && Number.isFinite(longitude);
  const centerLat = hasPosition ? latitude : 10.7222;
  const centerLon = hasPosition ? longitude : 106.6111;
  const tile = latLonToTile(centerLat, centerLon, zoom);
  const baseX = Math.floor(tile.x);
  const baseY = Math.floor(tile.y);
  const offsetX = (tile.x - baseX) * 256;
  const offsetY = (tile.y - baseY) * 256;
  const tiles = [];
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      tiles.push({ x: baseX + dx, y: baseY + dy, left: dx * 256 - offsetX + 210, top: dy * 256 - offsetY + 170 });
    }
  }
  return (
    <div className="rl-osm-map">
      <div className="rl-osm-tiles">
        {tiles.map((t) => <img key={`${t.x}-${t.y}`} draggable="false" alt="" src={`https://tile.openstreetmap.org/${zoom}/${t.x}/${t.y}.png`} style={{ left: t.left, top: t.top }} onError={(e) => { e.currentTarget.style.opacity = "0"; }} />)}
      </div>
      <div className="rl-osm-fallback" />
      <div className="rl-osm-pin">
        <span className={`rl-osm-pulse ${status === "weak" || status === "stale" ? "warning" : ""}`} />
        <span className="rl-osm-dot" />
        <b>{displayLabel}</b>
      </div>
      {accuracy != null ? <div className="rl-osm-accuracy">Độ chính xác khoảng ±{Math.round(accuracy)} m</div> : null}
      <div className="rl-osm-credit">© OpenStreetMap contributors</div>
    </div>
  );
}

function BottomNav({ active, onHome, onHistory, onSettings, language = "vi" }) {
  const labels = language === "en" ? { home: "Home", history: "Trips", settings: "Settings" } : { home: "Tổng quan", history: "Chuyến đi", settings: "Cài đặt" };
  return (
    <nav className="rl-bottom-nav">
      <button className={active === "home" ? "active" : ""} onClick={onHome}><Icon name="map" size={20}/><span>{labels.home}</span></button>
      <button className={active === "history" ? "active" : ""} onClick={onHistory}><Icon name="history" size={20}/><span>{labels.history}</span></button>
      <button className={active === "settings" ? "active" : ""} onClick={onSettings}><Icon name="settings" size={20}/><span>{labels.settings}</span></button>
    </nav>
  );
}

// English UI labels are applied to authored interface text only. Place names,
// user data, trip titles and source records remain unchanged.
const EN_UI = {
  "Quay lại": "Back",
  "Trực tuyến": "Online",
  "Tổng quan": "Home",
  "Chuyến đi": "Trips",
  "Cài đặt": "Settings",
  "Đi đường chủ động, an tâm hơn": "Plan safer routes with confidence",
  "ĐỒNG HÀNH MỖI CHUYẾN ĐI": "A SAFER JOURNEY, EVERY TIME",
  "Chào bạn,": "Hello,",
  "sẵn sàng lên đường?": "ready to go?",
  "Theo dõi hành trình và nhận nhắc nhở về những vị trí từng ghi nhận ngập.": "Track your journey and get alerts for locations with historical flood records.",
  "Tạo chuyến mới": "New trip",
  "CHUYẾN ĐANG DIỄN RA": "TRIP IN PROGRESS",
  "Đang dùng GPS thiết bị": "Using device GPS",
  "Đang mô phỏng hành trình": "Simulating journey",
  "Chuyến đã tạo": "Trips created",
  "Chuyến hoàn tất": "Trips completed",
  "Nhắc nhở lịch sử": "Historical alerts",
  "Chuyến gần đây": "Recent trips",
  "Tiếp tục xem lại hành trình của bạn": "Pick up where you left off",
  "Tất cả": "See all",
  "Hoàn tất": "Completed",
  "Đang đi": "In progress",
  "Đã tạo": "Created",
  "Hành trình của bạn sẽ xuất hiện tại đây": "Your journeys will appear here",
  "Tạo chuyến đi đầu tiên để bắt đầu theo dõi.": "Create your first trip to get started.",
  "Tạo chuyến đầu tiên": "Create first trip",
  "Điểm xuất phát": "Starting point",
  "Điểm đến": "Destination",
  "Bước 1 trong 3": "Step 1 of 3",
  "Bước 2 trong 3": "Step 2 of 3",
  "Xác nhận": "Confirm",
  "Điểm đi": "Start",
  "Bạn sẽ bắt đầu": "Where would you like",
  "từ đâu?": "to start?",
  "Cho phép vị trí để lấy điểm xuất phát hiện tại, hoặc chọn một địa điểm thủ công.": "Use your current location or choose a starting point manually.",
  "Dùng vị trí hiện tại": "Use current location",
  "Lấy vị trí từ GPS của thiết bị": "Get your device location using GPS",
  "Đang lấy...": "Locating...",
  "Cho phép": "Allow",
  "CHƯA XÁC NHẬN ĐIỂM ĐI": "STARTING POINT NOT CONFIRMED",
  "Chọn điểm xuất phát thủ công": "Choose starting point manually",
  "Chọn địa điểm từ danh sách bản đồ": "Choose a place from the map list",
  "hoặc": "or",
  "Xác nhận điểm xuất phát": "Confirm starting point",
  "Vị trí nhận từ thiết bị": "Location from device",
  "ĐÃ XÁC ĐỊNH VỊ TRÍ": "LOCATION FOUND",
  "Đây có phải": "Is this your",
  "điểm bắt đầu?": "starting point?",
  "Kiểm tra vị trí trên bản đồ trước khi dùng làm điểm xuất phát.": "Check the map location before using it as your starting point.",
  "ĐIỂM XUẤT PHÁT": "STARTING POINT",
  "Vị trí hiện tại": "Current location",
  "Vị trí từ thiết bị": "Device location",
  "Xác nhận điểm xuất phát": "Confirm starting point",
  "Chọn vị trí khác": "Choose another location",
  "Bạn muốn": "Where would you",
  "đến đâu?": "like to go?",
  "Chọn điểm đến để hệ thống chuẩn bị tuyến đường.": "Choose a destination to plan your route.",
  "Chưa chọn điểm đi": "No starting point selected",
  "Chọn điểm đến": "Choose destination",
  "ĐỊA ĐIỂM GỢI Ý": "SUGGESTED PLACES",
  "Tìm địa điểm trên bản đồ": "Find a place on the map",
  "Tìm đường, khu vực hoặc địa điểm…": "Search roads, areas or places…",
  "SẴN SÀNG": "READY",
  "Xem lại": "Review",
  "thông tin chuyến": "trip details",
  "Kiểm tra điểm đi và điểm đến trước khi tạo hành trình.": "Review your start and destination before creating the trip.",
  "Xác nhận chuyến đi": "Confirm trip",
  "Đang chuẩn bị tuyến đường": "Preparing your route",
  "Đang tính tuyến đường phù hợp": "Finding a suitable route",
  "Tuyến đường đã sẵn sàng": "Your route is ready",
  "Bắt đầu theo dõi": "Start tracking",
  "Bạn muốn dùng": "Which GPS source",
  "nguồn GPS nào?": "would you like to use?",
  "Nguồn GPS sẽ được giữ cố định trong suốt chuyến đi.": "Your GPS source stays the same throughout the trip.",
  "GPS thiết bị": "Device GPS",
  "Mô phỏng": "Simulation",
  "Đang theo dõi": "Tracking",
  "ĐANG CHẠY": "ACTIVE",
  "KIỂM TRA GPS": "CHECK GPS",
  "GPS TRỰC TIẾP": "LIVE GPS",
  "GPS GIÁN ĐOẠN": "GPS SIGNAL INTERRUPTED",
  "Vị trí cập nhật từ thiết bị": "Location updates from your device",
  "Vị trí mô phỏng theo tim đường": "Simulated position along the road",
  "Đang chờ vị trí đầu tiên": "Waiting for first location",
  "Hãy bật GPS và cho phép trình duyệt truy cập vị trí.": "Turn on GPS and allow your browser to access your location.",
  "Đang xác định vị trí trên tuyến đường.": "Matching your location to the road.",
  "NHẮC NHỞ LỊCH SỬ": "HISTORICAL REMINDER",
  "Sắp đến vị trí từng ghi nhận ngập": "Approaching a location with a historical flood record",
  "Thông tin này không xác nhận tình trạng hiện tại.": "This information does not confirm current road conditions.",
  "CẦN LƯU Ý": "TAKE CARE",
  "Đoạn đường từng ghi nhận ngập": "Road section with a historical flood record",
  "Xác nhận khi bạn đã dừng xe an toàn.": "Confirm only when safely stopped.",
  "Xe đang chờ bạn xác nhận tình trạng đường.": "The simulation is waiting for your road-condition confirmation.",
  "Đã lưu phản hồi của bạn.": "Your feedback has been saved.",
  "Bạn có thể xác nhận khi đã dừng an toàn.": "You can confirm once safely stopped.",
  "Xác nhận": "Confirm",
  "Đang sử dụng": "Currently using",
  "GPS thiết bị · liên tục": "Device GPS · continuous",
  "Kết thúc chuyến": "End trip",
  "Lộ trình thay thế": "Alternative routes",
  "Tính từ vị trí hiện tại": "Calculated from current location",
  "GIỮ NGUYÊN ĐIỂM ĐẾN": "KEEP THE SAME DESTINATION",
  "Chọn đường": "Choose the",
  "bạn muốn đi": "route you want",
  "Đường xanh ngọc là tuyến đang đi. Đường cam là phương án đề xuất được tính lại từ vị trí hiện tại.": "The aqua line is your current route. The orange line is an alternative calculated from your current location.",
  "Vị trí GPS đã thay đổi. Cập nhật lại phương án trước khi chọn.": "Your GPS location has changed. Refresh the options before choosing.",
  "Cập nhật": "Refresh",
  "ĐANG SỬ DỤNG": "CURRENT ROUTE",
  "Quãng đường còn lại": "Distance remaining",
  "Thời gian tham khảo": "Estimated time",
  "Ghi nhận lịch sử": "Historical records",
  "Không có": "None",
  "Tiếp tục theo tuyến đang sử dụng.": "Continue on the current route.",
  "Bạn có thể giữ nguyên tuyến này.": "You can keep this route.",
  "ĐỀ XUẤT": "SUGGESTED",
  "Quãng đường": "Distance",
  "Tránh được": "Avoided",
  "Phương án được tính lại từ vị trí hiện tại.": "Route recalculated from your current location.",
  "Dùng tuyến này": "Use this route",
  "Chưa có tuyến thay thế phù hợp": "No suitable alternative route",
  "Hệ thống chưa tìm được đường khác đến cùng điểm đến.": "No other route to the same destination was found.",
  "Chưa xác minh được vị trí trên mạng đường. Chưa thể áp dụng tuyến thay thế.": "Your location has not been matched to the road network. An alternative route cannot be applied yet.",
  "Giữ tuyến hiện tại": "Keep current route",
  "Tổng kết chuyến đi": "Trip summary",
  "Hành trình đã kết thúc": "Your journey has ended",
  "ĐÃ HOÀN TẤT": "COMPLETED",
  "Đã kết thúc": "Trip ended",
  "Bạn đã đến điểm đến.": "You have arrived at your destination.",
  "Chuyến đi đã được kết thúc theo yêu cầu.": "The trip was ended at your request.",
  "Nguồn định vị": "Location source",
  "Vị trí đã ghi nhận": "Locations recorded",
  "Lần đổi tuyến": "Route changes",
  "Chuyến đi của bạn": "Your trips",
  "Các hành trình đã tạo": "Trips you've created",
  "Lịch sử": "History",
  "hành trình": "journeys",
  "Xem lại trạng thái và thông tin của từng chuyến.": "Review the status and details of each trip.",
  "Chưa có chuyến đi nào": "No trips yet",
  "Các hành trình bạn tạo sẽ xuất hiện ở đây.": "The trips you create will appear here.",
  "Chi tiết chuyến đi": "Trip details",
  "ĐÃ TẠO": "CREATED",
  "ĐANG DIỄN RA": "IN PROGRESS",
  "ĐIỂM ĐẾN": "DESTINATION",
  "Nguồn GPS": "GPS source",
  "Tuyến đang sử dụng": "Current route",
  "Cập nhật GPS": "GPS updates",
  "Quyết định lộ trình": "Route decisions",
  "Đã chọn tuyến thay thế": "Alternative route selected",
  "Chưa có phản hồi tình trạng đường trong chuyến đi này.": "No road-condition feedback was submitted during this trip.",
  "Chưa có quyết định đổi tuyến trong chuyến đi này.": "No route changes were made during this trip.",
  "Nhắc nhở trong chuyến": "Trip reminders",
  "Chuyến đi chưa ghi nhận nhắc nhở lịch sử.": "No historical reminders were recorded during this trip.",
  "Quay lại theo dõi": "Back to tracking",
  "Quay lại lịch sử": "Back to history",
  "Tùy chỉnh trải nghiệm của bạn": "Customize your experience",
  "Tùy chỉnh": "Customize",
  "ứng dụng": "your app",
  "Quản lý thông báo và quyền riêng tư.": "Manage notifications and privacy.",
  "Ngôn ngữ": "Language",
  "Ngôn ngữ hiển thị": "Display language",
  "Chọn ngôn ngữ hiển thị của ứng dụng.": "Choose the language used in the app.",
  "Tiếng Việt": "Vietnamese",
  "English": "English",
  "Giao diện": "Appearance",
  "Chọn giao diện": "Choose appearance",
  "Chọn giao diện phù hợp với môi trường sử dụng.": "Choose the appearance that works best for you.",
  "Sáng": "Light",
  "Tối": "Dark",
  "Theo thiết bị": "System",
  "Thông báo hành trình": "Trip notifications",
  "Nhắc nhở khi sắp đến vị trí cần lưu ý": "Remind me when approaching a location to watch",
  "Đang bật": "On",
  "Đang tắt": "Off",
  "Quyền vị trí": "Location permission",
  "GPS chỉ hoạt động khi bạn bắt đầu theo dõi chuyến đi": "GPS is used only when you start tracking a trip",
  "Bạn có thể bật hoặc thu hồi quyền vị trí trong cài đặt của trình duyệt. Khi kết thúc chuyến đi, ứng dụng sẽ dừng cập nhật GPS.": "You can grant or revoke location access in your browser settings. GPS updates stop when the trip ends.",
  "Thông tin bản đồ": "Map information",
  "Các lưu ý về ngập chỉ phản ánh dữ liệu đã ghi nhận trước đây. Tình trạng hiện tại cần được xác minh tại thời điểm di chuyển.": "Flood reminders reflect previously recorded information only. Current conditions must be verified at the time of travel.",
  "THÔNG TIN LỊCH SỬ": "HISTORICAL INFORMATION",
  "Vị trí từng ghi nhận ngập": "Location with a historical flood record",
  "Ngày ghi nhận": "Recorded date",
  "Nguồn tham khảo": "Source",
  "Theo hồ sơ sự kiện": "According to event record",
  "Bộ dữ liệu lịch sử ResilientLog": "ResilientLog historical dataset",
  "Thông tin này không khẳng định đường đang ngập, bị đóng hoặc bị hạn chế.": "This information does not mean the road is currently flooded, closed or restricted.",
  "Đã hiểu": "Got it",
  "Tuyến đang sử dụng": "Current route",
  "Vị trí có ghi nhận lịch sử": "Location with historical records",
  "Vị trí GPS hiện tại": "Current GPS location",
  "Đóng": "Close",
  "DEMO PREVIEW": "DEMO PREVIEW",
  "CONNECTED MODE": "CONNECTED MODE",
  "Thông tin bổ sung": "Optional details",
  "Không bắt buộc · chỉ lưu cùng phiên": "Optional · stored with this session only",
  "Loại phương tiện": "Vehicle type",
  "Nhóm hàng": "Cargo group",
  "Hai lựa chọn này chỉ là thông tin phiên, không được dùng để kết luận đường an toàn hoặc có thể đi qua.": "These are session details only. They are not used to infer road safety or passability.",
  "Môi trường chạy & kịch bản": "Runtime mode & scenarios",
  "Tham số phiên": "Session parameters",
  "Dùng điểm đi mẫu của kịch bản": "Use scenario sample origin",
  "Bước tiến trình Preview (%)": "Preview progress step (%)",
  "Bước GPS SIMULATED Connected (m)": "Connected SIMULATED GPS step (m)",
  "Ngưỡng lọc trùng Jaccard (0–1)": "Jaccard deduplication threshold (0–1)",
  "Tốc độ theo loại đường, Jaccard, debounce/cooldown và ngưỡng GPS chưa được Dataset chốt. Connected Mode chỉ sử dụng bộ CONFIG_SET đã đăng ký do backend trả về; các giá trị Preview không được xem là cấu hình chuẩn.": "Road-type speeds, Jaccard, debounce/cooldown and GPS thresholds are not finalized in the Dataset. Connected Mode uses a registered CONFIG_SET returned by the backend; Preview values are not authoritative.",
  "Connected Mode cần resolveConfig để lấy Config_Version và bộ tham số CONFIG_SET đã đăng ký. Chưa thể xác nhận phiên.": "Connected Mode requires resolveConfig to load a registered Config_Version and CONFIG_SET before confirming the session.",
  "Chưa đánh giá": "Not evaluated",
  "Đã đánh giá · không có khớp": "Evaluated · no match",
  "Bản xem trước minh họa": "Illustrative preview",
  "Chưa thể tạo tuyến": "Unable to create a route",
  "Chưa đủ kết quả đối chiếu toàn tuyến; không hiểu trạng thái này là NO_ALERT.": "Full-route evaluation is not available; this state must not be interpreted as NO_ALERT.",
  "Đã đối chiếu tuyến và chưa tìm thấy vị trí lịch sử đủ điều kiện.": "The route was evaluated and no eligible historical location was found.",
  "Dataset_Version": "Dataset version",
  "Config_Version": "Configuration version",
  "Parameter_Snapshot_ID": "Parameter snapshot ID",
};

function translateUiText(value, language) {
  if (language !== "en" || typeof value !== "string") return value;
  const trimmed = value.trim();
  const translated = EN_UI[trimmed];
  if (!translated) return value;
  const start = value.indexOf(trimmed);
  return `${value.slice(0, start)}${translated}${value.slice(start + trimmed.length)}`;
}

function localizeReactNode(node, language) {
  if (language !== "en" || node == null || typeof node === "boolean" || typeof node === "number") return node;
  if (typeof node === "string") return translateUiText(node, language);
  if (Array.isArray(node)) return node.map((child) => localizeReactNode(child, language));
  if (!React.isValidElement(node)) return node;
  const nextProps = {};
  for (const [key, value] of Object.entries(node.props || {})) {
    if (key === "children") nextProps.children = localizeReactNode(value, language);
    else if (["title", "subtitle", "sub", "label", "placeholder", "aria-label", "alt", "startLabel", "endLabel"].includes(key) && typeof value === "string") nextProps[key] = translateUiText(value, language);
    else nextProps[key] = value;
  }
  return React.cloneElement(node, nextProps);
}

function App() {
  const [screen, setScreen] = useState("home");
  const [tab, setTab] = useState("home");
  const [overlay, setOverlay] = useState(null);
  const [origin, setOrigin] = useState(null);
  const [destination, setDestination] = useState(null);
  const [originMode, setOriginMode] = useState(null);
  const [originGpsPreview, setOriginGpsPreview] = useState(null);
  const [originResolvedPreview, setOriginResolvedPreview] = useState(null);
  const [originGpsError, setOriginGpsError] = useState("");
  const [isLocatingOrigin, setIsLocatingOrigin] = useState(false);
  const [isStartingGps, setIsStartingGps] = useState(false);
  const [manualTarget, setManualTarget] = useState("origin");
  const [search, setSearch] = useState("");
  const [config, setConfig] = useState(DEFAULT_CONFIG);
  const [trip, setTrip] = useState(null);
  const tripRef = useRef(null);
  const [trips, setTrips] = useState([]);
  const [progress, setProgress] = useState(0);
  const [gpsPosition, setGpsPosition] = useState(null);
  const [gpsStatus, setGpsStatus] = useState("waiting");
  const [gpsMatchStatus, setGpsMatchStatus] = useState("unknown");
  const [gpsSampleCount, setGpsSampleCount] = useState(0);
  const [gpsLastUpdate, setGpsLastUpdate] = useState(null);
  const [alertState, setAlertState] = useState({ approach: false, onEdge: false });
  const alertStateRef = useRef({ approach: false, onEdge: false });
  const [candidateAtSample, setCandidateAtSample] = useState(null);
  const [candidateFresh, setCandidateFresh] = useState(false);
  const [routeComparisonSnapshot, setRouteComparisonSnapshot] = useState(null);
  const [routeComparison, setRouteComparison] = useState([]);
  const [toast, setToast] = useState("");
  const [endReason, setEndReason] = useState(null);
  const [tripNotifications, setTripNotifications] = useState(true);
  const [appMode, setAppMode] = useState(() => { try { return localStorage.getItem("resilientlog-mode") === "CONNECTED" ? "CONNECTED" : "PREVIEW"; } catch { return "PREVIEW"; } });
  const [selectedScenarioId, setSelectedScenarioId] = useState(() => { try { return localStorage.getItem("resilientlog-scenario") || "SC-01"; } catch { return "SC-01"; } });
  const [isEditingOd, setIsEditingOd] = useState(false);
  const [language, setLanguage] = useState(() => {
    try { return localStorage.getItem("resilientlog-language") === "en" ? "en" : "vi"; }
    catch { return "vi"; }
  });
  const [themeMode, setThemeMode] = useState(() => {
    try {
      const saved = localStorage.getItem("resilientlog-theme");
      return ["light", "dark", "system"].includes(saved) ? saved : "light";
    } catch { return "light"; }
  });
  const [systemPrefersDark, setSystemPrefersDark] = useState(() => {
    try { return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-color-scheme: dark)").matches; }
    catch { return false; }
  });
  const effectiveTheme = themeMode === "system" ? (systemPrefersDark ? "dark" : "light") : themeMode;
  const watchIdRef = useRef(null);
  const lastValidGpsRef = useRef(null);
  const staleGapReportedRef = useRef(false);
  const originRequestRef = useRef(false);
  // Synchronous guard prevents one extra simulated GPS tick while the Session is paused.
  const trackingPausedRef = useRef(false);
  const progressRef = useRef(0);
  const simulatedCursorRef = useRef(0);
  const gpsSampleInFlightRef = useRef(false);
  const gpsObservationSequenceRef = useRef(0);

  const activeRoute = useMemo(() => { const routes = getTripRoutes(trip); return routes.find((r) => r.id === trip?.activeRouteId) || routes[0] || { name: "Tuyến đang sử dụng", points: [] }; }, [trip?.routeOptions, trip?.activeRouteId]);
  const isRunning = trip?.status === "RUNNING";
  const isDeviceMode = trip?.gpsSource === "DEVICE";
  const latestPlace = useMemo(() => {
    if (!gpsPosition) return null;
    return gpsPosition;
  }, [gpsPosition]);

  const notify = (message, tone = "success") => {
    setToast({ message, tone, key: Date.now() });
    window.setTimeout(() => setToast(null), 3000);
  };

  useEffect(() => { tripRef.current = trip; }, [trip]);
  useEffect(() => { alertStateRef.current = alertState; }, [alertState]);

  useEffect(() => {
    try { localStorage.setItem("resilientlog-language", language); } catch { /* optional preference storage */ }
    if (typeof document !== "undefined") document.documentElement.lang = language;
  }, [language]);

  useEffect(() => {
    try { localStorage.setItem("resilientlog-theme", themeMode); } catch { /* optional preference storage */ }
  }, [themeMode]);

  useEffect(() => {
    try { localStorage.setItem("resilientlog-mode", appMode); localStorage.setItem("resilientlog-scenario", selectedScenarioId); } catch { /* optional */ }
  }, [appMode, selectedScenarioId]);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const update = (event) => setSystemPrefersDark(!!event.matches);
    setSystemPrefersDark(!!media.matches);
    if (media.addEventListener) media.addEventListener("change", update);
    else if (media.addListener) media.addListener(update);
    return () => {
      if (media.removeEventListener) media.removeEventListener("change", update);
      else if (media.removeListener) media.removeListener(update);
    };
  }, []);

  const saveTrips = (next) => {
    setTrips(next);
    try { localStorage.setItem("resilientlog-aqua-trips", JSON.stringify(next)); } catch { /* storage is optional in Figma Make */ }
  };

  useEffect(() => {
    try {
      const stored = localStorage.getItem("resilientlog-aqua-trips");
      if (stored) {
        const restored = JSON.parse(stored).map((item) => {
          const { roadConditionReports, roadCheckEvents, pendingRoadCheck, lastRoadCondition, ...clean } = item;
          return { ...clean, alerts: (clean.alerts || []).map((a) => ({ ...a, Alert_Type: null, Alert_State: null, Alert_Evaluation_Status: "NOT_EVALUATED", Persistence_Status: "LEGACY_DRAFT_NOT_A_DATABASE_RECORD" })) };
        });
        setTrips(restored);
        localStorage.setItem("resilientlog-aqua-trips", JSON.stringify(restored));
      }
    } catch { /* ignore invalid local draft */ }
  }, []);

  const patchTrip = (patch) => {
    const current = tripRef.current;
    if (!current) return;
    const delta = typeof patch === "function" ? patch(current) : patch;
    const now = Date.now();
    const persistedTransition = delta?._PersistedTransition || null;
    const safeDelta = { ...delta };
    delete safeDelta._PersistedTransition;
    const next = { ...current, ...safeDelta, updatedAt: now };
    let pendingTransition = null;
    if (persistedTransition?.Transition_ID && delta?.status && delta.status !== current.status) {
      next.SESSION_STATUS_TRANSITION_LOG = [...(current.SESSION_STATUS_TRANSITION_LOG || []), { ...persistedTransition, Persistence_Status: "PERSISTED" }];
      next.statusChangedAt = now;
    } else if (delta?.status && delta.status !== current.status) {
      const sourceEventByState = {
        "NEW>READY": "SESSION_CONFIRMED",
        "READY>RUNNING": "GPS_TRACKING_STARTED",
        "RUNNING>PAUSED": "SESSION_PAUSED",
        "PAUSED>RUNNING": "SESSION_RESUMED",
        "RUNNING>COMPLETED": "SESSION_COMPLETED",
        "PAUSED>COMPLETED": "SESSION_COMPLETED",
        "READY>NO_ROUTE": "NO_ROUTE",
        "NEW>NO_ROUTE": "NO_ROUTE",
      };
      const transitionBase = {
        Previous_Status: current.status || null,
        New_Status: delta.status,
        Source_Event: sourceEventByState[`${current.status || ""}>${delta.status}`] || "SESSION_STATUS_CHANGED",
        Reason: delta.pauseReason || delta.noRouteReason || delta.completionReason || null,
        Event_Timestamp: new Date(now).toISOString(),
        Elapsed_ms: Math.max(0, now - (current.statusChangedAt || current.createdAt || now)),
        Graph_Version: delta.Graph_Version || current.Graph_Version || null,
        Config_Version: delta.Config_Version || current.Config_Version || null,
      };
      pendingTransition = { ...transitionBase, Local_Transition_Key: uid("LOCAL"), Persistence_Status: next.Mode === "CONNECTED" ? "PENDING_BACKEND" : "LOCAL_PREVIEW_ONLY" };
      next.SESSION_STATUS_TRANSITION_LOG = [...(current.SESSION_STATUS_TRANSITION_LOG || []), pendingTransition];
      next.statusChangedAt = now;
    }
    tripRef.current = next;
    setTrip(next);
    setTrips((items) => {
      const updated = items.map((item) => item.id === next.id ? next : item);
      try { localStorage.setItem("resilientlog-aqua-trips", JSON.stringify(updated)); } catch { /* browser draft only */ }
      return updated;
    });
    if (pendingTransition && next.Mode === "CONNECTED") {
      const api = typeof window !== "undefined" ? window.ResilientLogAPI : null;
      if (typeof api?.recordSessionStatusTransition === "function") {
        Promise.resolve(api.recordSessionStatusTransition({ sessionId: next.id, transition: pendingTransition }))
          .then((result) => {
            const persisted = result?.transition || result?.Transition || null;
            if (!persisted?.Transition_ID) return;
            patchTrip((item) => ({ SESSION_STATUS_TRANSITION_LOG: (item.SESSION_STATUS_TRANSITION_LOG || []).map((entry) => entry.Local_Transition_Key === pendingTransition.Local_Transition_Key ? { ...persisted, Persistence_Status: "PERSISTED" } : entry) }));
          })
          .catch(() => patchTrip((item) => ({ SESSION_STATUS_TRANSITION_LOG: (item.SESSION_STATUS_TRANSITION_LOG || []).map((entry) => entry.Local_Transition_Key === pendingTransition.Local_Transition_Key ? { ...entry, Persistence_Status: "NOT_PERSISTED" } : entry) })));
      } else {
        patchTrip((item) => ({ SESSION_STATUS_TRANSITION_LOG: (item.SESSION_STATUS_TRANSITION_LOG || []).map((entry) => entry.Local_Transition_Key === pendingTransition.Local_Transition_Key ? { ...entry, Persistence_Status: "NOT_PERSISTED" } : entry) }));
      }
    }
  };

  const changeSessionStatus = async (newStatus, extra = {}, sourceEvent = null, reason = null) => {
    const current = tripRef.current || trip;
    if (!current) return false;
    if (current.status === newStatus) return true;
    if (current.Mode === "CONNECTED" || appMode === "CONNECTED") {
      const api = typeof window !== "undefined" ? window.ResilientLogAPI : null;
      if (typeof api?.transitionSessionStatus !== "function") {
        notify("Connected Mode thiếu transitionSessionStatus để cập nhật DELIVERY_SESSION và SESSION_STATUS_TRANSITION_LOG đồng thời.", "warning");
        return false;
      }
      try {
        const result = await api.transitionSessionStatus({
          sessionId: current.id,
          expectedPreviousStatus: current.status,
          newStatus,
          sourceEvent: sourceEvent || "SESSION_STATUS_CHANGED",
          reason: reason || null,
          gpsSourceType: current.GPS_Source_Type || null,
          graphVersion: current.Graph_Version || null,
          configVersion: current.Config_Version || null,
        });
        const persistedSession = result?.session || result?.Session || null;
        const transition = result?.transition || result?.Transition || null;
        if (result?.accepted !== true || !persistedSession || String(persistedSession.Session_ID) !== String(current.id) || persistedSession.Session_Status !== newStatus || !transition?.Transition_ID || String(transition.Session_ID) !== String(current.id) || transition.Previous_Status !== current.status || transition.New_Status !== newStatus || !transition.Graph_Version || !transition.Config_Version || String(transition.Graph_Version) !== String(current.Graph_Version || "") || String(transition.Config_Version) !== String(current.Config_Version || "")) {
          notify("Backend chưa xác nhận trạng thái phiên và transition log đã lưu đúng Session_ID. Không cập nhật trạng thái trên giao diện.", "warning");
          return false;
        }
        if (current.GPS_Source_Type && persistedSession.GPS_Source_Type !== current.GPS_Source_Type) {
          notify("Backend trả về GPS_Source_Type khác nguồn đã khóa. Từ chối thay đổi trạng thái.", "warning");
          return false;
        }
        patchTrip({ ...extra, status: newStatus, _PersistedTransition: transition });
        return true;
      } catch (error) {
        notify(error?.message || "Không thể ghi nhận chuyển trạng thái Session trên backend.", "warning");
        return false;
      }
    }
    patchTrip({ ...extra, status: newStatus });
    return true;
  };

  const clearDraft = () => {
    setOrigin(null);
    setDestination(null);
    setOriginMode(null);
    setOriginGpsPreview(null);
    setOriginResolvedPreview(null);
    setOriginGpsError("");
    setIsLocatingOrigin(false);
    setIsStartingGps(false);
    setProgress(0);
    progressRef.current = 0;
    trackingPausedRef.current = false;
    setGpsPosition(null);
    setGpsStatus("waiting");
    setGpsMatchStatus("unknown");
    setGpsSampleCount(0);
    setGpsLastUpdate(null);
    lastValidGpsRef.current = null;
    setAlertState({ approach: false, onEdge: false });
    alertStateRef.current = { approach: false, onEdge: false };
    setCandidateAtSample(null);
    setCandidateFresh(false);
    setRouteComparisonSnapshot(null);
    setRouteComparison([]);
    tripRef.current = null;
    setTrip(null);
    setEndReason(null);
    setIsEditingOd(false);
    setScreen("origin");
  };

  const pickDemoScenario = (scenarioId) => {
    const scenario = HISTORICAL_SCENARIOS[scenarioId];
    if (!scenario) return;
    setSelectedScenarioId(scenarioId);
    const startNode = scenario.startNodeIds?.[0];
    const matched = POINTS.find((p) => p.nodeId === String(startNode));
    if (matched) { setOrigin(matched); setOriginMode("MAP_MANUAL"); setDestination(null); setManualTarget("destination"); setScreen("destination"); notify(`${scenarioId}: đã nạp điểm đi mẫu. Hãy chọn điểm đến.`); }
    else { notify(`${scenarioId}: hãy chọn OD thủ công; kịch bản kết hợp không có một cặp OD duy nhất.`,"warning"); setScreen("origin"); }
  };

  const resolveOriginFromDevice = async (position) => {
    const coords = position.coords;
    const sample = {
      latitude: coords.latitude,
      longitude: coords.longitude,
      accuracy: Number.isFinite(coords.accuracy) ? coords.accuracy : null,
      timestamp: position.timestamp || Date.now(),
    };
    setOriginGpsPreview(sample);
    const adapter = typeof window !== "undefined" ? window.ResilientLogAPI : null;
    if (adapter && typeof adapter.resolveOrigin === "function") {
      try {
        const result = await adapter.resolveOrigin(sample);
        if (result?.verified === true && result?.unique === true && result?.nodeId != null) {
          const matched = POINTS.find((p) => String(p.nodeId) === String(result.nodeId)) || { key: `resolved-${result.nodeId}`, nodeId: String(result.nodeId), title: result.label || "Vị trí hiện tại", area: result.area || "Vị trí thiết bị", short: result.label || "Vị trí hiện tại", kind: "Node OSM" };
          setOriginResolvedPreview({ ...matched, title: result.label || matched.title, area: result.area || matched.area, selectionMethod: "DEVICE_GPS", gps: sample });
          setOriginGpsPreview(null);
          setOriginGpsError("");
          setScreen("origin-preview");
          return;
        }
        setOriginGpsError("Chưa thể xác nhận duy nhất vị trí này trên mạng đường. Bạn có thể chọn điểm xuất phát thủ công.");
      } catch {
        setOriginGpsError("Không thể đối chiếu vị trí với bản đồ đường. Hãy chọn điểm xuất phát thủ công.");
      }
    } else {
      setOriginGpsError("Chưa thể xác định điểm xuất phát từ vị trí này. Bạn có thể chọn địa điểm thủ công.");
    }
  };

  const requestOriginLocation = () => {
    if (!navigator.geolocation) {
      setOriginGpsError("Trình duyệt này chưa hỗ trợ định vị. Bạn có thể chọn điểm xuất phát thủ công.");
      return;
    }
    setIsLocatingOrigin(true);
    setOriginGpsPreview(null);
    setOriginResolvedPreview(null);
    setOriginGpsError("");
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        setIsLocatingOrigin(false);
        await resolveOriginFromDevice(position);
      },
      (error) => {
        setIsLocatingOrigin(false);
        const message = error?.code === 1
          ? "Bạn chưa cấp quyền vị trí. Hãy bật quyền định vị hoặc chọn điểm xuất phát thủ công."
          : error?.code === 3
            ? "Thiết bị chưa trả vị trí kịp thời. Hãy thử lại hoặc chọn điểm xuất phát thủ công."
            : "Chưa thể lấy vị trí từ thiết bị. Hãy thử lại hoặc chọn điểm xuất phát thủ công.";
        setOriginGpsError(message);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const startNewTrip = () => clearDraft();

  const selectManualOrigin = (point) => {
    setOrigin(point);
    setOriginMode("MAP_MANUAL");
    setOriginGpsPreview(null);
    setOriginResolvedPreview(null);
    setOriginGpsError("");
    setScreen("destination");
  };

  const confirmOriginGps = () => {
    if (!originResolvedPreview) return;
    setOrigin(originResolvedPreview);
    setOriginMode("DEVICE_GPS");
    setOriginResolvedPreview(null);
    setScreen("destination");
    notify("Đã xác nhận điểm xuất phát từ vị trí hiện tại.");
  };

  const selectDestination = async (point) => {
    if (origin?.key === point.key) { notify("Điểm đến cần khác điểm xuất phát.", "warning"); return; }
    if (selectedScenarioId === "SC-05") {
      const allowedPairs = new Set(["2242412994>5758104203", "5758104218>2242412982"]);
      const pair = `${origin?.nodeId}>${point?.nodeId}`;
      if (!allowedPairs.has(pair)) {
        notify("SC-05 có hai cụm một chiều tách biệt. Hãy chọn đúng cặp đầu–cuối của cùng một cụm.", "warning");
        return;
      }
    }
    setDestination(point);
    await createTrip(origin, point);
  };

  const createTrip = async (selectedOrigin = origin, selectedDestination = destination) => {
    if (!selectedOrigin?.nodeId || !selectedDestination?.nodeId || selectedOrigin.key === selectedDestination.key) {
      notify("Vui lòng chọn hai Node_ID hợp lệ trong danh sách đã chuẩn bị.", "warning"); return;
    }
    const editing = isEditingOd && tripRef.current && ["NEW", "READY", "NO_ROUTE"].includes(tripRef.current.status);
    const number = trips.length + 1;
    const current = tripRef.current;
    let persistedODTransition = null;
    if (isEditingOd && !editing) { notify("Chỉ được điều chỉnh OD trước khi Session chuyển sang RUNNING.", "warning"); return false; }
    if (editing && appMode === "CONNECTED") {
      const api = typeof window !== "undefined" ? window.ResilientLogAPI : null;
      if (typeof api?.updateSessionOD !== "function") { notify("Connected Mode thiếu updateSessionOD. Không thể xác nhận thay đổi OD trên DELIVERY_SESSION.", "warning"); return false; }
      try {
        const odVersion = Number(current.OD_Version || 1) + 1;
        const selectionMethod = selectedOrigin?.selectionMethod || originMode || current.Origin_Selection_Method || "MAP_MANUAL";
        const result = await api.updateSessionOD({
          sessionId: current.id,
          originNodeId: String(selectedOrigin.nodeId),
          destinationNodeId: String(selectedDestination.nodeId),
          odVersion,
          originSelectionMethod: selectionMethod,
          originGps: selectionMethod === "DEVICE_GPS" ? (selectedOrigin?.gps || current.originGps || null) : null,
        });
        const persisted = result?.session || result?.Session || null;
        const odTransition = result?.transition || result?.Transition || null;
        if (result?.accepted !== true || !persisted || String(persisted.Session_ID) !== String(current.id) || String(persisted.Origin_Node_ID) !== String(selectedOrigin.nodeId) || String(persisted.Destination_Node_ID) !== String(selectedDestination.nodeId) || Number(persisted.OD_Version) !== odVersion || persisted.Session_Status !== "NEW" || persisted.Confirmation_Status !== "PENDING" || (current.status !== "NEW" && (!odTransition?.Transition_ID || String(odTransition.Session_ID) !== String(current.id) || odTransition.Previous_Status !== current.status || odTransition.New_Status !== "NEW"))) {
          notify("Backend chưa xác nhận OD mới, trạng thái NEW/PENDING và transition trên đúng Session_ID. Giữ nguyên phiên hiện tại.", "warning"); return false;
        }
        persistedODTransition = odTransition || null;
      } catch (error) { notify(error?.message || "Không thể cập nhật OD trên backend.", "warning"); return false; }
    }
    const next = {
      ...(editing ? current : {}),
      id: editing ? current.id : uid("SES"),
      title: editing ? current.title : `Chuyến ${String(number).padStart(2, "0")}`,
      status: "NEW",
      origin: selectedOrigin, destination: selectedDestination,
      Origin_Node_ID: String(selectedOrigin.nodeId), Destination_Node_ID: String(selectedDestination.nodeId),
      originMethod: selectedOrigin?.selectionMethod || originMode || (editing ? current.Origin_Selection_Method : null) || "MAP_MANUAL",
      Origin_Selection_Method: selectedOrigin?.selectionMethod || originMode || (editing ? current.Origin_Selection_Method : null) || "MAP_MANUAL",
      originGps: selectedOrigin?.gps || null,
      Origin_GPS_Latitude: (selectedOrigin?.selectionMethod || originMode || current?.Origin_Selection_Method) === "DEVICE_GPS" ? (selectedOrigin?.gps?.latitude ?? null) : null,
      Origin_GPS_Longitude: (selectedOrigin?.selectionMethod || originMode || current?.Origin_Selection_Method) === "DEVICE_GPS" ? (selectedOrigin?.gps?.longitude ?? null) : null,
      Origin_GPS_Timestamp: (selectedOrigin?.selectionMethod || originMode || current?.Origin_Selection_Method) === "DEVICE_GPS" && selectedOrigin?.gps?.timestamp ? new Date(selectedOrigin.gps.timestamp).toISOString() : null,
      Origin_GPS_Accuracy_m: (selectedOrigin?.selectionMethod || originMode || current?.Origin_Selection_Method) === "DEVICE_GPS" ? (selectedOrigin?.gps?.accuracy ?? null) : null,
      Vehicle_Type: editing ? (current.Vehicle_Type || "") : "",
      Cargo_Group: editing ? (current.Cargo_Group || current.Cargo_Profile || "") : "",
      Mode: appMode, Scenario_ID: editing ? current.Scenario_ID : selectedScenarioId,
      OD_Version: editing ? (Number(current.OD_Version || 1) + 1) : 1,
      gpsSource: null, GPS_Source_Type: null,
      routeOptions: [], activeRouteId: null, baselineRouteId: null,
      decision: null, progress: 0, gpsSamples: 0, gpsTrail: [], alerts: [],
      routeDecisionEvents: [], handledHazardEdges: [], avoidEdgeIds: [],
      createdAt: editing ? current.createdAt : Date.now(), updatedAt: Date.now(),
      invalidatedRouteIds: editing ? [...(current.invalidatedRouteIds || []), ...(current.routeOptions || []).map((r) => r.id).filter(Boolean)] : [],
      Graph_Version: null, Dataset_Version: DATASET_VERSION, MapMatch_Rule_Version: null,
      Algorithm_Version: null, Config_Version: null,
      Config_Snapshot: { ...config },
      Parameter_Snapshot_ID: null,
      Parameter_Snapshot_Log: editing ? [...(current.Parameter_Snapshot_Log || [])] : [],
      Baseline_Route_ID: null, Active_Route_ID: null, Route_ID: null,
      Baseline_Route_Record: null, baselineRouteRecord: null,
      Candidate_Snapshot_ID: null, Alternative_Route_IDs: [], Last_Reroute_Run_ID: null,
      Last_Decision_Log: null, Current_GPS_Sample_ID: null, Current_Edge_ID: null,
      Current_Origin_Type: null, Matched_Node_ID: null, Current_Virtual_Origin_ID: null,
      Current_Edge_Offset_m: null, Current_Edge_Progress: null, Along_Route_Distance_m: null,
      Direction: null, Current_Route_Progress: null, Alert_Evaluation_Status: "NOT_EVALUATED",
      GPS_Step_No: 0,
      SESSION_STATUS_TRANSITION_LOG: editing ? [
        ...(current.SESSION_STATUS_TRANSITION_LOG || []),
        ...(current.status !== "NEW" ? [appMode === "CONNECTED" && persistedODTransition
          ? { ...persistedODTransition, Persistence_Status: "PERSISTED" }
          : { Previous_Status: current.status, New_Status: "NEW", Source_Event: "OD_CHANGED_BEFORE_RUNNING", Reason: "OD_Version incremented; prior route invalidated", Event_Timestamp: new Date().toISOString(), Elapsed_ms: 0, Graph_Version: current.Graph_Version || null, Config_Version: current.Config_Version || null, Persistence_Status: "LOCAL_PREVIEW_ONLY" }] : []),
      ] : [],
      OD_Change_Log: editing ? [...(current.OD_Change_Log || []), { OD_Version: Number(current.OD_Version || 1) + 1, Origin_Node_ID: String(selectedOrigin.nodeId), Destination_Node_ID: String(selectedDestination.nodeId), Changed_At: new Date().toISOString(), Local_Only: appMode === "PREVIEW" }] : [],
    };
    delete next._PersistedODTransition;
    if (!editing && appMode === "CONNECTED") {
      const api = typeof window !== "undefined" ? window.ResilientLogAPI : null;
      if (typeof api?.ensureSession !== "function") { notify("Connected Mode thiếu ensureSession. Không thể tạo DELIVERY_SESSION NEW.", "warning"); return false; }
      try {
        const ensured = await api.ensureSession({
          sessionId: next.id,
          originNodeId: next.Origin_Node_ID,
          destinationNodeId: next.Destination_Node_ID,
          odVersion: next.OD_Version,
          scenarioId: next.Scenario_ID,
          vehicleType: next.Vehicle_Type || null,
          cargoGroup: next.Cargo_Group || null,
          originSelectionMethod: next.Origin_Selection_Method,
          originGps: next.Origin_Selection_Method === "DEVICE_GPS" ? next.originGps : null,
          datasetVersion: DATASET_VERSION,
        });
        const persistedSession = ensured?.session || ensured?.Session || null;
        if (ensured?.accepted !== true || !persistedSession || String(persistedSession.Session_ID) !== String(next.id) || String(persistedSession.Origin_Node_ID) !== String(next.Origin_Node_ID) || String(persistedSession.Destination_Node_ID) !== String(next.Destination_Node_ID) || Number(persistedSession.OD_Version) !== Number(next.OD_Version) || persistedSession.Origin_Selection_Method !== next.Origin_Selection_Method || persistedSession.Session_Status !== "NEW" || persistedSession.Confirmation_Status !== "PENDING" || persistedSession.GPS_Source_Type != null) {
          notify("Backend chưa xác nhận DELIVERY_SESSION NEW/PENDING khớp Session_ID, OD và nguồn GPS chưa khóa. Không tạo phiên trên giao diện.", "warning"); return false;
        }
        next.Connected_Session_Persisted = true;
      } catch (error) { notify(error?.message || "Không thể tạo DELIVERY_SESSION trên backend.", "warning"); return false; }
    }
    tripRef.current = next; setTrip(next); setRouteComparison([]); setIsEditingOd(false);
    if (editing) saveTrips(trips.map((item) => item.id === next.id ? next : item));
    else saveTrips([next, ...trips]);
    setScreen("review-trip");
  };

  const confirmTrip = async () => {
    if (!trip?.Origin_Node_ID || !trip?.Destination_Node_ID) { notify("Thiếu Node_ID điểm đi hoặc điểm đến.", "warning"); return; }
    if (appMode === "PREVIEW") {
      patchTrip({ status: "READY", confirmedAt: Date.now(), Mode: appMode, Scenario_ID: selectedScenarioId, Dataset_Version: DATASET_VERSION, Config_Version: "PREVIEW_ONLY", Config_Snapshot: { ...config }, Parameter_Snapshot_ID: null });
      setScreen("calculating");
      return;
    }
    const api = typeof window !== "undefined" ? window.ResilientLogAPI : null;
    if (typeof api?.ensureSession !== "function" || typeof api?.resolveConfig !== "function") { notify("Connected Mode cần ensureSession và resolveConfig. Chưa thể xác nhận phiên hoặc tự nhận Session đã lưu.", "warning"); return; }
    try {
      if (!trip.Connected_Session_Persisted) {
        const ensured = await api.ensureSession({
          sessionId: trip.id,
          originNodeId: trip.Origin_Node_ID,
          destinationNodeId: trip.Destination_Node_ID,
          odVersion: Number(trip.OD_Version || 1),
          scenarioId: trip.Scenario_ID || selectedScenarioId,
          vehicleType: trip.Vehicle_Type || null,
          cargoGroup: trip.Cargo_Group || null,
          originSelectionMethod: trip.Origin_Selection_Method,
          originGps: trip.Origin_Selection_Method === "DEVICE_GPS" ? trip.originGps : null,
          datasetVersion: DATASET_VERSION,
        });
        const persistedSession = ensured?.session || ensured?.Session || null;
        if (ensured?.accepted !== true || !persistedSession || String(persistedSession.Session_ID) !== String(trip.id) || String(persistedSession.Origin_Node_ID) !== String(trip.Origin_Node_ID) || String(persistedSession.Destination_Node_ID) !== String(trip.Destination_Node_ID) || Number(persistedSession.OD_Version) !== Number(trip.OD_Version || 1) || persistedSession.Origin_Selection_Method !== trip.Origin_Selection_Method || persistedSession.Session_Status !== "NEW" || persistedSession.Confirmation_Status !== "PENDING" || persistedSession.GPS_Source_Type != null) {
          notify("Backend chưa xác nhận DELIVERY_SESSION NEW khớp OD/OD_Version/Origin_Selection_Method. Chưa chuyển sang READY.", "warning"); return;
        }
        patchTrip({ Connected_Session_Persisted: true });
      }
      const resolved = await api.resolveConfig({
        sessionId: trip.id,
        requestedConfig: { ...config },
        datasetVersion: DATASET_VERSION,
        scenarioId: trip.Scenario_ID || selectedScenarioId,
        originNodeId: trip.Origin_Node_ID,
        destinationNodeId: trip.Destination_Node_ID,
      });
      const parameterSnapshotId = resolved?.parameterSnapshotId || resolved?.Parameter_Snapshot_ID;
      const readySession = resolved?.session || resolved?.Session || null;
      const readyTransition = resolved?.transition || resolved?.Transition || null;
      if (!resolved?.configVersion || !resolved?.configSnapshot || !resolved?.algorithmVersion || !resolved?.mapMatchRuleVersion || !resolved?.graphVersion || !resolved?.datasetVersion || !parameterSnapshotId || !readySession || !readyTransition?.Transition_ID) {
        notify("Backend chưa trả đủ CONFIG_SET, PARAMETER_SNAPSHOT đã lưu và xác nhận chuyển NEW → READY.", "warning"); return;
      }
      if (String(readySession.Session_ID) !== String(trip.id) || readySession.Session_Status !== "READY" || readySession.Confirmation_Status !== "CONFIRMED" || String(readySession.Graph_Version || resolved.graphVersion) !== String(resolved.graphVersion) || readyTransition.Previous_Status !== "NEW" || readyTransition.New_Status !== "READY" || String(readyTransition.Session_ID) !== String(trip.id) || String(readyTransition.Graph_Version || "") !== String(resolved.graphVersion) || String(readyTransition.Config_Version || "") !== String(resolved.configVersion)) {
        notify("Backend chưa xác nhận DELIVERY_SESSION READY/CONFIRMED và transition NEW → READY đúng Session_ID.", "warning"); return;
      }
      const requiredSnapshotValues = ["GPS_Accuracy_Threshold_m", "GPS_Sample_Max_Age_s", "Warning_Distance_m", "GPS_Update_Interval_s", "Step_Distance_m", "Yen_K", "Jaccard_Threshold", "Cost_Config_ID", "Ranking_Rule_ID"];
      const missingSnapshotValues = requiredSnapshotValues.filter((key) => resolved.configSnapshot[key] == null || resolved.configSnapshot[key] === "");
      if (missingSnapshotValues.length) { notify(`CONFIG_SET/Config_Snapshot thiếu trường bắt buộc: ${missingSnapshotValues.join(", ")}.`, "warning"); return; }
      if (!(Number(resolved.configSnapshot.GPS_Accuracy_Threshold_m) >= 0) || !(Number(resolved.configSnapshot.GPS_Sample_Max_Age_s) > 0) || !(Number(resolved.configSnapshot.Warning_Distance_m) > 0) || !(Number(resolved.configSnapshot.GPS_Update_Interval_s) > 0) || !(Number(resolved.configSnapshot.Step_Distance_m) > 0) || !(Number(resolved.configSnapshot.Yen_K) >= 1 && Number(resolved.configSnapshot.Yen_K) <= 3) || !(Number(resolved.configSnapshot.Jaccard_Threshold) >= 0 && Number(resolved.configSnapshot.Jaccard_Threshold) <= 1)) {
        notify("CONFIG_SET có tham số ngoài miền hợp lệ. Chưa thể xác nhận phiên.", "warning"); return;
      }
      const resolvedDatasetVersion = String(resolved.datasetVersion);
      patchTrip({ status: "READY", confirmedAt: Date.now(), Mode: appMode, Scenario_ID: trip.Scenario_ID || selectedScenarioId, Graph_Version: String(resolved.graphVersion), Config_Version: String(resolved.configVersion), Config_Snapshot: resolved.configSnapshot, Algorithm_Version: String(resolved.algorithmVersion), MapMatch_Rule_Version: String(resolved.mapMatchRuleVersion), Dataset_Version: resolvedDatasetVersion, Parameter_Snapshot_ID: String(parameterSnapshotId), _PersistedTransition: readyTransition });
      setScreen("calculating");
    } catch (error) { notify(error?.message || "Không thể tải bộ cấu hình Connected Mode.", "warning"); }
  };

  useEffect(() => {
    if (screen !== "calculating" || trip?.status !== "READY") return undefined;
    let cancelled = false;
    const calculate = async () => {
      if (appMode === "PREVIEW") {
        const route = buildPreviewRoutes()[0];
        if (cancelled) return;
        patchTrip({ status: "READY", routeOptions: [route], activeRouteId: route.id, baselineRouteId: route.id, baselineStatus: "PREVIEW_ONLY", Graph_Version: null, Route_ID: null });
        setProgress(0); progressRef.current = 0; setScreen("route-ready");
        return;
      }
      const api = typeof window !== "undefined" ? window.ResilientLogAPI : null;
      if (typeof api?.routeBaseDijkstra !== "function") {
        patchTrip({ routeOptions: [], activeRouteId: null, baselineRouteId: null, noRouteReason: "GRAPHML_OR_DIJKSTRA_ADAPTER_MISSING", baselineStatus: "NOT_EVALUATED" });
        setScreen("route-ready");
        notify("Connected Mode chưa có GraphML/Dijkstra adapter. Không tạo tuyến giả và không gán Session_Status=NO_ROUTE.", "warning");
        return;
      }
      try {
        const sessionConfig = trip.Config_Snapshot || config;
        const result = await api.routeBaseDijkstra({ sessionId: trip.id, originNodeId: trip.Origin_Node_ID, destinationNodeId: trip.Destination_Node_ID, scenarioId: trip.Scenario_ID, graphVersion: trip.Graph_Version, datasetVersion: trip.Dataset_Version, configVersion: trip.Config_Version, parameterSnapshotId: trip.Parameter_Snapshot_ID, config: sessionConfig });
        const raw = result?.route;
        if (cancelled) return;
        if (result?.status === "NO_ROUTE" || result?.routeStatus === "NO_ROUTE") {
          if (String(result.graphVersion || "") !== String(trip.Graph_Version || "")) { patchTrip({ noRouteReason: "NO_ROUTE_RESULT_GRAPH_VERSION_MISMATCH", baselineStatus: "NOT_EVALUATED" }); setScreen("route-ready"); notify("Kết quả NO_ROUTE không khớp Graph_Version của Session; không cập nhật trạng thái.", "warning"); return; }
          await changeSessionStatus("NO_ROUTE", { noRouteReason: result.reason || "NO_ROUTE", routeOptions: [], activeRouteId: null, baselineRouteId: null }, "NO_ROUTE", result.reason || "NO_ROUTE");
          setScreen("route-ready"); notify("Không tìm thấy tuyến cơ sở hợp lệ. Session được đánh dấu NO_ROUTE nếu backend đã ghi nhận.", "warning"); return;
        }
        if (!raw?.routeId || String(result.graphVersion || "") !== String(trip.Graph_Version || "") || !Array.isArray(raw.geometry) || raw.geometry.length < 2 || geometryToCanvasPoints(raw.geometry).length < 2 || !Array.isArray(raw.edgeIds) || !raw.edgeIds.length || !Array.isArray(raw.nodeIds) || raw.nodeIds.length < 2 || !result.graphVersion || !result.datasetVersion || !result.mapMatchRuleVersion || !result.algorithmVersion || !result.configVersion || !(result.parameterSnapshotId || result.Parameter_Snapshot_ID || trip.Parameter_Snapshot_ID) || !["NODE", "MID_EDGE"].includes(raw.originType || "NODE") || String(raw.destinationNodeId || raw.Destination_Node_ID || trip.Destination_Node_ID) !== String(trip.Destination_Node_ID)) {
          patchTrip({ noRouteReason: "INVALID_DIJKSTRA_RESULT_OR_MISSING_VERSIONS", routeOptions: [], baselineStatus: "NOT_EVALUATED" });
          setScreen("route-ready"); notify("Connected Mode chưa trả đủ tuyến và metadata phiên bản cần thiết để tái lập; chưa kết luận NO_ROUTE.", "warning"); return;
        }
        let historicalEdges = [];
        let historicalExposureStatus = "NOT_EVALUATED";
        if (typeof api.evaluateRouteExposure === "function") {
          try {
            const exposure = await api.evaluateRouteExposure({ sessionId: trip.id, routeId: raw.routeId, edgeIds: raw.edgeIds.map(String), scenarioId: trip.Scenario_ID, graphVersion: result.graphVersion, datasetVersion: result.datasetVersion, configVersion: trip.Config_Version, parameterSnapshotId: result.parameterSnapshotId || trip.Parameter_Snapshot_ID, config: trip.Config_Snapshot || config });
            if (exposure?.evaluationStatus === "EVALUATED" && Array.isArray(exposure.historicalEdges)) { historicalEdges = exposure.historicalEdges; historicalExposureStatus = "EVALUATED"; }
          } catch { historicalExposureStatus = "NOT_EVALUATED"; }
        }
        const route = { id: raw.routeId, name: "Tuyến cơ sở Dijkstra", type: "current", Route_Kind: "BASELINE", Origin_Type: raw.originType || "NODE", Origin_Node_ID: raw.originNodeId || trip.Origin_Node_ID, Origin_Virtual_Origin_ID: raw.originVirtualOriginId || null, Destination_Node_ID: String(raw.destinationNodeId || trip.Destination_Node_ID), nodeIds: raw.nodeIds.map(String), edgeIds: raw.edgeIds.map(String), geometry: raw.geometry, points: geometryToCanvasPoints(raw.geometry), distance: Number.isFinite(raw.distanceKm) ? raw.distanceKm : null, km: Number.isFinite(raw.distanceKm) ? raw.distanceKm : null, minutes: Number.isFinite(raw.durationMinutes) ? raw.durationMinutes : null, historicalEdges, historicalExposureStatus, historicalMarkers: [], previewOnly: false };
        const baselineParameterSnapshotId = result.parameterSnapshotId || result.Parameter_Snapshot_ID || trip.Parameter_Snapshot_ID;
        patchTrip({ status: "READY", routeOptions: [route], activeRouteId: route.id, baselineRouteId: route.id, Baseline_Route_ID: raw.routeId, Baseline_Route_Record: route, Route_ID: raw.routeId, Active_Route_ID: raw.routeId, Graph_Version: result.graphVersion, Dataset_Version: result.datasetVersion, MapMatch_Rule_Version: result.mapMatchRuleVersion, Algorithm_Version: result.algorithmVersion, Config_Version: result.configVersion, Parameter_Snapshot_ID: baselineParameterSnapshotId, baselineStatus: "CALCULATED", historicalExposureStatus });
        setProgress(0); progressRef.current = 0; setScreen("route-ready");
      } catch (error) {
        if (cancelled) return;
        patchTrip({ routeOptions: [], noRouteReason: "DIJKSTRA_FAILED", baselineStatus: "NOT_EVALUATED" });
        setScreen("route-ready"); notify(error?.message || "Không thể tính tuyến cơ sở; chưa kết luận NO_ROUTE.", "warning");
      }
    };
    calculate();
    return () => { cancelled = true; };
  }, [screen, trip?.id, trip?.status, appMode]);

  const lockAndStartTracking = async (source) => {
    if (appMode === "PREVIEW" && source === "DEVICE") { notify("GPS thiết bị cần Connected Mode và dịch vụ GraphML/map-match.", "warning"); return; }
    const currentTrip = tripRef.current || trip;
    if (appMode === "CONNECTED" && !currentTrip?.Connected_Session_Persisted) { notify("Session chưa được xác nhận lưu trong DELIVERY_SESSION.", "warning"); return; }
    if (appMode === "CONNECTED" && source === "SIMULATED" && !getTripRoutes(currentTrip)[0]?.geometry) { notify("Connected Mode cần tuyến GraphML có geometry để mô phỏng GPS.", "warning"); return; }
    if (appMode === "CONNECTED" && source === "SIMULATED" && !(Number(currentTrip?.Config_Snapshot?.Step_Distance_m) > 0)) { notify("Connected SIMULATED cần Step_Distance_m đã được cấu hình trong CONFIG_SET.", "warning"); return; }

    let persistedTransition = null;
    if (appMode === "CONNECTED") {
      const api = typeof window !== "undefined" ? window.ResilientLogAPI : null;
      if (typeof api?.startSessionTracking !== "function") { notify("Connected Mode thiếu startSessionTracking để khóa nguồn GPS và chuyển Session sang RUNNING an toàn.", "warning"); return; }
      setIsStartingGps(true);
      try {
        const result = await api.startSessionTracking({ sessionId: currentTrip.id, gpsSourceType: source });
        const persistedSession = result?.session || result?.Session || null;
        persistedTransition = result?.transition || result?.Transition || null;
        if (result?.accepted !== true || !persistedSession || String(persistedSession.Session_ID) !== String(currentTrip.id) || persistedSession.GPS_Source_Type !== source || persistedSession.Session_Status !== "RUNNING" || persistedSession.Confirmation_Status !== "CONFIRMED" || !persistedTransition?.Transition_ID || String(persistedTransition.Session_ID) !== String(currentTrip.id) || persistedTransition.Previous_Status !== "READY" || persistedTransition.New_Status !== "RUNNING" || String(persistedTransition.Graph_Version || "") !== String(currentTrip.Graph_Version || "") || String(persistedTransition.Config_Version || "") !== String(currentTrip.Config_Version || "")) {
          setIsStartingGps(false);
          notify("Backend chưa xác nhận khóa nguồn GPS và chuyển trạng thái RUNNING. Không bắt đầu thu thập.", "warning"); return;
        }
      } catch (error) { setIsStartingGps(false); notify(error?.message || "Không thể khóa nguồn GPS trên backend.", "warning"); return; }
    }

    progressRef.current = 0; simulatedCursorRef.current = 0; gpsObservationSequenceRef.current = 0; trackingPausedRef.current = false; setProgress(0);
    setGpsPosition(null); setGpsStatus(source === "DEVICE" ? "waiting" : "connecting"); setGpsMatchStatus("unknown");
    setGpsSampleCount(0); setGpsLastUpdate(null); lastValidGpsRef.current = null; staleGapReportedRef.current = false;
    setAlertState({ approach: false, onEdge: false }); alertStateRef.current = { approach: false, onEdge: false };
    setCandidateAtSample(null); setCandidateFresh(false); setRouteComparisonSnapshot(null);
    patchTrip({ status: "RUNNING", gpsSource: source, GPS_Source_Type: source, sourceLockedAt: new Date().toISOString(), startedAt: new Date().toISOString(), decision: null, progress: 0, gpsSamples: 0, GPS_Step_No: 0, gpsTrail: [], alerts: [], routeDecisionEvents: [], handledHazardEdges: [], avoidEdgeIds: [], activeHazardEdgeId: null, activeHazardEdgeIds: [], previewEventStep: 0, Alert_Evaluation_Status: "NOT_EVALUATED", Current_GPS_Sample_ID: null, Latest_GPS_MapMatch_Status: null, Current_Edge_ID: null, Current_Origin_Type: null, Matched_Node_ID: null, Current_Virtual_Origin_ID: null, Current_Edge_Offset_m: null, Current_Edge_Progress: null, Along_Route_Distance_m: null, Direction: null, Current_Route_Progress: null, _PersistedTransition: persistedTransition });
    setIsStartingGps(false);
    setScreen("tracking");
  };

  const beginTracking = (source) => {
    if (!trip || trip.status !== "READY" || isStartingGps) return;
    if (appMode === "PREVIEW" && source !== "SIMULATED") { notify("Demo Preview chỉ chạy GPS mô phỏng. Chọn Connected Mode để dùng GPS thiết bị.", "warning"); return; }
    if (source === "SIMULATED") { void lockAndStartTracking("SIMULATED"); return; }
    if (!navigator.geolocation) { notify("Trình duyệt chưa hỗ trợ GPS thiết bị.", "warning"); return; }
    // The Session becomes RUNNING before watchPosition begins collecting device coordinates (NFR04).
    setIsStartingGps(true);
    void lockAndStartTracking("DEVICE").then(() => {
      if (tripRef.current?.status === "RUNNING" && tripRef.current?.GPS_Source_Type === "DEVICE") notify("Đang chờ GPS thiết bị. Nguồn DEVICE đã được khóa cho phiên.");
    });
  };

  const finishTrip = async (reason = "USER_ENDED") => {
    const current = tripRef.current || trip;
    if (!current) return false;
    const completedAt = Date.now();
    const wasPaused = trackingPausedRef.current;
    trackingPausedRef.current = true;
    const ok = await changeSessionStatus("COMPLETED", { completedAt, completionReason: reason, gpsSamples: current.gpsSamples ?? gpsSampleCount, completedGpsSource: current.GPS_Source_Type || current.gpsSource, Route_ID: current.activeRouteId || current.Route_ID || null }, "SESSION_COMPLETED", reason);
    if (!ok) { trackingPausedRef.current = wasPaused; return false; }
    setEndReason(reason);
    setOverlay(null); setScreen("complete");
    return true;
  };

  const pauseTrip = async () => {
    trackingPausedRef.current = true;
    const ok = await changeSessionStatus("PAUSED", { pausedAt: Date.now() }, "SESSION_PAUSED", "USER_PAUSE");
    if (!ok) { trackingPausedRef.current = false; return false; }
    setGpsStatus("waiting"); notify("Đã tạm dừng theo dõi."); return true;
  };
  const resumeTrip = async () => {
    if (!trip || trip.status !== "PAUSED") return false;
    const ok = await changeSessionStatus("RUNNING", { resumedAt: Date.now() }, "SESSION_RESUMED", "USER_RESUME");
    if (!ok) return false;
    trackingPausedRef.current = false; notify("Tiếp tục cùng Session_ID và nguồn GPS đã khóa."); return true;
  };

  const updateTripProgress = (value) => {
    progressRef.current = value;
    setProgress(value);
    patchTrip({ progress: value, gpsSamples: gpsSampleCount });
  };

  const processAcceptedGpsSampleCore = async (sample, source) => {
    const current = tripRef.current || trip;
    if (!current || current.status !== "RUNNING" || current.GPS_Source_Type !== source) return;
    const observationSequence = Number(sample.observationSequence || 0);
    setCandidateFresh(false);
    const receivedAt = sample.receivedAt || Date.now();
    const stepNo = Number(current.GPS_Step_No || 0) + 1;
    const common = {
      Session_ID: current.id,
      Step_No: stepNo,
      Route_ID: current.activeRouteId || null,
      Graph_Version: current.Graph_Version || null,
      Source_Type: source,
      Sample_Timestamp: new Date(sample.timestamp || Date.now()).toISOString(),
      Latitude: sample.latitude,
      Longitude: sample.longitude,
      Accuracy_m: sample.accuracy ?? null,
      Received_At: new Date(receivedAt).toISOString(),
      MapMatch_Rule_Version: current.MapMatch_Rule_Version || null,
      ...(source === "SIMULATED" ? {
        GPS_Sim_Timestamp: new Date(sample.timestamp || Date.now()).toISOString(),
        GPS_Sim_Lat: sample.latitude,
        GPS_Sim_Lon: sample.longitude,
      } : {
        GPS_Sim_Timestamp: null,
        GPS_Sim_Lat: null,
        GPS_Sim_Lon: null,
      }),
    };

    if (appMode === "PREVIEW") {
      const previewLog = { ...common, GPS_Sample_ID: null, GPS_MapMatch_Status: null, Alert_Evaluation_Status: "NOT_EVALUATED", Alert_Type: null, Alert_State: null, Preview_Only: true, Persistence_Status: "LOCAL_PREVIEW_ONLY" };
      setGpsSampleCount((n) => n + 1);
      patchTrip((item) => ({ gpsTrail: [...(item.gpsTrail || []).slice(-1499), previewLog], gpsSamples: (item.gpsSamples || 0) + 1, GPS_Step_No: stepNo, Alert_Evaluation_Status: "NOT_EVALUATED" }));
      setGpsMatchStatus("unknown");
      return;
    }

    const api = typeof window !== "undefined" ? window.ResilientLogAPI : null;
    const sessionConfig = current.Config_Snapshot || config;
    if (typeof api?.mapMatchGps !== "function") {
      setGpsMatchStatus("unknown");
      patchTrip((item) => ({ Latest_GPS_MapMatch_Status: "UNMATCHED", Alert_Evaluation_Status: "NOT_EVALUATED", gpsTrail: [...(item.gpsTrail || []).slice(-1499), { ...common, GPS_MapMatch_Status: "UNMATCHED", Alert_Evaluation_Status: "NOT_EVALUATED", Alert_Type: null, Alert_State: null, Persistence_Status: "NOT_PERSISTED" }] }));
      notify("Thiếu map-match adapter. Mẫu này không được xem là đã lưu hoặc đủ điều kiện cảnh báo.", "warning");
      return;
    }

    let matchResult;
    try {
      matchResult = await api.mapMatchGps({ sessionId: current.id, sample: common, activeRouteId: current.activeRouteId, graphVersion: current.Graph_Version, configVersion: current.Config_Version, parameterSnapshotId: current.Parameter_Snapshot_ID, config: sessionConfig });
    } catch (error) {
      setGpsMatchStatus("unknown");
      patchTrip((item) => ({ Latest_GPS_MapMatch_Status: "UNMATCHED", Alert_Evaluation_Status: "NOT_EVALUATED", gpsTrail: [...(item.gpsTrail || []).slice(-1499), { ...common, GPS_MapMatch_Status: "UNMATCHED", MapMatch_Error: String(error?.message || "MAP_MATCH_FAILED"), Alert_Evaluation_Status: "NOT_EVALUATED", Alert_Type: null, Alert_State: null, Persistence_Status: "NOT_PERSISTED" }] }));
      return;
    }

    const persistedSample = matchResult?.gpsSample || matchResult?.sample || matchResult || {};
    const sampleId = persistedSample.GPS_Sample_ID || persistedSample.gpsSampleId || matchResult?.GPS_Sample_ID || matchResult?.sourceGpsSampleId || null;
    const mapStatus = persistedSample.GPS_MapMatch_Status || persistedSample.gpsMapMatchStatus || matchResult?.GPS_MapMatch_Status || matchResult?.status || "UNMATCHED";
    const allowedStatuses = ["VERIFIED", "LOW_CONFIDENCE", "UNMATCHED"];
    const structurallyValid = mapStatus === "UNMATCHED"
      ? persistedSample.Current_Origin_Type == null && persistedSample.Matched_Node_ID == null && persistedSample.Current_Edge_ID == null
      : (persistedSample.Current_Origin_Type === "NODE" && !!persistedSample.Matched_Node_ID && !persistedSample.Current_Edge_ID)
        || (persistedSample.Current_Origin_Type === "MID_EDGE" && !!persistedSample.Current_Edge_ID && !persistedSample.Matched_Node_ID);

    if (!sampleId || !allowedStatuses.includes(mapStatus) || !structurallyValid) {
      setGpsMatchStatus(mapStatus === "LOW_CONFIDENCE" ? "low-confidence" : "unmatched");
      patchTrip((item) => ({ Latest_GPS_MapMatch_Status: allowedStatuses.includes(mapStatus) ? mapStatus : "UNMATCHED", Alert_Evaluation_Status: "NOT_EVALUATED", gpsTrail: [...(item.gpsTrail || []).slice(-1499), { ...common, GPS_MapMatch_Status: allowedStatuses.includes(mapStatus) ? mapStatus : "UNMATCHED", Alert_Evaluation_Status: "NOT_EVALUATED", Alert_Type: null, Alert_State: null, Persistence_Status: "INVALID_BACKEND_SAMPLE_RESULT" }] }));
      notify("Map-match chưa trả GPS_SAMPLE có ID và cấu trúc NODE/MID_EDGE/UNMATCHED hợp lệ. Không cập nhật vị trí hay cảnh báo.", "warning");
      return;
    }

    const sampleLog = {
      ...common,
      ...persistedSample,
      GPS_Sample_ID: sampleId,
      Session_ID: current.id,
      Step_No: persistedSample.Step_No ?? stepNo,
      Route_ID: persistedSample.Route_ID || current.activeRouteId || null,
      Graph_Version: persistedSample.Graph_Version || current.Graph_Version,
      Source_Type: source,
      Sample_Timestamp: persistedSample.Sample_Timestamp || common.Sample_Timestamp,
      Latitude: persistedSample.Latitude ?? sample.latitude,
      Longitude: persistedSample.Longitude ?? sample.longitude,
      Accuracy_m: persistedSample.Accuracy_m ?? sample.accuracy ?? null,
      Received_At: persistedSample.Received_At || common.Received_At,
      GPS_MapMatch_Status: mapStatus,
      Alert_Evaluation_Status: "NOT_EVALUATED",
      Alert_Type: null,
      Alert_State: null,
      Persistence_Status: "PERSISTED",
    };
    const isVerified = mapStatus === "VERIFIED";
    if (observationSequence > 0 && observationSequence !== gpsObservationSequenceRef.current) {
      // A newer raw sample arrived while this map-match request was in flight.
      // Keep the persisted GPS_SAMPLE in the audit trail, but never let an older
      // response overwrite the newest GPS quality state or trigger an alert/reroute.
      const supersededLog = { ...sampleLog, Alert_Evaluation_Status: "NOT_EVALUATED", Alert_Type: null, Alert_State: null, Superseded_By_Newer_Sample: true, Persistence_Status: "PERSISTED" };
      setGpsSampleCount((n) => n + 1);
      setGpsMatchStatus("unmatched");
      patchTrip((item) => ({ gpsTrail: [...(item.gpsTrail || []).slice(-1499), supersededLog], gpsSamples: (item.gpsSamples || 0) + 1, GPS_Step_No: sampleLog.Step_No, Alert_Evaluation_Status: "NOT_EVALUATED", lastEvaluationReview: "Sample map-match đã hoàn tất sau khi có quan sát GPS mới hơn; không dùng để cảnh báo hoặc reroute." }));
      return;
    }
    setGpsSampleCount((n) => n + 1);
    setGpsMatchStatus(isVerified ? "verified" : mapStatus === "LOW_CONFIDENCE" ? "low-confidence" : "unmatched");
    if (!isVerified) setGpsStatus(mapStatus === "LOW_CONFIDENCE" ? "weak" : "unavailable");
    patchTrip((item) => ({
      gpsTrail: [...(item.gpsTrail || []).slice(-1499), sampleLog],
      gpsSamples: (item.gpsSamples || 0) + 1,
      GPS_Step_No: sampleLog.Step_No,
      Latest_GPS_MapMatch_Status: mapStatus,
      lastGpsAt: sampleLog.Sample_Timestamp,
      ...(isVerified ? {
        Current_GPS_Sample_ID: sampleId,
        Current_Origin_Type: sampleLog.Current_Origin_Type,
        Matched_Node_ID: sampleLog.Matched_Node_ID || null,
        Current_Edge_ID: sampleLog.Current_Edge_ID || null,
        Current_Edge_Offset_m: Number.isFinite(sampleLog.Offset_m) ? sampleLog.Offset_m : null,
        Current_Edge_Progress: Number.isFinite(sampleLog.Progress) ? sampleLog.Progress : null,
        Along_Route_Distance_m: Number.isFinite(sampleLog.Along_Route_Distance_m) ? sampleLog.Along_Route_Distance_m : null,
        Direction: sampleLog.Direction || null,
        Current_Virtual_Origin_ID: matchResult?.virtualOrigin?.Virtual_Origin_ID || matchResult?.Virtual_Origin_ID || persistedSample.Virtual_Origin_ID || null,
        MapMatch_Confidence: sampleLog.MapMatch_Confidence ?? null,
      } : {}),
      Alert_Evaluation_Status: "NOT_EVALUATED",
    }));

    // Only a verified map-match can update the accepted marker/current route position.
    if (isVerified) {
      const acceptedPoint = { latitude: sampleLog.Latitude, longitude: sampleLog.Longitude, accuracy: sampleLog.Accuracy_m, timestamp: Date.parse(sampleLog.Sample_Timestamp), receivedAt: Date.parse(sampleLog.Received_At) };
      lastValidGpsRef.current = acceptedPoint;
      setGpsPosition(acceptedPoint);
      setGpsStatus("good");
      const activeRoute = getTripRoutes(current).find((route) => route.id === current.activeRouteId) || getTripRoutes(current)[0];
      const routeLengthM = Number.isFinite(activeRoute?.distance) ? activeRoute.distance * 1000 : null;
      if (Number.isFinite(sampleLog.Along_Route_Distance_m) && routeLengthM > 0) {
        const acceptedProgress = Math.max(0, Math.min(100, (sampleLog.Along_Route_Distance_m / routeLengthM) * 100));
        progressRef.current = acceptedProgress;
        setProgress(acceptedProgress);
      }
    }

    if (matchResult?.reachedDestination === true && isVerified) { await finishTrip("ARRIVED_AT_DESTINATION"); return; }
    if (typeof api.evaluateHistorical !== "function") {
      patchTrip({ Alert_Evaluation_Status: "NOT_EVALUATED", lastEvaluationReview: "Thiếu historical evaluator." });
      return;
    }

    try {
      // Low-confidence / unmatched samples are still evaluated as NOT_EVALUATED by the service,
      // so the alert log records why no alert was produced. They never trigger rerouting.
      const evaluation = await api.evaluateHistorical({
        sessionId: current.id,
        gpsSample: sampleLog,
        matchedEdge: isVerified ? sampleLog : null,
        gpsMapMatchStatus: mapStatus,
        routeId: current.activeRouteId,
        warningDistance: sessionConfig.Warning_Distance_m,
        scenarioId: current.Scenario_ID,
        configVersion: current.Config_Version,
        parameterSnapshotId: current.Parameter_Snapshot_ID,
        config: sessionConfig,
      });
      const alertLog = evaluation?.alertLog || evaluation?.Alert_Log || null;
      if (!alertLog?.Alert_Log_ID || String(alertLog.Session_ID) !== String(current.id) || String(alertLog.GPS_Sample_ID) !== String(sampleId)) {
        patchTrip({ Alert_Evaluation_Status: "NOT_EVALUATED", lastEvaluationReview: "Backend chưa trả ALERT_LOG đã lưu kèm Alert_Log_ID/Session_ID/GPS_Sample_ID." });
        return;
      }
      const evaluationStatus = alertLog.Alert_Evaluation_Status;
      const alertStateValue = alertLog.Alert_State ?? null;
      const alertTypeValue = alertLog.Alert_Type ?? null;
      const deliveryStatus = alertLog.Alert_Delivery_Status;
      const validNotEvaluated = evaluationStatus === "NOT_EVALUATED" && alertStateValue == null && alertTypeValue == null && deliveryStatus === "NOT_SENT" && !!alertLog.Review_Message;
      const validNoAlert = evaluationStatus === "EVALUATED" && alertStateValue === "NO_ALERT" && alertTypeValue == null && deliveryStatus === "NOT_SENT";
      const requiredWarningText = "từng ghi nhận ngập – hiện trạng hiện tại chưa xác minh";
      const alertTextIsCompliant = String(alertLog.Alert_Text || "").toLocaleLowerCase("vi").includes(requiredWarningText);
      const validHistoricalAlert = evaluationStatus === "EVALUATED" && ["APPROACHING_HISTORICAL_EDGE", "ON_HISTORICAL_EDGE"].includes(alertStateValue) && alertTypeValue === "HISTORICAL" && ["SENT", "SUPPRESSED_DUPLICATE"].includes(deliveryStatus) && alertTextIsCompliant;
      if (!(validNotEvaluated || validNoAlert || validHistoricalAlert)) {
        patchTrip({ Alert_Evaluation_Status: "NOT_EVALUATED", lastEvaluationReview: "ALERT_LOG không thỏa CHECK của Logical/Physical Schema." });
        return;
      }
      patchTrip((item) => {
        const logs = [...(item.gpsTrail || [])];
        for (let i = logs.length - 1; i >= 0; i--) {
          if (logs[i].GPS_Sample_ID === sampleId) { logs[i] = { ...logs[i], Alert_Evaluation_Status: evaluationStatus, Alert_State: alertStateValue, Alert_Type: alertTypeValue, Alert_Log_ID: alertLog.Alert_Log_ID }; break; }
        }
        return {
          gpsTrail: logs,
          Alert_Evaluation_Status: evaluationStatus,
          Last_Alert_State: alertStateValue,
          Last_Alert_Log_ID: alertLog.Alert_Log_ID,
          lastEvaluationAt: alertLog.Created_At || new Date().toISOString(),
          alertEvaluationLogs: [...(item.alertEvaluationLogs || []), alertLog],
          Last_Reroute_Trigger_ID: evaluation.rerouteTriggerId || evaluation.Reroute_Trigger_ID || null,
        };
      });
      // Only a newly sent historical alert starts the decision flow; duplicate suppression does not reopen it.
      if (validHistoricalAlert && deliveryStatus === "SENT" && isVerified) {
        const hazard = {
          edgeId: alertLog.Edge_ID || null,
          scenarioId: current.Scenario_ID || null,
          location: alertLog.Alert_Text || HISTORICAL_SCENARIOS[current.Scenario_ID]?.name || "Vị trí lịch sử",
          sourceDate: alertLog.Source_Date || null,
          alertLog,
          rerouteTriggerId: evaluation.rerouteTriggerId || evaluation.Reroute_Trigger_ID || null,
        };
        triggerHistoricalAlert(alertStateValue, alertLog.Alert_Distance_m, hazard, "EVALUATED", false);
      }
    } catch (error) {
      patchTrip({ Alert_Evaluation_Status: "NOT_EVALUATED", lastEvaluationReview: String(error?.message || "HISTORICAL_EVALUATION_FAILED") });
    }
  };

  const processAcceptedGpsSample = async (sample, source) => {
    if (gpsSampleInFlightRef.current) return false;
    gpsSampleInFlightRef.current = true;
    try {
      await processAcceptedGpsSampleCore(sample, source);
      return true;
    } finally {
      gpsSampleInFlightRef.current = false;
    }
  };

  // DEVICE source: a single watch stream for the active Session_ID.
  useEffect(() => {
    if (!trip || trip.status !== "RUNNING" || trip.GPS_Source_Type !== "DEVICE") return undefined;
    if (!navigator.geolocation) { setGpsStatus("unavailable"); return undefined; }
    let active = true;
    const sessionConfig = trip.Config_Snapshot || config;
    const maxAgeSeconds = Number(sessionConfig.gpsMaxAge ?? sessionConfig.GPS_Sample_Max_Age_s);
    const staleTimer = Number.isFinite(maxAgeSeconds) && maxAgeSeconds > 0 ? window.setInterval(() => {
      const last=lastValidGpsRef.current;
      if (last && Date.now()-(last.receivedAt||last.timestamp)>maxAgeSeconds*1000) {
        setGpsStatus("stale");
        if (!staleGapReportedRef.current) {
          staleGapReportedRef.current = true;
          patchTrip((item)=>({Latest_GPS_MapMatch_Status:"UNMATCHED",Alert_Evaluation_Status:"NOT_EVALUATED",gpsTrail:[...(item.gpsTrail||[]).slice(-1499),{Source_Type:"DEVICE",Gap_Event_Type:"GPS_STALE_GAP",Last_Valid_Sample_Timestamp:new Date(last.timestamp).toISOString(),Gap_Detected_At:new Date().toISOString(),GPS_MapMatch_Status:"UNMATCHED",Alert_Evaluation_Status:"NOT_EVALUATED",Alert_Type:null,Alert_State:null,Persistence_Status:"LOCAL_GAP_EVENT"}]}));
        }
      }
    }, 2500) : null;
    const watchId = navigator.geolocation.watchPosition(async (position) => {
      if (!active || trackingPausedRef.current) return;
      const c=position.coords||{}, now=Date.now();
      const observationSequence = ++gpsObservationSequenceRef.current;
      const sample={latitude:Number(c.latitude),longitude:Number(c.longitude),accuracy:Number.isFinite(c.accuracy)?Number(c.accuracy):null,timestamp:position.timestamp||now,receivedAt:now,observationSequence};
      const age=Math.max(0,(now-sample.timestamp)/1000);
      const valid=Number.isFinite(sample.latitude)&&Number.isFinite(sample.longitude)&&Math.abs(sample.latitude)<=90&&Math.abs(sample.longitude)<=180;
      const sessionConfig = tripRef.current?.Config_Snapshot || config;
      const accuracyRaw = sessionConfig.gpsAccuracyLimit ?? sessionConfig.GPS_Accuracy_Threshold_m;
      const maxAgeRaw = sessionConfig.gpsMaxAge ?? sessionConfig.GPS_Sample_Max_Age_s;
      const accuracyLimit = accuracyRaw == null || accuracyRaw === "" ? NaN : Number(accuracyRaw);
      const maxAge = maxAgeRaw == null || maxAgeRaw === "" ? NaN : Number(maxAgeRaw);
      const accurate=!Number.isFinite(accuracyLimit)||sample.accuracy==null||sample.accuracy<=accuracyLimit;
      const stale=Number.isFinite(maxAge)&&maxAge>0&&age>maxAge;
      setGpsLastUpdate(now);
      setIsStartingGps(false);
      if (!valid||stale||!accurate) { setIsStartingGps(false); setGpsSampleCount((n)=>n+1); setGpsStatus(!valid?"weak":stale?"stale":"weak"); setGpsMatchStatus("unmatched"); setCandidateFresh(false); patchTrip((item)=>({Latest_GPS_MapMatch_Status:"UNMATCHED",Alert_Evaluation_Status:"NOT_EVALUATED",gpsTrail:[...(item.gpsTrail||[]).slice(-1499),{Source_Type:"DEVICE",Latitude:sample.latitude,Longitude:sample.longitude,Accuracy_m:sample.accuracy,Sample_Timestamp:new Date(sample.timestamp).toISOString(),GPS_MapMatch_Status:"UNMATCHED",Alert_Evaluation_Status:"NOT_EVALUATED",Alert_Type:null,Alert_State:null,Persistence_Status:"QUALITY_REJECTED_LOCAL"}]})); return; }
      if (gpsSampleInFlightRef.current) { setGpsStatus("weak"); setGpsMatchStatus("unmatched"); setCandidateFresh(false); patchTrip((item)=>({Latest_GPS_MapMatch_Status:"UNMATCHED",Alert_Evaluation_Status:"NOT_EVALUATED",gpsTrail:[...(item.gpsTrail||[]).slice(-1499),{Source_Type:"DEVICE",Latitude:sample.latitude,Longitude:sample.longitude,Accuracy_m:sample.accuracy,Sample_Timestamp:new Date(sample.timestamp).toISOString(),GPS_MapMatch_Status:"UNMATCHED",Alert_Evaluation_Status:"NOT_EVALUATED",Alert_Type:null,Alert_State:null,Superseded_While_MapMatch_Pending:true,Persistence_Status:"NOT_PERSISTED"}]})); return; }
      staleGapReportedRef.current=false;
      setGpsStatus("connecting");
      await processAcceptedGpsSample(sample,"DEVICE");
    }, (error)=>{
      setIsStartingGps(false);
      setGpsStatus(error?.code===1?"permission":error?.code===3?"stale":"unavailable");
      if (error?.code === 1) { void changeSessionStatus("PAUSED", { pauseReason: "LOCATION_PERMISSION_DENIED", pausedAt: Date.now() }, "SESSION_PAUSED", "LOCATION_PERMISSION_DENIED").then((ok) => { trackingPausedRef.current = ok; if (ok) notify("Bạn chưa cấp quyền vị trí. Phiên đã tạm dừng; nguồn DEVICE vẫn được khóa.", "warning"); }); }
    }, {enableHighAccuracy:true,maximumAge:1000,timeout:15000});
    watchIdRef.current=watchId;
    return ()=>{active=false;if(staleTimer!==null)window.clearInterval(staleTimer);if(watchId!=null)navigator.geolocation.clearWatch(watchId);watchIdRef.current=null;};
  }, [trip?.id, trip?.status, trip?.GPS_Source_Type, trip?.Config_Snapshot, appMode]);

  // SIMULATED source: Preview runs a clearly labelled script; Connected interpolates the backend GraphML route geometry.
  useEffect(() => {
    if (!trip || trip.status !== "RUNNING" || trip.GPS_Source_Type !== "SIMULATED" || trackingPausedRef.current || screen === "route-options") return undefined;
    const timer=window.setInterval(async()=>{
      const current=tripRef.current;
      if (!current || current.status!=="RUNNING" || trackingPausedRef.current || screen==="route-options" || gpsSampleInFlightRef.current) return;
      const route=getTripRoutes(current).find((r)=>r.id===current.activeRouteId)||getTripRoutes(current)[0];
      const sessionConfig = current.Config_Snapshot || config;
      let progressIncrement = Number(sessionConfig.simulatedStep ?? config.simulatedStep) || 2.5;
      if (appMode === "CONNECTED") {
        const geometry = route?.geometry || [];
        const rad = (v) => v * Math.PI / 180;
        const haversine = (a,b) => { const dLat=rad(b.latitude-a.latitude), dLon=rad(b.longitude-a.longitude); const x=Math.sin(dLat/2)**2+Math.cos(rad(a.latitude))*Math.cos(rad(b.latitude))*Math.sin(dLon/2)**2; return 6371000*2*Math.atan2(Math.sqrt(x),Math.sqrt(1-x)); };
        const coords = geometry.map((p)=>Array.isArray(p)?{latitude:Number(p[1]),longitude:Number(p[0])}:{latitude:Number(p.latitude),longitude:Number(p.longitude)});
        const totalMeters = coords.slice(1).reduce((sum,p,i)=>sum+haversine(coords[i],p),0);
        const stepMeters = Number(sessionConfig.simulatedStepDistanceM ?? sessionConfig.Step_Distance_m);
        if (!(totalMeters > 0) || !(stepMeters > 0)) { void changeSessionStatus("PAUSED", { pauseReason: "SIMULATED_STEP_CONFIG_MISSING", pausedAt: Date.now() }, "SESSION_PAUSED", "SIMULATED_STEP_CONFIG_MISSING").then((ok) => { trackingPausedRef.current = ok; }); notify("Thiếu geometry hoặc Step_Distance_m hợp lệ; yêu cầu tạm dừng mô phỏng.","warning"); return; }
        progressIncrement = (stepMeters / totalMeters) * 100;
      }
      const cursor = appMode === "CONNECTED" ? simulatedCursorRef.current : progressRef.current;
      const next=Math.min(100,cursor+progressIncrement);
      if (appMode === "PREVIEW") {
        progressRef.current=next; setProgress(next);
        const step=Number(current.previewEventStep||0);
        const scenario=HISTORICAL_SCENARIOS[current.Scenario_ID||selectedScenarioId];
        const previewSample={latitude:null,longitude:null,accuracy:null,timestamp:Date.now(),receivedAt:Date.now(),previewProgress:next};
        patchTrip((item)=>({progress:next,gpsSamples:(item.gpsSamples||0)+1,gpsTrail:[...(item.gpsTrail||[]).slice(-1499),{Source_Type:"SIMULATED",Sample_Timestamp:new Date(previewSample.timestamp).toISOString(),Step_No:(item.GPS_Step_No||0)+1,Progress:next,Alert_Evaluation_Status:"NOT_EVALUATED",Alert_Type:null,Alert_State:null,Preview_Demo:true,Persistence_Status:"LOCAL_PREVIEW_ONLY"}],GPS_Step_No:(item.GPS_Step_No||0)+1}));
        if (scenario && step===0 && next>=35) { patchTrip({previewEventStep:1}); triggerHistoricalAlert("APPROACHING_HISTORICAL_EDGE",scenario.note?300:null,{scenarioId:current.Scenario_ID,location:scenario.name,previewEdgeIds:scenario.edgeIds},"NOT_EVALUATED",true); return; }
        if (scenario && step===1 && next>=48) { patchTrip({previewEventStep:2}); triggerHistoricalAlert("ON_HISTORICAL_EDGE",0,{scenarioId:current.Scenario_ID,location:scenario.name,previewEdgeIds:scenario.edgeIds},"NOT_EVALUATED",true); return; }
        if (next>=100) await finishTrip("ARRIVED_AT_DESTINATION");
        return;
      }
      simulatedCursorRef.current=next;
      const geo=interpolateRouteGeometry(route?.geometry,next/100);
      if (!geo) { void changeSessionStatus("PAUSED", { pauseReason: "SIMULATED_ROUTE_GEOMETRY_MISSING", pausedAt: Date.now() }, "SESSION_PAUSED", "SIMULATED_ROUTE_GEOMETRY_MISSING").then((ok) => { trackingPausedRef.current = ok; }); notify("Không có geometry hợp lệ để sinh GPS mô phỏng trong Connected Mode; yêu cầu tạm dừng.","warning"); return; }
      const sample={...geo,accuracy:null,timestamp:Date.now(),receivedAt:Date.now(),progressPercent:next,observationSequence:++gpsObservationSequenceRef.current};
      setGpsStatus("connecting");setGpsLastUpdate(sample.receivedAt);
      patchTrip({progress:next});
      await processAcceptedGpsSample(sample,"SIMULATED");
      if (next>=100 && tripRef.current?.status==="RUNNING") await finishTrip("ARRIVED_AT_DESTINATION");
    }, appMode === "CONNECTED"
      ? Math.max(100, Number((trip.Config_Snapshot || {}).GPS_Update_Interval_s) * 1000)
      : (Number((trip.Config_Snapshot || config).simulatedInterval) || config.simulatedInterval));
    return ()=>window.clearInterval(timer);
  }, [trip?.id,trip?.status,trip?.GPS_Source_Type,trip?.activeRouteId,trip?.Config_Snapshot,screen,config.simulatedInterval,config.simulatedStep,appMode,selectedScenarioId]);

  function triggerHistoricalAlert(state, distance, historicalEdge = null, evaluationStatus = "EVALUATED", previewOnly = false) {
    const isApproach = state === "APPROACHING_HISTORICAL_EDGE";
    const key = isApproach ? "approach" : "onEdge";
    if (!previewOnly && alertStateRef.current[key]) return;
    const next = { ...alertStateRef.current, [key]: true };
    alertStateRef.current = next; setAlertState(next);
    const current = tripRef.current || trip;
    const scenario = historicalEdge?.scenarioId ? HISTORICAL_SCENARIOS[historicalEdge.scenarioId] : null;
    const persisted = historicalEdge?.alertLog || null;
    const alert = previewOnly ? {
      Alert_Log_ID: null,
      Session_ID: current?.id || null,
      GPS_Sample_ID: null,
      Alert_Evaluation_Status: "NOT_EVALUATED",
      Alert_State: null,
      Alert_Type: null,
      Alert_Delivery_Status: "NOT_SENT",
      Preview_Demo_State: state,
      Preview_Only: true,
      Created_At: new Date().toISOString(),
      Scenario_ID: historicalEdge?.scenarioId || current?.Scenario_ID || null,
      Candidate_Edge_IDs: historicalEdge?.previewEdgeIds || [],
      title: isApproach ? "Sắp đến vị trí từng ghi nhận ngập" : "Vị trí minh họa trên đoạn từng ghi nhận ngập",
      Alert_Text: "Từng ghi nhận ngập – hiện trạng hiện tại chưa xác minh.",
      Persistence_Status: "LOCAL_PREVIEW_ONLY",
    } : persisted ? {
      ...persisted,
      title: isApproach ? "Sắp đến vị trí từng ghi nhận ngập" : "Đang ở vị trí từng ghi nhận ngập",
      text: persisted.Alert_Text || "Từng ghi nhận ngập – hiện trạng hiện tại chưa xác minh.",
      createdAt: persisted.Created_At || new Date().toISOString(),
    } : null;
    if (!alert) return;
    patchTrip((item) => ({
      alerts: [...(item.alerts || []), alert],
      Last_Alert_Log_ID: alert.Alert_Log_ID || null,
      Last_Alert_State: alert.Alert_State || alert.Preview_Demo_State || null,
      activeHazardEdgeId: previewOnly ? null : (alert.Edge_ID || null),
      activeHazardScenarioId: previewOnly ? (historicalEdge?.scenarioId || current?.Scenario_ID || null) : current?.Scenario_ID || null,
      Last_Reroute_Trigger_ID: historicalEdge?.rerouteTriggerId || null,
    }));
    if (tripNotifications) notify(isApproach ? "Sắp đến vị trí từng ghi nhận ngập." : "Đã vào vị trí có ghi nhận ngập lịch sử.", "warning");
    setCandidateFresh(false); setRouteComparisonSnapshot(null); setRouteComparison([]);
    // Only a sent alert backed by a verified sample opens automatic reroute comparison.
    Promise.resolve().then(() => openRouteOptions({ previewOnly }));
  }

  const openRouteOptions = async ({ previewOnly = false } = {}) => {
    const current = tripRef.current || trip;
    if (!current) return false;
    if (appMode === "PREVIEW" || previewOnly) {
      const route = getTripRoutes(current).find((r) => r.id === current.activeRouteId) || getTripRoutes(current)[0] || buildPreviewRoutes()[0];
      const nowPoint = pointAtProgress(route.points || PREVIEW_PATHS.current, progressRef.current / 100);
      const currentRemaining = makePreviewRoute("PREVIEW-CURRENT-REMAINING", "Tuyến hiện tại (minh họa)", "current", [nowPoint, ...(route.points || PREVIEW_PATHS.current).slice(1)], "Minh họa đoạn còn lại; không phải geometry OSM/GraphML.");
      const alt1 = makePreviewRoute("PREVIEW-ALT-01", "Phương án minh họa 1", "alternative", [nowPoint, ...PREVIEW_PATHS.alternative1.slice(1)], "Chỉ minh họa thao tác chọn tuyến; chưa chạy Yen trên GraphML.");
      const alt2 = makePreviewRoute("PREVIEW-ALT-02", "Phương án minh họa 2", "alternative", [nowPoint, ...PREVIEW_PATHS.alternative2.slice(1)], "Chỉ minh họa thao tác chọn tuyến; chưa chạy Yen trên GraphML.");
      setRouteComparison([currentRemaining, alt1, alt2]);
      setCandidateAtSample(gpsSampleCount); setCandidateFresh(true);
      setRouteComparisonSnapshot({ mode: "PREVIEW", snapshotId: null, sourceGpsSampleId: null, rerouteRunId: null, parameterSnapshotId: null, createdAt: Date.now(), progress: progressRef.current });
      patchTrip({ lastRerouteStatus: "PREVIEW_ONLY", Alternative_Route_IDs: [] });
      setOverlay(null); setScreen("route-options"); return true;
    }

    const api = typeof window !== "undefined" ? window.ResilientLogAPI : null;
    if (typeof api?.findAlternativeRoutes !== "function") { patchTrip({ lastRerouteStatus: "NOT_EVALUATED" }); notify("Connected Mode chưa có Yen adapter. Giữ tuyến hiện tại; không tự tạo tuyến thay thế.", "warning"); return false; }
    const sampleId = current.Current_GPS_Sample_ID;
    const latest = lastValidGpsRef.current;
    const currentOriginValid = current.Current_Origin_Type === "NODE"
      ? !!current.Matched_Node_ID && !current.Current_Edge_ID
      : current.Current_Origin_Type === "MID_EDGE"
        ? !!current.Current_Edge_ID && !!current.Current_Virtual_Origin_ID && !current.Matched_Node_ID
        : false;
    const freshnessSeconds = Number((current.Config_Snapshot || config).GPS_Sample_Max_Age_s ?? (current.Config_Snapshot || config).gpsMaxAge);
    const latestAgeSeconds = latest ? Math.max(0, (Date.now() - (latest.receivedAt || latest.timestamp)) / 1000) : Infinity;
    if (!latest || !sampleId || !currentOriginValid || current.Latest_GPS_MapMatch_Status !== "VERIFIED" || (Number.isFinite(freshnessSeconds) && freshnessSeconds > 0 && latestAgeSeconds > freshnessSeconds)) {
      patchTrip({ lastRerouteStatus: "NOT_EVALUATED" }); notify("Thiếu GPS_SAMPLE VERIFIED còn mới hoặc điểm xuất phát NODE/MID_EDGE hợp lệ. Chưa thể tính Yen.", "warning"); return false;
    }
    try {
      const sessionConfig = current.Config_Snapshot || config;
      if (typeof api.getEligibleHistoricalEdges !== "function") { patchTrip({ lastRerouteStatus: "NOT_EVALUATED" }); notify("Thiếu eligibility-gate adapter cho lịch sử. Không tạo tuyến tránh.", "warning"); return false; }
      const eligibility = await api.getEligibleHistoricalEdges({ scenarioId: current.Scenario_ID, graphVersion: current.Graph_Version, datasetVersion: current.Dataset_Version, configVersion: current.Config_Version, config: sessionConfig });
      const eligibleEdgeIds = eligibility?.evaluationStatus === "EVALUATED" && Array.isArray(eligibility.edgeIds) ? [...new Set(eligibility.edgeIds.map(String))] : [];
      if (!eligibleEdgeIds.length) { patchTrip({ lastRerouteStatus: "NOT_EVALUATED" }); notify("Chưa có Edge_ID qua đầy đủ eligibility gate; giữ tuyến hiện tại.", "warning"); return false; }

      const result = await api.findAlternativeRoutes({
        sessionId: current.id,
        algorithm: "YEN",
        k: Math.min(3, Math.max(1, Number(sessionConfig.Yen_K ?? sessionConfig.yenK) || 3)),
        originCurrentPosition: {
          GPS_Sample_ID: sampleId,
          Latitude: latest.latitude,
          Longitude: latest.longitude,
          Current_Origin_Type: current.Current_Origin_Type,
          Current_Origin_Node_ID: current.Current_Origin_Type === "NODE" ? current.Matched_Node_ID : null,
          Current_Origin_Virtual_Origin_ID: current.Current_Origin_Type === "MID_EDGE" ? current.Current_Virtual_Origin_ID : null,
          Matched_Node_ID: current.Matched_Node_ID || null,
          Current_Edge_ID: current.Current_Edge_ID || null,
          Direction: current.Direction || null,
          Offset_m: current.Current_Edge_Offset_m ?? null,
          Progress: current.Current_Edge_Progress ?? null,
          Along_Route_Distance_m: current.Along_Route_Distance_m ?? null,
          Origin_Virtual_Origin_ID: current.Current_Virtual_Origin_ID || null,
        },
        destinationNodeId: current.Destination_Node_ID,
        graphVersion: current.Graph_Version,
        eligibleHistoricalEdgeIds: eligibleEdgeIds,
        rerouteTriggerId: current.Last_Reroute_Trigger_ID || null,
        configVersion: current.Config_Version,
        config: sessionConfig,
      });
      const base = result?.currentRoute;
      const alternatives = Array.isArray(result?.routes) ? result.routes : [];
      const rerouteRunId = result?.rerouteRunId || result?.Reroute_Run_ID;
      const parameterSnapshotId = result?.parameterSnapshotId || result?.Parameter_Snapshot_ID;
      const snapshotId = result?.snapshotId || result?.Snapshot_ID;
      const sourceGpsSampleId = result?.sourceGpsSampleId || result?.GPS_Sample_ID;
      if (!base?.routeId || !rerouteRunId || !parameterSnapshotId || !snapshotId || !sourceGpsSampleId || String(sourceGpsSampleId) !== String(sampleId) || result?.candidateFresh !== true) {
        notify("Yen chưa trả đủ REROUTE_RUN, PARAMETER_SNAPSHOT, CANDIDATE_SNAPSHOT và GPS_SAMPLE nguồn còn mới.", "warning"); return false;
      }
      const normalize = (raw, type, rank) => ({
        id: raw.routeId || raw.Route_ID,
        name: raw.name || (type === "current" ? "Tuyến hiện tại từ vị trí GPS" : `Tuyến thay thế ${rank}`),
        type,
        Route_Kind: type === "current" ? "CURRENT" : "ALTERNATIVE",
        Origin_Type: raw.originType || raw.Origin_Type,
        Origin_Node_ID: raw.originNodeId || raw.Origin_Node_ID || null,
        Origin_Virtual_Origin_ID: raw.originVirtualOriginId || raw.Origin_Virtual_Origin_ID || null,
        Destination_Node_ID: String(raw.destinationNodeId || raw.Destination_Node_ID || current.Destination_Node_ID),
        geometry: raw.geometry,
        points: geometryToCanvasPoints(raw.geometry),
        nodeIds: (raw.nodeIds || raw.Node_IDs || []).map(String),
        edgeIds: (raw.edgeIds || raw.Edge_IDs || []).map(String),
        distance: Number.isFinite(raw.distanceKm) ? raw.distanceKm : Number.isFinite(raw.Distance_km) ? raw.Distance_km : null,
        km: Number.isFinite(raw.distanceKm) ? raw.distanceKm : Number.isFinite(raw.Distance_km) ? raw.Distance_km : null,
        minutes: Number.isFinite(raw.durationMinutes) ? raw.durationMinutes : Number.isFinite(raw.Estimated_Minutes) ? raw.Estimated_Minutes : null,
        historicalEdges: Array.isArray(raw.historicalEdges) ? raw.historicalEdges : [],
        historicalMarkers: [],
        previewOnly: false,
        snapshotId,
        sourceGpsSampleId,
        rank: raw.rank ?? raw.Rank ?? rank,
        Avoidance_Status: raw.avoidanceStatus || raw.Avoidance_Status || null,
        Exposure_Status: raw.exposureStatus || raw.Exposure_Status || null,
        exposureCount: Number.isFinite(raw.historicalExposureCount) ? raw.historicalExposureCount : Number.isFinite(raw.Exposure_Count) ? raw.Exposure_Count : null,
        note: raw.note || raw.Note || "Phương án do Yen trả về.",
      });
      const validRoute = (raw) => {
        if (!raw?.routeId && !raw?.Route_ID) return false;
        if (!Array.isArray(raw.geometry) || geometryToCanvasPoints(raw.geometry).length < 2) return false;
        if (!Array.isArray(raw.edgeIds || raw.Edge_IDs) || !(raw.edgeIds || raw.Edge_IDs).length) return false;
        if (!Array.isArray(raw.nodeIds || raw.Node_IDs) || (raw.nodeIds || raw.Node_IDs).length < 2) return false;
        if (String(raw.destinationNodeId || raw.Destination_Node_ID || "") !== String(current.Destination_Node_ID)) return false;
        const originType = raw.originType || raw.Origin_Type;
        if (originType !== current.Current_Origin_Type) return false;
        if (originType === "NODE" && String(raw.originNodeId || raw.Origin_Node_ID || "") !== String(current.Matched_Node_ID || "")) return false;
        if (originType === "MID_EDGE" && String(raw.originVirtualOriginId || raw.Origin_Virtual_Origin_ID || "") !== String(current.Current_Virtual_Origin_ID || "")) return false;
        return true;
      };
      if (!validRoute(base)) { notify("Yen không trả tuyến hiện tại còn lại với geometry/ID/điểm đến hợp lệ.", "warning"); return false; }
      const uniqueAlt = [...new Map(alternatives.filter(validRoute).map((route) => [String(route.routeId || route.Route_ID), route])).values()]
        .filter((route) => String(route.routeId || route.Route_ID) !== String(base.routeId || base.Route_ID))
        .slice(0, 2);
      const normalized = [normalize(base, "current", 0), ...uniqueAlt.map((route, index) => normalize(route, "alternative", index + 1))];
      setRouteComparison(normalized);
      setCandidateAtSample(gpsSampleCount); setCandidateFresh(true);
      setRouteComparisonSnapshot({ snapshotId, sourceGpsSampleId, rerouteRunId, parameterSnapshotId, createdAt: Date.now() });
      patchTrip({
        lastRerouteStatus: normalized.length > 1 ? "CANDIDATES_FOUND" : "NO_AVOID_ROUTE_FOUND",
        Alternative_Route_IDs: normalized.slice(1).map((route) => route.id),
        Last_Reroute_Run_ID: rerouteRunId,
        Parameter_Snapshot_ID: parameterSnapshotId,
        Candidate_Snapshot_ID: snapshotId,
        Parameter_Snapshot_Log: [...(current.Parameter_Snapshot_Log || []), {
          Parameter_Snapshot_ID: parameterSnapshotId, Snapshot_ID: snapshotId, Reroute_Run_ID: rerouteRunId,
          GPS_Sample_ID: sourceGpsSampleId, GPS_Source_Type: current.GPS_Source_Type,
          Config_Version: current.Config_Version, Dataset_Version: current.Dataset_Version,
          Graph_Version: current.Graph_Version, MapMatch_Rule_Version: current.MapMatch_Rule_Version,
          Scenario_ID: current.Scenario_ID, Created_At: new Date().toISOString(), Persistence_Status: "BACKEND_CONFIRMED",
        }],
      });
      setOverlay(null); setScreen("route-options");
      if (normalized.length === 1) notify("Không tìm thấy tuyến tránh phù hợp. Tuyến hiện tại vẫn được giữ.", "warning");
      return true;
    } catch (error) { notify(error?.message || "Không thể tạo phương án Yen.", "warning"); return false; }
  };

  const commitDecision = async (decision, routeId = null) => {
    const current = tripRef.current || trip;
    if (!current) return false;
    const selected = decision === "SWITCH" ? (routeComparison || []).find((route) => route.id === routeId) : null;
    if (decision === "SWITCH" && !selected) return false;
    if (decision !== "KEEP" && decision !== "SWITCH") return false;
    if (decision === "SWITCH" && selected?.previewOnly) { /* Preview-only user interaction; no DB commit is claimed. */ }

    if (appMode === "CONNECTED") {
      const api = typeof window !== "undefined" ? window.ResilientLogAPI : null;
      if (typeof api?.commitRouteDecision !== "function" || !routeComparisonSnapshot?.snapshotId || !routeComparisonSnapshot?.sourceGpsSampleId || !routeComparisonSnapshot?.rerouteRunId || !routeComparisonSnapshot?.parameterSnapshotId) {
        notify("Thiếu CANDIDATE_SNAPSHOT/REROUTE_RUN/PARAMETER_SNAPSHOT hoặc API commit. Chưa ghi quyết định.", "warning"); return false;
      }
      const latestSampleId = current.Current_GPS_Sample_ID;
      const latestAccepted = lastValidGpsRef.current;
      const freshnessSeconds = Number((current.Config_Snapshot || config).GPS_Sample_Max_Age_s ?? (current.Config_Snapshot || config).gpsMaxAge);
      const sampleAgeSeconds = latestAccepted ? Math.max(0, (Date.now() - (latestAccepted.receivedAt || latestAccepted.timestamp)) / 1000) : Infinity;
      const tooOld = Number.isFinite(freshnessSeconds) && freshnessSeconds > 0 && sampleAgeSeconds > freshnessSeconds;
      if (!candidateFresh || current.Latest_GPS_MapMatch_Status !== "VERIFIED" || String(latestSampleId) !== String(routeComparisonSnapshot.sourceGpsSampleId) || tooOld) {
        setCandidateFresh(false); notify("GPS_SAMPLE nguồn đã thay đổi hoặc quá cũ so với snapshot. Phải tính lại phương án trước khi quyết định.", "warning"); return false;
      }
      try {
        const result = await api.commitRouteDecision({
          sessionId: current.id,
          decision,
          selectedRouteId: decision === "SWITCH" ? routeId : undefined,
          activeRouteId: current.Active_Route_ID || current.activeRouteId,
          snapshotId: routeComparisonSnapshot.snapshotId,
          sourceGpsSampleId: routeComparisonSnapshot.sourceGpsSampleId,
          rerouteRunId: routeComparisonSnapshot.rerouteRunId,
          parameterSnapshotId: routeComparisonSnapshot.parameterSnapshotId,
          configVersion: current.Config_Version,
        });
        const decisionLog = result?.decisionLog || result?.Decision_Log || null;
        if (!decisionLog?.Decision_Log_ID || String(decisionLog.Session_ID) !== String(current.id) || String(decisionLog.Snapshot_ID) !== String(routeComparisonSnapshot.snapshotId)) {
          notify("Backend chưa trả ROUTE_DECISION_LOG đã lưu với khóa/Session/Snapshot hợp lệ. Không cập nhật tuyến.", "warning"); return false;
        }
        if (result?.accepted !== true || decisionLog.Decision !== decision || decisionLog.Decision_Status !== "ACCEPTED" || (decision === "KEEP" && (decisionLog.Commit_Status !== "NOT_REQUIRED" || decisionLog.Selected_Route_ID != null)) || (decision === "SWITCH" && (decisionLog.Commit_Status !== "SUCCESS" || String(decisionLog.Selected_Route_ID) !== String(routeId)))) {
          patchTrip((item) => ({ routeDecisionEvents: [...(item.routeDecisionEvents || []), decisionLog], Last_Decision_Log: decisionLog, lastDecisionRejected: true }));
          setCandidateFresh(false);
          notify(decisionLog.Rejection_Reason || "Quyết định bị từ chối (snapshot stale/invalid). Tuyến hiện tại được giữ nguyên.", "warning");
          return false;
        }
        if (decision === "KEEP" && String(decisionLog.Active_Route_ID) !== String(current.Active_Route_ID || current.activeRouteId)) {
          notify("Backend trả Active_Route_ID khác trước KEEP. Từ chối cập nhật UI để bảo toàn bất biến KEEP.", "warning"); return false;
        }
        if (decision === "SWITCH" && String(decisionLog.Active_Route_ID) !== String(routeId)) {
          notify("Backend không xác nhận Active_Route_ID đúng tuyến đã chọn. Không cập nhật giao diện.", "warning"); return false;
        }
        const event = decisionLog;
        if (decision === "KEEP") {
          patchTrip((item) => ({ routeDecisionEvents: [...(item.routeDecisionEvents || []), event], Last_Decision_Log: event, decision, decisionAt: event.Decision_Timestamp || new Date().toISOString(), lastDecisionRejected: false }));
        } else {
          const previous = current.Active_Route_ID || current.activeRouteId;
          patchTrip({
            decision, decisionAt: event.Decision_Timestamp || new Date().toISOString(),
            activeRouteId: routeId, Route_ID: routeId, Active_Route_ID: routeId,
            // Baseline_Route_ID is immutable; only Active_Route_ID changes on a successful SWITCH.
            Baseline_Route_ID: current.Baseline_Route_ID || current.baselineRouteId,
            routeOptions: [selected], baselineRouteId: current.baselineRouteId,
            baselineRouteRecord: current.Baseline_Route_Record || current.baselineRouteRecord,
            progress: 0, routeDecisionEvents: [...(current.routeDecisionEvents || []), event],
            Last_Decision_Log: event, Previous_Active_Route_ID: previous,
            activeHazardEdgeId: null, activeHazardScenarioId: null, lastDecisionRejected: false,
          });
          progressRef.current = 0; simulatedCursorRef.current = 0; setProgress(0);
        }
      } catch (error) { notify(error?.message || "Không thể ghi quyết định với backend. Tuyến hiện tại không thay đổi.", "warning"); return false; }
    } else {
      const previous = current.Active_Route_ID || current.activeRouteId;
      const nextActive = decision === "SWITCH" ? selected.id : previous;
      const event = { Decision: decision, Decision_Status: "PREVIEW_ONLY", Commit_Status: "NOT_PERSISTED", Session_ID: current.id, Snapshot_ID: null, Selected_Route_ID: decision === "SWITCH" ? selected.id : null, Active_Route_ID: nextActive, Decision_Timestamp: new Date().toISOString(), Persistence_Status: "LOCAL_PREVIEW_ONLY" };
      if (decision === "SWITCH") {
        patchTrip({ decision, decisionAt: event.Decision_Timestamp, activeRouteId: selected.id, Active_Route_ID: selected.id, Route_ID: selected.id, Baseline_Route_ID: current.Baseline_Route_ID || current.baselineRouteId, routeOptions: [selected], baselineRouteRecord: current.Baseline_Route_Record || current.baselineRouteRecord, baselineRouteId: current.baselineRouteId, progress: 0, routeDecisionEvents: [...(current.routeDecisionEvents || []), event], Last_Decision_Log: event, activeHazardEdgeId: null, activeHazardScenarioId: null });
        progressRef.current = 0; simulatedCursorRef.current = 0; setProgress(0);
      } else {
        // KEEP is log-only: do not alter D1 route pointers or D7 GPS tracking state.
        patchTrip((item) => ({ routeDecisionEvents: [...(item.routeDecisionEvents || []), event], Last_Decision_Log: event, decision, decisionAt: event.Decision_Timestamp }));
      }
    }
    const reset = { approach: false, onEdge: false }; alertStateRef.current = reset; setAlertState(reset);
    setCandidateFresh(false); setRouteComparisonSnapshot(null); setCandidateAtSample(null); setRouteComparison([]); setOverlay(null); setScreen("tracking");
    notify(decision === "KEEP" ? "Tiếp tục tuyến hiện tại." : "Đã chuyển sang tuyến đề xuất từ vị trí hiện tại; tiếp tục đến cùng điểm đích.");
    return true;
  };

  const keepCurrentRoute = () => commitDecision("KEEP");
  const switchRoute = async (routeId) => commitDecision("SWITCH",routeId);

  const refreshRouteOptions = () => {
    setRouteComparison([]);
    setCandidateFresh(false);
    setCandidateAtSample(null);
    setRouteComparisonSnapshot(null);
    openRouteOptions({previewOnly: appMode === "PREVIEW"});
  };

  const selectedPoint = (key) => POINTS.find((p) => p.key === key);
  const showHistoryDetail = () => setOverlay("history-detail");

  const openTrip = (item) => {
    tripRef.current = item;
    setTrip(item);
    setOrigin(item.origin);
    setDestination(item.destination);
    setProgress(item.progress || 0);
    setGpsSampleCount(item.gpsSamples || 0);
    setGpsPosition((item.gpsTrail || []).filter((sample) => sample.GPS_Source_Type === "DEVICE").slice(-1)[0] || null);
    setScreen("trip-detail");
  };

  const endTripFromTracking = () => setOverlay("end-confirm");

  const goHome = () => { setTab("home"); setScreen("home"); setOverlay(null); };
  const goHistory = () => { setTab("history"); setScreen("history"); setOverlay(null); };
  const goSettings = () => { setTab("settings"); setScreen("settings"); setOverlay(null); };

  const renderHome = () => (
    <>
      <Header title="ResilientLog" subtitle="Đi đường chủ động, an tâm hơn" />
      <div className="rl-home-hero">
        <div className="rl-home-copy">
          <Tag tone="darkMint">{appMode === "PREVIEW" ? "DEMO PREVIEW" : "CONNECTED MODE"}</Tag>
          <h1>Chào bạn,<br/><span>sẵn sàng lên đường?</span></h1>
          <p>Theo dõi hành trình và nhận nhắc nhở về những vị trí từng ghi nhận ngập.</p>
          <Button onClick={startNewTrip} icon="plus">Tạo chuyến mới</Button>
        </div>
        <div className="rl-hero-art">
          <div className="rl-hero-circle c1"/><div className="rl-hero-circle c2"/>
          <div className="rl-hero-pin"><Icon name="route" size={32} color="#FFFFFF"/></div>
          <div className="rl-hero-road"><span/><span/><span/></div>
        </div>
      </div>
      {trip && (trip.status === "RUNNING" || trip.status === "PAUSED") ? (
        <div className="rl-resume-card">
          <div className="rl-resume-icon"><Icon name="route" size={22}/></div>
          <div className="rl-resume-content"><small>CHUYẾN ĐANG DIỄN RA</small><strong>{trip.origin?.short} <span>→</span> {trip.destination?.short}</strong><span>{trip.gpsSource === "DEVICE" ? "Đang dùng GPS thiết bị" : "Đang mô phỏng hành trình"}</span></div>
          <button onClick={() => setScreen("tracking")} aria-label="Mở chuyến đi"><Icon name="chevron"/></button>
        </div>
      ) : null}
      <div className="rl-home-stats">
        <div><span className="rl-stat-icon"><Icon name="route" size={18}/></span><strong>{trips.length}</strong><small>Chuyến đã tạo</small></div>
        <div><span className="rl-stat-icon"><Icon name="checkCircle" size={18}/></span><strong>{trips.filter((t) => t.status === "COMPLETED").length}</strong><small>Chuyến hoàn tất</small></div>
        <div><span className="rl-stat-icon"><Icon name="alert" size={18}/></span><strong>{trips.reduce((n, t) => n + (t.alerts?.length || 0), 0)}</strong><small>Nhắc nhở lịch sử</small></div>
      </div>
      <div className="rl-home-section-head">
        <FieldTitle title="Chuyến gần đây" sub="Tiếp tục xem lại hành trình của bạn" />
        {trips.length > 0 ? <button className="rl-see-all" onClick={goHistory}>Tất cả</button> : null}
      </div>
      {trips.length > 0 ? (
        <div className="rl-recent-list">
          {trips.slice(0, 2).map((item) => (
            <button key={item.id} className="rl-recent-card" onClick={() => openTrip(item)}>
              <span className="rl-recent-icon"><Icon name="route" size={18}/></span>
              <span className="rl-recent-copy"><strong>{item.origin?.short} <Icon name="arrow" size={12}/> {item.destination?.short}</strong><small>{formatDateTime(item.createdAt)}</small></span>
              <Tag tone={item.status === "COMPLETED" ? "mint" : item.status === "RUNNING" ? "darkMint" : "neutral"}>{item.status === "COMPLETED" ? "Hoàn tất" : item.status === "RUNNING" ? "Đang đi" : item.status === "PAUSED" ? "Tạm dừng" : "Đã tạo"}</Tag>
            </button>
          ))}
        </div>
      ) : (
        <div className="rl-home-empty"><span><Icon name="route" size={22}/></span><strong>Hành trình của bạn sẽ xuất hiện tại đây</strong><small>Tạo chuyến đi đầu tiên để bắt đầu theo dõi.</small></div>
      )}
      <BottomNav active="home" onHome={goHome} onHistory={goHistory} onSettings={goSettings} language={language}/>
    </>
  );

  const renderOrigin = () => (
    <>
      <Header title="Điểm xuất phát" subtitle="Bước 1 trong 3" onBack={goHome}/>
      <Stepper step={0} language={language}/>
      <div className="rl-page-intro"><Tag tone="mint">ĐIỂM ĐI</Tag><h1>Bạn sẽ bắt đầu<br/>từ đâu?</h1><p>Cho phép vị trí để lấy điểm xuất phát hiện tại, hoặc chọn một địa điểm thủ công.</p></div>
      <div className="rl-location-choice">
        <div className="rl-location-choice-icon"><Icon name="locate" size={24}/></div>
        <div className="rl-location-choice-copy"><strong>Dùng vị trí hiện tại</strong><span>Lấy vị trí từ GPS của thiết bị</span></div>
        <Button small onClick={requestOriginLocation} disabled={isLocatingOrigin}>{isLocatingOrigin ? "Đang lấy..." : "Cho phép"}</Button>
      </div>
      {originGpsPreview ? (
        <div className="rl-gps-preview">
          <div className="rl-preview-head"><Tag tone="warm">CHƯA XÁC NHẬN ĐIỂM ĐI</Tag><span>±{originGpsPreview.accuracy != null ? Math.round(originGpsPreview.accuracy) : "—"} m</span></div>
          <OsmTileMap latitude={originGpsPreview.latitude} longitude={originGpsPreview.longitude} accuracy={originGpsPreview.accuracy} label={language === "en" ? "Device location" : "Vị trí thiết bị"} language={language}/>
          <p>{originGpsError || "Chưa thể xác định điểm xuất phát phù hợp trên bản đồ đường."}</p>
          <Button block variant="secondary" onClick={() => { setManualTarget("origin"); setScreen("manual-picker"); }}>Chọn điểm xuất phát thủ công</Button>
        </div>
      ) : null}
      {originGpsError && !originGpsPreview ? <div className="rl-inline-error"><Icon name="info" size={18}/><span>{originGpsError}</span></div> : null}
      {isLocatingOrigin ? <div className="rl-locating"><span className="rl-spinner"/><span>Đang kết nối với dịch vụ định vị của thiết bị…</span></div> : null}
      <div className="rl-or-divider"><span/>hoặc<span/></div>
      <button className="rl-manual-choice" onClick={() => { setManualTarget("origin"); setSearch(""); setScreen("manual-picker"); }}>
        <span className="rl-manual-icon"><Icon name="map" size={22}/></span>
        <span><strong>Chọn điểm xuất phát thủ công</strong><small>Chọn địa điểm từ danh sách bản đồ</small></span>
        <Icon name="chevron" color="#90A7A8"/>
      </button>
      <div className="rl-bottom-safe"/>
    </>
  );

  const renderOriginPreview = () => (
    <>
      <Header title="Xác nhận điểm xuất phát" subtitle="Vị trí nhận từ thiết bị" onBack={() => setScreen("origin")}/>
      <div className="rl-page-intro"><Tag tone="mint">ĐÃ XÁC ĐỊNH VỊ TRÍ</Tag><h1>Đây có phải<br/>điểm bắt đầu?</h1><p>Kiểm tra vị trí trên bản đồ trước khi dùng làm điểm xuất phát.</p></div>
      {originResolvedPreview?.gps ? <OsmTileMap latitude={originResolvedPreview.gps.latitude} longitude={originResolvedPreview.gps.longitude} accuracy={originResolvedPreview.gps.accuracy} label={language === "en" ? "Estimated starting point" : "Điểm xuất phát dự kiến"} language={language}/> : null}
      <div className="rl-selected-point"><span className="point-start"><Icon name="pin" size={18}/></span><div><small>ĐIỂM XUẤT PHÁT</small><strong>{originResolvedPreview?.title || "Vị trí hiện tại"}</strong><span>{originResolvedPreview?.area || "Vị trí từ thiết bị"}</span></div></div>
      {originResolvedPreview?.gps?.accuracy != null ? <div className="rl-note-card"><Icon name="locate" size={18}/><span>Độ chính xác vị trí hiện tại khoảng ±{Math.round(originResolvedPreview.gps.accuracy)} m.</span></div> : null}
      <Button block onClick={confirmOriginGps}>Xác nhận điểm xuất phát</Button>
      <Button block variant="secondary" onClick={() => { setOriginResolvedPreview(null); setOriginGpsPreview(null); setManualTarget("origin"); setScreen("manual-picker"); }}>Chọn vị trí khác</Button>
      <div className="rl-bottom-safe"/>
    </>
  );

  const renderDestination = () => (
    <>
      <Header title="Điểm đến" subtitle="Bước 2 trong 3" onBack={() => setScreen("origin")}/>
      <Stepper step={1} language={language}/>
      <div className="rl-page-intro"><Tag tone="mint">ĐIỂM ĐẾN</Tag><h1>Bạn muốn<br/>đến đâu?</h1><p>Chọn điểm đến để hệ thống chuẩn bị tuyến đường.</p></div>
      <div className="rl-selected-point"><span className="point-start"><Icon name="pin" size={18}/></span><div><small>ĐIỂM XUẤT PHÁT</small><strong>{origin?.title || "Chưa chọn điểm đi"}</strong><span>{origin?.area || ""}</span></div><button onClick={() => setScreen("origin")}><Icon name="refresh" size={17}/></button></div>
      <Button block variant="secondary" icon="search" onClick={() => { setManualTarget("destination"); setSearch(""); setScreen("manual-picker"); }}>Chọn điểm đến</Button>
      <div className="rl-suggestion-label">ĐỊA ĐIỂM GỢI Ý</div>
      <div className="rl-point-list">
        {POINTS.filter((point) => point.key !== origin?.key).map((point) => (
          <button key={point.key} className="rl-point-item" onClick={() => selectDestination(point)}>
            <span className="rl-point-pin"><Icon name="pin" size={18}/></span><span className="rl-point-text"><strong>{point.title}</strong><small>{point.area}</small></span><Icon name="chevron" color="#9BAFB0"/>
          </button>
        ))}
      </div>
      <div className="rl-bottom-safe"/>
    </>
  );

  const renderManualPicker = () => {
    const list = POINTS.filter((point) => point.title.toLowerCase().includes(search.toLowerCase()) || point.area.toLowerCase().includes(search.toLowerCase()) || point.short.toLowerCase().includes(search.toLowerCase()));
    return (
      <>
        <Header title={manualTarget === "origin" ? "Chọn điểm xuất phát" : "Chọn điểm đến"} subtitle="Tìm địa điểm trên bản đồ" onBack={() => setScreen(manualTarget === "origin" ? "origin" : "destination")}/>
        <div className="rl-search"><Icon name="search" size={18}/><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tìm đường, khu vực hoặc địa điểm…"/>{search ? <button onClick={() => setSearch("")}><Icon name="close" size={16}/></button> : null}</div>
        
        <div className="rl-point-list large">
          {list.map((point) => (
            <button key={point.key} className="rl-point-item" onClick={() => manualTarget === "origin" ? selectManualOrigin(point) : selectDestination(point)}>
              <span className={`rl-point-pin ${manualTarget === "destination" ? "destination" : ""}`}><Icon name="pin" size={18}/></span>
              <span className="rl-point-text"><strong>{point.title}</strong><small>{point.area} · {point.kind}</small></span>
              <Icon name="chevron" color="#9BAFB0"/>
            </button>
          ))}
          {list.length === 0 ? <div className="rl-empty"><Icon name="search" size={25}/><strong>Không tìm thấy địa điểm</strong><span>Thử từ khóa khác nhé.</span></div> : null}
        </div>
      </>
    );
  };

  const renderReviewTrip = () => (
    <>
      <Header title="Kiểm tra hành trình" subtitle="Bước cuối cùng" onBack={() => setScreen("destination")}/>
      <Stepper step={2} language={language}/>
      <div className="rl-page-intro"><Tag tone="mint">SẴN SÀNG</Tag><h1>Xem lại<br/>thông tin chuyến</h1><p>Kiểm tra điểm đi và điểm đến trước khi tạo hành trình.</p></div>
      <div className="rl-review-map"><MapArt routeId={trip?.activeRouteId || "current"} progress={0} startLabel={trip?.origin?.short || "Điểm đi"} endLabel={trip?.destination?.short || "Điểm đến"} routeOptions={[getTripRoutes(trip).find((r) => r.id === trip?.activeRouteId) || getTripRoutes(trip)[0]]} showHistoricalMarkers={false}/></div>
      <div className="rl-review-card">
        <div className="rl-review-line"><span className="start-dot"/><div><small>ĐIỂM XUẤT PHÁT</small><strong>{trip?.origin?.title}</strong><span>{trip?.origin?.area}</span></div><button onClick={() => setScreen("origin")}>Sửa</button></div>
        <div className="rl-review-separator"/>
        <div className="rl-review-line"><span className="end-dot"/><div><small>ĐIỂM ĐẾN</small><strong>{trip?.destination?.title}</strong><span>{trip?.destination?.area}</span></div><button onClick={() => setScreen("destination")}>Sửa</button></div>
      </div>
      <details className="rl-settings-card rl-settings-accordion rl-trip-optional">
        <summary className="rl-settings-head"><span><Icon name="bike" size={19}/></span><div><strong>Thông tin bổ sung</strong><small>Không bắt buộc · chỉ lưu cùng phiên</small></div><Icon name="chevron" size={17}/></summary>
        <div className="rl-accordion-body">
        <label className="rl-input-label" htmlFor="rl-vehicle">Loại phương tiện</label>
        <select id="rl-vehicle" className="rl-settings-select" value={trip?.Vehicle_Type || ""} onChange={(e)=>patchTrip({Vehicle_Type:e.target.value||null})}><option value="">Không chọn</option>{VEHICLE_TYPE_OPTIONS.map((o)=><option key={o.code} value={o.code}>{o.label}</option>)}</select>
        <label className="rl-input-label" htmlFor="rl-cargo">Nhóm hàng</label>
        <select id="rl-cargo" className="rl-settings-select" value={trip?.Cargo_Group || ""} onChange={(e)=>patchTrip({Cargo_Group:e.target.value||null})}><option value="">Không chọn</option>{CARGO_GROUP_OPTIONS.map((o)=><option key={o.code} value={o.code}>{o.label}</option>)}</select>
        <p className="rl-settings-help">Chỉ lưu cùng phiên; không dùng để kết luận đường an toàn hoặc có thể đi qua.</p>
        </div>
      </details>
      <div className="rl-review-confirm"><Button block onClick={confirmTrip}>Xác nhận chuyến đi</Button></div>
      <div className="rl-bottom-safe"/>
    </>
  );

  const renderCalculating = () => (
    <div className="rl-processing">
      <div className="rl-processing-orb"><span className="rl-spinner large"/></div>
      <Tag tone="mint">ĐANG CHUẨN BỊ</Tag>
      <h1>Đang chuẩn bị<br/>hành trình của bạn</h1>
      <p>Kiểm tra thông tin điểm đi, điểm đến và chuẩn bị màn hình theo dõi.</p>
      <div className="rl-process-steps"><span className="done"><Icon name="check" size={15}/>Địa điểm đã chọn</span><span className="active"><i/>Chuẩn bị lộ trình</span><span><i/>Sẵn sàng theo dõi GPS</span></div>
    </div>
  );

  const renderRouteReady = () => {
    const route = getTripRoutes(trip).find((r) => r.id === trip?.activeRouteId) || getTripRoutes(trip)[0] || null;
    const noRoute = trip?.status === "NO_ROUTE" || !route;
    const previewOnly = trip?.baselineStatus === "PREVIEW_ONLY" || route?.previewOnly;
    const exposureStatus = route?.historicalExposureStatus || trip?.historicalExposureStatus || "NOT_EVALUATED";
    const exposureCount = Array.isArray(route?.historicalEdges) ? route.historicalEdges.length : null;
    return (
      <>
        <Header title="Lộ trình" subtitle={noRoute ? "Chưa có tuyến hợp lệ" : previewOnly ? "Bản xem trước minh họa" : "Tuyến cơ sở đã sẵn sàng"} onBack={() => setScreen("review-trip")}/>
        {noRoute ? <div className="rl-empty rl-no-route"><span><Icon name="route" size={30}/></span><strong>Chưa thể tạo tuyến</strong><small>{trip?.noRouteReason === "GRAPHML_OR_DIJKSTRA_ADAPTER_MISSING" ? "Connected Mode chưa có GraphML hoặc Dijkstra adapter." : trip?.noRouteReason === "INVALID_DIJKSTRA_RESULT" ? "Kết quả Dijkstra chưa có đủ Route_ID, geometry, Node_ID và Edge_ID." : "Không tìm được tuyến hợp lệ với cặp điểm đã chọn."}</small></div> : <>
          <div className="rl-route-ready-head"><Tag tone={previewOnly ? "warm" : "mint"}>{previewOnly ? "PREVIEW ONLY" : "Tuyến cơ sở · Dijkstra"}</Tag><h1>Lộ trình của bạn</h1><p>{trip?.origin?.short} <Icon name="arrow" size={15}/> {trip?.destination?.short}</p></div>
          <MapArt routeId={route.id} progress={0} startLabel={trip?.origin?.short || "Điểm đi"} endLabel={trip?.destination?.short || "Điểm đến"} routeOptions={[route]} showHistoricalMarkers={!previewOnly}/>
          {previewOnly ? <div className="rl-note-card"><Icon name="info" size={18}/><span>Đường vẽ chỉ minh họa luồng UI; chưa chạy Dijkstra trên GraphML và chưa đánh giá mức tiếp xúc lịch sử.</span></div> : null}
          <div className="rl-route-metrics">
            <div><small>Điểm đi</small><strong>{trip?.origin?.area || "Đã chọn"}</strong></div><div><small>Điểm đến</small><strong>{trip?.destination?.area || "Đã chọn"}</strong></div><div><small>Đối chiếu lịch sử</small><strong className={exposureStatus === "EVALUATED" && exposureCount > 0 ? "warm-text" : "cool-text"}>{exposureStatus !== "EVALUATED" ? "Chưa đánh giá" : exposureCount > 0 ? `${exposureCount} vị trí` : "Đã đánh giá · không có khớp"}</strong></div>
          </div>
          {exposureStatus === "EVALUATED" && exposureCount > 0 ? <div className="rl-advisory-strip"><Icon name="alert" size={19}/><span>Tuyến có vị trí từng ghi nhận ngập. Hiện trạng hiện tại chưa xác minh.</span></div> : exposureStatus !== "EVALUATED" ? <div className="rl-advisory-strip cool"><Icon name="info" size={19}/><span>Chưa đủ kết quả đối chiếu toàn tuyến; không hiểu trạng thái này là NO_ALERT.</span></div> : <div className="rl-advisory-strip cool"><Icon name="checkCircle" size={19}/><span>Đã đối chiếu tuyến và chưa tìm thấy vị trí lịch sử đủ điều kiện.</span></div>}
          <div className="rl-route-ready-actions"><Button block onClick={() => setScreen("gps-source")}>Bắt đầu theo dõi</Button><Button block variant="secondary" onClick={() => { setIsEditingOd(true); setOrigin(trip?.origin || null); setDestination(null); setManualTarget("origin"); setScreen("origin"); }}>Điều chỉnh điểm đi / đến</Button></div>
        </>}
        {noRoute ? <div className="rl-route-ready-actions"><Button block variant="secondary" onClick={() => { setIsEditingOd(true); setOrigin(trip?.origin || null); setDestination(null); setManualTarget("origin"); setScreen("origin"); }}>Điều chỉnh điểm đi / đến</Button><Button block variant="quiet" onClick={goHome}>Về trang chủ</Button></div> : null}
        <div className="rl-bottom-safe"/>
      </>
    );
  };

  const renderGpsSource = () => (
    <>
      <Header title="Bắt đầu theo dõi" subtitle="Chọn cách cập nhật vị trí" onBack={() => setScreen("route-ready")}/>
      <div className="rl-page-intro"><Tag tone="mint">{appMode === "PREVIEW" ? "DEMO PREVIEW" : "CONNECTED MODE"}</Tag><h1>Bạn muốn dùng<br/>nguồn GPS nào?</h1><p>Nguồn GPS được khóa cho toàn bộ Session_ID. Không tự chuyển nguồn.</p></div>
      {appMode === "PREVIEW" ? <div className="rl-note-card"><Icon name="info" size={18}/><span>Preview chỉ chạy kịch bản minh họa bằng GPS mô phỏng; không xác minh map-match, Dijkstra hoặc Yen.</span></div> : null}
      <button className={`rl-source-card ${isStartingGps ? "is-loading" : ""}`} onClick={() => beginTracking("DEVICE")} disabled={isStartingGps || appMode === "PREVIEW"}>
        <span className="rl-source-icon"><Icon name="phone" size={26}/></span>
        <span className="rl-source-copy"><strong>{isStartingGps ? "Đang kiểm tra GPS…" : "GPS từ thiết bị"}</strong><small>{isStartingGps ? "Đang chờ vị trí đầu tiên đủ chính xác." : "Nhận vị trí thực tế liên tục từ điện thoại hoặc trình duyệt."}</small><em>Phù hợp khi đang di chuyển thật</em></span>
        <Icon name="chevron" color="#91A8A9"/>
      </button>
      <button className="rl-source-card" onClick={() => beginTracking("SIMULATED")} disabled={isStartingGps}>
        <span className="rl-source-icon demo"><Icon name="route" size={26}/></span>
        <span className="rl-source-copy"><strong>Chạy thử hành trình</strong><small>Di chuyển tự động theo tuyến hiển thị để trải nghiệm các tính năng.</small><em>Không cần di chuyển thực tế</em></span>
        <Icon name="chevron" color="#91A8A9"/>
      </button>
      <div className="rl-bottom-safe"/>
    </>
  );

  const gpsLabel = gpsStatus === "good" ? "GPS đang hoạt động" : gpsStatus === "connecting" ? "Đang kết nối GPS" : gpsStatus === "weak" ? "Tín hiệu GPS yếu" : gpsStatus === "stale" ? "Mất cập nhật vị trí" : gpsStatus === "permission" ? "Chưa có quyền vị trí" : gpsStatus === "unavailable" ? "Không có tín hiệu GPS" : "Đang chờ GPS";

  const renderTracking = () => {
    const displayPosition=latestPlace||(trip?.originGps||null);
    const lastAlert=trip?.alerts?.slice(-1)[0]||null;
    const preview=appMode==="PREVIEW";
    const gpsDetail = trip?.GPS_Source_Type === "DEVICE"
      ? (gpsStatus === "good" ? `Cập nhật ${formatTime(gpsLastUpdate)}${displayPosition?.accuracy != null ? ` · ±${Math.round(displayPosition.accuracy)} m` : ""}` : "Giữ vị trí hợp lệ gần nhất; không tạo mẫu thay thế.")
      : (preview ? "Mô phỏng luồng thao tác; không đại diện geometry OSM/GraphML." : "Mẫu được nội suy từ geometry tuyến GraphML đã kết nối.");
    return (
      <>
        <Header title="Đang theo dõi" subtitle={trip?.title||"Hành trình"} right={<Tag tone={gpsStatus==="good"?"mint":"warm"}>{trip?.status==="PAUSED"?"TẠM DỪNG":gpsStatus==="good"?"ĐANG CHẠY":"KIỂM TRA GPS"}</Tag>}/>
        <div className="rl-tracking-summary"><div className="rl-tracking-location"><span className="rl-live-label"><i/>{trip?.GPS_Source_Type==="DEVICE"?"GPS THIẾT BỊ":"GPS MÔ PHỎNG"}</span><strong>{trip?.origin?.short} <Icon name="arrow" size={14}/> {trip?.destination?.short}</strong><small>{trip?.GPS_Source_Type==="DEVICE"?"Vị trí từ thiết bị":"Vị trí từ nguồn mô phỏng"}</small></div><div className="rl-progress-ring" style={{"--progress":`${Math.max(0,Math.min(100,progress))}%`}}><strong>{`${Math.round(progress)}%`}</strong><small>TIẾN TRÌNH</small></div></div>
        <div className="rl-live-map-wrap">{trip?.GPS_Source_Type==="DEVICE"?(displayPosition?<OsmTileMap latitude={displayPosition.latitude} longitude={displayPosition.longitude} status={gpsStatus} accuracy={displayPosition.accuracy} language={language}/>:<div className="rl-map-wait"><span className="rl-spinner"/><strong>Đang chờ vị trí đầu tiên</strong><small>Cho phép trình duyệt truy cập vị trí.</small></div>):<MapArt routeId={trip?.activeRouteId||"PREVIEW-CURRENT"} progress={progress} startLabel={trip?.origin?.short||"Điểm đi"} endLabel={trip?.destination?.short||"Điểm đến"} onHistoricalClick={showHistoryDetail} routeOptions={[activeRoute]}/>}
          <button className="rl-map-expand" onClick={()=>setOverlay("map-legend")}><Icon name="target" size={18}/></button></div>
        <div className={`rl-gps-status-card ${gpsStatus==="good"?"good":"warning"}`}><span className="rl-status-icon"><Icon name={gpsStatus==="good"?"locate":"wifi"} size={19}/></span><div><strong>{trip?.status==="PAUSED"?"Theo dõi đang tạm dừng":gpsLabel}</strong><small>{gpsDetail}</small></div><Tag tone={gpsStatus==="good"?"mint":"warm"}>{trip?.GPS_Source_Type}</Tag></div>
        {appMode==="PREVIEW"?<div className="rl-note-card"><Icon name="info" size={18}/><span>Demo Preview · {trip?.Scenario_ID}. Các thông báo trong kịch bản là sự kiện minh họa; Alert_Evaluation_Status vẫn là NOT_EVALUATED.</span></div>:null}
        {lastAlert?<div className="rl-alert-card on-edge"><div className="rl-alert-icon"><Icon name="alert" size={20}/></div><div className="rl-alert-copy"><Tag tone="warm">THÔNG TIN LỊCH SỬ</Tag><strong>{lastAlert.title}</strong><span>{lastAlert.text}</span>{lastAlert.previewOnly?<small>Preview script · {lastAlert.Scenario_ID}</small>:null}</div></div>:null}
        <div className="rl-tracking-bottom"><div className="rl-tracking-bottom-info"><span>Đang sử dụng</span><strong>{activeRoute?.name||"Tuyến chưa có"}</strong><small>{trip?.GPS_Source_Type} · Session {trip?.id}</small></div><div className="rl-tracking-actions">{trip?.status==="PAUSED"?<Button small onClick={resumeTrip}>Tiếp tục</Button>:<Button small variant="secondary" onClick={pauseTrip}>Tạm dừng</Button>}<Button small variant="secondary" onClick={endTripFromTracking}>Kết thúc</Button></div></div>
        <div className="rl-bottom-safe"/>
      </>
    );
  };

  const renderRouteOptions = () => {
    const options=routeComparison.length?routeComparison:getTripRoutes(trip);
    const current=options.find((r)=>r.id===trip?.activeRouteId)||options[0];
    const alternatives=options.filter((r)=>r.id!==current?.id).slice(0,2);
    const fresh=appMode==="PREVIEW"?candidateFresh:(candidateFresh&&candidateAtSample===gpsSampleCount&&!!routeComparisonSnapshot?.snapshotId);
    const preview=appMode==="PREVIEW";
    const metric=(v,unit)=>Number.isFinite(v)?`${unit==="km"?v.toFixed(1).replace(".",","):Math.round(v)} ${unit}`:"—";
    return (
      <>
        <Header title="Lộ trình thay thế" subtitle="Tính từ vị trí GPS hiện tại" onBack={()=>setScreen("tracking")}/>
        <div className="rl-page-intro compact"><Tag tone="mint">GIỮ NGUYÊN ĐIỂM ĐẾN</Tag><h1>Chọn hướng<br/>đi tiếp</h1><p>{preview?"Đây là màn hình minh họa quyết định; không phải kết quả thuật toán.":"Các tuyến được tính bằng Yen từ vị trí hiện tại khi backend trả kết quả hợp lệ."}</p></div>
        {preview?<div className="rl-note-card"><Icon name="info" size={18}/><span>Preview: không có km/phút/độ tiếp xúc thực; các lựa chọn chỉ để kiểm thử thao tác KEEP/SWITCH.</span></div>:null}
        {!fresh?<div className="rl-stale-banner"><Icon name="refresh" size={18}/><span>Snapshot hoặc mẫu GPS đã cũ. Cập nhật phương án trước khi chọn.</span><Button small onClick={refreshRouteOptions}>Cập nhật</Button></div>:null}
        {current?<div className="rl-comparison-map"><MapArt routeId={current.id} progress={0} startLabel="Vị trí hiện tại" endLabel={trip?.destination?.short||"Điểm đến"} showAlternative routeOptions={options}/></div>:null}
        <div className="rl-route-option-list">
          {current?<div className="rl-route-option active"><div className="rl-route-option-top"><div><Tag tone="darkMint">CURRENT</Tag><strong>{current.name}</strong></div><Icon name="checkCircle" color={THEME.aquaDark} size={22}/></div><div className="rl-route-stats"><div><strong>{metric(current.distance,"km")}</strong><small>Quãng đường</small></div><div><strong>{metric(current.minutes,"phút")}</strong><small>Thời gian</small></div><div><strong>{preview?"—":metric(current.exposureCount,"vị trí")}</strong><small>Tiếp xúc lịch sử</small></div></div><p>{current.note||"Tuyến hiện tại được giữ làm phương án tham chiếu."}</p></div>:null}
          {alternatives.map((r,i)=><div className="rl-route-option" key={r.id}><div className="rl-route-option-top"><div><Tag tone="mint">ALTERNATIVE {i+1}</Tag><strong>{r.name}</strong></div><Icon name="route" color={THEME.aquaDark} size={22}/></div><div className="rl-route-stats"><div><strong>{metric(r.distance,"km")}</strong><small>Quãng đường</small></div><div><strong>{metric(r.minutes,"phút")}</strong><small>Thời gian</small></div><div><strong>{preview?"—":metric(r.exposureCount,"vị trí")}</strong><small>Tiếp xúc lịch sử</small></div></div><p>{r.note}</p><Button block small disabled={!fresh} onClick={()=>switchRoute(r.id)}>Dùng tuyến này</Button></div>)}
          {!alternatives.length?<div className="rl-empty"><Icon name="route" size={24}/><strong>{preview?"Hai lựa chọn Preview chưa được nạp":"Không tìm thấy tuyến thay thế"}</strong><span>{preview?"Làm mới phương án để hiển thị các nút kiểm thử.":"Tuyến hiện tại tiếp tục được giữ làm phương án tham chiếu."}</span></div>:null}
        </div>
        <div className="rl-keep-bar"><Button block variant="secondary" onClick={keepCurrentRoute} disabled={!fresh}>Giữ tuyến hiện tại (KEEP)</Button></div><div className="rl-bottom-safe"/>
      </>
    );
  };

  const renderComplete = () => (
    <>
      <Header title="Tổng kết chuyến đi" subtitle="Hành trình đã kết thúc"/>
      <div className="rl-complete-hero"><div className="rl-complete-check"><Icon name="check" size={34}/></div><Tag tone="mint">ĐÃ HOÀN TẤT</Tag><h1>Đã kết thúc<br/>chuyến đi</h1><p>{endReason === "ARRIVED_AT_DESTINATION" ? "Bạn đã đến điểm đến." : "Chuyến đi đã được kết thúc theo yêu cầu."}</p></div>
      <div className="rl-complete-route"><div><span className="start-dot"/><strong>{trip?.origin?.short}</strong></div><Icon name="arrow" color="#8CA5A5"/><div><span className="end-dot"/><strong>{trip?.destination?.short}</strong></div></div>
      <div className="rl-complete-stats"><div><small>Nguồn GPS</small><strong>{trip?.GPS_Source_Type || "—"}</strong></div><div><small>Mẫu GPS</small><strong>{trip?.gpsSamples ?? gpsSampleCount}</strong></div><div><small>Cảnh báo lịch sử</small><strong>{trip?.alerts?.length || 0}</strong></div><div><small>Lần SWITCH</small><strong>{(trip?.routeDecisionEvents || []).filter((e)=>String(e.Decision || e.decision || "").toUpperCase()==="SWITCH").length}</strong></div></div>
      <div className="rl-muted-card">Mọi cảnh báo chỉ phản ánh dữ liệu lịch sử: “từng ghi nhận ngập – hiện trạng hiện tại chưa xác minh”.{appMode==="PREVIEW"?" Các sự kiện trong phiên Preview chỉ minh họa, chưa phải kết quả map-match." : ""}</div>
      <Button block onClick={() => setScreen("trip-detail")}>Xem chi tiết chuyến</Button><Button block variant="secondary" onClick={startNewTrip}>Tạo chuyến mới</Button><div className="rl-bottom-safe"/>
    </>
  );

  const renderHistory = () => (
    <>
      <Header title="Chuyến đi của bạn" subtitle="Các hành trình đã tạo"/>
      <div className="rl-page-intro compact"><h1>Lịch sử<br/>hành trình</h1><p>Xem lại trạng thái và thông tin của từng chuyến.</p></div>
      {trips.length ? <div className="rl-history-list">{trips.map((item) => (
        <button key={item.id} className="rl-history-card" onClick={() => openTrip(item)}>
          <div className="rl-history-icon"><Icon name="route" size={20}/></div>
          <div className="rl-history-copy"><div><strong>{item.title}</strong><Tag tone={item.status === "COMPLETED" ? "mint" : item.status === "RUNNING" ? "darkMint" : "neutral"}>{item.status === "COMPLETED" ? "Hoàn tất" : item.status === "RUNNING" ? "Đang đi" : item.status === "PAUSED" ? "Tạm dừng" : item.status === "READY" ? "Sẵn sàng" : item.status === "NO_ROUTE" ? "Không có tuyến" : "Đã tạo"}</Tag></div><span>{item.origin?.short} <Icon name="arrow" size={12}/> {item.destination?.short}</span><small>{formatDateTime(item.createdAt)}</small></div>
          <Icon name="chevron" color="#95AAAA"/>
        </button>
      ))}</div> : <div className="rl-empty"><div className="rl-empty-icon"><Icon name="route" size={26}/></div><strong>Chưa có chuyến đi nào</strong><span>Các hành trình bạn tạo sẽ xuất hiện ở đây.</span><Button onClick={startNewTrip}>Tạo chuyến đầu tiên</Button></div>}
      <BottomNav active="history" onHome={goHome} onHistory={goHistory} onSettings={goSettings} language={language}/>
    </>
  );

  const renderTripDetail = () => (
    <>
      <Header title="Chi tiết chuyến đi" subtitle={trip?.title || "Hành trình"} onBack={() => setScreen("history")}/>
      <div className="rl-detail-status"><Tag tone={trip?.status === "COMPLETED" ? "mint" : trip?.status === "RUNNING" ? "darkMint" : "neutral"}>{trip?.status || "NEW"}</Tag><span>{formatDateTime(trip?.createdAt)}</span></div>
      <div className="rl-detail-route"><div><i className="start-dot"/><span><small>ĐIỂM ĐI · {trip?.Origin_Node_ID}</small><strong>{trip?.origin?.title}</strong></span></div><div><i className="end-dot"/><span><small>ĐIỂM ĐẾN · {trip?.Destination_Node_ID}</small><strong>{trip?.destination?.title}</strong></span></div></div>
      <div className="rl-review-card"><div className="rl-detail-row"><span>Nguồn GPS</span><strong>{trip?.GPS_Source_Type || "Chưa bắt đầu"}</strong></div><div className="rl-detail-row"><span>Session_ID</span><strong>{trip?.id}</strong></div><div className="rl-detail-row"><span>OD_Version</span><strong>{trip?.OD_Version || 1}</strong></div><div className="rl-detail-row"><span>Graph_Version</span><strong>{trip?.Graph_Version || "Chưa kết nối"}</strong></div><div className="rl-detail-row"><span>Dataset_Version</span><strong>{trip?.Dataset_Version || DATASET_VERSION}</strong></div><div className="rl-detail-row"><span>Config_Version</span><strong>{trip?.Config_Version || "Preview/local"}</strong></div><div className="rl-detail-row"><span>Parameter_Snapshot_ID</span><strong>{trip?.Parameter_Snapshot_ID || "Chưa kết nối backend"}</strong></div><div className="rl-detail-row"><span>Phương tiện / nhóm hàng</span><strong>{[VEHICLE_TYPE_OPTIONS.find((o)=>o.code===trip?.Vehicle_Type)?.label,CARGO_GROUP_OPTIONS.find((o)=>o.code===trip?.Cargo_Group)?.label].filter(Boolean).join(" · ")||"Không chọn"}</strong></div></div>
      <FieldTitle title="Cảnh báo lịch sử"/>
      {trip?.alerts?.length ? <div className="rl-alert-history">{trip.alerts.map((a)=><div key={a.id}><span><Icon name="alert" size={17}/></span><div><strong>{a.title}</strong><small>{a.Alert_Type || "PREVIEW_DEMO"} · {a.Alert_State || a.Preview_Demo_State || "NOT_EVALUATED"} · {formatDateTime(a.createdAt)}</small><small>{a.text}</small></div></div>)}</div> : <div className="rl-muted-card">Chưa có cảnh báo lịch sử trong phiên.</div>}
      <FieldTitle title="Quyết định lộ trình"/>
      {trip?.routeDecisionEvents?.length ? <div className="rl-alert-history">{trip.routeDecisionEvents.map((e,i)=>{const decision=String(e.Decision || e.decision || "").toUpperCase();const decisionStatus=String(e.Decision_Status || e.decisionStatus || "").toUpperCase();const rejected=decisionStatus.startsWith("REJECTED");const decidedAt=e.Decision_Timestamp || e.decidedAt || e.decisionAt;const snapshotId=e.Snapshot_ID || e.snapshotId;const title=rejected?"Quyết định bị backend từ chối":decision==="SWITCH"?"Đã chọn tuyến thay thế":decision==="KEEP"?"Giữ tuyến hiện tại":"Quyết định chưa xác định";return <div key={i}><span><Icon name={!rejected && decision==="SWITCH"?"route":rejected?"alert":"checkCircle"} size={17}/></span><div><strong>{title}</strong><small>{formatDateTime(decidedAt)} · Snapshot {snapshotId || "Preview"}</small>{rejected && e.Rejection_Reason ? <small>{e.Rejection_Reason}</small> : null}</div></div>;})}</div> : <div className="rl-muted-card">Chưa có quyết định tuyến.</div>}
      {trip?.status === "RUNNING" || trip?.status === "PAUSED" ? <Button block onClick={() => setScreen("tracking")}>Quay lại theo dõi</Button> : null}<Button block variant="secondary" onClick={goHistory}>Quay lại lịch sử</Button><div className="rl-bottom-safe"/>
    </>
  );

  const renderSettings = () => (
    <>
      <Header title="Cài đặt" subtitle="Tùy chỉnh trải nghiệm của bạn" />
      <div className="rl-page-intro compact"><h1>Tùy chỉnh<br/>ứng dụng</h1><p>Ngôn ngữ, giao diện và môi trường chạy thử.</p></div>
      <div className="rl-settings-card"><div className="rl-settings-head"><span><Icon name="map" size={20}/></span><div><strong>Ngôn ngữ</strong><small>Chọn ngôn ngữ hiển thị.</small></div></div><label className="rl-input-label" htmlFor="rl-language-select">Ngôn ngữ hiển thị</label><select id="rl-language-select" className="rl-settings-select" value={language} onChange={(e)=>setLanguage(e.target.value)}><option value="vi">Tiếng Việt</option><option value="en">English</option></select></div>
      <div className="rl-settings-card"><div className="rl-settings-head"><span><Icon name="phone" size={20}/></span><div><strong>Giao diện</strong><small>Sáng, tối hoặc theo thiết bị.</small></div></div><div className="rl-theme-options" role="group" aria-label="Chọn giao diện"><button type="button" className={themeMode==="light"?"active":""} onClick={()=>setThemeMode("light")}><Icon name="sun" size={17}/><span>Sáng</span></button><button type="button" className={themeMode==="dark"?"active":""} onClick={()=>setThemeMode("dark")}><Icon name="moon" size={17}/><span>Tối</span></button><button type="button" className={themeMode==="system"?"active":""} onClick={()=>setThemeMode("system")}><Icon name="monitor" size={17}/><span>Theo thiết bị</span></button></div></div>
      <div className="rl-settings-card"><div className="rl-settings-head"><span><Icon name="alert" size={20}/></span><div><strong>Thông báo hành trình</strong><small>Nhắc khi có vị trí lịch sử đủ điều kiện.</small></div></div><button className={`rl-setting-toggle ${tripNotifications?"enabled":""}`} onClick={()=>setTripNotifications(v=>!v)} aria-pressed={tripNotifications}><span>{tripNotifications?"Đang bật":"Đang tắt"}</span><i><b/></i></button></div>
      <details className="rl-settings-card rl-settings-accordion">
        <summary className="rl-settings-head"><span><Icon name="settings" size={20}/></span><div><strong>Môi trường chạy &amp; kịch bản</strong><small>Thiết lập cho demo và nhóm phát triển.</small></div><Icon name="chevron" size={17}/></summary>
        <div className="rl-accordion-body"><label className="rl-input-label" htmlFor="rl-mode">Chế độ</label><select id="rl-mode" className="rl-settings-select" value={appMode} onChange={(e)=>setAppMode(e.target.value)} disabled={!!trip && trip.status !== "COMPLETED"}><option value="PREVIEW">Demo Preview</option><option value="CONNECTED">Connected Mode</option></select><label className="rl-input-label" htmlFor="rl-scenario">Kịch bản lịch sử</label><select id="rl-scenario" className="rl-settings-select" value={selectedScenarioId} onChange={(e)=>setSelectedScenarioId(e.target.value)} disabled={!!trip && trip.status !== "COMPLETED"}>{Object.entries(HISTORICAL_SCENARIOS).map(([id,sc])=><option key={id} value={id}>{id} · {sc.name}</option>)}</select><Button block small variant="secondary" onClick={()=>pickDemoScenario(selectedScenarioId)} disabled={!!trip && trip.status !== "COMPLETED"}>Dùng điểm đi mẫu của kịch bản</Button>{selectedScenarioId === "SC-05" ? <div className="rl-row" style={{gap:8}}><Button block small variant="quiet" onClick={()=>{const p=POINTS.find(x=>x.nodeId==="5758104218");if(p){setOrigin(p);setOriginMode("MAP_MANUAL");setDestination(null);setScreen("destination");}}} disabled={!!trip && trip.status !== "COMPLETED"}>Chọn cụm 2</Button></div> : null}<p className="rl-settings-help">{HISTORICAL_SCENARIOS[selectedScenarioId]?.note || "Chọn Node_ID/OD theo danh sách đã chuẩn bị."} {selectedScenarioId === "SC-05" ? "SC-05 có hai cụm một chiều riêng biệt; không nối thành một tuyến." : selectedScenarioId === "SC-06" ? "SC-06 là kịch bản kết hợp; không có nghĩa các vị trí ngập đồng thời." : ""}</p><p className="rl-settings-help">{appMode==="PREVIEW"?"Preview chỉ minh họa luồng UI; không phải map-match hoặc kết quả Dijkstra/Yen.":"Connected Mode cần GraphML và ResilientLogAPI. Thiếu adapter/dữ liệu hợp lệ thì không tự tạo tuyến hoặc cảnh báo."}</p></div>
      </details>
      <details className="rl-settings-card rl-settings-accordion">
        <summary className="rl-settings-head"><span><Icon name="sliders" size={20}/></span><div><strong>Tham số phiên</strong><small>Cấu hình sẽ được chụp cùng lần chạy.</small></div><Icon name="chevron" size={17}/></summary>
        <div className="rl-accordion-body"><label className="rl-input-label" htmlFor="rl-warning-distance">Khoảng cảnh báo trước (m)</label><input id="rl-warning-distance" className="rl-settings-select" disabled={!!trip && trip.status !== "COMPLETED" && trip.status !== "NEW"} type="number" min="50" max="2000" step="50" value={config.warningDistance} onChange={(e)=>setConfig(c=>({...c,warningDistance:Math.max(50,Math.min(2000,Number(e.target.value)||300))}))}/><small className="rl-settings-help">300 m là giá trị demo khởi đầu, chưa hiệu chuẩn hiện trường.</small><label className="rl-input-label" htmlFor="rl-gps-accuracy">Ngưỡng accuracy DEVICE (m)</label><input id="rl-gps-accuracy" className="rl-settings-select" disabled={!!trip && trip.status !== "COMPLETED" && trip.status !== "NEW"} type="number" min="5" max="200" placeholder="Chưa chốt" value={config.gpsAccuracyLimit ?? ""} onChange={(e)=>setConfig(c=>({...c,gpsAccuracyLimit:e.target.value===""?null:Math.max(5,Math.min(200,Number(e.target.value)||5))}))}/><label className="rl-input-label" htmlFor="rl-gps-age">Tuổi mẫu GPS tối đa (giây)</label><input id="rl-gps-age" className="rl-settings-select" disabled={!!trip && trip.status !== "COMPLETED" && trip.status !== "NEW"} type="number" min="3" max="120" placeholder="Chưa chốt" value={config.gpsMaxAge ?? ""} onChange={(e)=>setConfig(c=>({...c,gpsMaxAge:e.target.value===""?null:Math.max(3,Math.min(120,Number(e.target.value)||3))}))}/><label className="rl-input-label" htmlFor="rl-yen-k">Số ứng viên Yen (tối đa 3)</label><select id="rl-yen-k" className="rl-settings-select" disabled={!!trip && trip.status !== "COMPLETED" && trip.status !== "NEW"} value={config.yenK} onChange={(e)=>setConfig(c=>({...c,yenK:Math.min(3,Math.max(1,Number(e.target.value)||3))}))}><option value="1">1</option><option value="2">2</option><option value="3">3</option></select><label className="rl-input-label" htmlFor="rl-sim-interval">Chu kỳ mô phỏng (ms)</label><input id="rl-sim-interval" className="rl-settings-select" disabled={!!trip && trip.status !== "COMPLETED" && trip.status !== "NEW"} type="number" min="200" max="5000" step="100" value={config.simulatedInterval} onChange={(e)=>setConfig(c=>({...c,simulatedInterval:Math.max(200,Math.min(5000,Number(e.target.value)||900))}))}/><label className="rl-input-label" htmlFor="rl-sim-step">Bước tiến trình Preview (%)</label><input id="rl-sim-step" className="rl-settings-select" disabled={!!trip && trip.status !== "COMPLETED" && trip.status !== "NEW"} type="number" min="0.5" max="10" step="0.5" value={config.simulatedStep} onChange={(e)=>setConfig(c=>({...c,simulatedStep:Math.max(0.5,Math.min(10,Number(e.target.value)||2.5))}))}/><label className="rl-input-label" htmlFor="rl-sim-step-distance">Bước GPS SIMULATED Connected (m)</label><input id="rl-sim-step-distance" className="rl-settings-select" disabled={!!trip && trip.status !== "COMPLETED" && trip.status !== "NEW"} type="number" min="1" max="500" step="1" placeholder="Chưa chốt trong Dataset" value={config.simulatedStepDistanceM ?? ""} onChange={(e)=>setConfig(c=>({...c,simulatedStepDistanceM:e.target.value===""?null:Math.max(1,Math.min(500,Number(e.target.value)||1))}))}/><label className="rl-input-label" htmlFor="rl-jaccard">Ngưỡng lọc trùng Jaccard (0–1)</label><input id="rl-jaccard" className="rl-settings-select" disabled={!!trip && trip.status !== "COMPLETED" && trip.status !== "NEW"} type="number" min="0" max="1" step="0.01" placeholder="Chưa chốt sau thử nghiệm" value={config.jaccardThreshold ?? ""} onChange={(e)=>setConfig(c=>({...c,jaccardThreshold:e.target.value===""?null:Math.max(0,Math.min(1,Number(e.target.value)))}))}/><p className="rl-settings-help">Tốc độ theo loại đường, Jaccard, debounce/cooldown và ngưỡng GPS chưa được Dataset chốt. Connected Mode chỉ sử dụng bộ CONFIG_SET đã đăng ký do backend trả về; các giá trị Preview không được xem là cấu hình chuẩn.</p></div>
      </details>
      <div className="rl-settings-card"><div className="rl-settings-head"><span><Icon name="locate" size={20}/></span><div><strong>Quyền vị trí</strong><small>Chỉ thu thập GPS DEVICE trong Session đang chạy.</small></div></div><p className="rl-settings-help">Khi kết thúc hoặc tạm dừng phiên, ứng dụng dừng nhận mẫu GPS. Không thu thập danh tính tài xế.</p></div>
      <div className="rl-settings-card"><div className="rl-settings-head"><span><Icon name="map" size={20}/></span><div><strong>Thông tin bản đồ</strong><small>© OpenStreetMap contributors</small></div></div><p className="rl-settings-help">Thông tin lịch sử không khẳng định tình trạng đường hiện tại, không biến cạnh lịch sử thành đóng/hạn chế.</p></div>
      <BottomNav active="settings" onHome={goHome} onHistory={goHistory} onSettings={goSettings} language={language}/>
    </>
  );

  const renderScreen = () => {
    switch (screen) {
      case "home": return renderHome();
      case "origin": return renderOrigin();
      case "origin-preview": return renderOriginPreview();
      case "destination": return renderDestination();
      case "manual-picker": return renderManualPicker();
      case "review-trip": return renderReviewTrip();
      case "calculating": return renderCalculating();
      case "route-ready": return renderRouteReady();
      case "gps-source": return renderGpsSource();
      case "tracking": return renderTracking();
      case "route-options": return renderRouteOptions();
      case "complete": return renderComplete();
      case "history": return renderHistory();
      case "trip-detail": return renderTripDetail();
      case "settings": return renderSettings();
      default: return renderHome();
    }
  };

  const appContent = (
    <>
      <style>{STYLES}{`@media(max-width:480px){.rl-shell{width:100%;max-width:430px}.rl-scroll{padding-bottom:calc(74px + env(safe-area-inset-bottom))}.rl-page-intro{margin:10px 0 13px}.rl-page-intro h1{font-size:25px;line-height:1.1}.rl-settings-card{padding:12px;margin-bottom:8px}.rl-live-map-wrap{height:270px}.rl-tracking-summary{padding:10px 13px}.rl-route-option{padding:11px}.rl-review-card{margin-top:10px}.rl-review-map{height:150px}.rl-trip-optional .rl-accordion-body{padding-left:12px;padding-right:12px}.rl-bottom-safe{height:8px}}`}</style>
      <main className={`rl-shell ${appMode === "PREVIEW" ? "mode-preview" : "mode-connected"}`}>
        <div className="rl-scroll">{renderScreen()}</div>
      </main>
      {toast ? <div className={`rl-toast ${toast.tone === "warning" ? "warning" : ""}`}><Icon name={toast.tone === "warning" ? "alert" : "checkCircle"} size={17}/>{toast.message}</div> : null}
      {overlay === "end-confirm" ? (
        <div className="rl-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) setOverlay(null); }}>
          <div className="rl-dialog">
            <div className="rl-dialog-icon"><Icon name="flag" size={26}/></div>
            <h2>Kết thúc chuyến đi?</h2>
            <p>Ứng dụng sẽ dừng nhận cập nhật GPS và lưu lại thông tin hành trình hiện tại.</p>
            <Button block onClick={() => finishTrip("USER_ENDED")}>Kết thúc chuyến</Button>
            <Button block variant="secondary" onClick={() => setOverlay(null)}>Tiếp tục theo dõi</Button>
          </div>
        </div>
      ) : null}
      {overlay === "history-detail" ? (
        <div className="rl-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) setOverlay(null); }}>
          <div className="rl-dialog history">
            <div className="rl-dialog-icon warm"><Icon name="alert" size={26}/></div>
            <Tag tone="warm">THÔNG TIN LỊCH SỬ</Tag>
            <h2>{trip?.alerts?.slice(-1)[0]?.location || "Vị trí từng ghi nhận ngập"}</h2>
            <p>Đây là thông tin lịch sử gắn với đoạn đường trên tuyến bạn đã chọn. Tình trạng hiện tại cần được xác nhận tại thời điểm di chuyển.</p>
            <div className="rl-source-detail"><span>Ngày ghi nhận</span><strong>{HISTORICAL_SCENARIOS[trip?.alerts?.slice(-1)[0]?.scenarioId]?.date || "Theo hồ sơ sự kiện"}</strong><span>Nguồn tham khảo</span><strong>{HISTORICAL_SCENARIOS[trip?.alerts?.slice(-1)[0]?.scenarioId]?.source || "Bộ dữ liệu lịch sử ResilientLog"}</strong></div>
            <div className="rl-history-disclaimer">Thông tin này không khẳng định đường đang ngập, bị đóng hoặc bị hạn chế.</div>
            <Button block onClick={() => setOverlay(null)}>Đã hiểu</Button>
          </div>
        </div>
      ) : null}
      {overlay === "map-legend" ? (
        <div className="rl-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) setOverlay(null); }}>
          <div className="rl-dialog">
            <h2>Thông tin bản đồ</h2>
            <div className="rl-legend-row"><i className="legend-current"/> Tuyến đang sử dụng</div>
            <div className="rl-legend-row"><i className="legend-history"/> Vị trí có ghi nhận lịch sử</div>
            <div className="rl-legend-row"><i className="legend-gps"/> Vị trí GPS hiện tại</div>
            <p className="rl-settings-help">Vị trí thực tế của đường cần được xác minh. Thông tin lịch sử không đại diện cho tình trạng ngập hiện tại.</p>
            <Button block onClick={() => setOverlay(null)}>Đóng</Button>
          </div>
        </div>
      ) : null}
    </>
  );

  return (
    <div className="rl-app" data-theme={effectiveTheme} data-language={language}>
      {localizeReactNode(appContent, language)}
    </div>
  );
}

const STYLES = `
@import url('https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&display=swap');
:root{--aqua:${THEME.aqua};--aqua-dark:${THEME.aquaDark};--aqua-deep:${THEME.aquaDeep};--ink:${THEME.ink};--muted:${THEME.muted};--line:${THEME.line};--canvas:${THEME.canvas};--mint:${THEME.mint};--orange:${THEME.orange};font-family:'Be Vietnam Pro',Inter,system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:var(--ink);background:#eaf5f3}
*{box-sizing:border-box}
.rl-settings-accordion{padding:0;overflow:hidden}
.rl-settings-accordion>summary{list-style:none;cursor:pointer;padding:15px 16px;margin:0}
.rl-settings-accordion>summary::-webkit-details-marker{display:none}
.rl-settings-accordion>summary>svg:last-child{margin-left:auto;transition:transform .18s ease}
.rl-settings-accordion[open]>summary>svg:last-child{transform:rotate(90deg)}
.rl-accordion-body{padding:0 16px 16px}
body{margin:0;background:#eaf5f3}
button,input{font:inherit}
button{cursor:pointer}
.rl-app{min-height:100vh;background:radial-gradient(circle at 15% 4%,#d8f7f1 0,#edf8f6 27%,#f2f8f7 100%);display:flex;justify-content:center;padding:0 12px}
.rl-shell{width:100%;max-width:430px;min-height:100vh;background:#fff;position:relative;box-shadow:0 22px 80px rgba(17,75,77,.12);overflow:hidden}
.rl-scroll{min-height:100vh;padding-bottom:74px;overflow-x:hidden}
.rl-header{height:76px;display:flex;align-items:center;gap:12px;padding:0 20px;border-bottom:1px solid #eff5f4;background:rgba(255,255,255,.96);position:sticky;top:0;z-index:15;backdrop-filter:blur(14px)}
.rl-mark{width:38px;height:38px;border-radius:13px;background:linear-gradient(135deg,#30d5c9,#0b9c9d);display:grid;place-items:center;color:#fff;font-size:21px;font-weight:800;box-shadow:0 6px 14px rgba(24,178,170,.24)}
.rl-header-back{width:38px;height:38px;border:0;background:#f2f8f7;color:#32575a;border-radius:12px;display:grid;place-items:center}
.rl-header-copy{display:flex;flex-direction:column;gap:3px;min-width:0;flex:1}
.rl-header-copy strong{font-size:15px;font-weight:800;letter-spacing:-.25px}
.rl-header-copy span{font-size:10.5px;color:#829597;font-weight:500}
.rl-header-live{display:flex;align-items:center;gap:6px;color:#658184;font-size:10px;font-weight:700;background:#f1faf8;padding:7px 9px;border-radius:20px}
.rl-header-live i,.rl-live-label i{width:7px;height:7px;border-radius:50%;background:#28c7a2;box-shadow:0 0 0 3px rgba(40,199,162,.13)}
.rl-tag{display:inline-flex;align-items:center;gap:4px;padding:6px 9px;border-radius:8px;font-size:9px;line-height:1;font-weight:800;letter-spacing:.5px;white-space:nowrap}
.rl-tag-mint{background:#e4f9f5;color:#0b8d83}
.rl-tag-darkMint{background:#d4f5ef;color:#067c79}
.rl-tag-warm{background:#fff2e1;color:#a56a22}
.rl-tag-neutral{background:#f1f5f4;color:#728789}
.rl-tag-dark{background:#d5f7f1;color:#096f70}
.rl-btn{border:0;border-radius:14px;min-height:48px;padding:0 18px;display:inline-flex;flex-wrap:nowrap;align-items:center;justify-content:center;gap:9px;font-size:13px;font-weight:800;white-space:nowrap;transition:transform .16s ease,box-shadow .16s ease,background .16s ease}
.rl-btn:active{transform:scale(.985)}
.rl-btn:disabled{opacity:.46;cursor:not-allowed;box-shadow:none}
.rl-btn-primary{color:#fff;background:linear-gradient(135deg,#2acfc4,#0fa7a3);box-shadow:0 8px 18px rgba(22,180,171,.2)}
.rl-btn-secondary{color:#0e7f80;background:#e9f8f5;border:1px solid #d9f0ec;box-shadow:none}
.rl-btn-quiet{color:#45666a;background:#f4f8f7;box-shadow:none}
.rl-btn-block{width:100%;max-width:100%}.rl-btn>span{display:inline-block;white-space:nowrap;flex:0 0 auto}.rl-btn>svg{display:block;flex:0 0 auto}
.rl-btn-small{min-height:38px;padding:0 13px;border-radius:11px;font-size:11px}
.rl-home-hero{margin:16px 16px 22px;padding:22px 18px 20px;border-radius:24px;background:linear-gradient(132deg,#d9f8f2 0%,#eafaf7 50%,#ccf1ec 100%);position:relative;overflow:hidden;min-height:250px;display:flex}
.rl-home-copy{position:relative;z-index:2;width:65%}
.rl-home-copy h1{font-size:27px;line-height:1.2;letter-spacing:-1.15px;margin:15px 0 9px;font-weight:800;color:#123c40}
.rl-home-copy h1 span{color:#078e90}
.rl-home-copy p{font-size:11px;color:#547579;line-height:1.65;margin:0 0 18px;max-width:210px}
.rl-home-copy .rl-btn{min-height:43px;font-size:11px;padding:0 14px}
.rl-hero-art{position:absolute;right:-14px;bottom:-8px;width:48%;height:100%}
.rl-hero-circle{position:absolute;border-radius:50%;background:rgba(255,255,255,.55)}
.rl-hero-circle.c1{width:180px;height:180px;right:-30px;top:19px}
.rl-hero-circle.c2{width:116px;height:116px;right:18px;top:54px;background:rgba(36,198,190,.13)}
.rl-hero-pin{position:absolute;right:60px;top:79px;width:58px;height:58px;border-radius:20px 20px 20px 5px;transform:rotate(-45deg);background:linear-gradient(135deg,#27cfc3,#078c90);display:grid;place-items:center;box-shadow:0 12px 24px rgba(4,126,128,.2)}
.rl-hero-pin svg{transform:rotate(45deg)}
.rl-hero-road{position:absolute;right:-13px;bottom:18px;width:205px;height:72px;border-top:9px solid rgba(255,255,255,.95);border-bottom:9px solid rgba(255,255,255,.95);transform:rotate(-23deg);opacity:.9}
.rl-hero-road:before{content:"";position:absolute;left:0;right:0;top:27px;border-top:2px dashed #9bd5ce}
.rl-hero-road span{position:absolute;width:8px;height:8px;background:#15b5ad;border:2px solid #fff;border-radius:50%;top:-9px}
.rl-hero-road span:nth-child(1){left:24px}.rl-hero-road span:nth-child(2){left:92px;top:58px}.rl-hero-road span:nth-child(3){right:16px}
.rl-resume-card{margin:0 18px 20px;padding:13px;border:1px solid #d9f0ec;background:#f5fcfa;border-radius:17px;display:flex;align-items:center;gap:11px}
.rl-resume-icon{width:40px;height:40px;background:#d9f6f0;color:#078b87;border-radius:13px;display:grid;place-items:center}
.rl-resume-content{min-width:0;flex:1;display:flex;flex-direction:column;gap:4px}
.rl-resume-content small{font-size:8px;color:#138c86;font-weight:800;letter-spacing:.7px}
.rl-resume-content strong{font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rl-resume-content strong span{color:#20b8ad}
.rl-resume-content>span{font-size:9px;color:#7c9495}
.rl-resume-card>button{width:30px;height:30px;border:0;background:#fff;border-radius:10px;color:#2b7475}
.rl-home-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:9px;margin:0 18px 26px}
.rl-home-section-head{display:flex;align-items:flex-end;justify-content:space-between;margin:0 0 12px}
.rl-home-section-head .rl-field-title{margin-bottom:0}
.rl-see-all{border:0;background:none;color:#078e90;font-size:10px;font-weight:800;padding:4px 2px}
.rl-recent-list{display:flex;flex-direction:column;gap:9px;margin:0 16px 22px}
.rl-recent-card{width:100%;display:flex;align-items:center;gap:10px;text-align:left;background:#fff;border:1px solid #edf3f2;border-radius:15px;padding:12px}
.rl-recent-icon{width:38px;height:38px;display:grid;place-items:center;border-radius:12px;background:#e4f8f4;color:#0a9690;flex-shrink:0}
.rl-recent-copy{display:flex;flex:1;min-width:0;flex-direction:column;gap:5px}
.rl-recent-copy strong{font-size:10.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rl-recent-copy strong svg{display:inline;vertical-align:middle;color:#19aaa2}
.rl-recent-copy small{font-size:9px;color:#8ba0a1}
.rl-home-empty{margin:0 16px 20px;padding:20px 15px;border:1px dashed #cde8e3;border-radius:16px;background:#f8fcfb;display:flex;flex-direction:column;align-items:center;text-align:center;gap:7px;color:#7a9393}
.rl-home-empty>span{width:42px;height:42px;border-radius:14px;background:#e3f8f4;color:#0b9892;display:grid;place-items:center}
.rl-home-empty strong{font-size:11px;color:#375d60}
.rl-home-empty small{font-size:9px}
.rl-setting-toggle{display:flex;align-items:center;justify-content:space-between;width:100%;margin-top:14px;padding:0;border:0;background:transparent;color:#829798;font-size:10px;font-weight:700}
.rl-setting-toggle i{width:42px;height:24px;border-radius:20px;background:#dce7e5;display:flex;align-items:center;padding:3px;transition:background .15s ease}
.rl-setting-toggle i b{width:18px;height:18px;background:#fff;border-radius:50%;box-shadow:0 1px 4px rgba(0,0,0,.12);transition:transform .15s ease}
.rl-setting-toggle.enabled{color:#078e90}
.rl-setting-toggle.enabled i{background:#20bbb1;justify-content:flex-end}


.rl-report-summary-head strong{font-size:12px}


.rl-report-summary-row>div{display:flex;flex-direction:column;gap:3px}
.rl-report-summary-row strong{font-size:11px}
.rl-report-summary-row small{font-size:9px;color:#8ca0a1}
.rl-report-dot{width:9px;height:9px;border-radius:50%;flex-shrink:0}

.rl-map-legend .legend-alt,.rl-map-legend .legend-alt-two{display:inline-block;width:16px;height:4px;border-radius:4px;margin-right:5px;vertical-align:middle}.rl-map-legend .legend-alt{background:#E99A43}.rl-map-legend .legend-alt-two{background:#8273D8}
.rl-post-check-actions{display:flex;flex-direction:column;gap:9px;margin-top:18px}


.rl-home-stats>div{padding:12px 10px;border:1px solid #edf3f2;border-radius:15px;display:flex;flex-direction:column;align-items:flex-start;gap:5px;background:#fff}
.rl-stat-icon{width:28px;height:28px;border-radius:9px;background:#eaf9f6;color:#0e9993;display:grid;place-items:center}
.rl-home-stats strong{font-size:19px;line-height:1.1;font-weight:800}
.rl-home-stats small{font-size:9px;color:#849798}
.rl-field-title{margin:0 20px 12px;display:flex;align-items:flex-end;justify-content:space-between}
.rl-field-title>div{display:flex;flex-direction:column;gap:3px}
.rl-field-title strong{font-size:14px;font-weight:800}
.rl-field-title small{font-size:10px;color:#8ca0a1}
.rl-quick-list{margin:0 16px 18px;display:flex;flex-direction:column;gap:8px}
.rl-quick-card{width:100%;border:1px solid #edf3f2;background:#fff;border-radius:15px;padding:11px 12px;display:flex;align-items:center;gap:11px;text-align:left}
.rl-quick-icon{width:38px;height:38px;border-radius:12px;display:grid;place-items:center;background:#e5f8f4;color:#0f9992}
.rl-quick-icon.q1{background:#eff6ff;color:#5786c4}.rl-quick-icon.q2{background:#fff5e9;color:#c68c45}
.rl-quick-copy{display:flex;flex-direction:column;gap:4px;flex:1;min-width:0}
.rl-quick-copy strong{font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rl-quick-copy small{font-size:9px;color:#8ba0a1}
.rl-note-card{margin:16px 18px;padding:12px 13px;border-radius:13px;background:#f5faf9;border:1px solid #e8f2f0;color:#6d8587;display:flex;gap:10px;align-items:flex-start;font-size:9px;line-height:1.6}
.rl-note-card svg{color:#119c96;flex-shrink:0;margin-top:1px}
.rl-bottom-nav{position:fixed;z-index:20;bottom:0;left:50%;transform:translateX(-50%);width:min(456px,100%);height:70px;border-top:1px solid #eaf1f0;background:rgba(255,255,255,.96);display:flex;align-items:center;justify-content:space-around;padding:6px 18px calc(6px + env(safe-area-inset-bottom));backdrop-filter:blur(16px)}
.rl-bottom-nav button{border:0;background:transparent;color:#92a5a6;display:flex;flex-direction:column;align-items:center;gap:4px;font-size:9px;font-weight:700;min-width:76px}
.rl-bottom-nav button.active{color:#089591}
.rl-bottom-nav button.active svg{filter:drop-shadow(0 3px 5px rgba(23,181,170,.16))}
.rl-page-intro{padding:25px 22px 18px}
.rl-page-intro h1{font-size:29px;line-height:1.14;letter-spacing:-1.05px;margin:12px 0 9px;font-weight:800}
.rl-page-intro p{font-size:11px;color:#7b9294;line-height:1.65;margin:0;max-width:335px}
.rl-page-intro.compact{padding-top:22px;padding-bottom:14px}
.rl-page-intro.compact h1{font-size:26px}
.rl-stepper{display:flex;align-items:center;justify-content:space-between;margin:19px 24px 0;position:relative}
.rl-stepper:before{content:"";position:absolute;height:2px;background:#e8f1ef;left:16%;right:16%;top:13px}
.rl-step{position:relative;z-index:1;display:flex;flex-direction:column;align-items:center;gap:6px;min-width:70px}
.rl-step span{width:27px;height:27px;border-radius:50%;background:#edf3f2;color:#8ca1a1;display:grid;place-items:center;font-size:10px;font-weight:800;border:3px solid #fff}
.rl-step small{font-size:9px;color:#9aabab;font-weight:600}
.rl-step.active span,.rl-step.done span{background:#18bcb3;color:white;box-shadow:0 0 0 1px #a9e9e2}
.rl-step.active small,.rl-step.done small{color:#148d89}
.rl-location-choice{margin:0 18px;padding:14px;border:1px solid #dcefeb;border-radius:17px;background:#f3fbf9;display:flex;align-items:center;gap:11px}
.rl-location-choice-icon{width:43px;height:43px;border-radius:14px;background:#dcf7f1;color:#0a9690;display:grid;place-items:center}
.rl-location-choice-copy{flex:1;display:flex;flex-direction:column;gap:4px}
.rl-location-choice-copy strong{font-size:12px}
.rl-location-choice-copy span{font-size:9px;color:#829899}
.rl-gps-preview{margin:12px 18px;padding:12px;border:1px solid #dcefeb;border-radius:17px;background:#fff}
.rl-preview-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:9px}
.rl-preview-head>span{font-size:10px;color:#829899;font-weight:700}
.rl-gps-preview p{font-size:10px;line-height:1.6;color:#7c9092;margin:10px 2px}
.rl-inline-error{margin:12px 18px;padding:11px 12px;border-radius:12px;background:#fff5ed;color:#95682f;font-size:10px;line-height:1.6;display:flex;gap:8px;align-items:flex-start}
.rl-inline-error svg{flex-shrink:0}
.rl-locating{margin:12px 22px;display:flex;align-items:center;gap:9px;color:#779294;font-size:10px}
.rl-spinner{width:16px;height:16px;border:2px solid #ccece7;border-top-color:#0ea49f;border-radius:50%;display:inline-block;animation:rl-spin .8s linear infinite}
.rl-spinner.large{width:38px;height:38px;border-width:3px}
@keyframes rl-spin{to{transform:rotate(360deg)}}
.rl-or-divider{display:flex;align-items:center;gap:12px;justify-content:center;color:#a4b3b3;font-size:9px;margin:21px 28px}
.rl-or-divider span{height:1px;background:#edf2f1;flex:1}
.rl-manual-choice{margin:0 18px;padding:14px 13px;width:calc(100% - 36px);border:1px solid #edf2f1;border-radius:16px;display:flex;align-items:center;gap:11px;background:#fff;text-align:left}
.rl-manual-icon{width:42px;height:42px;background:#f2f7f6;color:#4c7779;border-radius:13px;display:grid;place-items:center}
.rl-manual-choice>span:nth-child(2){display:flex;flex-direction:column;gap:4px;flex:1}
.rl-manual-choice strong{font-size:11px}
.rl-manual-choice small{font-size:9px;color:#8ea2a3}
.rl-selected-point{margin:0 18px 16px;padding:12px;border:1px solid #e7f1ef;border-radius:15px;display:flex;align-items:center;gap:10px}
.point-start{width:34px;height:34px;border-radius:11px;background:#e3f8f3;color:#0d9992;display:grid;place-items:center}
.rl-selected-point>div{display:flex;flex-direction:column;gap:3px;flex:1}
.rl-selected-point small,.rl-review-line small{font-size:8px;color:#7ea09e;font-weight:800;letter-spacing:.6px}
.rl-selected-point strong{font-size:10px;line-height:1.4}
.rl-selected-point span{font-size:9px;color:#879b9d}
.rl-selected-point button{border:0;background:#f2f8f6;color:#218f8c;width:31px;height:31px;border-radius:10px;display:grid;place-items:center}
.rl-destination-placeholder{margin:18px;padding:16px;background:#f7fbfa;border:1px dashed #cfe5e1;border-radius:15px;color:#88a1a2;font-size:11px}
.rl-search{margin:18px;display:flex;align-items:center;gap:9px;padding:0 13px;height:46px;border:1px solid #e3eeec;border-radius:13px;color:#8aa0a1;background:#fbfdfd}
.rl-search input{border:0;outline:0;background:transparent;flex:1;min-width:0;font-size:11px;color:#27494d}
.rl-search button{border:0;background:transparent;color:#8aa0a1}
.rl-pick-hint{margin:0 20px 12px;color:#83999a;font-size:9px;display:flex;gap:7px;align-items:center}
.rl-pick-hint svg{color:#11a29a}
.rl-point-list{margin:10px 17px 16px;display:flex;flex-direction:column;gap:7px;max-height:min(38vh,320px);overflow-y:auto;overscroll-behavior:contain;padding-right:3px}
.rl-point-list.large{margin-top:0;max-height:calc(100dvh - 230px);min-height:180px}
.rl-point-item{display:flex;align-items:center;gap:10px;text-align:left;border:1px solid #edf3f2;border-radius:14px;padding:12px 11px;background:#fff}
.rl-point-pin{width:36px;height:36px;border-radius:11px;background:#e8f8f5;color:#0a9b92;display:grid;place-items:center;flex-shrink:0}
.rl-point-pin.destination{background:#fff4e8;color:#bd8645}
.rl-point-text{display:flex;flex-direction:column;gap:4px;flex:1;min-width:0}
.rl-point-text strong{font-size:10.5px;line-height:1.45}
.rl-point-text small{font-size:9px;color:#8ca0a1}
.rl-empty{margin:22px 18px;padding:32px 18px;border:1px dashed #dbe9e6;border-radius:18px;display:flex;align-items:center;flex-direction:column;gap:9px;color:#7f9697;text-align:center}
.rl-empty strong{font-size:13px;color:#365a5d}
.rl-empty span{font-size:10px;line-height:1.5}
.rl-empty-icon{width:50px;height:50px;border-radius:17px;background:#e9f8f5;color:#109d95;display:grid;place-items:center}
.rl-suggestion-label{margin:20px 22px 8px;font-size:8px;letter-spacing:.8px;color:#8ca1a2;font-weight:800}
.rl-btn+.rl-suggestion-label{margin-top:20px}













.rl-route-preview-card{margin:0 18px 18px;border:1px solid #e8f0ef;border-radius:16px;padding:14px}
.rl-route-preview-heading{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px}
.rl-route-preview-heading strong{font-size:12px}
.rl-route-stop{display:flex;align-items:center;gap:11px;margin:11px 0}
.rl-route-stop>i{width:10px;height:10px;border-radius:50%;border:2px solid #18afa5;background:#fff;flex-shrink:0}
.rl-route-stop>i.end{border-color:#de9a50}
.rl-route-stop span{display:flex;flex-direction:column;gap:3px}
.rl-route-stop small{font-size:8px;color:#93a6a7;font-weight:800}
.rl-route-stop strong{font-size:10px}
.rl-text-button{border:0;background:transparent;color:#0e9290;font-size:10px;font-weight:700;padding:12px;width:100%}
.rl-review-map{height:174px;overflow:hidden;border-radius:18px;margin:0 18px 14px}
.rl-review-confirm{padding:0 18px;margin:0 0 8px}
.rl-review-confirm .rl-btn{width:100%;min-height:56px;padding:0 16px;font-size:14px;letter-spacing:.1px;white-space:nowrap;flex-wrap:nowrap}
.rl-review-confirm .rl-btn>span{white-space:nowrap;flex:0 0 auto}
.rl-review-map .rl-map-art{height:100%}
.rl-review-card{margin:0 18px 15px;border:1px solid #e8f0ef;border-radius:16px;padding:14px}
.rl-review-line{display:flex;align-items:flex-start;gap:10px}
.rl-review-line>div{display:flex;flex-direction:column;gap:4px;flex:1}
.rl-review-line strong{font-size:10px;line-height:1.5}
.rl-review-line span:not(.start-dot):not(.end-dot){font-size:9px;color:#879b9c}
.rl-review-line button{border:0;background:#eff9f6;color:#0c9690;border-radius:8px;font-size:9px;padding:6px 9px;font-weight:700}
.start-dot,.end-dot{width:10px;height:10px;border:2px solid #15a9a1;border-radius:50%;background:#fff;margin-top:7px;flex-shrink:0}
.end-dot{border-color:#df9951}
.rl-review-separator{height:1px;background:#eff3f2;margin:12px 0}




.rl-processing{min-height:calc(100vh - 74px);padding:70px 30px 40px;display:flex;flex-direction:column;align-items:center;text-align:center}
.rl-processing-orb{width:100px;height:100px;border-radius:34px;background:linear-gradient(135deg,#ddfaf3,#edfcf9);display:grid;place-items:center;margin-bottom:28px;box-shadow:0 12px 30px rgba(18,170,161,.12)}
.rl-processing h1{font-size:29px;line-height:1.14;letter-spacing:-1px;margin:15px 0 10px}
.rl-processing p{font-size:11px;color:#819899;line-height:1.65;max-width:260px}
.rl-process-steps{display:flex;flex-direction:column;gap:15px;margin-top:35px;width:100%;max-width:260px;text-align:left}
.rl-process-steps span{font-size:10px;color:#a0b0b1;display:flex;align-items:center;gap:10px}
.rl-process-steps span.done{color:#168d86}.rl-process-steps span.active{color:#2e6869;font-weight:700}
.rl-process-steps i{width:14px;height:14px;border-radius:50%;border:2px solid #dceae8;display:inline-block}
.rl-process-steps .active i{border-color:#18bcb3;border-top-color:transparent;animation:rl-spin .8s linear infinite}
.rl-route-ready-head{padding:20px 20px 14px}
.rl-route-ready-head h1{font-size:25px;margin:11px 0 5px;letter-spacing:-.8px}
.rl-route-ready-head p{font-size:10px;color:#789192;display:flex;align-items:center;gap:7px;margin:0}
.rl-map-art{height:330px;width:100%;position:relative;background:#f0f8f6;overflow:hidden}
.rl-map-art.compact{height:230px}
.rl-map-art svg{width:100%;height:100%;display:block}
.rl-map-legend{position:absolute;left:12px;bottom:12px;display:flex;gap:11px;background:rgba(255,255,255,.93);padding:8px 10px;border-radius:10px;box-shadow:0 3px 10px rgba(19,74,73,.08)}
.rl-map-legend span{font-size:8px;color:#648083;display:flex;align-items:center;gap:5px}
.legend-current,.legend-history,.legend-gps{width:8px;height:8px;border-radius:50%;display:inline-block}
.legend-current{background:#0d9991}.legend-history{background:#dfa04e}.legend-gps{background:#21c7c4}
.rl-map-credit{position:absolute;right:8px;bottom:9px;font-size:7px;color:#9cb0af;background:rgba(255,255,255,.7);padding:4px 6px;border-radius:5px}
.rl-route-metrics{display:grid;grid-template-columns:1fr 1fr 1fr;padding:14px 12px;margin:0 14px;border-bottom:1px solid #eff4f3}
.rl-route-metrics>div{display:flex;flex-direction:column;gap:5px;padding:0 7px;border-right:1px solid #edf2f1}
.rl-route-metrics>div:last-child{border:0}
.rl-route-metrics small{font-size:8px;color:#8ca0a1}
.rl-route-metrics strong{font-size:14px}
.rl-route-metrics em{font-size:9px;font-style:normal;color:#829697;font-weight:600}
.warm-text{color:#bd842e!important}.cool-text{color:#0d9690!important}
.rl-advisory-strip{margin:13px 18px;padding:12px;border-radius:13px;background:#fff7ed;color:#9a713e;font-size:9px;line-height:1.5;display:flex;gap:9px}
.rl-advisory-strip svg{flex-shrink:0;color:#d39143}
.rl-route-ready-actions{padding:8px 18px 24px;display:flex;flex-direction:column;gap:9px}
.rl-source-card{margin:0 18px 11px;width:calc(100% - 36px);border:1px solid #e5f0ee;background:#fff;border-radius:18px;padding:15px;display:flex;align-items:center;gap:12px;text-align:left;transition:.16s}
.rl-source-card:active{background:#f5fcfa}
.rl-source-icon{width:48px;height:48px;border-radius:15px;background:#e0f8f2;color:#098e89;display:grid;place-items:center;flex-shrink:0}
.rl-source-icon.demo{background:#eef6ff;color:#5c88c3}
.rl-source-copy{display:flex;flex-direction:column;gap:5px;flex:1}
.rl-source-copy strong{font-size:12px}
.rl-source-copy small{font-size:9px;line-height:1.55;color:#7e9596}
.rl-source-copy em{font-style:normal;font-size:8px;color:#0b9992;font-weight:700}
.rl-tracking-summary{padding:14px 18px 13px;display:flex;align-items:center;justify-content:space-between}
.rl-tracking-location{display:flex;flex-direction:column;gap:6px;min-width:0}
.rl-live-label{font-size:8px;letter-spacing:.7px;color:#0a9f91;font-weight:800;display:flex;align-items:center;gap:6px}
.rl-tracking-location>strong{font-size:11px;display:flex;align-items:center;gap:5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rl-tracking-location>small{font-size:9px;color:#8aa0a1}
.rl-progress-ring{width:59px;height:59px;border-radius:50%;background:conic-gradient(#17bdb2 var(--progress),#e7f1ef 0);display:flex;align-items:center;justify-content:center;flex-direction:column;position:relative;flex-shrink:0}
.rl-progress-ring:before{content:"";position:absolute;inset:5px;border-radius:50%;background:#fff}
.rl-progress-ring strong,.rl-progress-ring small{position:relative;z-index:1}
.rl-progress-ring strong{font-size:12px}.rl-progress-ring small{font-size:6px;color:#8ca1a1;font-weight:800}
.rl-live-map-wrap{position:relative;margin:0 13px;border-radius:18px;overflow:hidden;border:1px solid #e6efed}
.rl-live-map-wrap .rl-map-art{height:320px}
.rl-map-expand{position:absolute;right:10px;top:10px;width:34px;height:34px;border:0;border-radius:11px;background:rgba(255,255,255,.94);color:#218d89;display:grid;place-items:center;box-shadow:0 3px 10px rgba(19,72,72,.1)}
.rl-osm-map{height:320px;position:relative;overflow:hidden;background:#e8f0ec}
.rl-osm-tiles{position:absolute;inset:0;overflow:hidden}
.rl-osm-tiles img{position:absolute;width:256px;height:256px;max-width:none;user-select:none}
.rl-osm-fallback{position:absolute;inset:0;background:linear-gradient(135deg,rgba(222,244,236,.28),rgba(241,247,242,.12));pointer-events:none}
.rl-osm-pin{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:5px;z-index:2}
.rl-osm-pulse{width:25px;height:25px;border-radius:50%;background:rgba(22,188,174,.2);border:1px solid rgba(15,161,153,.45);position:absolute;top:-8px;animation:rl-pulse 2s infinite}
.rl-osm-pulse.warning{background:rgba(228,159,73,.2);border-color:rgba(228,159,73,.6)}
@keyframes rl-pulse{0%{transform:scale(.65);opacity:.9}100%{transform:scale(1.7);opacity:0}}
.rl-osm-dot{width:16px;height:16px;border:3px solid white;border-radius:50%;background:#0aa49e;box-shadow:0 3px 10px rgba(0,0,0,.25);z-index:1}
.rl-osm-pin b{font-size:9px;color:#fff;background:#087f80;padding:5px 8px;border-radius:7px;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,.16)}
.rl-osm-accuracy{position:absolute;top:10px;left:10px;background:rgba(255,255,255,.93);padding:7px 9px;border-radius:9px;font-size:8px;color:#648083;z-index:3}
.rl-osm-credit{position:absolute;bottom:5px;right:7px;background:rgba(255,255,255,.82);padding:3px 5px;border-radius:4px;font-size:7px;color:#607b7d;z-index:3}
.rl-map-wait{height:320px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;background:linear-gradient(145deg,#e7f8f3,#f2faf8)}
.rl-map-wait strong{font-size:12px}.rl-map-wait small{font-size:9px;color:#819798;text-align:center;max-width:220px;line-height:1.5}
.rl-gps-status-card{margin:12px 18px;padding:12px;border:1px solid #e1f1ed;border-radius:14px;background:#f4fbf9;display:flex;align-items:center;gap:9px}
.rl-gps-status-card.warning{background:#fff8ee;border-color:#f6e6cc}
.rl-status-icon{width:33px;height:33px;border-radius:10px;background:#dcf7ee;color:#0a988f;display:grid;place-items:center;flex-shrink:0}
.rl-gps-status-card.warning .rl-status-icon{background:#fff0d9;color:#b98032}
.rl-gps-status-card>div{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}
.rl-gps-status-card strong{font-size:10px}
.rl-gps-status-card small{font-size:8px;color:#819697;line-height:1.5}
.rl-match-note{margin:10px 18px;padding:11px 12px;background:#f4f8f8;border:1px solid #e7eeee;border-radius:12px;color:#708789;font-size:9px;line-height:1.55;display:flex;gap:8px}
.rl-match-note svg{flex-shrink:0;color:#6f9999}
.rl-alert-card{margin:11px 18px;padding:12px;border-radius:15px;background:#fff8ef;border:1px solid #f3e2c7;display:flex;align-items:center;gap:10px}
.rl-alert-card.on-edge{background:#fff4ed}
.rl-alert-icon{width:37px;height:37px;border-radius:12px;background:#ffedcf;color:#bc7b2c;display:grid;place-items:center;flex-shrink:0}
.rl-alert-copy{flex:1;display:flex;flex-direction:column;gap:4px;min-width:0}
.rl-alert-copy strong{font-size:10px;line-height:1.4}
.rl-alert-copy span{font-size:8px;color:#8d8170;line-height:1.4}
.rl-alert-card>button{width:30px;height:30px;border:0;border-radius:9px;background:#fff;color:#ad7b3b}
.rl-alert-card>button.rl-alert-action{width:auto;min-height:34px;padding:0 11px;border:1px solid #f0dcc0;border-radius:10px;background:#fff;font-size:9px;font-weight:800;white-space:nowrap}
.rl-suggestion-card{margin:10px 18px;padding:12px;border-radius:14px;border:1px solid #cfeee8;background:#f1fcf9;display:flex;align-items:center;gap:10px}
.rl-suggestion-icon{width:34px;height:34px;border-radius:11px;background:#d8f6ef;color:#0c9189;display:grid;place-items:center}
.rl-suggestion-card>div:nth-child(2){flex:1;display:flex;flex-direction:column;gap:4px}
.rl-suggestion-card strong{font-size:10px}.rl-suggestion-card small{font-size:8px;color:#849a99}
.rl-tracking-bottom{margin:13px 18px 0;padding:12px 0 15px;border-top:1px solid #edf3f2;display:flex;align-items:center;justify-content:space-between;gap:8px}
.rl-tracking-bottom-info{display:flex;flex-direction:column;gap:4px;min-width:0}
.rl-tracking-bottom-info span{font-size:8px;color:#8da1a1}
.rl-tracking-bottom-info strong{font-size:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rl-tracking-bottom-info small{font-size:8px;color:#0a9c94}
.rl-tracking-actions{display:flex;gap:7px;flex-shrink:0}
.rl-comparison-map{margin:0 13px 13px;border-radius:16px;overflow:hidden;border:1px solid #e5efed}
.rl-comparison-map .rl-map-art{height:245px}
.rl-stale-banner{margin:0 18px 12px;padding:10px;border-radius:12px;background:#fff6e9;color:#976e36;display:flex;align-items:center;gap:8px;font-size:8px;line-height:1.5}
.rl-stale-banner span{flex:1}
.rl-route-option-list{margin:0 17px 15px;display:flex;flex-direction:column;gap:10px}
.rl-route-option{padding:13px;border:1px solid #e8f0ef;border-radius:16px;background:#fff}
.rl-route-option.active{border-color:#8bddcf;background:#f5fcfa;box-shadow:0 0 0 2px #e5f8f4}
.rl-route-option-top{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
.rl-route-option-top>div{display:flex;flex-direction:column;align-items:flex-start;gap:7px}
.rl-route-option-top strong{font-size:12px}
.rl-route-stats{display:grid;grid-template-columns:repeat(3,1fr);margin:13px 0 9px;padding:10px 0;border-top:1px solid #edf2f1;border-bottom:1px solid #edf2f1}
.rl-route-stats>div{display:flex;flex-direction:column;gap:4px}
.rl-route-stats strong{font-size:11px}
.rl-route-stats small{font-size:8px;color:#8ba0a1}
.rl-route-option p{font-size:9px;color:#7d9294;margin:0 0 10px}
.rl-route-option-current{font-size:9px;color:#0d8f87;font-weight:700;padding:7px 0 2px}
.rl-keep-bar{position:sticky;bottom:0;padding:10px 18px 15px;background:rgba(255,255,255,.96);border-top:1px solid #edf3f2;backdrop-filter:blur(10px)}
.rl-complete-hero{padding:42px 20px 22px;display:flex;flex-direction:column;align-items:center;text-align:center}
.rl-complete-check{width:72px;height:72px;border-radius:25px;background:linear-gradient(140deg,#d9f8ef,#e8fbf7);display:grid;place-items:center;color:#0c9b8f;margin-bottom:17px}
.rl-complete-hero h1{font-size:29px;line-height:1.14;letter-spacing:-1px;margin:13px 0 8px}
.rl-complete-hero p{font-size:10px;color:#819798}
.rl-complete-route{margin:0 18px 14px;border:1px solid #e7f0ef;border-radius:15px;padding:13px;display:flex;align-items:center;justify-content:space-between;gap:6px}
.rl-complete-route>div{display:flex;align-items:center;gap:7px;min-width:0}
.rl-complete-route strong{font-size:9px;line-height:1.4}
.rl-complete-stats{margin:0 18px 16px;border:1px solid #e7f0ef;border-radius:15px;padding:13px;display:grid;grid-template-columns:1fr 1fr;gap:15px}
.rl-complete-stats>div{display:flex;flex-direction:column;gap:5px}
.rl-complete-stats small{font-size:8px;color:#8ba0a1}.rl-complete-stats strong{font-size:11px}
.rl-complete-hero~.rl-note-card{margin-top:0}
.rl-history-list{margin:0 17px 25px;display:flex;flex-direction:column;gap:9px}
.rl-history-card{display:flex;align-items:center;gap:11px;text-align:left;border:1px solid #e8f0ef;border-radius:15px;background:#fff;padding:12px}
.rl-history-icon{width:39px;height:39px;border-radius:13px;background:#e5f8f3;color:#0c9992;display:grid;place-items:center}
.rl-history-copy{display:flex;flex-direction:column;gap:5px;flex:1;min-width:0}
.rl-history-copy>div{display:flex;align-items:center;justify-content:space-between;gap:6px}
.rl-history-copy>div strong{font-size:11px}
.rl-history-copy>span{display:flex;align-items:center;gap:5px;font-size:9px;color:#688284;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rl-history-copy small{font-size:8px;color:#9aabab}
.rl-detail-status{margin:17px 18px 12px;display:flex;align-items:center;justify-content:space-between}
.rl-detail-status>span{font-size:9px;color:#91a4a5}
.rl-detail-route{margin:0 18px 14px;padding:14px;border:1px solid #e7efee;border-radius:15px}
.rl-detail-route>div{display:flex;align-items:flex-start;gap:10px;margin:9px 0}
.rl-detail-route>div>span{display:flex;flex-direction:column;gap:4px}
.rl-detail-route small{font-size:8px;color:#91a6a6;font-weight:800}
.rl-detail-route strong{font-size:10px;line-height:1.5}
.rl-detail-row{display:flex;justify-content:space-between;gap:15px;padding:9px 0;border-bottom:1px solid #f0f4f3;font-size:9px}
.rl-detail-row:last-child{border:0}
.rl-detail-row span{color:#829798}
.rl-detail-row strong{text-align:right;font-size:9px;color:#3f6264}
.rl-alert-history{margin:0 18px 16px;display:flex;flex-direction:column;gap:8px}
.rl-alert-history>div{display:flex;align-items:center;gap:9px;padding:10px;border:1px solid #f1e5d4;border-radius:12px;background:#fffbf5}
.rl-alert-history>div>span{color:#c28b40}
.rl-alert-history>div>div{display:flex;flex-direction:column;gap:4px}
.rl-alert-history strong{font-size:9px}.rl-alert-history small{font-size:8px;color:#9d9b8e}
.rl-muted-card{margin:0 18px 16px;padding:15px;border-radius:13px;background:#f7faf9;color:#91a3a4;font-size:9px}
.rl-settings-card{margin:0 18px 12px;padding:15px;border:1px solid #e8f0ef;border-radius:16px}
.rl-settings-head{display:flex;align-items:center;gap:10px;margin-bottom:14px}
.rl-settings-head>span{width:37px;height:37px;border-radius:12px;background:#e7f8f4;color:#0c9891;display:grid;place-items:center}
.rl-settings-head>div{display:flex;flex-direction:column;gap:4px}
.rl-settings-head strong{font-size:11px}.rl-settings-head small{font-size:8px;color:#8ba0a1}
.rl-input-label{display:block;font-size:9px;color:#748d8f;margin:13px 0 7px}
.rl-range-row{display:flex;align-items:center;gap:12px}
.rl-range-row input{flex:1;accent-color:#14b8ad;min-width:0}
.rl-range-row strong{font-size:10px;color:#0c8f8a;min-width:52px;text-align:right}
.rl-settings-help{font-size:9px;line-height:1.6;color:#829798;margin:12px 0 0}
.rl-settings-select{width:100%;height:43px;padding:0 12px;border:1px solid #e2eeeb;border-radius:12px;background:#fbfefd;color:#23494b;font-size:11px;font-weight:700;outline:none;accent-color:#14b8ad}
.rl-settings-select:focus{border-color:#79d8cf;box-shadow:0 0 0 3px rgba(32,187,177,.12)}
.rl-theme-options{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin-top:14px}
.rl-theme-options button{min-width:0;min-height:68px;padding:9px 5px;border:1px solid #e7f0ee;border-radius:13px;background:#fbfefd;color:#71898a;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;font-size:9px;font-weight:700}
.rl-theme-options button.active{border-color:#83d9d0;background:#eafaf6;color:#087f7d;box-shadow:0 0 0 2px #e2f8f3}
.rl-settings-card~.rl-btn{margin:6px 18px 15px;width:calc(100% - 36px)}
.rl-overlay{position:fixed;inset:0;background:rgba(14,44,47,.42);z-index:40;display:flex;align-items:flex-end;justify-content:center;padding:14px}
.rl-dialog{width:min(100%,428px);background:#fff;border-radius:24px;padding:22px 19px 18px;box-shadow:0 20px 70px rgba(9,52,53,.22);animation:rl-rise .2s ease}
@keyframes rl-rise{from{transform:translateY(18px);opacity:0}to{transform:translateY(0);opacity:1}}
.rl-dialog-icon{width:48px;height:48px;border-radius:16px;background:#e1f8f1;color:#0c938b;display:grid;place-items:center;margin-bottom:13px}
.rl-dialog-icon.warm{background:#fff1df;color:#bd812f}
.rl-dialog h2{font-size:19px;line-height:1.25;margin:0 0 8px;letter-spacing:-.4px}
.rl-dialog p{font-size:10px;line-height:1.6;color:#809495;margin:0 0 18px}
.rl-dialog .rl-btn{margin-top:8px}
.rl-dialog.history{max-height:85vh;overflow:auto}
.rl-source-detail{display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:13px;border:1px solid #edf2f1;border-radius:12px;margin-bottom:12px}
.rl-source-detail span{font-size:8px;color:#8da1a2}.rl-source-detail strong{font-size:9px}
.rl-history-disclaimer{font-size:9px;line-height:1.6;color:#9a7139;background:#fff7ea;padding:11px;border-radius:11px;margin-bottom:12px}
.rl-legend-row{display:flex;align-items:center;gap:10px;font-size:10px;color:#698284;padding:9px 0}
.rl-toast{position:fixed;z-index:60;left:50%;bottom:86px;transform:translateX(-50%);width:max-content;max-width:calc(100% - 34px);background:#143f42;color:#fff;border-radius:13px;padding:11px 15px;display:flex;align-items:center;gap:8px;font-size:10px;line-height:1.45;box-shadow:0 9px 30px rgba(12,56,58,.2)}
.rl-toast.warning{background:#805620}
.rl-bottom-safe{height:34px}
@media(min-width:600px){
  .rl-app{padding:20px 12px}
  .rl-shell{min-height:calc(100vh - 40px);border-radius:28px}
  .rl-scroll{min-height:calc(100vh - 40px)}
  .rl-header{border-radius:28px 28px 0 0}
  .rl-bottom-nav{bottom:20px;border-radius:0 0 28px 28px}
}
@media(max-width:390px){
  .rl-home-hero{padding-left:15px}
  .rl-home-copy h1{font-size:24px}
  .rl-home-copy p{max-width:185px}
  .rl-hero-art{right:-28px;width:50%}
  .rl-route-stats strong{font-size:10px}
  .rl-route-metrics{padding-left:5px;padding-right:5px}
  .rl-route-metrics strong{font-size:12px}
  .rl-tracking-actions .rl-btn{padding:0 10px;font-size:9px}
}

/* Dark appearance: scoped to the app so the surrounding Figma Make UI is untouched. */
.rl-app[data-theme="dark"]{color-scheme:dark;background:radial-gradient(circle at 15% 4%,#173b3b 0,#102829 35%,#0b191b 100%);color:#e4f0ef}
.rl-app[data-theme="dark"] .rl-shell{background:#112224;color:#e4f0ef;box-shadow:0 22px 80px rgba(0,0,0,.32)}
.rl-app[data-theme="dark"] .rl-header,.rl-app[data-theme="dark"] .rl-bottom-nav{background:rgba(17,34,36,.96);border-color:#294244}
.rl-app[data-theme="dark"] .rl-header-copy strong,.rl-app[data-theme="dark"] .rl-page-intro h1,.rl-app[data-theme="dark"] .rl-field-title strong,.rl-app[data-theme="dark"] .rl-home-stats strong,.rl-app[data-theme="dark"] .rl-settings-head strong,.rl-app[data-theme="dark"] .rl-history-copy>div strong,.rl-app[data-theme="dark"] .rl-route-option-top strong{color:#e5f2f0}
.rl-app[data-theme="dark"] .rl-header-copy span,.rl-app[data-theme="dark"] .rl-page-intro p,.rl-app[data-theme="dark"] .rl-settings-head small,.rl-app[data-theme="dark"] .rl-settings-help,.rl-app[data-theme="dark"] .rl-field-title small,.rl-app[data-theme="dark"] .rl-home-stats small,.rl-app[data-theme="dark"] .rl-history-copy small,.rl-app[data-theme="dark"] .rl-route-option p{color:#9bb5b4}
.rl-app[data-theme="dark"] .rl-header-back,.rl-app[data-theme="dark"] .rl-search,.rl-app[data-theme="dark"] .rl-settings-select,.rl-app[data-theme="dark"] .rl-theme-options button{background:#1a3335;border-color:#355354;color:#d8e9e7}
.rl-app[data-theme="dark"] .rl-settings-card,.rl-app[data-theme="dark"] .rl-home-stats>div,.rl-app[data-theme="dark"] .rl-home-empty,.rl-app[data-theme="dark"] .rl-resume-card,.rl-app[data-theme="dark"] .rl-history-card,.rl-app[data-theme="dark"] .rl-recent-card,.rl-app[data-theme="dark"] .rl-quick-card,.rl-app[data-theme="dark"] .rl-point-item,.rl-app[data-theme="dark"] .rl-manual-choice,.rl-app[data-theme="dark"] .rl-selected-point,.rl-app[data-theme="dark"] .rl-review-card,.rl-app[data-theme="dark"] .rl-route-preview-card,.rl-app[data-theme="dark"] .rl-route-option,.rl-app[data-theme="dark"] .rl-detail-route,.rl-app[data-theme="dark"] .rl-complete-route,.rl-app[data-theme="dark"] .rl-complete-stats,.rl-app[data-theme="dark"] .rl-source-card,.rl-app[data-theme="dark"] .rl-gps-preview,.rl-app[data-theme="dark"] .rl-muted-card{background:#172d2f;border-color:#2b4849;color:#dcebea}
.rl-app[data-theme="dark"] .rl-settings-card .rl-settings-head>span,.rl-app[data-theme="dark"] .rl-history-icon,.rl-app[data-theme="dark"] .rl-point-pin,.rl-app[data-theme="dark"] .rl-stat-icon,.rl-app[data-theme="dark"] .rl-source-icon{background:#214344;color:#71d9d0}
.rl-app[data-theme="dark"] .rl-setting-toggle{color:#a1b8b7}
.rl-app[data-theme="dark"] .rl-setting-toggle.enabled{color:#66d4cb}
.rl-app[data-theme="dark"] .rl-settings-select option{background:#172d2f;color:#e4f0ef}
.rl-app[data-theme="dark"] .rl-theme-options button.active{background:#194342;border-color:#3d8982;color:#8ce4db;box-shadow:0 0 0 2px rgba(32,187,177,.12)}
.rl-app[data-theme="dark"] .rl-bottom-nav button{color:#91aaa9}
.rl-app[data-theme="dark"] .rl-bottom-nav button.active{color:#67d5cd}
.rl-app[data-theme="dark"] .rl-btn-secondary{background:#1d4141;border-color:#2d5c5a;color:#9ce5dc}
.rl-app[data-theme="dark"] .rl-btn-quiet{background:#203638;color:#c2d8d6}


.rl-app[data-theme="dark"] .rl-dialog p,.rl-app[data-theme="dark"] .rl-dialog p{color:#9bb5b4}
.rl-app[data-theme="dark"] .rl-note-card,.rl-app[data-theme="dark"] .rl-note-card,.rl-app[data-theme="dark"] .rl-gps-status-card,.rl-app[data-theme="dark"] .rl-match-note{background:#1b3537;border-color:#345253;color:#a9c2c0}
.rl-app[data-theme="dark"] .rl-home-hero{background:linear-gradient(132deg,#194746 0%,#173b3c 50%,#1b4a48 100%)}
.rl-app[data-theme="dark"] .rl-home-copy h1{color:#e7f5f2}
.rl-app[data-theme="dark"] .rl-home-copy h1 span{color:#70e0d5}
.rl-app[data-theme="dark"] .rl-home-copy p{color:#b1ceca}
.rl-app[data-theme="dark"] .rl-route-option.active{background:#193b39;border-color:#438f84;box-shadow:0 0 0 2px rgba(65,166,153,.12)}
.rl-app[data-theme="dark"] .rl-keep-bar{background:rgba(17,34,36,.96);border-color:#294244}
.rl-app[data-theme="dark"] .rl-history-copy>span,.rl-app[data-theme="dark"] .rl-detail-row span,.rl-app[data-theme="dark"] .rl-detail-row strong{color:#a4bfbd}
.rl-app[data-theme="dark"] .rl-alert-history>div{background:#2b302b;border-color:#514634}
.rl-app[data-theme="dark"] .rl-route-stats,.rl-app[data-theme="dark"] .rl-detail-row,.rl-app[data-theme="dark"] 
.rl-app[data-theme="dark"] .rl-search input{color:#e4f0ef}
.rl-app[data-theme="dark"] .rl-search input::placeholder{color:#8fa9a7}
.rl-app[data-theme="dark"] .rl-progress-ring:before{background:#172d2f}
.rl-app[data-theme="dark"] .rl-empty{border-color:#355354;color:#a0b9b7}
.rl-app[data-theme="dark"] .rl-home-empty>strong,.rl-app[data-theme="dark"] .rl-resume-content strong{color:#dcebea}
.rl-app[data-theme="dark"] .rl-resume-content small,.rl-app[data-theme="dark"] .rl-resume-content>span{color:#9bb5b4}
.rl-app[data-theme="dark"] .rl-alert-card{background:#332c22;border-color:#59462e}
.rl-app[data-theme="dark"] .rl-alert-card .rl-alert-copy strong{color:#f0e5d3}
.rl-app[data-theme="dark"] .rl-alert-card .rl-alert-copy span{color:#c3ad8b}
.rl-app[data-theme="dark"] .rl-osm-map{background:#203335}
.rl-app[data-theme="dark"] .rl-osm-accuracy,.rl-app[data-theme="dark"] .rl-osm-credit{background:rgba(20,42,44,.88);color:#c1d5d2}
.rl-app[data-theme="dark"] .rl-empty strong{color:#dcebea}
.rl-app[data-theme="dark"] .rl-destination-placeholder{background:#1a3335;border-color:#355354;color:#a4bfbd}
.rl-app[data-theme="dark"] .rl-map-legend{background:rgba(23,45,47,.94)}
.rl-app[data-theme="dark"] .rl-map-legend span{color:#c0d5d3}
@media(prefers-reduced-motion:reduce){.rl-theme-options button{transition:none}}
`;

export default App;
