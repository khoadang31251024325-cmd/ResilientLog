"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { installResilientLogApi } from "../../lib/resilientlog-api";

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
 * - Manual OD picker exposes 10 named place anchors from Dataset Enriched v1.5; intermediate OSM nodes remain internal graph references.
 * - Node labels are descriptive UI metadata only; backend GraphML/Dijkstra remains authoritative for reachability and route validity.
 * - No GPS Accuracy_m or MapMatch_Confidence is fabricated in Preview; Connected Mode may display only values returned by the backend/device.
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

const DATASET_VERSION = "RL_DATASET_V1_6"; // PostgreSQL DATASET_VERSION primary key; display label is resolved separately.
const DEFAULT_CONFIG = {
  warningDistance: 300,
  gpsAccuracyLimit: null,
  gpsMaxAge: null,
  simulatedInterval: 1000,
  simulatedStep: 10, // Preview-only percentage step; default reaches 100% in about 10 seconds.
  connectedSimulatedDurationSeconds: 12, // Connected demo playback duration; GPS rows still persist sequentially.
  yenK: 3,
  jaccardThreshold: null, // Dataset marks this as pending sensitivity testing.
  referenceSpeedByRoadType: null, // Dataset marks road speeds as not yet finalized.
  debounceSeconds: null,
  cooldownSeconds: null,
};

const CORE_POINTS = [
  {
    nodeId: "11710410699", key: "node-11710410699",
    title: "Giao lộ Hồ Học Lãm × Đại lộ Võ Văn Kiệt",
    area: "An Lạc, Bình Tân", short: "Hồ Học Lãm × Võ Văn Kiệt",
    kind: "Mốc LOC-03 · giao lộ", locationId: "LOC-03",
    group: "Hồ Học Lãm", featured: true,
    aliases: ["Hồ Học Lãm", "Võ Văn Kiệt", "LOC-03", "An Lạc"]
  },
  {
    nodeId: "366453059", key: "node-366453059",
    title: "Đại lộ Võ Văn Kiệt – gần nút giao An Dương Vương",
    area: "An Lạc, Bình Tân", short: "Võ Văn Kiệt – An Dương Vương",
    kind: "Mốc LOC-04 · cuối hành lang", locationId: "LOC-04",
    group: "Võ Văn Kiệt", featured: true,
    aliases: ["Võ Văn Kiệt", "An Dương Vương", "LOC-04", "cuối hành lang"]
  },
  {
    nodeId: "5735376936", key: "node-5735376936",
    title: "Đường Lê Cơ – đầu hành lang phía Võ Văn Kiệt",
    area: "Bình Tân", short: "Lê Cơ – phía Võ Văn Kiệt",
    kind: "Mốc LOC-10 · đầu hành lang", locationId: "LOC-10",
    group: "Lê Cơ", featured: true,
    aliases: ["Lê Cơ", "Võ Văn Kiệt", "LOC-10", "đầu hành lang"]
  },
  {
    nodeId: "6726995505", key: "node-6726995505",
    title: "Đường Lê Cơ – cuối hành lang phía Kinh Dương Vương",
    area: "Bình Tân", short: "Lê Cơ – phía Kinh Dương Vương",
    kind: "Mốc LOC-10 · cuối hành lang", locationId: "LOC-10",
    group: "Lê Cơ", featured: true,
    aliases: ["Lê Cơ", "Kinh Dương Vương", "LOC-10", "cuối hành lang"]
  },
  {
    nodeId: "5797451824", key: "node-5797451824",
    title: "Đường số 17A – đầu đoạn trước AEON Mall Bình Tân",
    area: "Bình Trị Đông B, Bình Tân", short: "Đường số 17A – trước AEON Mall",
    kind: "Mốc LOC-13 · đầu đoạn", locationId: "LOC-13",
    group: "Đường số 17A", featured: true,
    aliases: ["Đường 17A", "AEON Mall Bình Tân", "LOC-13", "Bình Trị Đông B"]
  },
  {
    nodeId: "11045868731", key: "node-11045868731",
    title: "Đường số 17A – cuối đoạn trước AEON Mall Bình Tân",
    area: "Bình Trị Đông B, Bình Tân", short: "Đường số 17A – trước AEON Mall",
    kind: "Mốc LOC-13 · cuối đoạn", locationId: "LOC-13",
    group: "Đường số 17A", featured: true,
    aliases: ["Đường 17A", "AEON Mall Bình Tân", "LOC-13", "Bình Trị Đông B"]
  },
  {
    nodeId: "2242412994", key: "node-2242412994",
    title: "Quốc lộ 1 (đường Lê Đức Anh) – đầu cụm 1 gần Vòng xoay An Lạc",
    area: "An Lạc, Bình Tân", short: "QL1 – Vòng xoay An Lạc · cụm 1",
    kind: "Mốc LOC-09 · cụm 1, hướng ra khỏi vòng xoay", locationId: "LOC-09",
    group: "QL1 – An Lạc", featured: true,
    aliases: ["Quốc lộ 1", "QL1", "Lê Đức Anh", "Vòng xoay An Lạc", "LOC-09", "cụm 1"]
  },
  {
    nodeId: "5758104203", key: "node-5758104203",
    title: "Quốc lộ 1 (đường Lê Đức Anh) – cuối cụm 1 gần Vòng xoay An Lạc",
    area: "An Lạc, Bình Tân", short: "QL1 – Vòng xoay An Lạc · cụm 1",
    kind: "Mốc LOC-09 · cụm 1, hướng ra khỏi vòng xoay", locationId: "LOC-09",
    group: "QL1 – An Lạc", featured: true,
    aliases: ["Quốc lộ 1", "QL1", "Lê Đức Anh", "Vòng xoay An Lạc", "LOC-09", "cụm 1"]
  },
  {
    nodeId: "5758104218", key: "node-5758104218",
    title: "Quốc lộ 1 (đường Lê Đức Anh) – đầu cụm 2 gần Vòng xoay An Lạc",
    area: "An Lạc, Bình Tân", short: "QL1 – Vòng xoay An Lạc · cụm 2",
    kind: "Mốc LOC-09 · cụm 2, hướng vào vòng xoay", locationId: "LOC-09",
    group: "QL1 – An Lạc", featured: true,
    aliases: ["Quốc lộ 1", "QL1", "Lê Đức Anh", "Vòng xoay An Lạc", "LOC-09", "cụm 2"]
  },
  {
    nodeId: "2242412982", key: "node-2242412982",
    title: "Quốc lộ 1 (đường Lê Đức Anh) – cuối cụm 2 gần Vòng xoay An Lạc",
    area: "An Lạc, Bình Tân", short: "QL1 – Vòng xoay An Lạc · cụm 2",
    kind: "Mốc LOC-09 · cụm 2, hướng vào vòng xoay", locationId: "LOC-09",
    group: "QL1 – An Lạc", featured: true,
    aliases: ["Quốc lộ 1", "QL1", "Lê Đức Anh", "Vòng xoay An Lạc", "LOC-09", "cụm 2"]
  },
  {
    nodeId: "5797843759", key: "place-bxmt-gate2",
    title: "Bến xe Miền Tây · Cổng 2 đường Kinh Dương Vương",
    area: "An Lạc, Bình Tân", short: "Bến xe Miền Tây · Cổng 2",
    kind: "Cổng bản đồ · khớp node OSM trong 50 m", group: "Địa điểm",
    featured: true, latitude: 10.740788, longitude: 106.618646,
    resolutionDistanceM: 35.66, accessMode: "ALL",
    sourceUrl: "https://tools.vietmap.vn/live/ban-do-3d/ho-chi-minh/ben-xe-mien-tay",
    aliases: ["Bến xe Miền Tây", "Cổng 2", "Kinh Dương Vương", "Bến xe"]
  },
  {
    nodeId: "10871492930", key: "place-aeon-gate7",
    title: "AEON Mall Bình Tân · Cổng xe đường D5",
    area: "Bình Trị Đông B, Bình Tân", short: "AEON Mall · Cổng đường D5",
    kind: "Cổng xe theo hướng dẫn AEON · khớp node OSM trong 50 m", group: "Địa điểm",
    featured: true, latitude: 10.741821, longitude: 106.610366,
    resolutionDistanceM: 14.43, accessMode: "CAR",
    sourceUrl: "https://tools.vietmap.vn/live/ban-do-3d/ho-chi-minh/aeon-mall-binh-tan",
    secondarySourceUrl: "https://aeonmall-binhtan.com.vn/tin-tuc/bai-gui-xe-aeon-mall-binh-tan",
    aliases: ["AEON Mall", "AEON Bình Tân", "Cổng D5", "Đường D5"]
  },
  {
    nodeId: "366391313", key: "place-coop-street19",
    title: "Co.opmart Bình Tân · Cổng đón khách đường 19",
    area: "Bình Trị Đông B, Bình Tân", short: "Co.opmart · Cổng đường 19",
    kind: "Điểm đón khách trên bản đồ · khớp node OSM trong 50 m", group: "Địa điểm",
    featured: true, latitude: 10.753289, longitude: 106.613467,
    resolutionDistanceM: 43.03, accessMode: "ALL",
    sourceUrl: "https://tools.vietmap.vn/live/ban-do-3d/ho-chi-minh/co-opmart-binh-tan",
    aliases: ["Co.opmart Bình Tân", "Co.opmart", "đường 19", "cổng đón khách"]
  }
];

// Additional selectable OSM nodes derived from Dataset Enriched v1.5.
// These are graph-node choices, not newly asserted named addresses or flood locations.
const DATASET_NODE_POINTS = [
  {
    "nodeId": "2358218247",
    "key": "node-2358218247",
    "title": "Nút OSM lân cận giao lộ Hồ Học Lãm × Võ Văn Kiệt · 2358218247",
    "area": "An Lạc, Bình Tân",
    "short": "Hồ Học Lãm · 11.2 m · 2358218247",
    "kind": "Node OSM · cách node mốc 11.2 m",
    "group": "Hồ Học Lãm",
    "featured": false,
    "aliases": [
      "Hồ Học Lãm",
      "Võ Văn Kiệt",
      "giao lộ Hồ Học Lãm",
      "An Lạc",
      "2358218247"
    ],
    "sourceScenarios": [
      "SC-01",
      "SC-02"
    ],
    "sourceSheets": [
      "Node_SC01_25m",
      "Scenario_Edge_Detail"
    ],
    "latitude": 10.7221769,
    "longitude": 106.610965,
    "distanceToReferenceM": 11.203,
    "streetCount": 4,
    "highwayTag": null
  },
  {
    "nodeId": "6786548527",
    "key": "node-6786548527",
    "title": "Nút OSM lân cận giao lộ Hồ Học Lãm × Võ Văn Kiệt · 6786548527",
    "area": "An Lạc, Bình Tân",
    "short": "Hồ Học Lãm · 8.9 m · 6786548527",
    "kind": "Node OSM · cách node mốc 8.9 m",
    "group": "Hồ Học Lãm",
    "featured": false,
    "aliases": [
      "Hồ Học Lãm",
      "Võ Văn Kiệt",
      "giao lộ Hồ Học Lãm",
      "An Lạc",
      "6786548527"
    ],
    "sourceScenarios": [
      "SC-01"
    ],
    "sourceSheets": [
      "Node_SC01_25m",
      "Scenario_Edge_Detail"
    ],
    "latitude": 10.7222606,
    "longitude": 106.611128,
    "distanceToReferenceM": 8.896,
    "streetCount": 2,
    "highwayTag": "traffic_signals"
  },
  {
    "nodeId": "12776948859",
    "key": "node-12776948859",
    "title": "Nút OSM lân cận giao lộ Hồ Học Lãm × Võ Văn Kiệt · 12776948859",
    "area": "An Lạc, Bình Tân",
    "short": "Hồ Học Lãm · 5.6 m · 12776948859",
    "kind": "Node OSM · cách node mốc 5.6 m",
    "group": "Hồ Học Lãm",
    "featured": false,
    "aliases": [
      "Hồ Học Lãm",
      "Võ Văn Kiệt",
      "giao lộ Hồ Học Lãm",
      "An Lạc",
      "12776948859"
    ],
    "sourceScenarios": [
      "SC-01"
    ],
    "sourceSheets": [
      "Node_SC01_25m",
      "Scenario_Edge_Detail"
    ],
    "latitude": 10.7222641,
    "longitude": 106.6110294,
    "distanceToReferenceM": 5.63,
    "streetCount": 2,
    "highwayTag": "crossing"
  },
  {
    "nodeId": "1516822791",
    "key": "node-1516822791",
    "title": "Nút OSM lân cận giao lộ Hồ Học Lãm × Võ Văn Kiệt · 1516822791",
    "area": "An Lạc, Bình Tân",
    "short": "Hồ Học Lãm · 15.3 m · 1516822791",
    "kind": "Node OSM · cách node mốc 15.3 m",
    "group": "Hồ Học Lãm",
    "featured": false,
    "aliases": [
      "Hồ Học Lãm",
      "Võ Văn Kiệt",
      "giao lộ Hồ Học Lãm",
      "An Lạc",
      "1516822791"
    ],
    "sourceScenarios": [
      "SC-02"
    ],
    "sourceSheets": [
      "Node_SC01_25m",
      "Scenario_Edge_Detail"
    ],
    "latitude": 10.7220881,
    "longitude": 106.6110193,
    "distanceToReferenceM": 15.292,
    "streetCount": 4,
    "highwayTag": null
  },
  {
    "nodeId": "4703235747",
    "key": "node-4703235747",
    "title": "Nút OSM lân cận giao lộ Hồ Học Lãm × Võ Văn Kiệt · 4703235747",
    "area": "An Lạc, Bình Tân",
    "short": "Hồ Học Lãm · 22.8 m · 4703235747",
    "kind": "Node OSM · cách node mốc 22.8 m",
    "group": "Hồ Học Lãm",
    "featured": false,
    "aliases": [
      "Hồ Học Lãm",
      "Võ Văn Kiệt",
      "giao lộ Hồ Học Lãm",
      "An Lạc",
      "4703235747"
    ],
    "sourceScenarios": [],
    "sourceSheets": [
      "Node_SC01_25m"
    ],
    "latitude": 10.7222402,
    "longitude": 106.6108497,
    "distanceToReferenceM": 22.784,
    "streetCount": 2,
    "highwayTag": null
  },
  {
    "nodeId": "6786548531",
    "key": "node-6786548531",
    "title": "Nút OSM lân cận giao lộ Hồ Học Lãm × Võ Văn Kiệt · 6786548531",
    "area": "An Lạc, Bình Tân",
    "short": "Hồ Học Lãm · 14.6 m · 6786548531",
    "kind": "Node OSM · cách node mốc 14.6 m",
    "group": "Hồ Học Lãm",
    "featured": false,
    "aliases": [
      "Hồ Học Lãm",
      "Võ Văn Kiệt",
      "giao lộ Hồ Học Lãm",
      "An Lạc",
      "6786548531"
    ],
    "sourceScenarios": [],
    "sourceSheets": [
      "Node_SC01_25m"
    ],
    "latitude": 10.7222403,
    "longitude": 106.6109249,
    "distanceToReferenceM": 14.614,
    "streetCount": 2,
    "highwayTag": "traffic_signals"
  },
  {
    "nodeId": "6786548536",
    "key": "node-6786548536",
    "title": "Nút OSM lân cận giao lộ Hồ Học Lãm × Võ Văn Kiệt · 6786548536",
    "area": "An Lạc, Bình Tân",
    "short": "Hồ Học Lãm · 15.1 m · 6786548536",
    "kind": "Node OSM · cách node mốc 15.1 m",
    "group": "Hồ Học Lãm",
    "featured": false,
    "aliases": [
      "Hồ Học Lãm",
      "Võ Văn Kiệt",
      "giao lộ Hồ Học Lãm",
      "An Lạc",
      "6786548536"
    ],
    "sourceScenarios": [],
    "sourceSheets": [
      "Node_SC01_25m"
    ],
    "latitude": 10.7221698,
    "longitude": 106.6111853,
    "distanceToReferenceM": 15.132,
    "streetCount": 2,
    "highwayTag": "traffic_signals"
  },
  {
    "nodeId": "11710410708",
    "key": "node-11710410708",
    "title": "Nút OSM lân cận giao lộ Hồ Học Lãm × Võ Văn Kiệt · 11710410708",
    "area": "An Lạc, Bình Tân",
    "short": "Hồ Học Lãm · 11.4 m · 11710410708",
    "kind": "Node OSM · cách node mốc 11.4 m",
    "group": "Hồ Học Lãm",
    "featured": false,
    "aliases": [
      "Hồ Học Lãm",
      "Võ Văn Kiệt",
      "giao lộ Hồ Học Lãm",
      "An Lạc",
      "11710410708"
    ],
    "sourceScenarios": [],
    "sourceSheets": [
      "Node_SC01_25m"
    ],
    "latitude": 10.7221351,
    "longitude": 106.6111148,
    "distanceToReferenceM": 11.425,
    "streetCount": 4,
    "highwayTag": null
  },
  {
    "nodeId": "12776948846",
    "key": "node-12776948846",
    "title": "Nút OSM lân cận giao lộ Hồ Học Lãm × Võ Văn Kiệt · 12776948846",
    "area": "An Lạc, Bình Tân",
    "short": "Hồ Học Lãm · 14.3 m · 12776948846",
    "kind": "Node OSM · cách node mốc 14.3 m",
    "group": "Hồ Học Lãm",
    "featured": false,
    "aliases": [
      "Hồ Học Lãm",
      "Võ Văn Kiệt",
      "giao lộ Hồ Học Lãm",
      "An Lạc",
      "12776948846"
    ],
    "sourceScenarios": [],
    "sourceSheets": [
      "Node_SC01_25m"
    ],
    "latitude": 10.722343,
    "longitude": 106.611101,
    "distanceToReferenceM": 14.303,
    "streetCount": 2,
    "highwayTag": "crossing"
  },
  {
    "nodeId": "12776948848",
    "key": "node-12776948848",
    "title": "Nút OSM lân cận giao lộ Hồ Học Lãm × Võ Văn Kiệt · 12776948848",
    "area": "An Lạc, Bình Tân",
    "short": "Hồ Học Lãm · 23.2 m · 12776948848",
    "kind": "Node OSM · cách node mốc 23.2 m",
    "group": "Hồ Học Lãm",
    "featured": false,
    "aliases": [
      "Hồ Học Lãm",
      "Võ Văn Kiệt",
      "giao lộ Hồ Học Lãm",
      "An Lạc",
      "12776948848"
    ],
    "sourceScenarios": [],
    "sourceSheets": [
      "Node_SC01_25m"
    ],
    "latitude": 10.7222016,
    "longitude": 106.6108458,
    "distanceToReferenceM": 23.215,
    "streetCount": 2,
    "highwayTag": "crossing"
  },
  {
    "nodeId": "12776948849",
    "key": "node-12776948849",
    "title": "Nút OSM lân cận giao lộ Hồ Học Lãm × Võ Văn Kiệt · 12776948849",
    "area": "An Lạc, Bình Tân",
    "short": "Hồ Học Lãm · 24.0 m · 12776948849",
    "kind": "Node OSM · cách node mốc 24.0 m",
    "group": "Hồ Học Lãm",
    "featured": false,
    "aliases": [
      "Hồ Học Lãm",
      "Võ Văn Kiệt",
      "giao lộ Hồ Học Lãm",
      "An Lạc",
      "12776948849"
    ],
    "sourceScenarios": [],
    "sourceSheets": [
      "Node_SC01_25m"
    ],
    "latitude": 10.72228,
    "longitude": 106.6108458,
    "distanceToReferenceM": 24.011,
    "streetCount": 2,
    "highwayTag": null
  },
  {
    "nodeId": "12776948852",
    "key": "node-12776948852",
    "title": "Nút OSM lân cận giao lộ Hồ Học Lãm × Võ Văn Kiệt · 12776948852",
    "area": "An Lạc, Bình Tân",
    "short": "Hồ Học Lãm · 18.4 m · 12776948852",
    "kind": "Node OSM · cách node mốc 18.4 m",
    "group": "Hồ Học Lãm",
    "featured": false,
    "aliases": [
      "Hồ Học Lãm",
      "Võ Văn Kiệt",
      "giao lộ Hồ Học Lãm",
      "An Lạc",
      "12776948852"
    ],
    "sourceScenarios": [],
    "sourceSheets": [
      "Node_SC01_25m"
    ],
    "latitude": 10.7223402,
    "longitude": 106.6111751,
    "distanceToReferenceM": 18.435,
    "streetCount": 2,
    "highwayTag": null
  },
  {
    "nodeId": "12776948854",
    "key": "node-12776948854",
    "title": "Nút OSM lân cận giao lộ Hồ Học Lãm × Võ Văn Kiệt · 12776948854",
    "area": "An Lạc, Bình Tân",
    "short": "Hồ Học Lãm · 15.1 m · 12776948854",
    "kind": "Node OSM · cách node mốc 15.1 m",
    "group": "Hồ Học Lãm",
    "featured": false,
    "aliases": [
      "Hồ Học Lãm",
      "Võ Văn Kiệt",
      "giao lộ Hồ Học Lãm",
      "An Lạc",
      "12776948854"
    ],
    "sourceScenarios": [],
    "sourceSheets": [
      "Node_SC01_25m"
    ],
    "latitude": 10.7223574,
    "longitude": 106.6110475,
    "distanceToReferenceM": 15.102,
    "streetCount": 2,
    "highwayTag": null
  },
  {
    "nodeId": "12776948858",
    "key": "node-12776948858",
    "title": "Nút OSM lân cận giao lộ Hồ Học Lãm × Võ Văn Kiệt · 12776948858",
    "area": "An Lạc, Bình Tân",
    "short": "Hồ Học Lãm · 12.9 m · 12776948858",
    "kind": "Node OSM · cách node mốc 12.9 m",
    "group": "Hồ Học Lãm",
    "featured": false,
    "aliases": [
      "Hồ Học Lãm",
      "Võ Văn Kiệt",
      "giao lộ Hồ Học Lãm",
      "An Lạc",
      "12776948858"
    ],
    "sourceScenarios": [],
    "sourceSheets": [
      "Node_SC01_25m"
    ],
    "latitude": 10.7222179,
    "longitude": 106.6109391,
    "distanceToReferenceM": 12.913,
    "streetCount": 2,
    "highwayTag": "crossing"
  },
  {
    "nodeId": "12776948866",
    "key": "node-12776948866",
    "title": "Nút OSM lân cận giao lộ Hồ Học Lãm × Võ Văn Kiệt · 12776948866",
    "area": "An Lạc, Bình Tân",
    "short": "Hồ Học Lãm · 13.0 m · 12776948866",
    "kind": "Node OSM · cách node mốc 13.0 m",
    "group": "Hồ Học Lãm",
    "featured": false,
    "aliases": [
      "Hồ Học Lãm",
      "Võ Văn Kiệt",
      "giao lộ Hồ Học Lãm",
      "An Lạc",
      "12776948866"
    ],
    "sourceScenarios": [],
    "sourceSheets": [
      "Node_SC01_25m"
    ],
    "latitude": 10.7222762,
    "longitude": 106.611162,
    "distanceToReferenceM": 12.988,
    "streetCount": 2,
    "highwayTag": "traffic_signals"
  },
  {
    "nodeId": "12776948867",
    "key": "node-12776948867",
    "title": "Nút OSM lân cận giao lộ Hồ Học Lãm × Võ Văn Kiệt · 12776948867",
    "area": "An Lạc, Bình Tân",
    "short": "Hồ Học Lãm · 18.5 m · 12776948867",
    "kind": "Node OSM · cách node mốc 18.5 m",
    "group": "Hồ Học Lãm",
    "featured": false,
    "aliases": [
      "Hồ Học Lãm",
      "Võ Văn Kiệt",
      "giao lộ Hồ Học Lãm",
      "An Lạc",
      "12776948867"
    ],
    "sourceScenarios": [],
    "sourceSheets": [
      "Node_SC01_25m"
    ],
    "latitude": 10.7221858,
    "longitude": 106.611222,
    "distanceToReferenceM": 18.458,
    "streetCount": 2,
    "highwayTag": "traffic_signals"
  },
  {
    "nodeId": "1516822789",
    "key": "node-1516822789",
    "title": "Nút OSM 1516822789 · hành lang Võ Văn Kiệt",
    "area": "An Lạc, Bình Tân",
    "short": "Võ Văn Kiệt · 1516822789",
    "kind": "Node OSM · điểm nút trong SC-02",
    "group": "Võ Văn Kiệt",
    "featured": false,
    "aliases": [
      "1516822789",
      "hành lang Võ Văn Kiệt",
      "Võ Văn Kiệt",
      "SC-02"
    ],
    "sourceScenarios": [
      "SC-02"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ]
  },
  {
    "nodeId": "11710410707",
    "key": "node-11710410707",
    "title": "Nút OSM 11710410707 · hành lang Võ Văn Kiệt",
    "area": "An Lạc, Bình Tân",
    "short": "Võ Văn Kiệt · 11710410707",
    "kind": "Node OSM · điểm nút trong SC-02",
    "group": "Võ Văn Kiệt",
    "featured": false,
    "aliases": [
      "11710410707",
      "hành lang Võ Văn Kiệt",
      "Võ Văn Kiệt",
      "SC-02"
    ],
    "sourceScenarios": [
      "SC-02"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ]
  },
  {
    "nodeId": "6786548535",
    "key": "node-6786548535",
    "title": "Nút OSM 6786548535 · hành lang Võ Văn Kiệt",
    "area": "An Lạc, Bình Tân",
    "short": "Võ Văn Kiệt · 6786548535",
    "kind": "Node OSM · điểm nút trong SC-02",
    "group": "Võ Văn Kiệt",
    "featured": false,
    "aliases": [
      "6786548535",
      "hành lang Võ Văn Kiệt",
      "Võ Văn Kiệt",
      "SC-02"
    ],
    "sourceScenarios": [
      "SC-02"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ]
  },
  {
    "nodeId": "11775251458",
    "key": "node-11775251458",
    "title": "Nút OSM 11775251458 · hành lang Võ Văn Kiệt",
    "area": "An Lạc, Bình Tân",
    "short": "Võ Văn Kiệt · 11775251458",
    "kind": "Node OSM · điểm nút trong SC-02",
    "group": "Võ Văn Kiệt",
    "featured": false,
    "aliases": [
      "11775251458",
      "hành lang Võ Văn Kiệt",
      "Võ Văn Kiệt",
      "SC-02"
    ],
    "sourceScenarios": [
      "SC-02"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ]
  },
  {
    "nodeId": "6786560407",
    "key": "node-6786560407",
    "title": "Nút OSM 6786560407 · hành lang Võ Văn Kiệt",
    "area": "An Lạc, Bình Tân",
    "short": "Võ Văn Kiệt · 6786560407",
    "kind": "Node OSM · điểm nút trong SC-02",
    "group": "Võ Văn Kiệt",
    "featured": false,
    "aliases": [
      "6786560407",
      "hành lang Võ Văn Kiệt",
      "Võ Văn Kiệt",
      "SC-02"
    ],
    "sourceScenarios": [
      "SC-02"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ]
  },
  {
    "nodeId": "6786560408",
    "key": "node-6786560408",
    "title": "Nút OSM 6786560408 · hành lang Võ Văn Kiệt",
    "area": "An Lạc, Bình Tân",
    "short": "Võ Văn Kiệt · 6786560408",
    "kind": "Node OSM · điểm nút trong SC-02",
    "group": "Võ Văn Kiệt",
    "featured": false,
    "aliases": [
      "6786560408",
      "hành lang Võ Văn Kiệt",
      "Võ Văn Kiệt",
      "SC-02"
    ],
    "sourceScenarios": [
      "SC-02"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ]
  },
  {
    "nodeId": "12782098565",
    "key": "node-12782098565",
    "title": "Nút OSM 12782098565 · hành lang Võ Văn Kiệt",
    "area": "An Lạc, Bình Tân",
    "short": "Võ Văn Kiệt · 12782098565",
    "kind": "Node OSM · điểm nút trong SC-02",
    "group": "Võ Văn Kiệt",
    "featured": false,
    "aliases": [
      "12782098565",
      "hành lang Võ Văn Kiệt",
      "Võ Văn Kiệt",
      "SC-02"
    ],
    "sourceScenarios": [
      "SC-02"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ]
  },
  {
    "nodeId": "2358218243",
    "key": "node-2358218243",
    "title": "Nút OSM 2358218243 · hành lang Võ Văn Kiệt",
    "area": "An Lạc, Bình Tân",
    "short": "Võ Văn Kiệt · 2358218243",
    "kind": "Node OSM · điểm nút trong SC-02",
    "group": "Võ Văn Kiệt",
    "featured": false,
    "aliases": [
      "2358218243",
      "hành lang Võ Văn Kiệt",
      "Võ Văn Kiệt",
      "SC-02"
    ],
    "sourceScenarios": [
      "SC-02"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ]
  },
  {
    "nodeId": "6740099614",
    "key": "node-6740099614",
    "title": "Nút OSM 6740099614 · hành lang Võ Văn Kiệt",
    "area": "An Lạc, Bình Tân",
    "short": "Võ Văn Kiệt · 6740099614",
    "kind": "Node OSM · điểm nút trong SC-02",
    "group": "Võ Văn Kiệt",
    "featured": false,
    "aliases": [
      "6740099614",
      "hành lang Võ Văn Kiệt",
      "Võ Văn Kiệt",
      "SC-02"
    ],
    "sourceScenarios": [
      "SC-02"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ]
  },
  {
    "nodeId": "12782098906",
    "key": "node-12782098906",
    "title": "Nút OSM 12782098906 · hành lang Võ Văn Kiệt",
    "area": "An Lạc, Bình Tân",
    "short": "Võ Văn Kiệt · 12782098906",
    "kind": "Node OSM · điểm nút trong SC-02",
    "group": "Võ Văn Kiệt",
    "featured": false,
    "aliases": [
      "12782098906",
      "hành lang Võ Văn Kiệt",
      "Võ Văn Kiệt",
      "SC-02"
    ],
    "sourceScenarios": [
      "SC-02"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ]
  },
  {
    "nodeId": "6712678086",
    "key": "node-6712678086",
    "title": "Nút OSM 6712678086 · hành lang Võ Văn Kiệt",
    "area": "An Lạc, Bình Tân",
    "short": "Võ Văn Kiệt · 6712678086",
    "kind": "Node OSM · điểm nút trong SC-02",
    "group": "Võ Văn Kiệt",
    "featured": false,
    "aliases": [
      "6712678086",
      "hành lang Võ Văn Kiệt",
      "Võ Văn Kiệt",
      "SC-02"
    ],
    "sourceScenarios": [
      "SC-02"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ]
  },
  {
    "nodeId": "12782098599",
    "key": "node-12782098599",
    "title": "Nút OSM 12782098599 · hành lang Võ Văn Kiệt",
    "area": "An Lạc, Bình Tân",
    "short": "Võ Văn Kiệt · 12782098599",
    "kind": "Node OSM · điểm nút trong SC-02",
    "group": "Võ Văn Kiệt",
    "featured": false,
    "aliases": [
      "12782098599",
      "hành lang Võ Văn Kiệt",
      "Võ Văn Kiệt",
      "SC-02"
    ],
    "sourceScenarios": [
      "SC-02"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ]
  },
  {
    "nodeId": "5735376937",
    "key": "node-5735376937",
    "title": "Nút OSM 5735376937 · đường Lê Cơ",
    "area": "Bình Tân",
    "short": "Lê Cơ · 5735376937",
    "kind": "Node OSM · điểm nút trong SC-03",
    "group": "Lê Cơ",
    "featured": false,
    "aliases": [
      "5735376937",
      "đường Lê Cơ",
      "Đường Lê Cơ",
      "SC-03"
    ],
    "sourceScenarios": [
      "SC-03"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "FORWARD_DIRECTION",
      "REVERSE_DIRECTION"
    ]
  },
  {
    "nodeId": "4276171693",
    "key": "node-4276171693",
    "title": "Nút OSM 4276171693 · đường Lê Cơ",
    "area": "Bình Tân",
    "short": "Lê Cơ · 4276171693",
    "kind": "Node OSM · điểm nút trong SC-03",
    "group": "Lê Cơ",
    "featured": false,
    "aliases": [
      "4276171693",
      "đường Lê Cơ",
      "Đường Lê Cơ",
      "SC-03"
    ],
    "sourceScenarios": [
      "SC-03"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "FORWARD_DIRECTION",
      "REVERSE_DIRECTION"
    ]
  },
  {
    "nodeId": "6724012232",
    "key": "node-6724012232",
    "title": "Nút OSM 6724012232 · đường Lê Cơ",
    "area": "Bình Tân",
    "short": "Lê Cơ · 6724012232",
    "kind": "Node OSM · điểm nút trong SC-03",
    "group": "Lê Cơ",
    "featured": false,
    "aliases": [
      "6724012232",
      "đường Lê Cơ",
      "Đường Lê Cơ",
      "SC-03"
    ],
    "sourceScenarios": [
      "SC-03"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "FORWARD_DIRECTION",
      "REVERSE_DIRECTION"
    ]
  },
  {
    "nodeId": "6724006529",
    "key": "node-6724006529",
    "title": "Nút OSM 6724006529 · đường Lê Cơ",
    "area": "Bình Tân",
    "short": "Lê Cơ · 6724006529",
    "kind": "Node OSM · điểm nút trong SC-03",
    "group": "Lê Cơ",
    "featured": false,
    "aliases": [
      "6724006529",
      "đường Lê Cơ",
      "Đường Lê Cơ",
      "SC-03"
    ],
    "sourceScenarios": [
      "SC-03"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "FORWARD_DIRECTION",
      "REVERSE_DIRECTION"
    ]
  },
  {
    "nodeId": "6716241091",
    "key": "node-6716241091",
    "title": "Nút OSM 6716241091 · đường Lê Cơ",
    "area": "Bình Tân",
    "short": "Lê Cơ · 6716241091",
    "kind": "Node OSM · điểm nút trong SC-03",
    "group": "Lê Cơ",
    "featured": false,
    "aliases": [
      "6716241091",
      "đường Lê Cơ",
      "Đường Lê Cơ",
      "SC-03"
    ],
    "sourceScenarios": [
      "SC-03"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "FORWARD_DIRECTION",
      "REVERSE_DIRECTION"
    ]
  },
  {
    "nodeId": "1852696989",
    "key": "node-1852696989",
    "title": "Nút OSM 1852696989 · đường Lê Cơ",
    "area": "Bình Tân",
    "short": "Lê Cơ · 1852696989",
    "kind": "Node OSM · điểm nút trong SC-03",
    "group": "Lê Cơ",
    "featured": false,
    "aliases": [
      "1852696989",
      "đường Lê Cơ",
      "Đường Lê Cơ",
      "SC-03"
    ],
    "sourceScenarios": [
      "SC-03"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "FORWARD_DIRECTION",
      "REVERSE_DIRECTION"
    ]
  },
  {
    "nodeId": "6716241090",
    "key": "node-6716241090",
    "title": "Nút OSM 6716241090 · đường Lê Cơ",
    "area": "Bình Tân",
    "short": "Lê Cơ · 6716241090",
    "kind": "Node OSM · điểm nút trong SC-03",
    "group": "Lê Cơ",
    "featured": false,
    "aliases": [
      "6716241090",
      "đường Lê Cơ",
      "Đường Lê Cơ",
      "SC-03"
    ],
    "sourceScenarios": [
      "SC-03"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "FORWARD_DIRECTION",
      "REVERSE_DIRECTION"
    ]
  },
  {
    "nodeId": "1852697004",
    "key": "node-1852697004",
    "title": "Nút OSM 1852697004 · đường Lê Cơ",
    "area": "Bình Tân",
    "short": "Lê Cơ · 1852697004",
    "kind": "Node OSM · điểm nút trong SC-03",
    "group": "Lê Cơ",
    "featured": false,
    "aliases": [
      "1852697004",
      "đường Lê Cơ",
      "Đường Lê Cơ",
      "SC-03"
    ],
    "sourceScenarios": [
      "SC-03"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "FORWARD_DIRECTION",
      "REVERSE_DIRECTION"
    ]
  },
  {
    "nodeId": "1852697018",
    "key": "node-1852697018",
    "title": "Nút OSM 1852697018 · đường Lê Cơ",
    "area": "Bình Tân",
    "short": "Lê Cơ · 1852697018",
    "kind": "Node OSM · điểm nút trong SC-03",
    "group": "Lê Cơ",
    "featured": false,
    "aliases": [
      "1852697018",
      "đường Lê Cơ",
      "Đường Lê Cơ",
      "SC-03"
    ],
    "sourceScenarios": [
      "SC-03"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "FORWARD_DIRECTION",
      "REVERSE_DIRECTION"
    ]
  },
  {
    "nodeId": "1852697038",
    "key": "node-1852697038",
    "title": "Nút OSM 1852697038 · đường Lê Cơ",
    "area": "Bình Tân",
    "short": "Lê Cơ · 1852697038",
    "kind": "Node OSM · điểm nút trong SC-03",
    "group": "Lê Cơ",
    "featured": false,
    "aliases": [
      "1852697038",
      "đường Lê Cơ",
      "Đường Lê Cơ",
      "SC-03"
    ],
    "sourceScenarios": [
      "SC-03"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "FORWARD_DIRECTION",
      "REVERSE_DIRECTION"
    ]
  },
  {
    "nodeId": "1852697051",
    "key": "node-1852697051",
    "title": "Nút OSM 1852697051 · đường Lê Cơ",
    "area": "Bình Tân",
    "short": "Lê Cơ · 1852697051",
    "kind": "Node OSM · điểm nút trong SC-03",
    "group": "Lê Cơ",
    "featured": false,
    "aliases": [
      "1852697051",
      "đường Lê Cơ",
      "Đường Lê Cơ",
      "SC-03"
    ],
    "sourceScenarios": [
      "SC-03"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "FORWARD_DIRECTION",
      "REVERSE_DIRECTION"
    ]
  },
  {
    "nodeId": "8359481483",
    "key": "node-8359481483",
    "title": "Nút OSM 8359481483 · đường Lê Cơ",
    "area": "Bình Tân",
    "short": "Lê Cơ · 8359481483",
    "kind": "Node OSM · điểm nút trong SC-03",
    "group": "Lê Cơ",
    "featured": false,
    "aliases": [
      "8359481483",
      "đường Lê Cơ",
      "Đường Lê Cơ",
      "SC-03"
    ],
    "sourceScenarios": [
      "SC-03"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "FORWARD_DIRECTION",
      "REVERSE_DIRECTION"
    ]
  },
  {
    "nodeId": "10565756902",
    "key": "node-10565756902",
    "title": "Nút OSM 10565756902 · đường Lê Cơ",
    "area": "Bình Tân",
    "short": "Lê Cơ · 10565756902",
    "kind": "Node OSM · điểm nút trong SC-03",
    "group": "Lê Cơ",
    "featured": false,
    "aliases": [
      "10565756902",
      "đường Lê Cơ",
      "Đường Lê Cơ",
      "SC-03"
    ],
    "sourceScenarios": [
      "SC-03"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "FORWARD_DIRECTION",
      "REVERSE_DIRECTION"
    ]
  },
  {
    "nodeId": "5416576527",
    "key": "node-5416576527",
    "title": "Nút OSM 5416576527 · đường Lê Cơ",
    "area": "Bình Tân",
    "short": "Lê Cơ · 5416576527",
    "kind": "Node OSM · điểm nút trong SC-03",
    "group": "Lê Cơ",
    "featured": false,
    "aliases": [
      "5416576527",
      "đường Lê Cơ",
      "Đường Lê Cơ",
      "SC-03"
    ],
    "sourceScenarios": [
      "SC-03"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "FORWARD_DIRECTION",
      "REVERSE_DIRECTION"
    ]
  },
  {
    "nodeId": "9577384063",
    "key": "node-9577384063",
    "title": "Nút OSM 9577384063 · đường Lê Cơ",
    "area": "Bình Tân",
    "short": "Lê Cơ · 9577384063",
    "kind": "Node OSM · điểm nút trong SC-03",
    "group": "Lê Cơ",
    "featured": false,
    "aliases": [
      "9577384063",
      "đường Lê Cơ",
      "Đường Lê Cơ",
      "SC-03"
    ],
    "sourceScenarios": [
      "SC-03"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "FORWARD_DIRECTION",
      "REVERSE_DIRECTION"
    ]
  },
  {
    "nodeId": "4275364012",
    "key": "node-4275364012",
    "title": "Nút OSM 4275364012 · đường Lê Cơ",
    "area": "Bình Tân",
    "short": "Lê Cơ · 4275364012",
    "kind": "Node OSM · điểm nút trong SC-03",
    "group": "Lê Cơ",
    "featured": false,
    "aliases": [
      "4275364012",
      "đường Lê Cơ",
      "Đường Lê Cơ",
      "SC-03"
    ],
    "sourceScenarios": [
      "SC-03"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "FORWARD_DIRECTION"
    ]
  },
  {
    "nodeId": "4275364011",
    "key": "node-4275364011",
    "title": "Nút OSM 4275364011 · đường Lê Cơ",
    "area": "Bình Tân",
    "short": "Lê Cơ · 4275364011",
    "kind": "Node OSM · điểm nút trong SC-03",
    "group": "Lê Cơ",
    "featured": false,
    "aliases": [
      "4275364011",
      "đường Lê Cơ",
      "Đường Lê Cơ",
      "SC-03"
    ],
    "sourceScenarios": [
      "SC-03"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "FORWARD_DIRECTION"
    ]
  },
  {
    "nodeId": "4275364010",
    "key": "node-4275364010",
    "title": "Nút OSM 4275364010 · đường Lê Cơ",
    "area": "Bình Tân",
    "short": "Lê Cơ · 4275364010",
    "kind": "Node OSM · điểm nút trong SC-03",
    "group": "Lê Cơ",
    "featured": false,
    "aliases": [
      "4275364010",
      "đường Lê Cơ",
      "Đường Lê Cơ",
      "SC-03"
    ],
    "sourceScenarios": [
      "SC-03"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "FORWARD_DIRECTION"
    ]
  },
  {
    "nodeId": "4275364009",
    "key": "node-4275364009",
    "title": "Nút OSM 4275364009 · đường Lê Cơ",
    "area": "Bình Tân",
    "short": "Lê Cơ · 4275364009",
    "kind": "Node OSM · điểm nút trong SC-03",
    "group": "Lê Cơ",
    "featured": false,
    "aliases": [
      "4275364009",
      "đường Lê Cơ",
      "Đường Lê Cơ",
      "SC-03"
    ],
    "sourceScenarios": [
      "SC-03"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "FORWARD_DIRECTION"
    ]
  },
  {
    "nodeId": "9577384069",
    "key": "node-9577384069",
    "title": "Nút OSM 9577384069 · đường Lê Cơ",
    "area": "Bình Tân",
    "short": "Lê Cơ · 9577384069",
    "kind": "Node OSM · điểm nút trong SC-03",
    "group": "Lê Cơ",
    "featured": false,
    "aliases": [
      "9577384069",
      "đường Lê Cơ",
      "Đường Lê Cơ",
      "SC-03"
    ],
    "sourceScenarios": [
      "SC-03"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "FORWARD_DIRECTION"
    ]
  },
  {
    "nodeId": "4275357755",
    "key": "node-4275357755",
    "title": "Nút OSM 4275357755 · đường Lê Cơ",
    "area": "Bình Tân",
    "short": "Lê Cơ · 4275357755",
    "kind": "Node OSM · điểm nút trong SC-03",
    "group": "Lê Cơ",
    "featured": false,
    "aliases": [
      "4275357755",
      "đường Lê Cơ",
      "Đường Lê Cơ",
      "SC-03"
    ],
    "sourceScenarios": [
      "SC-03"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "FORWARD_DIRECTION"
    ]
  },
  {
    "nodeId": "4275357754",
    "key": "node-4275357754",
    "title": "Nút OSM 4275357754 · đường Lê Cơ",
    "area": "Bình Tân",
    "short": "Lê Cơ · 4275357754",
    "kind": "Node OSM · điểm nút trong SC-03",
    "group": "Lê Cơ",
    "featured": false,
    "aliases": [
      "4275357754",
      "đường Lê Cơ",
      "Đường Lê Cơ",
      "SC-03"
    ],
    "sourceScenarios": [
      "SC-03"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "FORWARD_DIRECTION"
    ]
  },
  {
    "nodeId": "4275357753",
    "key": "node-4275357753",
    "title": "Nút OSM 4275357753 · đường Lê Cơ",
    "area": "Bình Tân",
    "short": "Lê Cơ · 4275357753",
    "kind": "Node OSM · điểm nút trong SC-03",
    "group": "Lê Cơ",
    "featured": false,
    "aliases": [
      "4275357753",
      "đường Lê Cơ",
      "Đường Lê Cơ",
      "SC-03"
    ],
    "sourceScenarios": [
      "SC-03"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "FORWARD_DIRECTION"
    ]
  },
  {
    "nodeId": "4275357752",
    "key": "node-4275357752",
    "title": "Nút OSM 4275357752 · đường Lê Cơ",
    "area": "Bình Tân",
    "short": "Lê Cơ · 4275357752",
    "kind": "Node OSM · điểm nút trong SC-03",
    "group": "Lê Cơ",
    "featured": false,
    "aliases": [
      "4275357752",
      "đường Lê Cơ",
      "Đường Lê Cơ",
      "SC-03"
    ],
    "sourceScenarios": [
      "SC-03"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "FORWARD_DIRECTION"
    ]
  },
  {
    "nodeId": "1802527565",
    "key": "node-1802527565",
    "title": "Nút OSM 1802527565 · đường số 17A trước AEON Mall",
    "area": "Bình Trị Đông B, Bình Tân",
    "short": "Đường 17A · 1802527565",
    "kind": "Node OSM · điểm nút trong SC-04",
    "group": "Đường số 17A",
    "featured": false,
    "aliases": [
      "1802527565",
      "đường số 17A trước AEON Mall Bình Tân",
      "Đường số 17A",
      "SC-04"
    ],
    "sourceScenarios": [
      "SC-04"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ]
  },
  {
    "nodeId": "5797451811",
    "key": "node-5797451811",
    "title": "Nút OSM 5797451811 · đường số 17A trước AEON Mall",
    "area": "Bình Trị Đông B, Bình Tân",
    "short": "Đường 17A · 5797451811",
    "kind": "Node OSM · điểm nút trong SC-04",
    "group": "Đường số 17A",
    "featured": false,
    "aliases": [
      "5797451811",
      "đường số 17A trước AEON Mall Bình Tân",
      "Đường số 17A",
      "SC-04"
    ],
    "sourceScenarios": [
      "SC-04"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ]
  },
  {
    "nodeId": "5797544675",
    "key": "node-5797544675",
    "title": "Nút OSM 5797544675 · đường số 17A trước AEON Mall",
    "area": "Bình Trị Đông B, Bình Tân",
    "short": "Đường 17A · 5797544675",
    "kind": "Node OSM · điểm nút trong SC-04",
    "group": "Đường số 17A",
    "featured": false,
    "aliases": [
      "5797544675",
      "đường số 17A trước AEON Mall Bình Tân",
      "Đường số 17A",
      "SC-04"
    ],
    "sourceScenarios": [
      "SC-04"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ]
  },
  {
    "nodeId": "6727444993",
    "key": "node-6727444993",
    "title": "Nút OSM 6727444993 · đường số 17A trước AEON Mall",
    "area": "Bình Trị Đông B, Bình Tân",
    "short": "Đường 17A · 6727444993",
    "kind": "Node OSM · điểm nút trong SC-04",
    "group": "Đường số 17A",
    "featured": false,
    "aliases": [
      "6727444993",
      "đường số 17A trước AEON Mall Bình Tân",
      "Đường số 17A",
      "SC-04"
    ],
    "sourceScenarios": [
      "SC-04"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ]
  },
  {
    "nodeId": "6727444994",
    "key": "node-6727444994",
    "title": "Nút OSM 6727444994 · đường số 17A trước AEON Mall",
    "area": "Bình Trị Đông B, Bình Tân",
    "short": "Đường 17A · 6727444994",
    "kind": "Node OSM · điểm nút trong SC-04",
    "group": "Đường số 17A",
    "featured": false,
    "aliases": [
      "6727444994",
      "đường số 17A trước AEON Mall Bình Tân",
      "Đường số 17A",
      "SC-04"
    ],
    "sourceScenarios": [
      "SC-04"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ]
  },
  {
    "nodeId": "6732723993",
    "key": "node-6732723993",
    "title": "Nút OSM 6732723993 · đường số 17A trước AEON Mall",
    "area": "Bình Trị Đông B, Bình Tân",
    "short": "Đường 17A · 6732723993",
    "kind": "Node OSM · điểm nút trong SC-04",
    "group": "Đường số 17A",
    "featured": false,
    "aliases": [
      "6732723993",
      "đường số 17A trước AEON Mall Bình Tân",
      "Đường số 17A",
      "SC-04"
    ],
    "sourceScenarios": [
      "SC-04"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ]
  },
  {
    "nodeId": "11978436047",
    "key": "node-11978436047",
    "title": "Nút OSM 11978436047 · đường số 17A trước AEON Mall",
    "area": "Bình Trị Đông B, Bình Tân",
    "short": "Đường 17A · 11978436047",
    "kind": "Node OSM · điểm nút trong SC-04",
    "group": "Đường số 17A",
    "featured": false,
    "aliases": [
      "11978436047",
      "đường số 17A trước AEON Mall Bình Tân",
      "Đường số 17A",
      "SC-04"
    ],
    "sourceScenarios": [
      "SC-04"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ]
  },
  {
    "nodeId": "4066528710",
    "key": "node-4066528710",
    "title": "Nút OSM 4066528710 · QL1 gần vòng xoay An Lạc",
    "area": "An Lạc, Bình Tân",
    "short": "QL1 An Lạc · 4066528710",
    "kind": "Node OSM · điểm nút trong SC-05",
    "group": "QL1 – An Lạc",
    "featured": false,
    "aliases": [
      "4066528710",
      "QL1 gần vòng xoay An Lạc",
      "Đường Lê Đức Anh",
      "SC-05",
      "Quốc lộ 1",
      "vòng xoay An Lạc"
    ],
    "sourceScenarios": [
      "SC-05"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "SC05-C1"
    ]
  },
  {
    "nodeId": "4066528709",
    "key": "node-4066528709",
    "title": "Nút OSM 4066528709 · QL1 gần vòng xoay An Lạc",
    "area": "An Lạc, Bình Tân",
    "short": "QL1 An Lạc · 4066528709",
    "kind": "Node OSM · điểm nút trong SC-05",
    "group": "QL1 – An Lạc",
    "featured": false,
    "aliases": [
      "4066528709",
      "QL1 gần vòng xoay An Lạc",
      "Đường Lê Đức Anh",
      "SC-05",
      "Quốc lộ 1",
      "vòng xoay An Lạc"
    ],
    "sourceScenarios": [
      "SC-05"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "SC05-C1"
    ]
  },
  {
    "nodeId": "4066528708",
    "key": "node-4066528708",
    "title": "Nút OSM 4066528708 · QL1 gần vòng xoay An Lạc",
    "area": "An Lạc, Bình Tân",
    "short": "QL1 An Lạc · 4066528708",
    "kind": "Node OSM · điểm nút trong SC-05",
    "group": "QL1 – An Lạc",
    "featured": false,
    "aliases": [
      "4066528708",
      "QL1 gần vòng xoay An Lạc",
      "Đường Lê Đức Anh",
      "SC-05",
      "Quốc lộ 1",
      "vòng xoay An Lạc"
    ],
    "sourceScenarios": [
      "SC-05"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "SC05-C1"
    ]
  },
  {
    "nodeId": "6739057332",
    "key": "node-6739057332",
    "title": "Nút OSM 6739057332 · QL1 gần vòng xoay An Lạc",
    "area": "An Lạc, Bình Tân",
    "short": "QL1 An Lạc · 6739057332",
    "kind": "Node OSM · điểm nút trong SC-05",
    "group": "QL1 – An Lạc",
    "featured": false,
    "aliases": [
      "6739057332",
      "QL1 gần vòng xoay An Lạc",
      "Đường Lê Đức Anh",
      "SC-05",
      "Quốc lộ 1",
      "vòng xoay An Lạc"
    ],
    "sourceScenarios": [
      "SC-05"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "SC05-C1"
    ]
  },
  {
    "nodeId": "2242413001",
    "key": "node-2242413001",
    "title": "Nút OSM 2242413001 · QL1 gần vòng xoay An Lạc",
    "area": "An Lạc, Bình Tân",
    "short": "QL1 An Lạc · 2242413001",
    "kind": "Node OSM · điểm nút trong SC-05",
    "group": "QL1 – An Lạc",
    "featured": false,
    "aliases": [
      "2242413001",
      "QL1 gần vòng xoay An Lạc",
      "Đường Lê Đức Anh",
      "SC-05",
      "Quốc lộ 1",
      "vòng xoay An Lạc"
    ],
    "sourceScenarios": [
      "SC-05"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "SC05-C1"
    ]
  },
  {
    "nodeId": "6739011589",
    "key": "node-6739011589",
    "title": "Nút OSM 6739011589 · QL1 gần vòng xoay An Lạc",
    "area": "An Lạc, Bình Tân",
    "short": "QL1 An Lạc · 6739011589",
    "kind": "Node OSM · điểm nút trong SC-05",
    "group": "QL1 – An Lạc",
    "featured": false,
    "aliases": [
      "6739011589",
      "QL1 gần vòng xoay An Lạc",
      "Đường Lê Đức Anh",
      "SC-05",
      "Quốc lộ 1",
      "vòng xoay An Lạc"
    ],
    "sourceScenarios": [
      "SC-05"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "SC05-C2"
    ]
  },
  {
    "nodeId": "12591683966",
    "key": "node-12591683966",
    "title": "Nút OSM 12591683966 · QL1 gần vòng xoay An Lạc",
    "area": "An Lạc, Bình Tân",
    "short": "QL1 An Lạc · 12591683966",
    "kind": "Node OSM · điểm nút trong SC-05",
    "group": "QL1 – An Lạc",
    "featured": false,
    "aliases": [
      "12591683966",
      "QL1 gần vòng xoay An Lạc",
      "Đường Lê Đức Anh",
      "SC-05",
      "Quốc lộ 1",
      "vòng xoay An Lạc"
    ],
    "sourceScenarios": [
      "SC-05"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "SC05-C2"
    ]
  },
  {
    "nodeId": "2212532444",
    "key": "node-2212532444",
    "title": "Nút OSM 2212532444 · QL1 gần vòng xoay An Lạc",
    "area": "An Lạc, Bình Tân",
    "short": "QL1 An Lạc · 2212532444",
    "kind": "Node OSM · điểm nút trong SC-05",
    "group": "QL1 – An Lạc",
    "featured": false,
    "aliases": [
      "2212532444",
      "QL1 gần vòng xoay An Lạc",
      "Đường Lê Đức Anh",
      "SC-05",
      "Quốc lộ 1",
      "vòng xoay An Lạc"
    ],
    "sourceScenarios": [
      "SC-05"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "SC05-C2"
    ]
  },
  {
    "nodeId": "5735541514",
    "key": "node-5735541514",
    "title": "Nút OSM 5735541514 · QL1 gần vòng xoay An Lạc",
    "area": "An Lạc, Bình Tân",
    "short": "QL1 An Lạc · 5735541514",
    "kind": "Node OSM · điểm nút trong SC-05",
    "group": "QL1 – An Lạc",
    "featured": false,
    "aliases": [
      "5735541514",
      "QL1 gần vòng xoay An Lạc",
      "Đường Lê Đức Anh",
      "SC-05",
      "Quốc lộ 1",
      "vòng xoay An Lạc"
    ],
    "sourceScenarios": [
      "SC-05"
    ],
    "sourceSheets": [
      "Scenario_Edge_Detail"
    ],
    "scenarioComponents": [
      "SC05-C2"
    ]
  }
];

const POINT_GROUP_FILTERS = [
  { id: "ALL", label: "Tất cả" },
  { id: "Hồ Học Lãm", label: "Hồ Học Lãm" },
  { id: "Võ Văn Kiệt", label: "Võ Văn Kiệt" },
  { id: "Lê Cơ", label: "Lê Cơ" },
  { id: "Đường số 17A", label: "Đường 17A" },
  { id: "QL1 – An Lạc", label: "QL1 · An Lạc" },
  { id: "Địa điểm", label: "Địa điểm" }
];
const CORE_POINT_GROUPS = {
  "11710410699": "Hồ Học Lãm",
  "366453059": "Võ Văn Kiệt",
  "5735376936": "Lê Cơ",
  "6726995505": "Lê Cơ",
  "5797451824": "Đường số 17A",
  "11045868731": "Đường số 17A",
  "2242412994": "QL1 – An Lạc",
  "5758104203": "QL1 – An Lạc",
  "5758104218": "QL1 – An Lạc",
  "2242412982": "QL1 – An Lạc"
};
// User-facing OD catalog: named place anchors only. The 68 additional OSM vertices
// remain graph/network references and are deliberately not exposed as destinations.
const POINTS = CORE_POINTS.map((point) => ({
  ...point,
  group: point.group || CORE_POINT_GROUPS[point.nodeId] || "Khác",
  featured: true,
  aliases: [...(point.aliases || []), point.title, point.short, point.area, point.nodeId]
}));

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

function summarizeTripDecisions(events = []) {
  const get = (event, ...keys) => keys.map((key) => event?.[key]).find((value) => value != null) ?? "";
  const sorted = [...events].sort((left, right) => {
    const leftTime = Date.parse(get(left, "Decision_Timestamp", "decidedAt", "decisionAt", "time")) || 0;
    const rightTime = Date.parse(get(right, "Decision_Timestamp", "decidedAt", "decisionAt", "time")) || 0;
    return leftTime - rightTime;
  });
  const latest = sorted.at(-1) || null;
  const successfulSwitches = sorted.filter((event) =>
    String(get(event, "Decision", "decision")).toUpperCase() === "SWITCH"
    && String(get(event, "Decision_Status", "decisionStatus", "status")).toUpperCase() === "ACCEPTED"
    && String(get(event, "Commit_Status", "commitStatus", "commit")).toUpperCase() === "SUCCESS"
  ).length;
  const decision = String(get(latest, "Decision", "decision")).toUpperCase();
  const status = String(get(latest, "Decision_Status", "decisionStatus", "status")).toUpperCase();
  const commit = String(get(latest, "Commit_Status", "commitStatus", "commit")).toUpperCase();
  let title = "Chưa có quyết định tuyến";
  if (latest && status.startsWith("REJECTED")) title = "Lựa chọn chưa được ghi nhận";
  else if (decision === "SWITCH" && status === "ACCEPTED" && commit === "SUCCESS") title = "Đã chuyển sang tuyến thay thế";
  else if (decision === "SWITCH") title = "Chưa xác nhận đổi tuyến thành công";
  else if (decision === "KEEP") title = "Tài xế giữ tuyến hiện tại";
  return { latest, successfulSwitches, title, count: sorted.length };
}

function getRouteLabel(route) {
  if (!route) return "Tuyến hiện tại";
  return route.name || "Tuyến hiện tại";
}

function uid(prefix = "RL") {
  if (globalThis.crypto?.getRandomValues) {
    const bytes = new Uint8Array(8);
    globalThis.crypto.getRandomValues(bytes);
    return `${prefix}-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
  }
  return `${prefix}-${Date.now().toString(36).slice(-6).toUpperCase()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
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

function mapPersistedSessionToDriverTrip(row) {
  const endpointPoint = (role, nodeId, fallbackLabel) => {
    const resolution = row?.Endpoint_Resolutions?.[role] || {};
    const label = resolution.Endpoint_Label || fallbackLabel || (nodeId ? `OSM Node ${nodeId}` : "Chưa xác định");
    const latitude = resolution.Input_Latitude == null ? null : Number(resolution.Input_Latitude);
    const longitude = resolution.Input_Longitude == null ? null : Number(resolution.Input_Longitude);
    return {
      nodeId: nodeId == null ? null : String(nodeId),
      key: `db-${role}-${nodeId ?? "unknown"}`,
      title: label,
      short: label,
      latitude: Number.isFinite(latitude) ? latitude : null,
      longitude: Number.isFinite(longitude) ? longitude : null,
    };
  };
  const origin = endpointPoint("ORIGIN", row?.Origin_Node_ID, row?.Origin_Name);
  const destination = endpointPoint("DESTINATION", row?.Destination_Node_ID, row?.Destination_Name);
  const routeId = row?.Active_Route_ID || row?.Baseline_Route_ID || null;
  const geometry = Array.isArray(row?.Route_Geometry) ? row.Route_Geometry : [];
  const routeOptions = routeId && geometry.length > 1
    ? [{ id: String(routeId), name: "Tuyến đã lưu", geometry, points: geometryToCanvasPoints(geometry), previewOnly: false }]
    : [];
  const alerts = (Array.isArray(row?.Alerts) ? row.Alerts : []).map((alert) => ({
    ...alert,
    title: alert.message || "Cảnh báo lịch sử",
    createdAt: alert.time || null,
    location: alert.note || null,
  }));
  return {
    id: String(row?.Session_ID || ""),
    Session_ID: String(row?.Session_ID || ""),
    title: `${origin.short} → ${destination.short}`,
    status: String(row?.Session_Status || "NEW").toUpperCase(),
    Mode: "CONNECTED",
    FromDatabaseHistory: true,
    Persistence_Status: "PERSISTED",
    Connected_Session_Persisted: true,
    createdAt: row?.Created_At || null,
    startedAt: row?.Started_At || null,
    origin,
    destination,
    GPS_Source_Type: row?.GPS_Source_Type || null,
    gpsSource: row?.GPS_Source_Type || null,
    gpsSamples: Number(row?.GPS_Samples || 0),
    alerts,
    alertRecordCount: Number(row?.Alert_Record_Count ?? alerts.length),
    routeDecisionEvents: Array.isArray(row?.Decisions) ? row.Decisions : [],
    routeOptions,
    activeRouteId: routeId ? String(routeId) : null,
    Active_Route_ID: routeId,
    progress: String(row?.Session_Status).toUpperCase() === "COMPLETED" ? 100 : 0,
    Graph_Version: row?.Graph_Version || null,
    Dataset_Version: row?.Dataset_Version || null,
    Config_Version: row?.Config_Version || null,
    Historical_Edges: Array.isArray(row?.Historical_Edges) ? row.Historical_Edges : [],
  };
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
    compass: <><circle cx="12" cy="12" r="9"/><path d="m15.8 8.2-2.3 5.3-5.3 2.3 2.3-5.3 5.3-2.3Z"/><circle cx="12" cy="12" r="1"/></>,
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
  const [zoom, setZoom] = useState(1);
  const routes = Array.isArray(routeOptions) && routeOptions.length ? routeOptions.filter(Boolean) : [];
  const route = routes.find((r) => r.id === routeId) || routes[0] || { points: [[60, 300], [160, 140], [360, 140]], historicalMarkers: [] };
  const point = pointAtProgress(route.points, progress / 100);
  const path = pointsToPath(route.points);
  const alternatives = showAlternative ? routes.filter((r) => r.id !== route.id) : [];
  const markers = showHistoricalMarkers ? [...new Map(routes.flatMap((r) => r.historicalMarkers || []).map((m) => [m.id, m])).values()] : [];
  const startPoint = route.points[0];
  const endPoint = route.points[route.points.length - 1];
  return (
    <div className={`rl-map-art ${compact ? "compact" : ""}`} onWheel={(event) => { event.preventDefault(); setZoom((value) => Math.max(1, Math.min(2.5, value + (event.deltaY < 0 ? 0.15 : -0.15)))); }}>
      <svg viewBox="0 0 420 350" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Bản đồ tuyến đường mô phỏng theo điểm đi và điểm đến">
        <defs>
          <pattern id="rl-map-dots" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="#D8EAE7" /></pattern>
          <pattern id="rl-park" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M0 12 12 0" stroke="#CDE9DE" strokeWidth="1" /></pattern>
          <filter id="rl-soft-shadow" x="-40%" y="-40%" width="180%" height="180%"><feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#174D4F" floodOpacity=".18" /></filter>
        </defs>
        <g transform={`translate(210 175) scale(${zoom}) translate(-210 -175)`}>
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
        </g>
      </svg>
      <div className="rl-map-preview-label">Sơ đồ minh họa · chưa phải bản đồ đường thật</div>
      <div className="rl-osm-map-controls" onPointerDown={(event) => event.stopPropagation()}>
        <button type="button" aria-label="Phóng to sơ đồ" onClick={() => setZoom((value) => Math.min(2.5, Number((value + 0.25).toFixed(2))))}>+</button>
        <button type="button" aria-label="Thu nhỏ sơ đồ" onClick={() => setZoom((value) => Math.max(1, Number((value - 0.25).toFixed(2))))}>−</button>
        <button type="button" aria-label="Đặt lại sơ đồ" onClick={() => setZoom(1)}>⌖</button>
      </div>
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

function bearingDegrees(from, to) {
  const toRad = (value) => value * Math.PI / 180;
  const fromLat = toRad(from.latitude);
  const toLat = toRad(to.latitude);
  const deltaLon = toRad(to.longitude - from.longitude);
  const y = Math.sin(deltaLon) * Math.cos(toLat);
  const x = Math.cos(fromLat) * Math.sin(toLat) - Math.sin(fromLat) * Math.cos(toLat) * Math.cos(deltaLon);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

function buildOsmTileGrid({ centerTile, zoom, pan, width, height, tileSize = 256 }) {
  const tileCount = 2 ** zoom;
  const anchorX = 210;
  const anchorY = 160;
  const minX = Math.floor(centerTile.x + (-width / 2 - pan.x) / tileSize);
  const maxX = Math.ceil(centerTile.x + (width / 2 - pan.x) / tileSize);
  const minY = Math.floor(centerTile.y + (-height / 2 - pan.y) / tileSize);
  const maxY = Math.ceil(centerTile.y + (height / 2 - pan.y) / tileSize);
  const tiles = [];

  for (let tileX = minX; tileX < maxX; tileX++) {
    for (let tileY = minY; tileY < maxY; tileY++) {
      if (tileY < 0 || tileY >= tileCount) continue;
      const x = ((tileX % tileCount) + tileCount) % tileCount;
      const left = anchorX + (tileX - centerTile.x) * tileSize + pan.x;
      const top = anchorY + (tileY - centerTile.y) * tileSize + pan.y;
      tiles.push({ x, y: tileY, left, top, distance: Math.hypot(left + tileSize / 2 - anchorX, top + tileSize / 2 - anchorY) });
    }
  }

  return tiles.sort((a, b) => a.distance - b.distance);
}

function OsmMapTile({ zoom, x, y, style, highPriority = false }) {
  const [retry, setRetry] = useState(0);
  const retryTimer = useRef(null);
  useEffect(() => () => clearTimeout(retryTimer.current), []);

  const url = `/osm-tiles/${zoom}/${x}/${y}.png${retry ? `?retry=${retry}` : ""}`;
  return (
    <img
      draggable="false"
      alt=""
      src={url}
      loading="eager"
      decoding="async"
      fetchPriority={highPriority ? "high" : "auto"}
      style={{ ...style, opacity: 0, transition: "opacity 120ms ease-out" }}
      onLoad={(event) => { event.currentTarget.style.opacity = "1"; }}
      onError={(event) => {
        event.currentTarget.style.opacity = "0";
        if (retry >= 2) return;
        clearTimeout(retryTimer.current);
        retryTimer.current = setTimeout(() => setRetry((value) => value + 1), 600 * (retry + 1));
      }}
    />
  );
}

function useMapViewportScale(mapRef) {
  const [scale, setScale] = useState({ x: 1, y: 1, offsetX: 0, offsetY: 0, width: 420, height: 320 });
  useEffect(() => {
    const element = mapRef.current;
    if (!element || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(([entry]) => {
      const rect = entry?.contentRect;
      if (rect?.width > 0 && rect?.height > 0) {
        // Keep OSM tiles square on portrait screens. Independent X/Y scaling
        // stretches the raster tiles and makes labels look blurry or tilted.
        const uniform = Math.min(rect.width / 420, rect.height / 320);
        const width = rect.width / uniform;
        const height = rect.height / uniform;
        setScale({ x: uniform, y: uniform, offsetX: (width - 420) / 2, offsetY: (height - 320) / 2, width, height });
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [mapRef]);
  return scale;
}

function OsmTileMap({ latitude, longitude, status = "good", accuracy, label, language = "vi" }) {
  const [zoom, setZoom] = useState(16);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef(null);
  const mapRef = useRef(null);
  const mapScale = useMapViewportScale(mapRef);
  const displayLabel = label || (language === "en" ? "Your location" : "Vị trí của bạn");
  const hasPosition = Number.isFinite(latitude) && Number.isFinite(longitude);
  const centerLat = hasPosition ? latitude : 10.7222;
  const centerLon = hasPosition ? longitude : 106.6111;
  const tile = latLonToTile(centerLat, centerLon, zoom);
  const tiles = buildOsmTileGrid({ centerTile: tile, zoom, pan, width: mapScale.width, height: mapScale.height });
  const fallbackZoom = Math.max(0, zoom - 1);
  const fallbackCenter = latLonToTile(centerLat, centerLon, fallbackZoom);
  const fallbackTiles = buildOsmTileGrid({ centerTile: fallbackCenter, zoom: fallbackZoom, pan, width: mapScale.width, height: mapScale.height, tileSize: 512 });
  return (
    <div ref={mapRef} className="rl-osm-map" onWheel={(event) => { event.preventDefault(); setZoom((value) => Math.max(11, Math.min(19, value + (event.deltaY < 0 ? 1 : -1)))); }} onPointerDown={(event) => { if (event.button !== 0 || event.target.closest(".rl-osm-map-controls")) return; const rect = event.currentTarget.getBoundingClientRect(); dragRef.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y, scaleX: 420 / rect.width, scaleY: 320 / rect.height }; event.currentTarget.setPointerCapture(event.pointerId); }} onPointerMove={(event) => { if (!dragRef.current) return; setPan({ x: dragRef.current.panX + (event.clientX - dragRef.current.x) * dragRef.current.scaleX, y: dragRef.current.panY + (event.clientY - dragRef.current.y) * dragRef.current.scaleY }); }} onPointerUp={() => { dragRef.current = null; }} onPointerCancel={() => { dragRef.current = null; }} onDoubleClick={() => setZoom((value) => Math.min(19, value + 1))}>
      <div className="rl-osm-tiles">
        {fallbackTiles.map((t, index) => <OsmMapTile key={`fallback-${fallbackZoom}-${t.x}-${t.y}`} zoom={fallbackZoom} x={t.x} y={t.y} highPriority={index === 0} style={{ left: `calc(50% + ${(t.left - 210) * mapScale.x}px)`, top: `calc(50% + ${(t.top - 160) * mapScale.y}px)`, width: 512 * mapScale.x, height: 512 * mapScale.y }} />)}
        {tiles.map((t, index) => <OsmMapTile key={`${zoom}-${t.x}-${t.y}`} zoom={zoom} x={t.x} y={t.y} highPriority={index === 0} style={{ left: `calc(50% + ${(t.left - 210) * mapScale.x}px)`, top: `calc(50% + ${(t.top - 160) * mapScale.y}px)`, width: 256 * mapScale.x, height: 256 * mapScale.y }} />)}
      </div>
      <div className="rl-osm-fallback" />
      <div className="rl-osm-pin" style={{ left: `calc(50% + ${pan.x * mapScale.x}px)`, top: `calc(50% + ${pan.y * mapScale.y}px)` }}>
        <span className={`rl-osm-pulse ${status === "weak" || status === "stale" ? "warning" : ""}`} />
        <span className="rl-osm-dot" />
        <b>{displayLabel}</b>
      </div>
      {accuracy != null ? <div className="rl-osm-accuracy">Độ chính xác khoảng ±{Math.round(accuracy)} m</div> : null}
      <div className="rl-osm-map-controls" onPointerDown={(event) => event.stopPropagation()}>
        <button type="button" aria-label={language === "en" ? "Zoom in" : "Phóng to bản đồ"} onClick={() => setZoom((value) => Math.min(19, value + 1))}>+</button>
        <button type="button" aria-label={language === "en" ? "Zoom out" : "Thu nhỏ bản đồ"} onClick={() => setZoom((value) => Math.max(11, value - 1))}>−</button>
        <button type="button" aria-label={language === "en" ? "Reset map" : "Đặt lại bản đồ"} onClick={() => { setZoom(16); setPan({ x: 0, y: 0 }); }}>⌖</button>
      </div>
      <div className="rl-osm-credit">© OpenStreetMap contributors</div>
    </div>
  );
}

function OsmRouteMap({ route, progress = 0, currentPosition = null, language = "vi", comparisonRoutes = [], followPosition = false }) {
  const [zoomOverride, setZoomOverride] = useState(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [headingUp, setHeadingUp] = useState(false);
  const [isFollowingPosition, setIsFollowingPosition] = useState(followPosition);
  const [frozenCenter, setFrozenCenter] = useState(null);
  const dragRef = useRef(null);
  const pointersRef = useRef(new Map());
  const pinchRef = useRef(null);
  const mapRef = useRef(null);
  const mapScale = useMapViewportScale(mapRef);
  const routeList = [route, ...comparisonRoutes].filter(Boolean);
  const toCoordinates = (item) => (Array.isArray(item?.geometry) ? item.geometry : []).map((point) => Array.isArray(point)
    ? { latitude: Number(point[1]), longitude: Number(point[0]) }
    : { latitude: Number(point.latitude), longitude: Number(point.longitude) })
    .filter((point) => Number.isFinite(point.latitude) && Number.isFinite(point.longitude));
  const routeCoordinates = routeList.map(toCoordinates);
  const coordinates = routeCoordinates[0] || [];
  const history = routeList.flatMap((item) => item.historicalEdges || []).filter((edge) => Number.isFinite(Number(edge.latitude)) && Number.isFinite(Number(edge.longitude)));
  const fitPoints = [...routeCoordinates.flat(), ...history.map((edge) => ({ latitude: Number(edge.latitude), longitude: Number(edge.longitude) }))];
  const fallback = { latitude: 10.7222, longitude: 106.6111 };
  const routeProgress = Math.max(0, Math.min(1, progress / 100));
  const segmentLengths = coordinates.slice(1).map((point,index)=>{
    const previous=coordinates[index];
    const lat1=previous.latitude*Math.PI/180,lat2=point.latitude*Math.PI/180;
    const dLat=lat2-lat1,dLon=(point.longitude-previous.longitude)*Math.PI/180;
    const a=Math.sin(dLat/2)**2+Math.cos(lat1)*Math.cos(lat2)*Math.sin(dLon/2)**2;
    return 6371000*2*Math.atan2(Math.sqrt(a),Math.sqrt(Math.max(0,1-a)));
  });
  const totalRouteLength=segmentLengths.reduce((sum,length)=>sum+length,0);
  let remainingRouteLength=routeProgress*totalRouteLength;
  let anchorIndex=0;
  while(anchorIndex<segmentLengths.length-1&&remainingRouteLength>segmentLengths[anchorIndex]){remainingRouteLength-=segmentLengths[anchorIndex];anchorIndex++;}
  const anchorFraction=segmentLengths.length?Math.max(0,Math.min(1,remainingRouteLength/(segmentLengths[anchorIndex]||1))):0;
  const routeAnchor = coordinates.length > 1 ? {
    latitude: coordinates[anchorIndex].latitude + (coordinates[anchorIndex + 1].latitude - coordinates[anchorIndex].latitude) * anchorFraction,
    longitude: coordinates[anchorIndex].longitude + (coordinates[anchorIndex + 1].longitude - coordinates[anchorIndex].longitude) * anchorFraction,
  } : coordinates[0] || null;
  // Device tracking follows the live fix while north stays up. Manual panning
  // freezes the last GPS center so the user can inspect either end of the route.
  const hasCurrentPosition = Number.isFinite(currentPosition?.latitude) && Number.isFinite(currentPosition?.longitude);
  const routeCenter = fitPoints.length ? {
    latitude: (Math.min(...fitPoints.map((p) => p.latitude)) + Math.max(...fitPoints.map((p) => p.latitude))) / 2,
    longitude: (Math.min(...fitPoints.map((p) => p.longitude)) + Math.max(...fitPoints.map((p) => p.longitude))) / 2,
  } : fallback;
  const centerOf = isFollowingPosition && hasCurrentPosition ? currentPosition : frozenCenter || routeCenter;
  let fitZoom = 11;
  for (let candidate = 18; candidate >= 11; candidate--) {
    const projected = fitPoints.map((p) => latLonToTile(p.latitude, p.longitude, candidate));
    const widthPx = projected.length ? (Math.max(...projected.map((p) => p.x)) - Math.min(...projected.map((p) => p.x))) * 256 : 0;
    const heightPx = projected.length ? (Math.max(...projected.map((p) => p.y)) - Math.min(...projected.map((p) => p.y))) * 256 : 0;
    const maxWidth = (mapScale.width || 420) * 0.9;
    const maxHeight = (mapScale.height || 320) * 0.9;
    if (widthPx <= maxWidth && heightPx <= maxHeight) { fitZoom = candidate; break; }
  }
  const zoom = Math.max(9, Math.min(19, zoomOverride ?? fitZoom));
  const centerTile = latLonToTile(centerOf.latitude, centerOf.longitude, zoom);
  const mapAnchorY = 160;
  const routeBearing = coordinates.length > 1 ? bearingDegrees(coordinates[anchorIndex], coordinates[anchorIndex + 1]) : 0;
  const rawHeading = Number.isFinite(currentPosition?.heading) && currentPosition.heading >= 0
    ? currentPosition.heading
    : routeBearing;
  const heading = ((rawHeading + 180) % 360 + 360) % 360 - 180;
  const mapRotation = headingUp ? -heading : 0;
  const rotatedCoverage = headingUp ? Math.hypot(mapScale.width, mapScale.height) : null;
  const tileViewportWidth = rotatedCoverage || mapScale.width;
  const tileViewportHeight = rotatedCoverage || mapScale.height;
  const tileImages = buildOsmTileGrid({ centerTile, zoom, pan, width: tileViewportWidth, height: tileViewportHeight });
  const fallbackZoom = Math.max(0, zoom - 1);
  const fallbackCenterTile = latLonToTile(centerOf.latitude, centerOf.longitude, fallbackZoom);
  const fallbackTileImages = buildOsmTileGrid({ centerTile: fallbackCenterTile, zoom: fallbackZoom, pan, width: tileViewportWidth, height: tileViewportHeight, tileSize: 512 });
  const toPoint = (coordinate) => {
    const tile = latLonToTile(coordinate.latitude, coordinate.longitude, zoom);
    return [210 + (tile.x - centerTile.x) * 256 + pan.x, mapAnchorY + (tile.y - centerTile.y) * 256 + pan.y];
  };
  const changeZoom = (delta) => {
    const currentZoom = zoomOverride ?? fitZoom;
    const nextZoom = Math.max(9, Math.min(19, currentZoom + delta));
    const scaleRatio = 2 ** (nextZoom - currentZoom);
    setZoomOverride(nextZoom);
    // Preserve the geographic point the user has panned to while zooming.
    setPan((value) => ({ x: value.x * scaleRatio, y: value.y * scaleRatio }));
  };
  const handleMapPointerDown = (event) => {
    if (event.target.closest(".rl-osm-map-controls")) return;
    if (isFollowingPosition && hasCurrentPosition) setFrozenCenter({ latitude: currentPosition.latitude, longitude: currentPosition.longitude });
    setIsFollowingPosition(false);
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    event.currentTarget.setPointerCapture(event.pointerId);
    if (pointersRef.current.size === 2) {
      const [a, b] = [...pointersRef.current.values()];
      pinchRef.current = { distance: Math.hypot(b.x - a.x, b.y - a.y), zoom: zoomOverride ?? fitZoom, panX: pan.x, panY: pan.y };
      dragRef.current = null;
      return;
    }
    dragRef.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y, scaleX: 1 / mapScale.x, scaleY: 1 / mapScale.y, rotation: mapRotation * Math.PI / 180 };
  };
  const handleMapPointerMove = (event) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointersRef.current.size >= 2 && pinchRef.current) {
      const [a, b] = [...pointersRef.current.values()];
      const distanceNow = Math.hypot(b.x - a.x, b.y - a.y);
      const zoomDelta = Math.round(Math.log2(Math.max(1, distanceNow) / Math.max(1, pinchRef.current.distance)));
      const nextZoom = Math.max(9, Math.min(19, pinchRef.current.zoom + zoomDelta));
      const scaleRatio = 2 ** (nextZoom - pinchRef.current.zoom);
      setZoomOverride(nextZoom);
      setPan({ x: pinchRef.current.panX * scaleRatio, y: pinchRef.current.panY * scaleRatio });
      return;
    }
    if (dragRef.current) {
      const screenX = (event.clientX - dragRef.current.x) * dragRef.current.scaleX;
      const screenY = (event.clientY - dragRef.current.y) * dragRef.current.scaleY;
      const cos = Math.cos(dragRef.current.rotation);
      const sin = Math.sin(dragRef.current.rotation);
      setPan({
        x: dragRef.current.panX + screenX * cos + screenY * sin,
        y: dragRef.current.panY - screenX * sin + screenY * cos,
      });
    }
  };
  const handleMapPointerUp = (event) => {
    pointersRef.current.delete(event.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;
    dragRef.current = null;
  };
  const routePaths = routeCoordinates.map((points) => points.map((point, index) => {
    const [x, y] = toPoint(point);
    return `${index === 0 ? "M" : "L"}${x} ${y}`;
  }).join(" "));
  const position = currentPosition && Number.isFinite(currentPosition.latitude) && Number.isFinite(currentPosition.longitude)
    ? toPoint(currentPosition)
    : (coordinates.length ? pointAtProgress(coordinates.map(toPoint), Math.max(0, Math.min(1, progress / 100))) : null);
  return (
    <div ref={mapRef} className="rl-osm-route-map" onWheel={(event)=>{event.preventDefault();changeZoom(event.deltaY<0?1:-1);}} onPointerDown={handleMapPointerDown} onPointerMove={handleMapPointerMove} onPointerUp={handleMapPointerUp} onPointerCancel={handleMapPointerUp} onDoubleClick={()=>changeZoom(1)}>
      <div className="rl-osm-map-oriented" style={{ transform: `rotate(${mapRotation}deg)`, transition: "transform 220ms ease-out" }}>
      <div className="rl-osm-tiles">
        {fallbackTileImages.map((tile, index) => <OsmMapTile key={`fallback-${fallbackZoom}-${tile.x}-${tile.y}`} zoom={fallbackZoom} x={tile.x} y={tile.y} highPriority={index === 0} style={{ left: `calc(50% + ${(tile.left - 210) * mapScale.x}px)`, top: `calc(50% + ${(tile.top - 160) * mapScale.y}px)`, width: 512 * mapScale.x, height: 512 * mapScale.y }} />)}
        {tileImages.map((tile, index) => <OsmMapTile key={`${zoom}-${tile.x}-${tile.y}`} zoom={zoom} x={tile.x} y={tile.y} highPriority={index === 0} style={{ left: `calc(50% + ${(tile.left - 210) * mapScale.x}px)`, top: `calc(50% + ${(tile.top - 160) * mapScale.y}px)`, width: 256 * mapScale.x, height: 256 * mapScale.y }} />)}
      </div>
      <svg viewBox="0 0 420 320" preserveAspectRatio="xMidYMid meet" role="img" aria-label={language === "en" ? "OpenStreetMap route with historical candidate points" : "Tuyến trên OpenStreetMap và vị trí lịch sử ứng viên"}>
        {routePaths.map((path, index) => path ? <g key={`route-${index}`}><path d={path} fill="none" stroke="#fff" strokeWidth={index === 0 ? 13 : 10} strokeLinecap="round" strokeLinejoin="round"/><path d={path} fill="none" stroke={index === 0 ? "#087f80" : index === 1 ? "#d47b24" : "#7656b5"} strokeWidth={index === 0 ? 7 : 5} strokeDasharray={index === 0 ? undefined : "8 5"} strokeLinecap="round" strokeLinejoin="round"/></g> : null)}
        {coordinates.length ? <><circle cx={toPoint(coordinates[0])[0]} cy={toPoint(coordinates[0])[1]} r="7" fill="#fff" stroke="#087f80" strokeWidth="3"/><circle cx={toPoint(coordinates[coordinates.length-1])[0]} cy={toPoint(coordinates[coordinates.length-1])[1]} r="7" fill="#fff" stroke="#0e8b91" strokeWidth="3"/></> : null}
        {history.map((edge, index) => { const [x,y]=toPoint({latitude:Number(edge.latitude),longitude:Number(edge.longitude)}); return <g key={`${edge.mappingId}-${index}`}><circle cx={x} cy={y} r="10" fill="#fff3e5" stroke="#bd7422" strokeWidth="3"/><text x={x} y={y+4} textAnchor="middle" fontSize="11" fontWeight="800" fill="#8a5015">!</text></g>; })}
        {position ? <><circle cx={position[0]} cy={position[1]} r="13" fill="#0c9698" fillOpacity=".2"/><circle cx={position[0]} cy={position[1]} r="6" fill="#087f80" stroke="#fff" strokeWidth="2"/></> : null}
      </svg>
      </div>
      <div className="rl-osm-map-controls" onPointerDown={(event)=>event.stopPropagation()}>
        <button type="button" aria-label={language === "en" ? "Zoom in" : "Phóng to bản đồ"} onClick={()=>changeZoom(1)}>+</button>
        <button type="button" aria-label={language === "en" ? "Zoom out" : "Thu nhỏ bản đồ"} onClick={()=>changeZoom(-1)}>−</button>
        <button type="button" className={headingUp ? "is-active" : ""} aria-label={headingUp ? (language === "en" ? "Return map to north up" : "Xoay bản đồ về hướng Bắc") : (language === "en" ? "Align map with travel direction" : "Xoay bản đồ theo hướng chạy")} aria-pressed={headingUp} title={headingUp ? "Xoay bản đồ về hướng Bắc" : "Xoay bản đồ theo hướng chạy"} onClick={()=>setHeadingUp((value)=>!value)}><Icon name="compass" size={17}/></button>
        <button type="button" aria-label={followPosition ? (language === "en" ? "Center on GPS at current zoom" : "Về vị trí GPS, giữ mức zoom") : (language === "en" ? "Fit route" : "Căn vừa tuyến")} title={followPosition ? "Về vị trí GPS, giữ mức zoom" : "Căn vừa tuyến"} onClick={()=>{setPan({x:0,y:0});if(followPosition){if(hasCurrentPosition)setFrozenCenter({latitude:currentPosition.latitude,longitude:currentPosition.longitude});setIsFollowingPosition(true);}else{setZoomOverride(null);setFrozenCenter(null);}}}>⌖</button>
      </div>
      <div className="rl-osm-route-credit">© OpenStreetMap contributors</div>
      {history.length ? <div className="rl-osm-route-note">{language === "en" ? "Historical candidate · present conditions unverified" : "Ứng viên lịch sử · hiện trạng chưa xác minh"}</div> : null}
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
  "Connected Mode vẫn dùng CONFIG_SET và PARAMETER_SNAPSHOT từ backend cho map-match/cảnh báo. Thời lượng trên chỉ điều chỉnh phát lại GPS mô phỏng trong Driver; GPS thật không bị tăng tốc.": "Road-type speeds, Jaccard, debounce/cooldown and GPS thresholds are not finalized in the Dataset. Connected Mode uses a registered CONFIG_SET returned by the backend; Preview values are not authoritative.",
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
  if (Array.isArray(node)) return React.Children.map(node, (child) => localizeReactNode(child, language));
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
  const [pointGroupFilter, setPointGroupFilter] = useState("ALL");
  const [manualCoordinate, setManualCoordinate] = useState({ label: "", latitude: "", longitude: "" });
  const [resolvingManualCoordinate, setResolvingManualCoordinate] = useState(false);
  const [databaseOdPlacePoints, setDatabaseOdPlacePoints] = useState([]);
  const [config, setConfig] = useState(DEFAULT_CONFIG);
  const [trip, setTrip] = useState(null);
  const tripRef = useRef(null);
  const patchTripRef = useRef(null);
  const notifyRef = useRef(null);
  const [trips, setTrips] = useState([]);
  const tripsRef = useRef([]);
  const [connectedTrips, setConnectedTrips] = useState([]);
  const [connectedTripsState, setConnectedTripsState] = useState("idle");
  const [progress, setProgress] = useState(0);
  const [gpsPosition, setGpsPosition] = useState(null);
  const [deviceGpsPosition, setDeviceGpsPosition] = useState(null);
  const [gpsStatus, setGpsStatus] = useState("waiting");
  const [gpsMatchStatus, setGpsMatchStatus] = useState("unknown");
  const [gpsSampleCount, setGpsSampleCount] = useState(0);
  const [gpsLastUpdate, setGpsLastUpdate] = useState(null);
  const [alertState, setAlertState] = useState({ approach: false, onEdge: false });
  const alertStateRef = useRef({ approach: false, onEdge: false });
  const [candidateFresh, setCandidateFresh] = useState(false);
  const [keepCountdown, setKeepCountdown] = useState(null);
  const [refreshingHistoricalExposure, setRefreshingHistoricalExposure] = useState(false);
  const [routeComparisonSnapshot, setRouteComparisonSnapshot] = useState(null);
  const [routeComparison, setRouteComparison] = useState([]);
  const [selectedOptionId, setSelectedOptionId] = useState(null);
  const [toast, setToast] = useState("");
  const [endReason, setEndReason] = useState(null);
  const [tripNotifications, setTripNotifications] = useState(true);
  const [appMode, setAppMode] = useState("PREVIEW");
  const [nextAppMode, setNextAppMode] = useState("PREVIEW");
  const [sessionReferenceOptions, setSessionReferenceOptions] = useState({ vehicleTypes: [], cargoGroups: [] });
  const selectablePoints = useMemo(() => {
    const vehicleType = String(trip?.Vehicle_Type || "MOTORBIKE").trim().toUpperCase();
    const isVehicleCompatible = (point) => {
      const accessMode = String(point.accessMode || "").trim().toUpperCase();
      return !accessMode || accessMode === "ALL" || accessMode === vehicleType;
    };
    const compatibleStaticPoints = POINTS.filter(isVehicleCompatible);
    if (appMode !== "CONNECTED") return compatibleStaticPoints;
    const compatibleCatalogPoints = databaseOdPlacePoints.filter((point) => {
      const mapReviewStatus = String(point.mapReviewStatus || "").trim().toUpperCase();
      return mapReviewStatus === "MAP_SOURCE_REVIEWED" && isVehicleCompatible(point);
    });
    return [
      ...compatibleStaticPoints.filter((point) => point.group !== "Địa điểm"),
      ...compatibleCatalogPoints,
    ];
  }, [appMode, databaseOdPlacePoints, trip?.Vehicle_Type]);
  const [selectedScenarioId, setSelectedScenarioId] = useState("SC-01");
  const [preferencesReady, setPreferencesReady] = useState(false);
  const [isEditingOd, setIsEditingOd] = useState(false);
  const [language, setLanguage] = useState("vi");
  const [themeMode, setThemeMode] = useState("light");
  const [themeReady, setThemeReady] = useState(false);
  const [systemPrefersDark, setSystemPrefersDark] = useState(false);
  const effectiveTheme = themeMode === "system" ? (systemPrefersDark ? "dark" : "light") : themeMode;
  const driverTrips = appMode === "CONNECTED" ? connectedTrips : trips;
  const watchIdRef = useRef(null);
  const lastValidGpsRef = useRef(null);
  const staleGapReportedRef = useRef(false);
  const originRequestRef = useRef(false);
  // Synchronous guard prevents one extra simulated GPS tick while the Session is paused.
  const trackingPausedRef = useRef(false);
  const reroutePendingRef = useRef(false);
  const progressRef = useRef(0);
  const simulatedCursorRef = useRef(0);
  const gpsSampleInFlightRef = useRef(false);
  const gpsObservationSequenceRef = useRef(0);
  const alertAudioRef = useRef(null);
  const keepActionRef = useRef(null);
  const routeDecisionInFlightRef = useRef(false);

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
  notifyRef.current = notify;

  useEffect(() => { tripsRef.current = trips; }, [trips]);
  useEffect(() => { tripRef.current = trip; }, [trip]);

  useEffect(() => {
    return installResilientLogApi();
  }, []);

  useEffect(() => {
    if (!preferencesReady || appMode !== "CONNECTED") return undefined;
    let cancelled = false;
    const loadPersistedTrips = async () => {
      try {
        const api = typeof window !== "undefined" ? window.ResilientLogAPI : null;
        if (typeof api?.getPersistedSessions !== "function") throw new Error("API danh sách Session chưa sẵn sàng.");
        const result = await api.getPersistedSessions(500);
        if (cancelled) return;
        setConnectedTrips((Array.isArray(result?.items) ? result.items : []).map(mapPersistedSessionToDriverTrip));
        setConnectedTripsState("ready");
      } catch {
        if (cancelled) return;
        setConnectedTrips([]);
        setConnectedTripsState("error");
      }
    };
    setConnectedTripsState("loading");
    void loadPersistedTrips();
    const timer = window.setInterval(loadPersistedTrips, 15000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [preferencesReady, appMode]);

  useEffect(() => {
    if (!preferencesReady || appMode !== "CONNECTED") return;
    let cancelled = false;
    const loadOdPlaces = async () => {
      try {
        const api = typeof window !== "undefined" ? window.ResilientLogAPI : null;
        if (typeof api?.getOdPlaceCandidates !== "function") return;
        const result = await api.getOdPlaceCandidates();
        if (cancelled || !Array.isArray(result?.items)) return;
        setDatabaseOdPlacePoints(result.items.map((item) => ({
          key: `place-${item.placeId}`, placeId: item.placeId,
          nodeId: String(item.nodeId), title: `${item.name} · ${item.accessName}`,
          short: item.name, area: "Bình Tân", kind: `Cổng bản đồ · node OSM lệch ${item.snapDistanceM} m · hiện trường chưa xác minh`,
          group: "Địa điểm", featured: true,
          latitude: item.latitude, longitude: item.longitude,
          snapDistanceM: item.snapDistanceM, sourceUrl: item.sourceUrl,
          secondarySourceUrl: item.secondarySourceUrl,
          mapReviewStatus: item.mapReviewStatus,
          fieldVerificationStatus: item.fieldVerificationStatus,
          accessMode: item.accessMode, catalogVersion: item.catalogVersion,
          aliases: [item.name, item.accessName, item.nodeId],
        })));
      } catch {
        if (!cancelled) setDatabaseOdPlacePoints([]);
      }
    };
    void loadOdPlaces();
    return () => { cancelled = true; };
  }, [preferencesReady, appMode]);

  useEffect(() => {
    if (!preferencesReady) return undefined;
    let cancelled = false;
    const loadSessionReferenceOptions = async () => {
      try {
        const api = typeof window !== "undefined" ? window.ResilientLogAPI : null;
        if (typeof api?.getSessionReferenceOptions !== "function") return;
        const result = await api.getSessionReferenceOptions();
        if (cancelled) return;
        setSessionReferenceOptions({
          vehicleTypes: Array.isArray(result?.vehicleTypes) ? result.vehicleTypes : [],
          cargoGroups: Array.isArray(result?.cargoGroups) ? result.cargoGroups : [],
        });
      } catch {
        if (!cancelled) setSessionReferenceOptions({ vehicleTypes: [], cargoGroups: [] });
      }
    };
    void loadSessionReferenceOptions();
    return () => { cancelled = true; };
  }, [preferencesReady]);

  useEffect(() => {
    if (!preferencesReady || appMode !== "CONNECTED") return;
    let cancelled = false;
    const recover = async () => {
      try {
        const api = typeof window !== "undefined" ? window.ResilientLogAPI : null;
        if (typeof api?.getActiveSessions !== "function") return;
        const result = await api.getActiveSessions();
        if (cancelled) return;
        const active = (result?.items || []).find((row) =>
          ["RUNNING", "PAUSED"].includes(row.sessionStatus) && row.gpsSourceType === "SIMULATED" &&
          tripsRef.current.some((item) => String(item.id) === String(row.sessionId) && item.Mode === "CONNECTED")
        );
        if (!active) return;
        const cached = tripsRef.current.find((item) => String(item.id) === String(active.sessionId));
        const cachedRoute = getTripRoutes(cached).find((route) => String(route.id) === String(active.activeRouteId));
        const geometry = cachedRoute?.geometry?.length ? cachedRoute.geometry : active.routeGeometry;
        if (!cached || !Array.isArray(geometry) || geometry.length < 2 || !cached.Config_Snapshot?.Step_Distance_m) {
          return;
        }
        const latest = active.latestGpsSample || null;
        const route = {
          ...cachedRoute, id: active.activeRouteId, geometry,
          points: geometryToCanvasPoints(geometry),
          distance: Number(active.routeDistanceKm ?? cachedRoute?.distance),
          km: Number(active.routeDistanceKm ?? cachedRoute?.km),
          previewOnly: false,
        };
        const routeOptions = [route, ...getTripRoutes(cached).filter((item) => String(item.id) !== String(route.id))];
        const routeMeters = Number(route.distance) * 1000;
        const dbProgress = latest && Number.isFinite(Number(latest.Along_Route_Distance_m)) && routeMeters > 0
          ? Math.min(100, Math.max(0, Number(latest.Along_Route_Distance_m) / routeMeters * 100))
          : Number(cached.progress || 0);
        const resolvedEndpoints = Object.fromEntries((active.endpointResolutions || []).map((endpoint) => [endpoint.Endpoint_Role, endpoint]));
        const recoveredEndpoint = (role, nodeId) => {
          const endpoint = resolvedEndpoints[role];
          if (!endpoint) return selectablePoints.find((point) => String(point.nodeId) === String(nodeId)) || null;
          const inputLat = endpoint.Input_Latitude == null ? null : Number(endpoint.Input_Latitude);
          const inputLon = endpoint.Input_Longitude == null ? null : Number(endpoint.Input_Longitude);
          return {
            key: `persisted-${role}-${nodeId}`, nodeId: String(endpoint.Matched_Node_ID),
            title: endpoint.Endpoint_Label, short: endpoint.Endpoint_Label,
            area: "Endpoint được khôi phục từ PostgreSQL",
            kind: `${endpoint.Resolution_Method} · OSM Node ${endpoint.Matched_Node_ID}${endpoint.Snap_Distance_m == null ? "" : ` · lệch ${endpoint.Snap_Distance_m} m`}`,
            latitude: inputLat, longitude: inputLon,
            snapDistanceM: endpoint.Snap_Distance_m == null ? null : Number(endpoint.Snap_Distance_m),
            sourceUrl: endpoint.Source_URL || null,
            selectionMethod: endpoint.Resolution_Method === "DEVICE_GPS" ? "DEVICE_GPS" : "MAP_MANUAL",
            gps: endpoint.Resolution_Method === "DEVICE_GPS" && inputLat != null ? { latitude: inputLat, longitude: inputLon } : null,
          };
        };
        const recovered = {
          ...cached, status: active.sessionStatus, Mode: "CONNECTED",
          origin: cached.origin || recoveredEndpoint("ORIGIN", active.originNodeId),
          destination: cached.destination || recoveredEndpoint("DESTINATION", active.destinationNodeId),
          GPS_Source_Type: active.gpsSourceType, gpsSource: active.gpsSourceType,
          Graph_Version: active.graphVersion, Dataset_Version: active.datasetVersion,
          Config_Version: active.configVersion, Algorithm_Version: active.algorithmVersion,
          MapMatch_Rule_Version: active.mapMatchRuleVersion, Active_Route_ID: active.activeRouteId,
          activeRouteId: active.activeRouteId, routeOptions,
          gpsSamples: active.gpsSamples, GPS_Step_No: Number(latest?.Step_No || 0), progress: dbProgress,
          SESSION_STATUS_TRANSITION_LOG: active.latestStatusTransition?.Transition_ID
            && !(cached.SESSION_STATUS_TRANSITION_LOG || []).some((entry) => entry.Transition_ID === active.latestStatusTransition.Transition_ID)
            ? [...(cached.SESSION_STATUS_TRANSITION_LOG || []), { ...active.latestStatusTransition, Persistence_Status: "PERSISTED" }]
            : cached.SESSION_STATUS_TRANSITION_LOG || [],
        };
        tripRef.current = recovered;
        setTrip(recovered);
        setTrips((items) => {
          const next = items.map((item) => item.id === recovered.id ? recovered : item);
          try { localStorage.setItem("resilientlog-aqua-trips", JSON.stringify(next)); } catch { /* optional browser cache */ }
          return next;
        });
        setOrigin(recovered.origin);
        setDestination(recovered.destination);
        setProgress(dbProgress);
        progressRef.current = dbProgress;
        simulatedCursorRef.current = dbProgress;
        trackingPausedRef.current = active.sessionStatus === "PAUSED";
        setGpsSampleCount(active.gpsSamples);
        if (latest?.GPS_MapMatch_Status === "VERIFIED") {
          const accepted = { latitude: Number(latest.Latitude), longitude: Number(latest.Longitude), accuracy: latest.Accuracy_m == null ? null : Number(latest.Accuracy_m), timestamp: Date.parse(latest.Sample_Timestamp), receivedAt: Date.parse(latest.Received_At) };
          lastValidGpsRef.current = accepted;
          setGpsPosition(accepted);
          setGpsStatus("good");
          setGpsMatchStatus("verified");
        }
        setTab("home");
        setScreen("tracking");
        notify(active.latestStatusTransition?.Source_Event === "AUTO_PAUSED_12H"
          ? "Phiên đã tự tạm dừng sau 12 giờ. Bạn có thể tiếp tục nếu cần."
          : active.sessionStatus === "PAUSED"
            ? "Đã khôi phục phiên đang tạm dừng từ PostgreSQL."
            : "Đã khôi phục Session đang chạy từ PostgreSQL.");
      } catch { /* Recovery is best-effort; no database diagnostics are shown in the Driver UI. */ }
    };
    void recover();
    return () => { cancelled = true; };
  }, [preferencesReady, appMode, selectablePoints]);

  const connectedRunId = trip?.id;
  const connectedRunStatus = trip?.status;
  useEffect(() => {
    if (!preferencesReady || appMode !== "CONNECTED" || !connectedRunId || connectedRunStatus !== "RUNNING") return undefined;
    let cancelled = false;
    let checking = false;
    const syncBackendPause = async () => {
      if (checking) return;
      checking = true;
      try {
        const api = typeof window !== "undefined" ? window.ResilientLogAPI : null;
        if (typeof api?.getActiveSessions !== "function") return;
        const result = await api.getActiveSessions();
        if (cancelled) return;
        const remote = (result?.items || []).find((item) => String(item.sessionId) === String(connectedRunId));
        if (remote?.sessionStatus !== "PAUSED") return;
        trackingPausedRef.current = true;
        setGpsStatus("waiting");
        setCandidateFresh(false);
        const transition = remote.latestStatusTransition;
        const change = {
          status: "PAUSED",
          pauseReason: transition?.Reason || "PAUSED_BY_BACKEND",
          pausedAt: transition?.Event_Timestamp || Date.now(),
          ...(transition?.Transition_ID ? { _PersistedTransition: transition } : {}),
        };
        patchTripRef.current?.(change);
        notifyRef.current?.(transition?.Source_Event === "AUTO_PAUSED_12H"
          ? "Đã tự tạm dừng phiên sau 12 giờ chạy liên tục."
          : "Phiên đã được tạm dừng trên hệ thống.", "warning");
      } catch { /* Polling must not interrupt GPS if the backend is temporarily unavailable. */ }
      finally { checking = false; }
    };
    void syncBackendPause();
    const timer = window.setInterval(syncBackendPause, 30000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [preferencesReady, appMode, connectedRunId, connectedRunStatus]);
  useEffect(() => { alertStateRef.current = alertState; }, [alertState]);

  // Read browser preferences only after hydration. The server and first client
  // render must use the same deterministic defaults to prevent hydration mismatch.
  useEffect(() => {
    try {
      const isTailscaleHost = window.location.hostname.endsWith(".ts.net");
      const savedMode = localStorage.getItem("resilientlog-mode");
      // The Tailscale hostname has separate browser storage from localhost.
      // Always use the backend-connected workflow on the phone-access hostname;
      // localhost keeps its own selectable Preview/Connected preference.
      const initialMode = isTailscaleHost
        ? "CONNECTED"
        : savedMode === "CONNECTED" ? "CONNECTED" : "PREVIEW";
      setAppMode(initialMode);
      setNextAppMode(initialMode);
      setSelectedScenarioId(localStorage.getItem("resilientlog-scenario") || "SC-01");
      setLanguage(localStorage.getItem("resilientlog-language") === "en" ? "en" : "vi");
      const savedConfig = JSON.parse(localStorage.getItem("resilientlog-driver-config") || "null");
      if (savedConfig && typeof savedConfig === "object" && !Array.isArray(savedConfig)) {
        setConfig((current) => ({ ...current, ...Object.fromEntries(Object.entries(savedConfig).filter(([key, value]) => key in DEFAULT_CONFIG && (typeof value === "number" || value === null))) }));
      }
    } catch { /* browser preferences are optional */ }
    setPreferencesReady(true);
  }, []);

  useEffect(() => {
    if (!preferencesReady) return;
    try { localStorage.setItem("resilientlog-language", language); } catch { /* optional preference storage */ }
    if (typeof document !== "undefined") document.documentElement.lang = language;
  }, [language, preferencesReady]);

  useEffect(() => {
  try {
    const saved = localStorage.getItem("resilientlog-theme");
    if (["light", "dark", "system"].includes(saved)) {
      setThemeMode(saved);
    }
  } catch {
    // Optional preference storage
  }
  setThemeReady(true);
  }, []);

  useEffect(() => {
  if (!themeReady) return;
  try {
    localStorage.setItem("resilientlog-theme", themeMode);
  } catch {
    // Optional preference storage
  }
  }, [themeMode, themeReady]);

  useEffect(() => {
    if (!preferencesReady) return;
    try { localStorage.setItem("resilientlog-mode", nextAppMode); localStorage.setItem("resilientlog-scenario", selectedScenarioId); } catch { /* optional */ }
  }, [nextAppMode, selectedScenarioId, preferencesReady]);

  useEffect(() => {
    if (!preferencesReady) return;
    try { localStorage.setItem("resilientlog-driver-config", JSON.stringify(config)); } catch { /* optional preference storage */ }
  }, [config, preferencesReady]);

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
  patchTripRef.current = patchTrip;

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

  const clearDraft = (returnScreen = "origin") => {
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
    reroutePendingRef.current = false;
    setGpsPosition(null);
    setGpsStatus("waiting");
    setGpsMatchStatus("unknown");
    setGpsSampleCount(0);
    setGpsLastUpdate(null);
    lastValidGpsRef.current = null;
    setAlertState({ approach: false, onEdge: false });
    alertStateRef.current = { approach: false, onEdge: false };
    setCandidateFresh(false);
    setRouteComparisonSnapshot(null);
    setRouteComparison([]);
    tripRef.current = null;
    setTrip(null);
    setEndReason(null);
    setIsEditingOd(false);
    setScreen(returnScreen);
  };

  const pickDemoScenario = (scenarioId) => {
    const scenario = HISTORICAL_SCENARIOS[scenarioId];
    if (!scenario) return;
    setSelectedScenarioId(scenarioId);
    const startNode = scenario.startNodeIds?.[0];
    const matched = selectablePoints.find((p) => p.nodeId === String(startNode));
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
          const matched = selectablePoints.find((p) => String(p.nodeId) === String(result.nodeId)) || { key: `resolved-${result.nodeId}`, nodeId: String(result.nodeId), title: result.label || "Vị trí hiện tại", area: result.area || "Vị trí thiết bị", short: result.label || "Vị trí hiện tại", kind: "Node OSM" };
          const acceptedOrigin = { ...matched, title: result.label || matched.title, area: result.area || matched.area, selectionMethod: "DEVICE_GPS", gps: sample, snapDistanceM: result.snapDistanceM };
          setOrigin(acceptedOrigin);
          setOriginMode("DEVICE_GPS");
          setDestination(null);
          setManualTarget("destination");
          setOriginResolvedPreview(null);
          setOriginGpsPreview(null);
          setOriginGpsError("");
          setScreen("destination");
          notify("GPS đã khớp mạng đường trong vùng hỗ trợ. Hãy chọn điểm đến.");
          return;
        }
        const reason = String(result?.reason || "").toUpperCase();
        setOriginGpsError(reason === "AMBIGUOUS_NEAREST_OSM_NODE"
          ? "GPS đang ở gần mạng đường nhưng chưa thể khớp duy nhất. Hãy thử lại ở vị trí thoáng hơn hoặc chọn điểm thủ công."
          : "Vị trí GPS không thuộc vùng đường hệ thống xử lý hoặc không khớp đường trong bán kính 75 m. Chọn điểm xuất phát thủ công để tiếp tục.");
      } catch {
        setOriginGpsError("Chưa thể kiểm tra GPS với vùng đường hệ thống xử lý. Hãy thử lại hoặc chọn điểm xuất phát thủ công.");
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

  const startNewTrip = () => {
    if (trip && (trip.status === "RUNNING" || trip.status === "PAUSED")) {
      notify("Hãy kết thúc chuyến hiện tại trước khi tạo chuyến mới.", "warning");
      return;
    }
    setAppMode(nextAppMode);
    clearDraft();
  };

  const getSessionReferenceValues = (currentTrip) => {
    const vehicleType = currentTrip?.Vehicle_Type || null;
    const cargoGroup = currentTrip?.Cargo_Group || null;
    const vehicleTypeExists = sessionReferenceOptions.vehicleTypes.some((item) => item.code === vehicleType);
    const cargoGroupExists = sessionReferenceOptions.cargoGroups.some((item) => item.code === cargoGroup);
    if (currentTrip?.Connected_Session_Persisted) {
      return { vehicleType, cargoGroup };
    }
    return {
      vehicleType: vehicleTypeExists ? vehicleType : null,
      cargoGroup: cargoGroupExists ? cargoGroup : null,
    };
  };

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
    // Do not hardcode OD pairs by historical scenario. In Connected Mode the
    // routing graph/Dijkstra adapter is authoritative for reachability and direction.
    // SC-05's two clusters remain separate in historical-edge evaluation data.
    setDestination(point);
    await createTrip(origin, point);
  };

  const endpointResolutionPayload = (point, selectionMethod = "MAP_MANUAL") => ({
    label: String(point?.title || point?.short || `OSM Node ${point?.nodeId}`),
    latitude: point?.latitude ?? point?.gps?.latitude ?? null,
    longitude: point?.longitude ?? point?.gps?.longitude ?? null,
    matchedNodeId: Number(point?.nodeId),
    snapDistanceM: point?.snapDistanceM ?? point?.resolutionDistanceM ?? null,
    resolutionMethod: point?.coordinateResolutionMethod || (selectionMethod === "DEVICE_GPS" ? "DEVICE_GPS" : point?.sourceUrl ? "NAMED_GATE" : point?.latitude != null ? "MAP_COORDINATE" : "CATALOG_NODE"),
    sourceUrl: point?.sourceUrl || null,
  });

  const resolveAndSelectCoordinate = async () => {
    const latitude = Number(manualCoordinate.latitude);
    const longitude = Number(manualCoordinate.longitude);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      notify("Nhập tọa độ WGS84 hợp lệ trước khi khớp vào mạng đường.", "warning");
      return;
    }
    const api = typeof window !== "undefined" ? window.ResilientLogAPI : null;
    if (appMode !== "CONNECTED" || typeof api?.resolveCoordinate !== "function") {
      notify("Khớp tọa độ cần Connected Mode và FastAPI đang chạy.", "warning");
      return;
    }
    setResolvingManualCoordinate(true);
    try {
      const resolved = await api.resolveCoordinate({ latitude, longitude });
      if (resolved?.verified !== true || !resolved?.nodeId) {
        notify(resolved?.reason === "AMBIGUOUS_NEAREST_OSM_NODE"
          ? "Có nhiều node đường gần như nhau. Hãy chỉnh tọa độ rõ hơn."
          : "Không có node OSM có cạnh đường trong phạm vi 50 m. Chọn điểm khác gần lòng đường hơn.", "warning");
        return;
      }
      const label = manualCoordinate.label.trim() || `Tọa độ ${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;
      const point = {
        key: `coordinate-${resolved.nodeId}-${Date.now()}`,
        nodeId: String(resolved.nodeId),
        title: label,
        short: label,
        area: "Tọa độ người dùng · Bình Tân (chưa kiểm tra ranh giới hành chính)",
        kind: `Khớp OSM Node ${resolved.nodeId} · lệch ${resolved.snapDistanceM} m`,
        group: "Tọa độ đã khớp",
        latitude,
        longitude,
        snappedLatitude: resolved.nodeLatitude,
        snappedLongitude: resolved.nodeLongitude,
        snapDistanceM: resolved.snapDistanceM,
        coordinateResolutionMethod: "MAP_COORDINATE",
        selectionMethod: "MAP_MANUAL",
        aliases: [label, String(resolved.nodeId)],
      };
      setManualCoordinate({ label: "", latitude: "", longitude: "" });
      if (manualTarget === "origin") selectManualOrigin(point);
      else await selectDestination(point);
      notify(`Đã khớp vào OSM Node ${resolved.nodeId}, lệch ${resolved.snapDistanceM} m. Tuyến bắt đầu/kết thúc tại node này.`);
    } catch (error) {
      notify(error?.message || "Không thể khớp tọa độ với mạng đường.", "warning");
    } finally {
      setResolvingManualCoordinate(false);
    }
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
          originEndpoint: endpointResolutionPayload(selectedOrigin, selectionMethod),
          destinationEndpoint: endpointResolutionPayload(selectedDestination, "MAP_MANUAL"),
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
      Confirmation_Status: "PENDING",
      Confirmed_At: null,
      origin: selectedOrigin, destination: selectedDestination,
      Origin_Node_ID: String(selectedOrigin.nodeId), Destination_Node_ID: String(selectedDestination.nodeId),
      originMethod: selectedOrigin?.selectionMethod || originMode || (editing ? current.Origin_Selection_Method : null) || "MAP_MANUAL",
      Origin_Selection_Method: selectedOrigin?.selectionMethod || originMode || (editing ? current.Origin_Selection_Method : null) || "MAP_MANUAL",
      originGps: selectedOrigin?.gps || null,
      Origin_GPS_Latitude: (selectedOrigin?.selectionMethod || originMode || current?.Origin_Selection_Method) === "DEVICE_GPS" ? (selectedOrigin?.gps?.latitude ?? null) : null,
      Origin_GPS_Longitude: (selectedOrigin?.selectionMethod || originMode || current?.Origin_Selection_Method) === "DEVICE_GPS" ? (selectedOrigin?.gps?.longitude ?? null) : null,
      Origin_GPS_Timestamp: (selectedOrigin?.selectionMethod || originMode || current?.Origin_Selection_Method) === "DEVICE_GPS" && selectedOrigin?.gps?.timestamp ? new Date(selectedOrigin.gps.timestamp).toISOString() : null,
      Origin_GPS_Accuracy_m: (selectedOrigin?.selectionMethod || originMode || current?.Origin_Selection_Method) === "DEVICE_GPS" ? (selectedOrigin?.gps?.accuracy ?? null) : null,
      Vehicle_Type: editing && current.Connected_Session_Persisted ? (current.Vehicle_Type || null) : null,
      Cargo_Group: editing && current.Connected_Session_Persisted ? (current.Cargo_Group || current.Cargo_Profile || null) : null,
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
    next.Connected_Session_Persisted = editing ? Boolean(current.Connected_Session_Persisted) : false;
    tripRef.current = next; setTrip(next); setRouteComparison([]); setIsEditingOd(false);
    if (editing) saveTrips(trips.map((item) => item.id === next.id ? next : item));
    else saveTrips([next, ...trips]);
    setScreen("review-trip");
  };

  const confirmTrip = async () => {
    if (!trip?.Origin_Node_ID || !trip?.Destination_Node_ID) { notify("Thiếu Node_ID điểm đi hoặc điểm đến.", "warning"); return; }
    const sessionReferenceValues = getSessionReferenceValues(trip);
    if (appMode === "PREVIEW") {
      const api = typeof window !== "undefined" ? window.ResilientLogAPI : null;
      if (typeof api?.ensureSession !== "function") {
        notify("Không thể lưu Session mô phỏng: Backend adapter chưa sẵn sàng. Chưa xác nhận chuyến đi.", "warning");
        return;
      }
      try {
        const ensured = await api.ensureSession({
          sessionId: trip.id,
          originNodeId: trip.Origin_Node_ID,
          destinationNodeId: trip.Destination_Node_ID,
          odVersion: Number(trip.OD_Version || 1),
          scenarioId: trip.Scenario_ID || selectedScenarioId,
          vehicleType: sessionReferenceValues.vehicleType,
          cargoGroup: sessionReferenceValues.cargoGroup,
          originSelectionMethod: trip.Origin_Selection_Method,
          originGps: trip.Origin_Selection_Method === "DEVICE_GPS" ? trip.originGps : null,
          originEndpoint: endpointResolutionPayload(trip.origin, trip.Origin_Selection_Method),
          destinationEndpoint: endpointResolutionPayload(trip.destination, "MAP_MANUAL"),
          datasetVersion: DATASET_VERSION,
        });
        const persisted = ensured?.session || ensured?.Session || null;
        if (ensured?.accepted !== true || !persisted || String(persisted.Session_ID) !== String(trip.id)) {
          notify("Backend chưa xác nhận Session mô phỏng đã được lưu. Chưa tiếp tục.", "warning");
          return;
        }
        patchTrip({ Connected_Session_Persisted: true, Vehicle_Type: sessionReferenceValues.vehicleType, Cargo_Group: sessionReferenceValues.cargoGroup, status: "READY", confirmedAt: Date.now(), Mode: appMode, Scenario_ID: selectedScenarioId, Dataset_Version: DATASET_VERSION, Config_Version: "PREVIEW_ONLY", Config_Snapshot: { ...config }, Parameter_Snapshot_ID: null, Persistence_Status: "SESSION_SAVED_PREVIEW_ROUTE_LOCAL" });
        setScreen("calculating");
      } catch (error) {
        notify(error?.message || "Không lưu được Session mô phỏng vào PostgreSQL.", "warning");
      }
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
          vehicleType: sessionReferenceValues.vehicleType,
          cargoGroup: sessionReferenceValues.cargoGroup,
          originSelectionMethod: trip.Origin_Selection_Method,
          originGps: trip.Origin_Selection_Method === "DEVICE_GPS" ? trip.originGps : null,
          originEndpoint: endpointResolutionPayload(trip.origin, trip.Origin_Selection_Method),
          destinationEndpoint: endpointResolutionPayload(trip.destination, "MAP_MANUAL"),
          datasetVersion: DATASET_VERSION,
        });
        const persistedSession = ensured?.session || ensured?.Session || null;
        if (ensured?.accepted !== true || !persistedSession || String(persistedSession.Session_ID) !== String(trip.id) || String(persistedSession.Origin_Node_ID) !== String(trip.Origin_Node_ID) || String(persistedSession.Destination_Node_ID) !== String(trip.Destination_Node_ID) || Number(persistedSession.OD_Version) !== Number(trip.OD_Version || 1) || persistedSession.Origin_Selection_Method !== trip.Origin_Selection_Method || persistedSession.Session_Status !== "NEW" || persistedSession.Confirmation_Status !== "PENDING" || persistedSession.GPS_Source_Type != null) {
          notify("Backend chưa xác nhận DELIVERY_SESSION NEW khớp OD/OD_Version/Origin_Selection_Method. Chưa chuyển sang READY.", "warning"); return;
        }
        patchTrip({ Connected_Session_Persisted: true, Vehicle_Type: sessionReferenceValues.vehicleType, Cargo_Group: sessionReferenceValues.cargoGroup });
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
        const routePoints = geometryToCanvasPoints(raw.geometry);
        const historicalMarkers = historicalEdges.map((edge) => ({
          id: edge.mappingId,
          mappingId: edge.mappingId,
          edgeId: edge.edgeId,
          candidateOnly: edge.candidateOnly !== false,
          point: pointAtProgress(routePoints, Number(edge.routeProgress) || 0),
        }));
        const route = { id: raw.routeId, name: "Tuyến cơ sở Dijkstra", type: "current", Route_Kind: "BASELINE", Origin_Type: raw.originType || "NODE", Origin_Node_ID: raw.originNodeId || trip.Origin_Node_ID, Origin_Virtual_Origin_ID: raw.originVirtualOriginId || null, Destination_Node_ID: String(raw.destinationNodeId || trip.Destination_Node_ID), nodeIds: raw.nodeIds.map(String), edgeIds: raw.edgeIds.map(String), geometry: raw.geometry, points: routePoints, distance: Number.isFinite(raw.distanceKm) ? raw.distanceKm : null, km: Number.isFinite(raw.distanceKm) ? raw.distanceKm : null, minutes: Number.isFinite(raw.durationMinutes) ? raw.durationMinutes : null, historicalEdges, historicalExposureStatus, historicalMarkers, previewOnly: false };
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

    progressRef.current = 0; simulatedCursorRef.current = 0; gpsObservationSequenceRef.current = 0; trackingPausedRef.current = false; reroutePendingRef.current = false; setProgress(0);
    setGpsPosition(null); setDeviceGpsPosition(null); setGpsStatus(source === "DEVICE" ? "waiting" : "connecting"); setGpsMatchStatus("unknown");
    setGpsSampleCount(0); setGpsLastUpdate(null); lastValidGpsRef.current = null; staleGapReportedRef.current = false;
    setAlertState({ approach: false, onEdge: false }); alertStateRef.current = { approach: false, onEdge: false };
    setCandidateFresh(false); setRouteComparisonSnapshot(null);
    patchTrip({ status: "RUNNING", gpsSource: source, GPS_Source_Type: source, sourceLockedAt: new Date().toISOString(), startedAt: new Date().toISOString(), decision: null, progress: 0, gpsSamples: 0, GPS_Step_No: 0, gpsTrail: [], alerts: [], routeDecisionEvents: [], handledHazardEdges: [], avoidEdgeIds: [], activeHazardEdgeId: null, activeHazardEdgeIds: [], previewEventStep: 0, Alert_Evaluation_Status: "NOT_EVALUATED", Current_GPS_Sample_ID: null, Latest_GPS_MapMatch_Status: null, Current_Edge_ID: null, Current_Origin_Type: null, Matched_Node_ID: null, Current_Virtual_Origin_ID: null, Current_Edge_Offset_m: null, Current_Edge_Progress: null, Along_Route_Distance_m: null, Direction: null, Current_Route_Progress: null, _PersistedTransition: persistedTransition });
    setIsStartingGps(false);
    setScreen("tracking");
  };

  const beginTracking = (source) => {
    if (!trip || trip.status !== "READY" || isStartingGps) return;
    // A user gesture unlocks Web Audio on mobile browsers before a later alert arrives.
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        if (!alertAudioRef.current) alertAudioRef.current = new AudioContextClass();
        if (alertAudioRef.current.state === "suspended") void alertAudioRef.current.resume();
      }
    } catch { /* Sound is optional; visual alert remains available. */ }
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
    trackingPausedRef.current = false; notify("Đã tiếp tục chuyến đi."); return true;
  };

  const updateTripProgress = (value) => {
    progressRef.current = value;
    setProgress(value);
    patchTrip({ progress: value, gpsSamples: gpsSampleCount });
  };

  const processAcceptedGpsSampleCore = async (sample, source) => {
    const current = tripRef.current || trip;
    if (!current || current.status !== "RUNNING" || current.GPS_Source_Type !== source) return;
    if (source === "DEVICE" && Number.isFinite(sample.latitude) && Number.isFinite(sample.longitude)
      && (sample.accuracy == null || sample.accuracy <= 100)) {
      setDeviceGpsPosition({ latitude: sample.latitude, longitude: sample.longitude, accuracy: sample.accuracy ?? null, heading: Number.isFinite(sample.heading) ? sample.heading : null, timestamp: sample.timestamp || Date.now(), receivedAt: sample.receivedAt || Date.now() });
    }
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
    // Device fix quality and route map-match are different signals. A good
    // accuracy reading can still be off the active route; keep GPS status tied
    // to the geolocation fix and report match confidence separately.
    if (!isVerified && source === "DEVICE") setGpsStatus("good");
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
        const activeRoute = getTripRoutes(current).find((item) => String(item.id) === String(current.activeRouteId)) || null;
        const matchedHistoricalEdge = (activeRoute?.historicalEdges || []).find((item) =>
          (alertLog.Mapping_ID && String(item.mappingId) === String(alertLog.Mapping_ID))
          || (alertLog.Edge_ID && String(item.edgeId) === String(alertLog.Edge_ID))
        );
        const historicalScenario = HISTORICAL_SCENARIOS[matchedHistoricalEdge?.scenarioId || current.Scenario_ID];
        const locationName = String(matchedHistoricalEdge?.locationName || historicalScenario?.name || "Khu vực trên tuyến")
          .replace(/\s*[–—-]\s*(?:vị trí\s*)?từng ghi nhận ngập.*$/i, "")
          .trim();
        const hazard = {
          edgeId: alertLog.Edge_ID || null,
          scenarioId: matchedHistoricalEdge?.scenarioId || current.Scenario_ID || null,
          location: locationName,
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
      const sample={latitude:Number(c.latitude),longitude:Number(c.longitude),accuracy:Number.isFinite(c.accuracy)?Number(c.accuracy):null,heading:Number.isFinite(c.heading)&&c.heading>=0?Number(c.heading):null,timestamp:position.timestamp||now,receivedAt:now,observationSequence};
      const age=Math.max(0,(now-sample.timestamp)/1000);
      const valid=Number.isFinite(sample.latitude)&&Number.isFinite(sample.longitude)&&Math.abs(sample.latitude)<=90&&Math.abs(sample.longitude)<=180;
      if (valid && age <= 120 && (sample.accuracy == null || sample.accuracy <= 100)) {
        // Render/follow the device fix independently of route map-match. This
        // is a visual GPS position only; alerting still requires VERIFIED.
        setDeviceGpsPosition({ latitude: sample.latitude, longitude: sample.longitude, accuracy: sample.accuracy, heading: sample.heading, timestamp: sample.timestamp, receivedAt: sample.receivedAt });
      }
      // Keep the verified sample that produced the reroute candidates frozen
      // until the driver chooses SWITCH/KEEP. Device GPS may keep updating the
      // map marker, but persisting another sample would immediately stale the
      // candidate snapshot and disable the decision buttons while the vehicle
      // is moving.
      if (reroutePendingRef.current) return;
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
      // A browser fix arriving while another one is being persisted is not a
      // failed map-match. Ignore it instead of overwriting the accepted sample
      // state with an UNMATCHED status that would invalidate route decisions.
      if (gpsSampleInFlightRef.current) return;
      staleGapReportedRef.current=false;
      setGpsStatus("good");
      await processAcceptedGpsSample(sample,"DEVICE");
    }, (error)=>{
      setIsStartingGps(false);
      setGpsStatus(error?.code===1?"permission":error?.code===3?"stale":"unavailable");
      if (error?.code === 1) { void changeSessionStatus("PAUSED", { pauseReason: "LOCATION_PERMISSION_DENIED", pausedAt: Date.now() }, "SESSION_PAUSED", "LOCATION_PERMISSION_DENIED").then((ok) => { trackingPausedRef.current = ok; if (ok) notify("Bạn chưa cấp quyền vị trí. Phiên đã tạm dừng; nguồn DEVICE vẫn được khóa.", "warning"); }); }
    }, {enableHighAccuracy:true,maximumAge:0,timeout:15000});
    watchIdRef.current=watchId;
    return ()=>{active=false;if(staleTimer!==null)window.clearInterval(staleTimer);if(watchId!=null)navigator.geolocation.clearWatch(watchId);watchIdRef.current=null;};
  }, [trip?.id, trip?.status, trip?.GPS_Source_Type, trip?.Config_Snapshot, appMode]);

  // SIMULATED source: Preview runs a clearly labelled script; Connected interpolates the backend GraphML route geometry.
  useEffect(() => {
    if (!trip || trip.status !== "RUNNING" || trip.GPS_Source_Type !== "SIMULATED" || trackingPausedRef.current || reroutePendingRef.current || screen === "route-options") return undefined;
    // Connected SIMULATED is accelerated playback: the initial NODE fix plus
    // nine movement ticks completes in about 10 seconds. Preview keeps its
    // controls, with defaults that also complete in about 10 seconds.
    const simulatedTickIntervalMs = appMode === "CONNECTED"
      ? 1000
      : Math.max(200, Number(config.simulatedInterval) || 1000);
    const connectedDurationSeconds = Math.max(10, Math.min(15, Number(config.connectedSimulatedDurationSeconds) || 12));
    const connectedProgressTicks = Math.max(9, connectedDurationSeconds - 1); // one initial NODE fix plus movement ticks
    const timer=window.setInterval(async()=>{
      const current=tripRef.current;
      if (!current || current.status!=="RUNNING" || trackingPausedRef.current || reroutePendingRef.current || screen==="route-options" || gpsSampleInFlightRef.current) return;
      const route=getTripRoutes(current).find((r)=>r.id===current.activeRouteId)||getTripRoutes(current)[0];
      const sessionConfig = current.Config_Snapshot || config;
      let progressIncrement = appMode === "CONNECTED"
        ? 100 / connectedProgressTicks
        : Math.max(0.5, Math.min(10, Number(config.simulatedStep) || 10));
      let totalMeters = 0;
      if (appMode === "CONNECTED") {
        const geometry = route?.geometry || [];
        const rad = (v) => v * Math.PI / 180;
        const haversine = (a,b) => { const dLat=rad(b.latitude-a.latitude), dLon=rad(b.longitude-a.longitude); const x=Math.sin(dLat/2)**2+Math.cos(rad(a.latitude))*Math.cos(rad(b.latitude))*Math.sin(dLon/2)**2; return 6371000*2*Math.atan2(Math.sqrt(x),Math.sqrt(1-x)); };
        const coords = geometry.map((p)=>Array.isArray(p)?{latitude:Number(p[1]),longitude:Number(p[0])}:{latitude:Number(p.latitude),longitude:Number(p.longitude)});
        totalMeters = coords.slice(1).reduce((sum,p,i)=>sum+haversine(coords[i],p),0);
        if (!(totalMeters > 0)) { void changeSessionStatus("PAUSED", { pauseReason: "SIMULATED_ROUTE_GEOMETRY_MISSING", pausedAt: Date.now() }, "SESSION_PAUSED", "SIMULATED_ROUTE_GEOMETRY_MISSING").then((ok) => { trackingPausedRef.current = ok; }); notify("Thiếu geometry hợp lệ; yêu cầu tạm dừng mô phỏng.","warning"); return; }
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
      if (appMode === "CONNECTED" && Number(current.GPS_Step_No || 0) === 0) {
        // Persist the real starting fix at the route origin before advancing
        // along the first edge, so a historical warning can offer a safe turn.
        const startGeo = interpolateRouteGeometry(route?.geometry, 0);
        if (!startGeo) { void changeSessionStatus("PAUSED", { pauseReason: "SIMULATED_ROUTE_GEOMETRY_MISSING", pausedAt: Date.now() }, "SESSION_PAUSED", "SIMULATED_ROUTE_GEOMETRY_MISSING").then((ok) => { trackingPausedRef.current = ok; }); notify("Không có geometry hợp lệ để sinh GPS mô phỏng trong Connected Mode; yêu cầu tạm dừng.","warning"); return; }
        const sampleTime = Date.now();
        const sample = { ...startGeo, accuracy: null, timestamp: sampleTime, receivedAt: sampleTime, progressPercent: 0, observationSequence: ++gpsObservationSequenceRef.current };
        progressRef.current = 0;
        simulatedCursorRef.current = 0;
        setProgress(0);
        setGpsLastUpdate(sample.receivedAt);
        setGpsStatus("connecting");
        patchTrip({ progress: 0 });
        await processAcceptedGpsSample(sample,"SIMULATED");
        return;
      }
      simulatedCursorRef.current=next;
      const sampleProgressTargets = [next];
      const warningDistanceM = Math.max(0, Number(sessionConfig.Warning_Distance_m) || 0);
      for (const edge of route?.historicalEdges || []) {
        if (edge.alertFlag !== "YES" || !Number.isFinite(Number(edge.routeProgress))) continue;
        const edgeCenterM = Math.max(0, Math.min(totalMeters, Number(edge.routeProgress) * totalMeters));
        const edgeStartM = Math.max(0, edgeCenterM - Math.max(0, Number(edge.lengthM) || 0) / 2);
        const approachM = Math.max(0, edgeStartM - warningDistanceM);
        for (const targetM of [approachM, edgeCenterM]) {
          const targetProgress = Math.max(0, Math.min(100, (targetM / totalMeters) * 100));
          if (targetProgress > cursor + 0.05 && targetProgress < next - 0.05) sampleProgressTargets.push(targetProgress);
        }
      }
      const orderedSampleTargets = [...new Set(sampleProgressTargets.map((value) => Math.round(value * 1000) / 1000))].sort((a,b)=>a-b);
      setGpsStatus("connecting");
      for (const sampleProgress of orderedSampleTargets) {
        if (tripRef.current?.status !== "RUNNING" || trackingPausedRef.current || reroutePendingRef.current || screen === "route-options") break;
        const sampleGeo = interpolateRouteGeometry(route?.geometry, sampleProgress / 100);
        if (!sampleGeo) break;
        const sampleTime = Date.now();
        const sample={...sampleGeo,accuracy:null,timestamp:sampleTime,receivedAt:Date.now(),progressPercent:sampleProgress,observationSequence:++gpsObservationSequenceRef.current};
        setGpsLastUpdate(sample.receivedAt);
        patchTrip({progress:sampleProgress});
        simulatedCursorRef.current = sampleProgress;
        await processAcceptedGpsSample(sample,"SIMULATED");
      }
      if (next>=100 && tripRef.current?.status==="RUNNING" && !reroutePendingRef.current) await finishTrip("ARRIVED_AT_DESTINATION");
    }, simulatedTickIntervalMs);
    return ()=>window.clearInterval(timer);
  }, [trip?.id,trip?.status,trip?.GPS_Source_Type,trip?.activeRouteId,trip?.Config_Snapshot,screen,config.simulatedInterval,config.simulatedStep,config.connectedSimulatedDurationSeconds,appMode,selectedScenarioId]);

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
      title: "Đã từng ghi nhận ngập",
      text: String(historicalEdge?.location || scenario?.name || "Khu vực trên tuyến").replace(/\s*[–—-]\s*(?:vị trí\s*)?từng ghi nhận ngập.*$/i, "").trim(),
      Alert_Text: "Đã từng ghi nhận ngập.",
      Persistence_Status: "LOCAL_PREVIEW_ONLY",
    } : persisted ? {
      ...persisted,
      title: "Đã từng ghi nhận ngập",
      text: String(historicalEdge?.location || scenario?.name || "Khu vực trên tuyến").replace(/\s*[–—-]\s*(?:vị trí\s*)?từng ghi nhận ngập.*$/i, "").trim(),
      createdAt: persisted.Created_At || new Date().toISOString(),
    } : null;
    if (!alert) return;
    try {
      const context = alertAudioRef.current;
      if (context && context.state === "running") {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        const now = context.currentTime;
        oscillator.type = "sine";
        oscillator.frequency.setValueAtTime(660, now);
        oscillator.frequency.setValueAtTime(520, now + 0.11);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.11, now + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
        oscillator.connect(gain); gain.connect(context.destination);
        oscillator.start(now); oscillator.stop(now + 0.23);
      }
    } catch { /* Keep the visual warning usable if audio is unavailable. */ }
    patchTrip((item) => ({
      alerts: [...(item.alerts || []), alert],
      Last_Alert_Log_ID: alert.Alert_Log_ID || null,
      Last_Alert_State: alert.Alert_State || alert.Preview_Demo_State || null,
      activeHazardEdgeId: previewOnly ? null : (alert.Edge_ID || null),
      activeHazardScenarioId: previewOnly ? (historicalEdge?.scenarioId || current?.Scenario_ID || null) : current?.Scenario_ID || null,
      Last_Reroute_Trigger_ID: historicalEdge?.rerouteTriggerId || null,
      ...(!previewOnly ? { lastRerouteStatus: "CALCULATING", lastRerouteError: null } : {}),
    }));
    if (tripNotifications) notify(isApproach ? "Sắp đến vị trí từng ghi nhận ngập." : "Đã vào vị trí có ghi nhận ngập lịch sử.", "warning");
    setCandidateFresh(false); setRouteComparisonSnapshot(null); setRouteComparison([]);
    // Stop SIMULATED progress before awaiting Yen so the Session cannot finish first.
    if (!previewOnly && historicalEdge?.rerouteTriggerId) {
      reroutePendingRef.current = true;
      setScreen("route-options");
    }
    Promise.resolve().then(() => openRouteOptions({ previewOnly }));
  }

  const openRouteOptions = async ({ previewOnly = false } = {}) => {
    const current = tripRef.current || trip;
    if (!current) return false;
    const failReroute = (message) => {
      reroutePendingRef.current = false;
      patchTrip({ lastRerouteStatus: "FAILED", lastRerouteError: String(message || "Không thể tạo phương án Yen.") });
      setCandidateFresh(false);
      setRouteComparisonSnapshot(null);
      setScreen("route-options");
      notify(String(message || "Không thể tạo phương án Yen."), "warning");
      return false;
    };
    if (appMode === "PREVIEW" || previewOnly) {
      const route = getTripRoutes(current).find((r) => r.id === current.activeRouteId) || getTripRoutes(current)[0] || buildPreviewRoutes()[0];
      const nowPoint = pointAtProgress(route.points || PREVIEW_PATHS.current, progressRef.current / 100);
      const currentRemaining = makePreviewRoute("PREVIEW-CURRENT-REMAINING", "Tuyến hiện tại (minh họa)", "current", [nowPoint, ...(route.points || PREVIEW_PATHS.current).slice(1)], "Minh họa đoạn còn lại; không phải geometry OSM/GraphML.");
      const alt1 = makePreviewRoute("PREVIEW-ALT-01", "Phương án minh họa 1", "alternative", [nowPoint, ...PREVIEW_PATHS.alternative1.slice(1)], "Chỉ minh họa thao tác chọn tuyến; chưa chạy Yen trên GraphML.");
      const alt2 = makePreviewRoute("PREVIEW-ALT-02", "Phương án minh họa 2", "alternative", [nowPoint, ...PREVIEW_PATHS.alternative2.slice(1)], "Chỉ minh họa thao tác chọn tuyến; chưa chạy Yen trên GraphML.");
      setRouteComparison([currentRemaining, alt1, alt2]);
      setCandidateFresh(true);
      setRouteComparisonSnapshot({ mode: "PREVIEW", snapshotId: null, sourceGpsSampleId: null, rerouteRunId: null, parameterSnapshotId: null, createdAt: Date.now(), progress: progressRef.current });
      patchTrip({ lastRerouteStatus: "PREVIEW_ONLY", Alternative_Route_IDs: [] });
      setOverlay(null); setScreen("route-options"); return true;
    }

    reroutePendingRef.current = true;
    patchTrip({ lastRerouteStatus: "CALCULATING", lastRerouteError: null });
    const api = typeof window !== "undefined" ? window.ResilientLogAPI : null;
    if (typeof api?.findAlternativeRoutes !== "function") return failReroute("Connected Mode chưa có Yen adapter.");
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
      return failReroute("Thiếu GPS_SAMPLE VERIFIED còn mới hoặc điểm xuất phát NODE/MID_EDGE hợp lệ. Chưa thể tính Yen.");
    }
    try {
      const sessionConfig = current.Config_Snapshot || config;
      if (typeof api.getEligibleHistoricalEdges !== "function") return failReroute("Thiếu eligibility-gate adapter cho lịch sử.");
      const eligibility = await api.getEligibleHistoricalEdges({ scenarioId: current.Scenario_ID, graphVersion: current.Graph_Version, datasetVersion: current.Dataset_Version, mapMatchRuleVersion: current.MapMatch_Rule_Version, configVersion: current.Config_Version, config: sessionConfig });
      const eligibleEdgeIds = eligibility?.evaluationStatus === "EVALUATED" && Array.isArray(eligibility.edgeIds) ? [...new Set(eligibility.edgeIds.map(String))] : [];
      if (!eligibleEdgeIds.length) return failReroute("Chưa có Edge_ID lịch sử qua đầy đủ eligibility gate.");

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
        return failReroute("Yen chưa trả đủ REROUTE_RUN, PARAMETER_SNAPSHOT, CANDIDATE_SNAPSHOT và GPS_SAMPLE nguồn.");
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
        unavoidableCurrentHistoricalLengthM: Number.isFinite(raw.unavoidableCurrentHistoricalLengthM) ? raw.unavoidableCurrentHistoricalLengthM : 0,
        sharedRouteDistanceRatio: Number.isFinite(raw.sharedRouteDistanceRatio) ? raw.sharedRouteDistanceRatio : null,
        routeDifferencePercent: Number.isFinite(raw.routeDifferencePercent) ? raw.routeDifferencePercent : null,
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
      if (!validRoute(base)) return failReroute("Yen không trả tuyến hiện tại còn lại với geometry, ID và điểm đến hợp lệ.");
      const uniqueAlt = [...new Map(alternatives.filter(validRoute).map((route) => [String(route.routeId || route.Route_ID), route])).values()]
        .filter((route) => String(route.routeId || route.Route_ID) !== String(base.routeId || base.Route_ID))
        .slice(0, 2);
      const normalized = [normalize(base, "current", 0), ...uniqueAlt.map((route, index) => normalize(route, "alternative", index + 1))];
      setRouteComparison(normalized);
      setCandidateFresh(true);
      setRouteComparisonSnapshot({ snapshotId, sourceGpsSampleId, rerouteRunId, parameterSnapshotId, createdAt: Date.now() });
      patchTrip({
        lastRerouteStatus: normalized.length > 1 ? "CANDIDATES_FOUND" : "NO_AVOID_ROUTE_FOUND",
        lastRerouteError: null,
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
      if (normalized.length === 1) notify(result?.avoidSearchReason || "Không tìm thấy tuyến tránh đủ khác biệt. Tuyến hiện tại vẫn được giữ.", "warning");
      return true;
    } catch (error) { return failReroute(error?.message || "Không thể tạo phương án Yen."); }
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
      if (!candidateFresh || current.Latest_GPS_MapMatch_Status !== "VERIFIED" || String(latestSampleId) !== String(routeComparisonSnapshot.sourceGpsSampleId)) {
        setCandidateFresh(false); notify("GPS_SAMPLE nguồn đã thay đổi so với snapshot. Phải tính lại phương án trước khi quyết định.", "warning"); return false;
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
    reroutePendingRef.current = false;
    const reset = { approach: false, onEdge: false }; alertStateRef.current = reset; setAlertState(reset);
    setCandidateFresh(false); setRouteComparisonSnapshot(null); setRouteComparison([]); setOverlay(null); setScreen("tracking");
    notify(decision === "KEEP" ? "Tiếp tục tuyến hiện tại." : `Đã chuyển sang ${selected?.name || "tuyến thay thế"}. Bản đồ đang hiển thị tuyến mới.`);
    return true;
  };

  const keepCurrentRoute = async () => {
    if (routeDecisionInFlightRef.current) return false;
    routeDecisionInFlightRef.current = true;
    const accepted = await commitDecision("KEEP");
    if (!accepted) routeDecisionInFlightRef.current = false;
    return accepted;
  };
  keepActionRef.current = keepCurrentRoute;
  const switchRoute = async (routeId) => {
    if (routeDecisionInFlightRef.current) return false;
    routeDecisionInFlightRef.current = true;
    const accepted = await commitDecision("SWITCH",routeId);
    if (!accepted) routeDecisionInFlightRef.current = false;
    return accepted;
  };
  useEffect(() => {
    const snapshotFresh = appMode === "PREVIEW"
      ? candidateFresh
      : candidateFresh
        && !!routeComparisonSnapshot?.snapshotId
        && !!routeComparisonSnapshot?.sourceGpsSampleId
        && trip?.Latest_GPS_MapMatch_Status === "VERIFIED"
        && String(routeComparisonSnapshot.sourceGpsSampleId) === String(trip?.Current_GPS_Sample_ID);
    if (screen !== "route-options" || !snapshotFresh || trip?.lastRerouteStatus === "CALCULATING" || trip?.lastRerouteStatus === "FAILED") {
      setKeepCountdown(null);
      return undefined;
    }
    routeDecisionInFlightRef.current = false;
    setKeepCountdown(10);
    let remaining = 10;
    const interval = window.setInterval(() => {
      remaining -= 1;
      setKeepCountdown(remaining);
      if (remaining <= 0) {
        window.clearInterval(interval);
        setKeepCountdown(null);
        if (!routeDecisionInFlightRef.current) void keepActionRef.current?.();
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [screen, appMode, candidateFresh, routeComparisonSnapshot?.snapshotId, routeComparisonSnapshot?.sourceGpsSampleId, routeComparisonSnapshot?.createdAt, trip?.Latest_GPS_MapMatch_Status, trip?.id, trip?.Current_GPS_Sample_ID, trip?.lastRerouteStatus]);
  const resumeCurrentRoute = () => {
    reroutePendingRef.current = false;
    setScreen("tracking");
    notify("Tiếp tục tuyến hiện tại; quyết định Yen chưa được ghi.", "warning");
  };

  const refreshRouteOptions = async () => {
    setRouteComparison([]);
    setCandidateFresh(false);
    setRouteComparisonSnapshot(null);
    reroutePendingRef.current = true;
    if (appMode === "PREVIEW") {
      await openRouteOptions({previewOnly: true});
      return;
    }

    const current = tripRef.current || trip;
    if (!current) return;
    const priorTriggerId = current.Last_Reroute_Trigger_ID;
    const source = current.GPS_Source_Type;
    let fix = null;

    if (source === "SIMULATED") {
      // Simulation is intentionally paused while the driver reviews options.
      // Persist a fresh fix at the held position instead of sending the old sample to Yen.
      const last = lastValidGpsRef.current;
      const activeRoute = getTripRoutes(current).find((route) => route.id === current.activeRouteId) || getTripRoutes(current)[0];
      const heldPosition = last && Number.isFinite(last.latitude) && Number.isFinite(last.longitude)
        ? last
        : interpolateRouteGeometry(activeRoute?.geometry, Number(current.progress ?? progressRef.current) / 100);
      if (!heldPosition) {
        reroutePendingRef.current = false;
        notify("Không có vị trí mô phỏng hợp lệ để cập nhật GPS_SAMPLE. Hãy tiếp tục tuyến để nhận vị trí mới.", "warning");
        return;
      }
      fix = { latitude: heldPosition.latitude, longitude: heldPosition.longitude, accuracy: null };
    } else if (source === "DEVICE" && navigator.geolocation) {
      try {
        const position = await new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true, maximumAge: 0, timeout: 15000,
        }));
        fix = {
          latitude: Number(position.coords?.latitude),
          longitude: Number(position.coords?.longitude),
          accuracy: Number.isFinite(position.coords?.accuracy) ? Number(position.coords.accuracy) : null,
        };
      } catch (error) {
        reroutePendingRef.current = false;
        notify(error?.code === 1 ? "Chưa có quyền lấy vị trí GPS mới." : "Không lấy được GPS mới. Kiểm tra tín hiệu rồi thử lại.", "warning");
        return;
      }
    }

    const timestamp = Date.now();
    if (!fix || !Number.isFinite(fix.latitude) || !Number.isFinite(fix.longitude)) {
      reroutePendingRef.current = false;
      notify("Không lấy được tọa độ GPS hợp lệ để cập nhật tuyến.", "warning");
      return;
    }
    const priorSampleId = current.Current_GPS_Sample_ID;
    const accepted = await processAcceptedGpsSample({
      ...fix, timestamp, receivedAt: Date.now(), observationSequence: ++gpsObservationSequenceRef.current,
    }, source);
    const refreshed = tripRef.current || current;
    const sampleUpdated = accepted && refreshed.Current_GPS_Sample_ID && refreshed.Current_GPS_Sample_ID !== priorSampleId;
    if (!sampleUpdated || refreshed.Latest_GPS_MapMatch_Status !== "VERIFIED") {
      reroutePendingRef.current = false;
      notify("Chưa đủ dữ liệu xác nhận vị trí để tính lại tuyến. Bản đồ vẫn theo GPS và tuyến hiện tại được giữ.", "warning");
      return;
    }
    // Re-evaluating the held fix may return a duplicate alert without a trigger ID.
    // Preserve the already-sent alert trigger so Yen can refresh this decision snapshot.
    if (priorTriggerId) patchTrip({ Last_Reroute_Trigger_ID: priorTriggerId });
    await openRouteOptions({previewOnly: false});
  };

  const selectedPoint = (key) => selectablePoints.find((p) => p.key === key);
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
      {appMode === "CONNECTED" && connectedTripsState === "error" ? <div className="rl-note-card"><Icon name="alert" size={18}/><span>Chưa tải được Session từ hệ thống. Kiểm tra kết nối rồi tải lại trang.</span></div> : null}
      <div className="rl-home-stats">
        <div><span className="rl-stat-icon"><Icon name="route" size={18}/></span><strong>{appMode === "CONNECTED" && connectedTripsState !== "ready" ? "…" : driverTrips.length}</strong><small>Chuyến đã tạo</small></div>
        <div><span className="rl-stat-icon"><Icon name="checkCircle" size={18}/></span><strong>{appMode === "CONNECTED" && connectedTripsState !== "ready" ? "…" : driverTrips.filter((t) => t.status === "COMPLETED").length}</strong><small>Chuyến hoàn tất</small></div>
        <div><span className="rl-stat-icon"><Icon name="alert" size={18}/></span><strong>{appMode === "CONNECTED" && connectedTripsState !== "ready" ? "…" : driverTrips.reduce((n, t) => n + (t.alertRecordCount ?? t.alerts?.length ?? 0), 0)}</strong><small>Nhắc nhở lịch sử</small></div>
      </div>
      <div className="rl-home-section-head">
        <FieldTitle title="Chuyến gần đây" sub="Tiếp tục xem lại hành trình của bạn" />
        {driverTrips.length > 0 ? <button className="rl-see-all" onClick={goHistory}>Tất cả</button> : null}
      </div>
      {driverTrips.length > 0 ? (
        <div className="rl-recent-list">
          {driverTrips.slice(0, 2).map((item) => (
            <button key={item.id} className="rl-recent-card" onClick={() => openTrip(item)}>
              <span className="rl-recent-icon"><Icon name="route" size={18}/></span>
              <span className="rl-recent-copy"><strong>{item.origin?.short} <Icon name="arrow" size={12}/> {item.destination?.short}</strong><small>{formatDateTime(item.createdAt)}</small></span>
              <Tag tone={item.status === "COMPLETED" ? "mint" : item.status === "RUNNING" ? "darkMint" : "neutral"}>{item.status === "COMPLETED" ? "Hoàn tất" : item.status === "RUNNING" ? "Đang đi" : item.status === "PAUSED" ? "Tạm dừng" : "Đã tạo"}</Tag>
            </button>
          ))}
        </div>
      ) : connectedTripsState === "loading" && appMode === "CONNECTED" ? <div className="rl-home-empty"><span><Icon name="route" size={22}/></span><strong>Đang tải chuyến đã lưu</strong><small>Đang đồng bộ lịch sử từ máy chủ.</small></div> : (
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
          <Button block variant="secondary" onClick={() => { setManualTarget("origin"); setSearch(""); setPointGroupFilter("ALL"); setScreen("manual-picker"); }}>Chọn điểm xuất phát thủ công</Button>
        </div>
      ) : null}
      {originGpsError && !originGpsPreview ? <div className="rl-inline-error"><Icon name="info" size={18}/><span>{originGpsError}</span></div> : null}
      {isLocatingOrigin ? <div className="rl-locating"><span className="rl-spinner"/><span>Đang kết nối với dịch vụ định vị của thiết bị…</span></div> : null}
      <div className="rl-or-divider"><span/>hoặc<span/></div>
      <button className="rl-manual-choice" onClick={() => { setManualTarget("origin"); setSearch(""); setPointGroupFilter("ALL"); setScreen("manual-picker"); }}>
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
      <Button block variant="secondary" onClick={() => { setOriginResolvedPreview(null); setOriginGpsPreview(null); setManualTarget("origin"); setSearch(""); setPointGroupFilter("ALL"); setScreen("manual-picker"); }}>Chọn vị trí khác</Button>
      <div className="rl-bottom-safe"/>
    </>
  );

  const renderDestination = () => (
    <>
      <Header title="Điểm đến" subtitle="Bước 2 trong 3" onBack={() => setScreen("origin")}/>
      <Stepper step={1} language={language}/>
      <div className="rl-page-intro"><Tag tone="mint">ĐIỂM ĐẾN</Tag><h1>Bạn muốn<br/>đến đâu?</h1><p>Chọn điểm đến để hệ thống chuẩn bị tuyến đường.</p></div>
      <div className="rl-selected-point"><span className="point-start"><Icon name="pin" size={18}/></span><div><small>ĐIỂM XUẤT PHÁT</small><strong>{origin?.title || "Chưa chọn điểm đi"}</strong><span>{origin?.area || ""}</span></div><button onClick={() => setScreen("origin")}><Icon name="refresh" size={17}/></button></div>
      <Button block variant="secondary" icon="search" onClick={() => { setManualTarget("destination"); setSearch(""); setPointGroupFilter("ALL"); setScreen("manual-picker"); }}>Chọn điểm đến</Button>
      <div className="rl-suggestion-label">ĐỊA ĐIỂM CÓ TÊN TRONG DATASET</div>
      <div className="rl-point-list">
        {selectablePoints.filter((point) => point.featured && point.key !== origin?.key).map((point) => (
          <button key={point.key} className="rl-point-item" onClick={() => selectDestination(point)}>
            <span className="rl-point-pin"><Icon name="pin" size={18}/></span><span className="rl-point-text"><strong>{point.title}</strong><small>{point.area}</small></span><Icon name="chevron" color="#9BAFB0"/>
          </button>
        ))}
      </div>
      <div className="rl-point-catalog-hint">
        <strong>{selectablePoints.length} điểm mốc có tên</strong>
        <span>{language === "en" ? "Only locations compatible with a motorbike are shown; car-only gates are hidden. OSM nodes are used only for route calculation." : "Chỉ hiện điểm phù hợp với xe máy; cổng chỉ dành cho ô tô được ẩn. Node OSM trung gian chỉ phục vụ tính đường, không hiển thị như địa điểm."}</span>
      </div>
      <div className="rl-bottom-safe"/>
    </>
  );

  const renderManualPicker = () => {
    const normalizedSearch = search.trim().toLocaleLowerCase("vi");
    const list = selectablePoints.filter((point) => {
      const groupMatches = pointGroupFilter === "ALL" || point.group === pointGroupFilter;
      if (!groupMatches) return false;
      if (!normalizedSearch) return true;
      const searchable = [
        point.title, point.area, point.short, point.kind, point.group, point.nodeId,
        ...(point.aliases || []), ...(point.sourceScenarios || [])
      ].filter(Boolean).join(" ").toLocaleLowerCase("vi");
      return searchable.includes(normalizedSearch);
    });
    return (
      <>
        <Header
          title={manualTarget === "origin" ? "Chọn điểm xuất phát" : "Chọn điểm đến"}
          subtitle={`Chọn trong ${selectablePoints.length} địa điểm có tên`}
          onBack={() => setScreen(manualTarget === "origin" ? "origin" : "destination")}
        />
        <div className="rl-search">
          <Icon name="search" size={18}/>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm tên đường, giao lộ hoặc địa danh…"
            aria-label="Tìm điểm đi hoặc điểm đến"
          />
          {search ? <button onClick={() => setSearch("")} aria-label="Xóa tìm kiếm"><Icon name="close" size={16}/></button> : null}
        </div>
        <div className="rl-point-filter-row" role="group" aria-label="Lọc địa điểm theo khu vực">
          {POINT_GROUP_FILTERS.map((group) => (
            <button
              key={group.id}
              type="button"
              className={`rl-point-filter ${pointGroupFilter === group.id ? "active" : ""}`}
              aria-pressed={pointGroupFilter === group.id}
              onClick={() => setPointGroupFilter(group.id)}
            >{group.label}</button>
          ))}
        </div>
        <div className="rl-point-results">
          <strong>{list.length}</strong> / {selectablePoints.length} địa điểm phù hợp
        </div>
        <div className="rl-point-source-note">
          <Icon name="info" size={15}/>
          <span>{language === "en" ? "Named locations are filtered for motorbike access. OSM nodes are routing points; a gate or passenger pickup is connected to the nearest road node, not routed inside the facility. Historical locations are candidates and do not confirm current flooding." : "Danh sách điểm có tên đã lọc theo xe máy. Node OSM là điểm tính đường; cổng/điểm đón được nối tới node đường gần nhất, không phải chỉ đường vào tận bên trong cơ sở. Vị trí lịch sử là dữ liệu ứng viên, chưa xác minh ngập hiện tại."}</span>
        </div>
        <details className="rl-settings-card rl-settings-accordion" style={{ margin: "14px 0" }}>
          <summary>Nhập tọa độ điểm bất kỳ</summary>
          <div className="rl-accordion-body">
            <label className="rl-input-label" htmlFor="rl-manual-coordinate-label">Tên gợi nhớ (không bắt buộc)</label>
            <input id="rl-manual-coordinate-label" className="rl-settings-select" value={manualCoordinate.label} onChange={(event) => setManualCoordinate((value) => ({ ...value, label: event.target.value }))} placeholder="Ví dụ: cổng khu dân cư" />
            <label className="rl-input-label" htmlFor="rl-manual-coordinate-lat">Vĩ độ WGS84</label>
            <input id="rl-manual-coordinate-lat" className="rl-settings-select" type="number" step="any" value={manualCoordinate.latitude} onChange={(event) => setManualCoordinate((value) => ({ ...value, latitude: event.target.value }))} placeholder="10.740000" />
            <label className="rl-input-label" htmlFor="rl-manual-coordinate-lon">Kinh độ WGS84</label>
            <input id="rl-manual-coordinate-lon" className="rl-settings-select" type="number" step="any" value={manualCoordinate.longitude} onChange={(event) => setManualCoordinate((value) => ({ ...value, longitude: event.target.value }))} placeholder="106.610000" />
            <p className="rl-settings-help">FastAPI chỉ chấp nhận điểm cách node đường có cạnh tối đa 50 m và từ chối kết quả mơ hồ. Tuyến lưu và tính theo Node_ID đã khớp; tọa độ nhập chưa được lưu vào DELIVERY_SESSION.</p>
            <Button block small disabled={resolvingManualCoordinate} onClick={resolveAndSelectCoordinate}>{resolvingManualCoordinate ? "Đang khớp tọa độ…" : "Khớp tọa độ và chọn điểm này"}</Button>
          </div>
        </details>
        <div className="rl-point-list large">
          {list.map((point) => (
            <button key={point.key} className="rl-point-item" onClick={() => manualTarget === "origin" ? selectManualOrigin(point) : selectDestination(point)}>
              <span className={`rl-point-pin ${manualTarget === "destination" ? "destination" : ""}`}><Icon name="pin" size={18}/></span>
              <span className="rl-point-text">
                <strong>{point.title}</strong>
                <small>{point.area} · {point.kind}</small>
              </span>
              <Icon name="chevron" color="#9BAFB0"/>
            </button>
          ))}
          {list.length === 0 ? <div className="rl-empty"><Icon name="search" size={25}/><strong>Không tìm thấy địa điểm</strong><span>Thử từ khóa khác hoặc chọn “Tất cả”.</span></div> : null}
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
      <div className="rl-review-vehicle">
        <Icon name="bike" size={18}/>
        {sessionReferenceOptions.vehicleTypes.length && !trip?.Connected_Session_Persisted ? (
          <label className="rl-review-reference-field"><span>Phương tiện</span><select aria-label="Loại phương tiện" value={trip?.Vehicle_Type || ""} onChange={(event)=>patchTrip({Vehicle_Type:event.target.value||null})}><option value="">Chưa chọn</option>{sessionReferenceOptions.vehicleTypes.map((item)=><option key={item.code} value={item.code}>{item.label}</option>)}</select></label>
        ) : <span>Chuyến giao hàng bằng xe máy</span>}
      </div>
      {sessionReferenceOptions.cargoGroups.length ? <div className="rl-review-cargo">
        <label className="rl-review-reference-field"><span>Nhóm hàng <small>(không bắt buộc)</small></span><select aria-label="Nhóm hàng" value={trip?.Cargo_Group || ""} onChange={(event)=>patchTrip({Cargo_Group:event.target.value||null})} disabled={!!trip?.Connected_Session_Persisted}><option value="">Không chọn</option>{sessionReferenceOptions.cargoGroups.map((item)=><option key={item.code} value={item.code}>{item.label}</option>)}</select></label>
      </div> : null}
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

  const refreshHistoricalExposure = async () => {
    const current = tripRef.current;
    const routes = getTripRoutes(current);
    const route = routes.find((item) => item.id === current?.activeRouteId) || routes[0];
    const api = typeof window !== "undefined" ? window.ResilientLogAPI : null;
    if (!current?.id || !route?.id || typeof api?.evaluateRouteExposure !== "function") {
      notify("Chưa có Session hoặc API để đối chiếu lại tuyến.", "warning");
      return;
    }
    setRefreshingHistoricalExposure(true);
    try {
      const result = await api.evaluateRouteExposure({
        sessionId: current.id, routeId: route.id,
        edgeIds: (route.edgeIds || []).map(String),
        scenarioId: current.Scenario_ID,
        graphVersion: current.Graph_Version,
        datasetVersion: current.Dataset_Version,
        configVersion: current.Config_Version,
        parameterSnapshotId: current.Parameter_Snapshot_ID,
      });
      if (result?.evaluationStatus !== "EVALUATED" || !Array.isArray(result.historicalEdges)) {
        throw new Error("Backend chưa trả kết quả đối chiếu toàn tuyến.");
      }
      const routePoints = route.points || geometryToCanvasPoints(route.geometry || []);
      const refreshedRoute = {
        ...route,
        historicalEdges: result.historicalEdges,
        historicalExposureStatus: "EVALUATED",
        historicalMarkers: result.historicalEdges.map((edge) => ({
          id: edge.mappingId, mappingId: edge.mappingId, edgeId: edge.edgeId,
          candidateOnly: edge.candidateOnly !== false,
          point: pointAtProgress(routePoints, Number(edge.routeProgress) || 0),
        })),
      };
      const updatedRoutes = routes.map((item) => item.id === refreshedRoute.id ? refreshedRoute : item);
      patchTrip({ routeOptions: updatedRoutes, historicalExposureStatus: "EVALUATED" });
      notify(result.historicalEdges.length
        ? `Đã đối chiếu toàn bộ dữ liệu lịch sử và tìm thấy ${result.historicalEdges.length} cạnh ứng viên trên tuyến.`
        : "Đã đối chiếu toàn bộ dữ liệu lịch sử; tuyến không giao cạnh ứng viên nào.");
    } catch (error) {
      notify(error?.message || "Không thể làm mới đối chiếu lịch sử.", "warning");
    } finally {
      setRefreshingHistoricalExposure(false);
    }
  };

  const renderRouteReady = () => {
    const route = getTripRoutes(trip).find((r) => r.id === trip?.activeRouteId) || getTripRoutes(trip)[0] || null;
    const noRoute = trip?.status === "NO_ROUTE" || !route;
    const previewOnly = trip?.baselineStatus === "PREVIEW_ONLY" || route?.previewOnly;
    const exposureStatus = route?.historicalExposureStatus || trip?.historicalExposureStatus || "NOT_EVALUATED";
    const exposureCount = Array.isArray(route?.historicalEdges) ? route.historicalEdges.length : null;
    return (
      <>
        <Header title="Lộ trình" subtitle={noRoute ? "Chưa có tuyến hợp lệ" : previewOnly ? "Bản xem trước minh họa" : "Tuyến cơ sở đã sẵn sàng"} onBack={() => setScreen("review-trip")}/>
        {noRoute ? <div className="rl-empty rl-no-route"><span><Icon name="route" size={30}/></span><strong>Chưa thể tạo tuyến</strong><small>Không tìm được tuyến hợp lệ cho hai điểm đã chọn. Hãy thử điểm khác.</small></div> : <>
          <div className="rl-route-ready-head"><Tag tone={previewOnly ? "warm" : "mint"}>{previewOnly ? "BẢN XEM TRƯỚC" : "SẴN SÀNG"}</Tag><h1>Lộ trình của bạn</h1><p>{trip?.origin?.short} <Icon name="arrow" size={15}/> {trip?.destination?.short}</p></div>
          {previewOnly ? <MapArt routeId={route.id} progress={0} startLabel={trip?.origin?.short || "Điểm đi"} endLabel={trip?.destination?.short || "Điểm đến"} routeOptions={[route]} showHistoricalMarkers={false}/> : <div className="rl-live-map-wrap"><OsmRouteMap route={route} progress={0} language={language}/></div>}
          {previewOnly ? <div className="rl-note-card"><Icon name="info" size={18}/><span>Bản xem trước minh họa, chưa phải chỉ đường thực tế.</span></div> : null}
          <div className="rl-route-metrics">
            <div><small>Điểm đi</small><strong>{trip?.origin?.short || trip?.origin?.title || trip?.origin?.area || "Đã chọn"}</strong></div><div><small>Điểm đến</small><strong>{trip?.destination?.short || trip?.destination?.title || trip?.destination?.area || "Đã chọn"}</strong></div><div><small>Đối chiếu lịch sử</small><strong className={exposureStatus === "EVALUATED" && exposureCount > 0 ? "warm-text" : "cool-text"}>{exposureStatus !== "EVALUATED" ? "Chưa đánh giá" : exposureCount > 0 ? `${exposureCount} vị trí` : "Không đi qua điểm ngập lịch sử"}</strong></div>
          </div>
          {exposureStatus === "EVALUATED" && exposureCount > 0 ? <div className="rl-advisory-strip"><Icon name="alert" size={19}/><span>Tuyến đi qua {exposureCount} vị trí từng ghi nhận ngập. Bạn có thể tiếp tục theo dõi; cảnh báo sẽ xuất hiện khi GPS đến gần vị trí đó.</span></div> : exposureStatus !== "EVALUATED" ? <div className="rl-advisory-strip cool"><Icon name="info" size={19}/><span>Chưa hoàn tất đối chiếu lịch sử. Tuyến vẫn có thể sử dụng bình thường.</span></div> : <div className="rl-advisory-strip cool"><Icon name="checkCircle" size={19}/><span>Tuyến này không đi qua đoạn từng ghi nhận ngập. Bạn có thể sử dụng như bình thường; không cần chọn hay đổi tuyến.</span></div>}
          {!previewOnly && exposureStatus === "EVALUATED" && exposureCount > 0 ? <Button small variant="secondary" disabled={refreshingHistoricalExposure} onClick={refreshHistoricalExposure}>{refreshingHistoricalExposure ? "Đang cập nhật…" : "Cập nhật đối chiếu"}</Button> : null}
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
      <div className="rl-page-intro"><Tag tone="mint">{appMode === "PREVIEW" ? "BẢN XEM TRƯỚC" : "SẴN SÀNG"}</Tag><h1>Bạn muốn dùng<br/>GPS nào?</h1><p>Chọn GPS điện thoại hoặc chạy thử hành trình tự động.</p></div>
      {appMode === "PREVIEW" ? <div className="rl-note-card"><Icon name="info" size={18}/><span>Bản xem trước chỉ mô phỏng thao tác, không dùng vị trí thực.</span></div> : null}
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
    const displayPosition=trip?.GPS_Source_Type === "DEVICE"
      ? (deviceGpsPosition || latestPlace || trip?.originGps || null)
      : (latestPlace || trip?.originGps || null);
    const lastAlert=trip?.alerts?.slice(-1)[0]||null;
    const preview=appMode==="PREVIEW";
    const gpsDetail = trip?.GPS_Source_Type === "DEVICE"
      ? (gpsStatus === "good"
        ? `${gpsMatchStatus === "unmatched" || gpsMatchStatus === "low-confidence" ? "GPS có tín hiệu, chưa xác nhận được vị trí trên tuyến" : `Vị trí mới nhất lúc ${formatTime(gpsLastUpdate)}`}${displayPosition?.accuracy != null ? ` · sai số khoảng ${Math.round(displayPosition.accuracy)} m` : ""}`
        : "Đang giữ vị trí hợp lệ gần nhất.")
      : (preview ? "Mô phỏng hành trình trên bản đồ." : "Đang mô phỏng di chuyển theo tuyến.");
    return (
      <div className="rl-driver-tracking-screen">
        <Header title="Đang theo dõi" subtitle={trip?.title||"Hành trình"} right={<Tag tone={gpsStatus==="good"?"mint":"warm"}>{trip?.status==="PAUSED"?"TẠM DỪNG":gpsStatus==="good"?"ĐANG CHẠY":"KIỂM TRA GPS"}</Tag>}/>
        <div className="rl-tracking-summary"><div className="rl-tracking-location"><span className="rl-live-label"><i/>{trip?.GPS_Source_Type==="DEVICE"?"GPS ĐIỆN THOẠI":"ĐANG CHẠY TỰ ĐỘNG"}</span><strong>{trip?.origin?.short} <Icon name="arrow" size={14}/> {trip?.destination?.short}</strong><small>{trip?.GPS_Source_Type==="DEVICE"?"Vị trí cập nhật từ điện thoại":"Vị trí di chuyển tự động"}</small></div><div className="rl-progress-ring" style={{"--progress":`${Math.max(0,Math.min(100,progress))}%`}}><strong>{`${Math.round(progress)}%`}</strong><small>TIẾN TRÌNH</small></div></div>
        <div className="rl-live-map-wrap">{appMode === "CONNECTED" ? <OsmRouteMap key={String(activeRoute?.id || trip?.activeRouteId || "active-route")} route={activeRoute} progress={progress} currentPosition={trip?.GPS_Source_Type === "DEVICE" ? displayPosition : null} followPosition={trip?.GPS_Source_Type === "DEVICE"} language={language}/> : <MapArt key={String(trip?.activeRouteId || "PREVIEW-CURRENT")} routeId={trip?.activeRouteId||"PREVIEW-CURRENT"} progress={progress} startLabel={trip?.origin?.short||"Điểm đi"} endLabel={trip?.destination?.short||"Điểm đến"} onHistoricalClick={showHistoryDetail} routeOptions={[activeRoute]}/>}
          <button className="rl-map-expand" onClick={()=>setOverlay("map-legend")}><Icon name="target" size={18}/></button></div>
        <div className={`rl-gps-status-card ${gpsStatus==="good"?"good":"warning"}`}><span className="rl-status-icon"><Icon name={gpsStatus==="good"?"locate":"wifi"} size={19}/></span><div><strong>{trip?.status==="PAUSED"?"Theo dõi đang tạm dừng":gpsLabel}</strong><small>{gpsDetail}</small></div><Tag tone={gpsStatus==="good"?"mint":"warm"}>{trip?.GPS_Source_Type === "DEVICE" ? "GPS điện thoại" : "GPS mô phỏng"}</Tag></div>
        {appMode==="PREVIEW"?<div className="rl-note-card"><Icon name="info" size={18}/><span>Chế độ xem trước: cảnh báo dùng để minh họa.</span></div>:null}
        {lastAlert?<div className="rl-alert-card on-edge"><div className="rl-alert-icon"><Icon name="alert" size={20}/></div><div className="rl-alert-copy"><Tag tone="warm">THÔNG TIN LỊCH SỬ</Tag><strong>{lastAlert.title}</strong><span>{lastAlert.text}</span>{trip?.lastRerouteStatus==="FAILED"&&trip?.Last_Reroute_Trigger_ID?<Button small onClick={()=>openRouteOptions({previewOnly:false})}>Thử tính tuyến lại</Button>:null}</div></div>:null}
        <div className="rl-tracking-bottom"><div className="rl-tracking-bottom-info"><span>Đang sử dụng</span><strong>{activeRoute?.name||"Tuyến chưa có"}</strong><small>{trip?.GPS_Source_Type === "DEVICE" ? "GPS điện thoại" : "GPS mô phỏng"}</small></div><div className="rl-tracking-actions">{trip?.status==="PAUSED"?<Button small onClick={resumeTrip}>Tiếp tục</Button>:<Button small variant="secondary" onClick={pauseTrip}>Tạm dừng</Button>}<Button small variant="secondary" onClick={endTripFromTracking}>Kết thúc</Button></div></div>
        <div className="rl-bottom-safe"/>
      </div>
    );
  };

  const renderRouteOptions = () => {
    const options=routeComparison.length?routeComparison:getTripRoutes(trip);
    const current=options.find((r)=>r.id===trip?.activeRouteId)||options[0];
    const alternatives=options.filter((r)=>r.id!==current?.id).slice(0,2);
    const routeCandidates=alternatives.length?alternatives:(current?[current]:[]);
    const selectedAlternative=selectedOptionId!=null&&String(selectedOptionId)===String(current?.id)
      ? null
      : alternatives.find((r)=>String(r.id)===String(selectedOptionId))||alternatives[0]||null;
    const selectedRoute=selectedAlternative||current;
    const fresh=appMode==="PREVIEW"
      ? candidateFresh
      : candidateFresh
        && !!routeComparisonSnapshot?.snapshotId
        && !!routeComparisonSnapshot?.sourceGpsSampleId
        && trip?.Latest_GPS_MapMatch_Status === "VERIFIED"
        && String(routeComparisonSnapshot.sourceGpsSampleId) === String(trip?.Current_GPS_Sample_ID);
    const preview=appMode==="PREVIEW";
    const calculating=trip?.lastRerouteStatus==="CALCULATING";
    const failed=trip?.lastRerouteStatus==="FAILED";
    const metric=(v,unit)=>Number.isFinite(v)?`${unit==="km"?v.toFixed(1).replace(".",","):Math.round(v)} ${unit}`:"—";
    const historyMetric=(route)=>preview?"—":route?.avoidanceStatus==="PARTIAL_CURRENT_EDGE"&&Number(route.unavoidableCurrentHistoricalLengthM)>0?metric(Number(route.unavoidableCurrentHistoricalLengthM),"m"):metric(route?.exposureCount,"vị trí");
    const historyLabel=(route)=>route?.avoidanceStatus==="PARTIAL_CURRENT_EDGE"?"Còn trên cạnh hiện tại":"Tiếp xúc lịch sử";
    return (
      <div className="rl-driver-route-screen">
        <Header title="Chọn tuyến đi tiếp" subtitle="Điểm đến được giữ nguyên" right={<span className={`rl-header-live ${preview ? "preview" : ""}`}><i />{preview ? "Demo Preview" : "Trực tuyến"}</span>} onBack={()=>calculating?notify("Đang tính đường đi.","warning"):fresh?keepCurrentRoute():resumeCurrentRoute()}/>
        <div className="rl-route-frame-context">
          <span>{preview?"Đang xem minh họa":"Cảnh báo vị trí lịch sử"}</span>
          <small>{preview?"Đường và số liệu chỉ minh họa, chưa tính trên Graph OSM.":calculating?"Đang tìm tuyến thay thế…":failed?"Chưa tìm được tuyến thay thế.":!fresh?"Vị trí đã thay đổi. Cập nhật tuyến để tiếp tục.":"Chọn một tuyến để xem đường đi."}</small>
          {failed?<button onClick={refreshRouteOptions}>Thử lại</button>:!fresh&&!calculating?<button onClick={refreshRouteOptions}>Cập nhật</button>:null}
        </div>
        {selectedRoute?<div className="rl-comparison-map rl-route-frame-map">{preview?<MapArt routeId={selectedRoute.id} progress={0} startLabel="Vị trí hiện tại" endLabel={trip?.destination?.short||"Điểm đến"} showAlternative routeOptions={options}/>:<OsmRouteMap key={String(selectedRoute.id)} route={selectedRoute} progress={0} comparisonRoutes={selectedAlternative?[current].filter(Boolean):alternatives} language={language}/>}</div>:null}
        <div className={`rl-route-candidate-grid ${routeCandidates.length===1?"single":""}`} role="list" aria-label="Các tuyến có thể chọn">
          {routeCandidates.map((candidate,index)=>{
            const isAlternative=String(candidate.id)!==String(current?.id);
            const isSelected=String(candidate.id)===String(selectedRoute?.id);
            return <article className={`rl-route-candidate ${isSelected?"active":""}`} key={candidate.id} role="listitem" onClick={()=>setSelectedOptionId(candidate.id)}>
              <div className="rl-route-candidate-heading"><span>{isAlternative?`TUYẾN ${index+1}`:"ĐANG ĐI"}</span>{isSelected?<Icon name="checkCircle" size={17}/>:null}</div>
              <strong>{candidate.name||(isAlternative?`Tuyến thay thế ${index+1}`:"Tuyến hiện tại")}</strong>
              {preview ? <small className="rl-route-candidate-preview-note">Đường minh họa · không có số liệu thực</small> : <div className="rl-route-candidate-metrics"><span><b>{metric(candidate.distance,"km")}</b><small>Quãng đường</small></span><span><b>{metric(candidate.minutes,"phút")}</b><small>Thời gian</small></span><span><b>{historyMetric(candidate)}</b><small>{historyLabel(candidate)}</small></span></div>}
              {isAlternative?<Button block onClick={(event)=>{event.stopPropagation();void switchRoute(candidate.id);}} disabled={!fresh||calculating}>{preview?(isSelected?"Đang xem minh họa":"Xem thử tuyến này"):(isSelected?"Chuyển sang tuyến này":"Chuyển tuyến này")}</Button>:<small className="rl-route-candidate-current">Chưa có tuyến thay thế phù hợp</small>}
            </article>;
          })}
        </div>
        <div className="rl-route-frame-actions">
          {fresh && keepCountdown != null ? <div className="rl-auto-keep" role="status"><span>Tự giữ tuyến sau</span><strong>{keepCountdown}s</strong></div> : null}
          <div className="rl-route-action-buttons keep-only"><Button block variant="secondary" onClick={keepCurrentRoute} disabled={!fresh}>Giữ tuyến</Button></div>
        </div>
      </div>
    );
  };

  const renderComplete = () => (
    <>
      <Header title="Tổng kết chuyến đi" subtitle="Hành trình đã kết thúc"/>
      <div className="rl-complete-hero"><div className="rl-complete-check"><Icon name="check" size={34}/></div><Tag tone="mint">ĐÃ HOÀN TẤT</Tag><h1>Đã kết thúc<br/>chuyến đi</h1><p>{endReason === "ARRIVED_AT_DESTINATION" ? "Bạn đã đến điểm đến." : "Chuyến đi đã được kết thúc theo yêu cầu."}</p></div>
      <div className="rl-complete-route"><div><span className="start-dot"/><strong>{trip?.origin?.short}</strong></div><Icon name="arrow" color="#8CA5A5"/><div><span className="end-dot"/><strong>{trip?.destination?.short}</strong></div></div>
      <div className="rl-complete-stats"><div><small>Nguồn vị trí</small><strong>{trip?.GPS_Source_Type === "DEVICE" ? "Điện thoại" : "Mô phỏng"}</strong></div><div><small>Điểm GPS</small><strong>{trip?.gpsSamples ?? gpsSampleCount}</strong></div><div><small>Cảnh báo lịch sử</small><strong>{trip?.alerts?.length || 0}</strong></div><div><small>Lần đổi tuyến</small><strong>{summarizeTripDecisions(trip?.routeDecisionEvents || []).successfulSwitches}</strong></div></div>
      <div className="rl-muted-card">Mọi cảnh báo chỉ phản ánh dữ liệu lịch sử: “từng ghi nhận ngập – hiện trạng hiện tại chưa xác minh”.{appMode==="PREVIEW"?" Các sự kiện trong phiên Preview chỉ minh họa, chưa phải kết quả map-match." : ""}</div>
      <Button block onClick={() => setScreen("trip-detail")}>Xem chi tiết chuyến</Button><Button block variant="secondary" onClick={startNewTrip}>Tạo chuyến mới</Button><div className="rl-bottom-safe"/>
    </>
  );

  const renderHistory = () => (
    <>
      <Header title="Chuyến đi của bạn" subtitle="Các hành trình đã tạo"/>
      <div className="rl-page-intro compact"><h1>Lịch sử<br/>hành trình</h1><p>Xem lại trạng thái và thông tin của từng chuyến.</p></div>
      {driverTrips.length ? <div className="rl-history-list">{driverTrips.map((item) => (
        <button key={item.id} className="rl-history-card" onClick={() => openTrip(item)}>
          <div className="rl-history-icon"><Icon name="route" size={20}/></div>
          <div className="rl-history-copy"><div><strong>{item.title}</strong><Tag tone={item.status === "COMPLETED" ? "mint" : item.status === "RUNNING" ? "darkMint" : "neutral"}>{item.status === "COMPLETED" ? "Hoàn tất" : item.status === "RUNNING" ? "Đang đi" : item.status === "PAUSED" ? "Tạm dừng" : item.status === "READY" ? "Sẵn sàng" : item.status === "NO_ROUTE" ? "Không có tuyến" : "Đã tạo"}</Tag></div><span>{item.origin?.short} <Icon name="arrow" size={12}/> {item.destination?.short}</span><small>{formatDateTime(item.createdAt)}</small></div>
          <Icon name="chevron" color="#95AAAA"/>
        </button>
      ))}</div> : connectedTripsState === "loading" && appMode === "CONNECTED" ? <div className="rl-empty"><div className="rl-empty-icon"><Icon name="route" size={26}/></div><strong>Đang tải lịch sử</strong><span>Đang đồng bộ các Session đã lưu từ hệ thống.</span></div> : connectedTripsState === "error" && appMode === "CONNECTED" ? <div className="rl-empty"><div className="rl-empty-icon"><Icon name="alert" size={26}/></div><strong>Chưa tải được lịch sử</strong><span>Kiểm tra kết nối rồi tải lại trang.</span></div> : <div className="rl-empty"><div className="rl-empty-icon"><Icon name="route" size={26}/></div><strong>Chưa có chuyến đi nào</strong><span>Các hành trình bạn tạo sẽ xuất hiện ở đây.</span><Button onClick={startNewTrip}>Tạo chuyến đầu tiên</Button></div>}
      <BottomNav active="history" onHome={goHome} onHistory={goHistory} onSettings={goSettings} language={language}/>
    </>
  );

  const renderTripDetail = () => {
    const alerts = Array.isArray(trip?.alerts) ? trip.alerts : [];
    const decisions = Array.isArray(trip?.routeDecisionEvents) ? trip.routeDecisionEvents : [];
    const decisionSummary = summarizeTripDecisions(decisions);
    const alertLocations = new Set(alerts.map((event) => event.location || event.locationName || event.title).filter(Boolean)).size;
    const tripStatusLabel = trip?.status === "COMPLETED" ? "Hoàn tất" : trip?.status === "RUNNING" ? "Đang đi" : trip?.status === "PAUSED" ? "Tạm dừng" : trip?.status === "READY" ? "Sẵn sàng" : "Đã tạo";
    const route = activeRoute && Array.isArray(activeRoute.geometry) && activeRoute.geometry.length > 1 ? activeRoute : null;
    return (
    <>
      <Header title="Chi tiết chuyến đi" subtitle={trip?.title || "Hành trình"} onBack={() => setScreen("history")}/>
      <div className="rl-detail-status"><Tag tone={trip?.status === "COMPLETED" ? "mint" : trip?.status === "RUNNING" ? "darkMint" : "neutral"}>{tripStatusLabel}</Tag><span>{formatDateTime(trip?.createdAt)}</span></div>
      <div className="rl-detail-route"><div><i className="start-dot"/><span><small>ĐIỂM ĐI</small><strong>{trip?.origin?.title}</strong></span></div><div><i className="end-dot"/><span><small>ĐIỂM ĐẾN</small><strong>{trip?.destination?.title}</strong></span></div></div>
      {route ? <div className="rl-trip-detail-map"><OsmRouteMap route={route} progress={Number(trip?.progress || 100)} language={language}/></div> : null}
      <div className="rl-detail-metrics"><div><small>Nguồn vị trí</small><strong>{trip?.GPS_Source_Type === "DEVICE" ? "Điện thoại" : "Mô phỏng"}</strong></div><div><small>Điểm GPS</small><strong>{trip?.gpsSamples ?? gpsSampleCount}</strong></div><div><small>Lần đổi tuyến</small><strong>{decisionSummary.successfulSwitches}</strong></div></div>
      <div className="rl-detail-session-id"><span><small>Session ID</small><strong>{trip?.Session_ID || trip?.id || "—"}</strong></span></div>
      <FieldTitle title="Cảnh báo lịch sử" sub={alerts.length ? `${alerts.length} cảnh báo · ${alertLocations || alerts.length} vị trí` : "Không có cảnh báo trong chuyến này"}/>
      {alerts.length ? <details className="rl-event-disclosure"><summary>Xem {alerts.length} cảnh báo</summary><div className="rl-alert-history">{alerts.map((event, index) => <div key={event.id ?? event.Alert_ID ?? index}><span><Icon name="alert" size={17}/></span><div><strong>{event.title || event.message || "Cảnh báo lịch sử"}</strong><small>{formatDateTime(event.createdAt || event.time)}</small></div></div>)}</div></details> : <div className="rl-muted-card">Chưa có cảnh báo lịch sử trong chuyến.</div>}
      <FieldTitle title="Quyết định lộ trình" sub={decisions.length ? `${decisions.length} quyết định · ${decisionSummary.successfulSwitches} lần đổi tuyến thành công` : "Chưa có quyết định KEEP / SWITCH"}/>
      <div className="rl-detail-outcome"><span><Icon name={decisionSummary.successfulSwitches ? "route" : "checkCircle"} size={18}/></span><div><strong>{decisionSummary.title}</strong><small>{decisionSummary.latest ? formatDateTime(decisionSummary.latest.Decision_Timestamp || decisionSummary.latest.decidedAt || decisionSummary.latest.decisionAt) : ""}</small></div></div>
      {decisions.length ? <details className="rl-event-disclosure"><summary>Xem {decisions.length} quyết định tuyến</summary><div className="rl-alert-history">{decisions.map((event, index) => {const decision=String(event.Decision || event.decision || "").toUpperCase();const status=String(event.Decision_Status || event.decisionStatus || event.status || "").toUpperCase();const rejected=status.startsWith("REJECTED");const time=event.Decision_Timestamp || event.decidedAt || event.decisionAt;const committed=String(event.Commit_Status || event.commit || "").toUpperCase()==="SUCCESS";const title=rejected?"Chưa ghi nhận lựa chọn":decision==="SWITCH"&&status==="ACCEPTED"&&committed?"Đã chuyển tuyến":"Giữ tuyến hiện tại";return <div key={event.Decision_Log_ID || event.id || index}><span><Icon name={rejected?"alert":decision==="SWITCH"?"route":"checkCircle"} size={17}/></span><div><strong>{title}</strong><small>{formatDateTime(time)}</small>{event.Rejection_Reason || event.rejectionReason ? <small>{event.Rejection_Reason || event.rejectionReason}</small> : null}</div></div>;})}</div></details> : null}
      {trip?.status === "RUNNING" || trip?.status === "PAUSED" ? <Button block onClick={() => setScreen("tracking")}>Quay lại theo dõi</Button> : null}<Button block variant="secondary" onClick={goHistory}>Quay lại lịch sử</Button><div className="rl-bottom-safe"/>
    </>
    );
  };

  const renderSettings = () => {
    const sessionSettingsLocked = Boolean(trip && (trip.status === "RUNNING" || trip.status === "PAUSED"));
    const currentTripInProgress = Boolean(trip && trip.status !== "COMPLETED");
    const changeSettingsMode = (mode) => {
      setNextAppMode(mode);
      if (!currentTripInProgress) setAppMode(mode);
    };
    const changeSettingsScenario = (scenario) => {
      setSelectedScenarioId(scenario);
    };
    return (
    <>
      <Header title="Cài đặt" subtitle="Tùy chỉnh trải nghiệm của bạn" />
      <div className="rl-page-intro compact"><h1>Tùy chỉnh<br/>ứng dụng</h1><p>Ngôn ngữ, giao diện và môi trường chạy thử.</p></div>
      <div className="rl-settings-card"><div className="rl-settings-head"><span><Icon name="map" size={20}/></span><div><strong>Ngôn ngữ</strong><small>Chọn ngôn ngữ hiển thị.</small></div></div><label className="rl-input-label" htmlFor="rl-language-select">Ngôn ngữ hiển thị</label><select id="rl-language-select" className="rl-settings-select" value={language} onChange={(e)=>setLanguage(e.target.value)}><option value="vi">Tiếng Việt</option><option value="en">English</option></select></div>
      <div className="rl-settings-card"><div className="rl-settings-head"><span><Icon name="phone" size={20}/></span><div><strong>Giao diện</strong><small>Sáng, tối hoặc theo thiết bị.</small></div></div><div className="rl-theme-options" role="group" aria-label="Chọn giao diện"><button type="button" className={themeMode==="light"?"active":""} onClick={()=>setThemeMode("light")}><Icon name="sun" size={17}/><span>Sáng</span></button><button type="button" className={themeMode==="dark"?"active":""} onClick={()=>setThemeMode("dark")}><Icon name="moon" size={17}/><span>Tối</span></button><button type="button" className={themeMode==="system"?"active":""} onClick={()=>setThemeMode("system")}><Icon name="monitor" size={17}/><span>Theo thiết bị</span></button></div></div>
      <div className="rl-settings-card"><div className="rl-settings-head"><span><Icon name="alert" size={20}/></span><div><strong>Thông báo hành trình</strong><small>Nhắc khi có vị trí lịch sử đủ điều kiện.</small></div></div><button className={`rl-setting-toggle ${tripNotifications?"enabled":""}`} onClick={()=>setTripNotifications(v=>!v)} aria-pressed={tripNotifications}><span>{tripNotifications?"Đang bật":"Đang tắt"}</span><i><b/></i></button></div>
      <details className="rl-settings-card rl-settings-accordion">
        <summary className="rl-settings-head"><span><Icon name="settings" size={20}/></span><div><strong>Môi trường chạy &amp; kịch bản</strong><small>Thiết lập cho demo và nhóm phát triển.</small></div><Icon name="chevron" size={17}/></summary>
        <div className="rl-accordion-body"><label className="rl-input-label" htmlFor="rl-mode">Chế độ cho chuyến mới</label><select id="rl-mode" className="rl-settings-select" value={nextAppMode} onChange={(e)=>changeSettingsMode(e.target.value)}><option value="PREVIEW">Demo Preview</option><option value="CONNECTED">Connected Mode</option></select><label className="rl-input-label" htmlFor="rl-scenario">Kịch bản lịch sử cho chuyến mới</label><select id="rl-scenario" className="rl-settings-select" value={selectedScenarioId} onChange={(e)=>changeSettingsScenario(e.target.value)}>{Object.entries(HISTORICAL_SCENARIOS).map(([id,sc])=><option key={id} value={id}>{id} · {sc.name}</option>)}</select><Button block small variant="secondary" onClick={()=>pickDemoScenario(selectedScenarioId)} disabled={sessionSettingsLocked || currentTripInProgress}>Dùng điểm đi mẫu của kịch bản</Button>{selectedScenarioId === "SC-05" ? <div className="rl-row" style={{gap:8}}><Button block small variant="quiet" onClick={()=>{const p=POINTS.find(x=>x.nodeId==="5758104218");if(p){setOrigin(p);setOriginMode("MAP_MANUAL");setDestination(null);setScreen("destination");}}} disabled={sessionSettingsLocked || currentTripInProgress}>Chọn cụm 2</Button></div> : null}<p className="rl-settings-help">{selectedScenarioId === "SC-05" ? "SC-05 có hai cụm Edge lịch sử một chiều riêng biệt; không gộp thành một đoạn cảnh báo liên tục. Dijkstra sẽ kiểm tra khả năng đi giữa các Node_ID trên toàn GraphML." : selectedScenarioId === "SC-06" ? "SC-06 là kịch bản kết hợp; không có nghĩa các vị trí ngập đồng thời." : ""}</p><p className="rl-settings-help">{nextAppMode==="PREVIEW"?"Preview chỉ minh họa luồng UI; không phải map-match hoặc kết quả Dijkstra/Yen.":"Connected Mode cần GraphML và ResilientLogAPI. Thiếu adapter/dữ liệu hợp lệ thì không tự tạo tuyến hoặc cảnh báo."}</p></div>
      </details>
      <div className="rl-settings-lock-note">{sessionSettingsLocked ? "Chế độ và kịch bản đã chọn sẽ áp dụng cho chuyến kế tiếp; tham số của chuyến đang chạy được giữ nguyên." : currentTripInProgress ? "Thay đổi chế độ, kịch bản và tham số chỉ áp dụng cho chuyến mới; Session hiện tại được giữ nguyên." : "Chế độ, kịch bản và tham số sẽ áp dụng cho chuyến mới."}</div>
      <details className="rl-settings-card rl-settings-accordion">
        <summary className="rl-settings-head"><span><Icon name="sliders" size={20}/></span><div><strong>Tham số phiên</strong><small>Cấu hình sẽ được chụp cùng lần chạy.</small></div><Icon name="chevron" size={17}/></summary>
        <div className="rl-accordion-body"><label className="rl-input-label" htmlFor="rl-warning-distance">Khoảng cảnh báo trước (m)</label><input id="rl-warning-distance" className="rl-settings-select" disabled={sessionSettingsLocked} type="number" min="50" max="2000" step="50" value={config.warningDistance} onChange={(e)=>setConfig(c=>({...c,warningDistance:Math.max(50,Math.min(2000,Number(e.target.value)||300))}))}/><small className="rl-settings-help">300 m là giá trị demo khởi đầu, chưa hiệu chuẩn hiện trường.</small><label className="rl-input-label" htmlFor="rl-gps-accuracy">Ngưỡng accuracy DEVICE (m)</label><input id="rl-gps-accuracy" className="rl-settings-select" disabled={sessionSettingsLocked} type="number" min="5" max="200" placeholder="Chưa chốt" value={config.gpsAccuracyLimit ?? ""} onChange={(e)=>setConfig(c=>({...c,gpsAccuracyLimit:e.target.value===""?null:Math.max(5,Math.min(200,Number(e.target.value)||5))}))}/><label className="rl-input-label" htmlFor="rl-gps-age">Tuổi mẫu GPS tối đa (giây)</label><input id="rl-gps-age" className="rl-settings-select" disabled={sessionSettingsLocked} type="number" min="3" max="120" placeholder="Chưa chốt" value={config.gpsMaxAge ?? ""} onChange={(e)=>setConfig(c=>({...c,gpsMaxAge:e.target.value===""?null:Math.max(3,Math.min(120,Number(e.target.value)||3))}))}/><label className="rl-input-label" htmlFor="rl-yen-k">Số ứng viên Yen (tối đa 3)</label><select id="rl-yen-k" className="rl-settings-select" disabled={sessionSettingsLocked} value={config.yenK} onChange={(e)=>setConfig(c=>({...c,yenK:Math.min(3,Math.max(1,Number(e.target.value)||3))}))}><option value="1">1</option><option value="2">2</option><option value="3">3</option></select><label className="rl-input-label" htmlFor="rl-sim-interval">Chu kỳ mô phỏng (ms)</label><input id="rl-sim-interval" className="rl-settings-select" disabled={sessionSettingsLocked} type="number" min="200" max="5000" step="100" value={config.simulatedInterval} onChange={(e)=>setConfig(c=>({...c,simulatedInterval:Math.max(200,Math.min(5000,Number(e.target.value)||900))}))}/><label className="rl-input-label" htmlFor="rl-sim-step">Bước tiến trình Preview (%)</label><input id="rl-sim-step" className="rl-settings-select" disabled={sessionSettingsLocked} type="number" min="0.5" max="10" step="0.5" value={config.simulatedStep} onChange={(e)=>setConfig(c=>({...c,simulatedStep:Math.max(0.5,Math.min(10,Number(e.target.value)||2.5))}))}/><label className="rl-input-label" htmlFor="rl-connected-sim-duration">Thời lượng mô phỏng Connected (giây)</label><select id="rl-connected-sim-duration" className="rl-settings-select" disabled={sessionSettingsLocked} value={config.connectedSimulatedDurationSeconds} onChange={(e)=>setConfig(c=>({...c,connectedSimulatedDurationSeconds:Number(e.target.value)}))}>{[10,11,12,13,14,15].map((seconds)=><option key={seconds} value={seconds}>{seconds} giây</option>)}</select><small className="rl-settings-help">Chỉ tăng tốc GPS mô phỏng; GPS điện thoại vẫn nhận vị trí theo thiết bị. Việc ghi và map-match từng mẫu vẫn cần thời gian xử lý.</small><label className="rl-input-label" htmlFor="rl-jaccard">Ngưỡng lọc trùng Jaccard (0–1)</label><input id="rl-jaccard" className="rl-settings-select" disabled={sessionSettingsLocked} type="number" min="0" max="1" step="0.01" placeholder="Chưa chốt sau thử nghiệm" value={config.jaccardThreshold ?? ""} onChange={(e)=>setConfig(c=>({...c,jaccardThreshold:e.target.value===""?null:Math.max(0,Math.min(1,Number(e.target.value)))}))}/><p className="rl-settings-help">Connected Mode vẫn dùng CONFIG_SET và PARAMETER_SNAPSHOT từ backend cho map-match/cảnh báo. Thời lượng trên chỉ điều chỉnh phát lại GPS mô phỏng trong Driver; GPS thật không bị tăng tốc.</p></div>
      </details>
      <div className="rl-settings-card"><div className="rl-settings-head"><span><Icon name="locate" size={20}/></span><div><strong>Quyền vị trí</strong><small>Chỉ thu thập GPS DEVICE trong Session đang chạy.</small></div></div><p className="rl-settings-help">Khi kết thúc hoặc tạm dừng phiên, ứng dụng dừng nhận mẫu GPS. Không thu thập danh tính tài xế.</p></div>
      <div className="rl-settings-card"><div className="rl-settings-head"><span><Icon name="map" size={20}/></span><div><strong>Thông tin bản đồ</strong><small>© OpenStreetMap contributors</small></div></div><p className="rl-settings-help">Thông tin lịch sử không khẳng định tình trạng đường hiện tại, không biến cạnh lịch sử thành đóng/hạn chế.</p></div>
      <BottomNav active="settings" onHome={goHome} onHistory={goHistory} onSettings={goSettings} language={language}/>
    </>
    );
  };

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


export default App;
