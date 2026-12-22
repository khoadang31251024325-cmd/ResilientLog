import asyncio
import os
import json
import logging
import heapq
import math
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from collections import defaultdict
from itertools import count

import psycopg2
from psycopg2.extras import Json
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from typing import Any, Literal
from dotenv import load_dotenv

load_dotenv()

APP_TITLE = "ResilientLog API"
APP_VERSION = "0.3.0"
GRAPH_VERSION = os.getenv("GRAPH_VERSION", "OSM_BinhTan_20261207")
DEFAULT_CONFIG_VERSION = os.getenv("DEFAULT_CONFIG_VERSION", "RL_CONFIG_MVP_1")
DEFAULT_MAPMATCH_RULE_VERSION = os.getenv("DEFAULT_MAPMATCH_RULE_VERSION", "RL_MAPMATCH_MVP_1")

@asynccontextmanager
async def lifespan(_app):
    cleanup_task = asyncio.create_task(_auto_pause_overdue_loop())
    try:
        yield
    finally:
        cleanup_task.cancel()
        try:
            await cleanup_task
        except asyncio.CancelledError:
            pass


app = FastAPI(title=APP_TITLE, version=APP_VERSION, lifespan=lifespan)

origins = [x.strip() for x in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",")]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_connection():
    try:
        return psycopg2.connect(
            host=os.getenv("DB_HOST", "localhost"),
            port=int(os.getenv("DB_PORT", "5432")),
            dbname=os.getenv("DB_NAME", "resilientlog"),
            user=os.getenv("DB_USER", "postgres"),
            password=os.getenv("DB_PASSWORD", ""),
            connect_timeout=5,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Cannot connect to PostgreSQL. Check .env settings. ({type(exc).__name__})",
        )


def pause_overdue_running_sessions():
    """Atomically pause Sessions that have remained RUNNING for at least 12 hours."""
    conn = get_connection()
    paused_count = 0
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    '''SELECT ds."Session_ID", ds."GPS_Source_Type", ds."Graph_Version",
                              ds."Config_Version", running."Event_Timestamp" AS running_since
                       FROM public."DELIVERY_SESSION" ds
                       JOIN LATERAL (
                           SELECT st."Event_Timestamp"
                           FROM public."SESSION_STATUS_TRANSITION_LOG" st
                           WHERE st."Session_ID"=ds."Session_ID"
                             AND st."New_Status"='RUNNING'
                           ORDER BY st."Event_Timestamp" DESC, st."Transition_ID" DESC
                           LIMIT 1
                       ) running ON TRUE
                       WHERE ds."Session_Status"='RUNNING'
                         AND running."Event_Timestamp" <= CURRENT_TIMESTAMP - INTERVAL '12 hours'
                       FOR UPDATE OF ds SKIP LOCKED'''
                )
                overdue = cur.fetchall()
                for session_id, gps_source, graph_version, config_version, _running_since in overdue:
                    cur.execute(
                        '''UPDATE public."DELIVERY_SESSION"
                           SET "Session_Status"='PAUSED'
                           WHERE "Session_ID"=%s AND "Session_Status"='RUNNING'
                           RETURNING "Session_ID"''',
                        (session_id,),
                    )
                    if not cur.fetchone():
                        continue
                    transition_id = "TRN-" + uuid.uuid4().hex[:20].upper()
                    cur.execute(
                        '''INSERT INTO public."SESSION_STATUS_TRANSITION_LOG" (
                               "Transition_ID", "Session_ID", "Previous_Status", "New_Status",
                               "Source_Event", "Reason", "Event_Timestamp", "Elapsed_ms",
                               "Graph_Version", "Config_Version"
                           ) VALUES (%s, %s, 'RUNNING', 'PAUSED', 'AUTO_PAUSED_12H', %s,
                                     CURRENT_TIMESTAMP, NULL, %s, %s)''',
                        (transition_id, session_id,
                         "Automatically paused after remaining RUNNING for 12 hours.",
                         graph_version, config_version),
                    )
                    paused_count += 1
        return paused_count
    finally:
        conn.close()


async def _auto_pause_overdue_loop():
    while True:
        try:
            paused_count = await asyncio.to_thread(pause_overdue_running_sessions)
            if paused_count:
                logging.getLogger(__name__).warning(
                    "Automatically paused %s Session(s) that exceeded the 12-hour RUNNING limit.",
                    paused_count,
                )
        except asyncio.CancelledError:
            raise
        except Exception:
            logging.getLogger(__name__).exception("Automatic 12-hour Session pause check failed.")
        await asyncio.sleep(60)

def require_fixed_graph():
    # Routing is blocked until the imported Graph_Version passes QA.
    conn = get_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT "Status"
                FROM public."GRAPH_VERSION"
                WHERE "Graph_Version" = %s
                ''',
                (GRAPH_VERSION,),
            )
            row = cur.fetchone()
        if not row:
            raise HTTPException(
                status_code=409,
                detail=f"GRAPH_VERSION '{GRAPH_VERSION}' is not registered.",
            )
        if row[0] != "FIXED":
            raise HTTPException(
                status_code=409,
                detail=f"Routing is disabled: GRAPH_VERSION '{GRAPH_VERSION}' is '{row[0]}'. QA must set Status='FIXED' before route calculation.",
            )
    finally:
        conn.close()


def load_graph():
    """Load directed OSM edges. Never synthesize reverse edges."""
    conn = get_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT "Edge_ID", "From_Node_ID", "To_Node_ID", "Length_m"
                FROM public."OSM_EDGE"
                WHERE "Graph_Version" = %s
                ORDER BY "Edge_ID"
                ''',
                (GRAPH_VERSION,),
            )
            rows = cur.fetchall()
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Could not read OSM_EDGE for graph version {GRAPH_VERSION}: {type(exc).__name__}",
        )
    finally:
        conn.close()

    graph = defaultdict(list)
    edge_weights = {}
    for edge_id, from_node, to_node, length in rows:
        weight = float(length)
        if weight > 0:
            from_node = int(from_node)
            to_node = int(to_node)
            graph[from_node].append((to_node, weight, edge_id))
            edge_weights[edge_id] = weight

    return graph, len(rows), edge_weights


def run_dijkstra(graph, start, target, banned_nodes=None, banned_edges=None):
    """Dijkstra on a directed graph, optionally excluding nodes/edges (Yen spur search)."""
    banned_nodes = banned_nodes or set()
    banned_edges = banned_edges or set()

    if start in banned_nodes or target in banned_nodes:
        return None

    distances = {start: 0.0}
    previous = {}
    queue = [(0.0, start)]

    while queue:
        current_distance, current_node = heapq.heappop(queue)
        if current_distance > distances.get(current_node, float("inf")):
            continue
        if current_node == target:
            break

        for next_node, weight, edge_id in graph.get(current_node, []):
            if edge_id in banned_edges or next_node in banned_nodes:
                continue
            candidate = current_distance + weight
            if candidate < distances.get(next_node, float("inf")):
                distances[next_node] = candidate
                previous[next_node] = (current_node, edge_id)
                heapq.heappush(queue, (candidate, next_node))

    if target not in distances:
        return None

    nodes = [target]
    edges = []
    current = target
    while current != start:
        parent, edge_id = previous[current]
        edges.append(edge_id)
        nodes.append(parent)
        current = parent
    nodes.reverse()
    edges.reverse()

    return {
        # Keep full precision internally; round only when formatting the API response.
        "distance_m": distances[target],
        "nodes": nodes,
        "edges": edges,
    }


def path_signature(path):
    # Edge IDs uniquely identify the directed edge sequence in this imported graph.
    return tuple(path["edges"])


def path_overlap_metrics(left_path, right_path, edge_weights):
    """Compare edge-set overlap and shared route length, including a partial first edge."""
    def edge_lengths(path):
        residual = max(0.0, float(path.get("residual_length_m", 0.0) or 0.0))
        result = {}
        for index, edge_id in enumerate(path.get("edges", [])):
            length = residual if index == 0 and residual > 0 else float(edge_weights.get(edge_id, 0.0))
            result[edge_id] = max(0.0, length)
        return result

    left = edge_lengths(left_path)
    right = edge_lengths(right_path)
    shared_edges = left.keys() & right.keys()
    union_count = len(left.keys() | right.keys())
    jaccard = len(shared_edges) / union_count if union_count else 1.0
    left_length = sum(left.values())
    right_length = sum(right.values())
    shorter_length = min(left_length, right_length)
    shared_length = sum(min(left[edge_id], right[edge_id]) for edge_id in shared_edges)
    shared_distance_ratio = shared_length / shorter_length if shorter_length > 0 else 1.0
    return {
        "jaccard": jaccard,
        "shared_distance_ratio": min(1.0, max(0.0, shared_distance_ratio)),
    }


def run_yen(graph, edge_weights, start, target, k):
    """Yen's algorithm for up to k loopless shortest directed paths."""
    first_path = run_dijkstra(graph, start, target)
    if first_path is None:
        return []

    accepted = [first_path]
    accepted_signatures = {path_signature(first_path)}
    candidate_heap = []
    candidate_signatures = set()
    sequence = count()

    for _ in range(1, k):
        previous_path = accepted[-1]
        previous_nodes = previous_path["nodes"]
        previous_edges = previous_path["edges"]

        for spur_index in range(len(previous_nodes) - 1):
            root_nodes = previous_nodes[: spur_index + 1]
            root_edges = previous_edges[:spur_index]
            spur_node = root_nodes[-1]

            banned_edges = set()
            for accepted_path in accepted:
                accepted_nodes = accepted_path["nodes"]
                accepted_edges = accepted_path["edges"]
                if (
                    len(accepted_nodes) > spur_index
                    and accepted_nodes[: spur_index + 1] == root_nodes
                    and len(accepted_edges) > spur_index
                ):
                    banned_edges.add(accepted_edges[spur_index])

            banned_nodes = set(root_nodes[:-1])
            spur_path = run_dijkstra(
                graph,
                spur_node,
                target,
                banned_nodes=banned_nodes,
                banned_edges=banned_edges,
            )
            if spur_path is None:
                continue

            total_nodes = root_nodes[:-1] + spur_path["nodes"]
            total_edges = root_edges + spur_path["edges"]
            signature = tuple(total_edges)

            if signature in accepted_signatures or signature in candidate_signatures:
                continue

            root_distance = sum(edge_weights.get(edge_id, 0.0) for edge_id in root_edges)
            total_distance = round(root_distance + spur_path["distance_m"], 2)
            candidate = {
                "distance_m": total_distance,
                "nodes": total_nodes,
                "edges": total_edges,
            }
            heapq.heappush(candidate_heap, (total_distance, next(sequence), candidate))
            candidate_signatures.add(signature)

        if not candidate_heap:
            break

        _, _, next_path = heapq.heappop(candidate_heap)
        accepted.append(next_path)
        accepted_signatures.add(path_signature(next_path))

    return accepted


class RouteRequest(BaseModel):
    origin_node_id: int = Field(..., description="OSM origin node ID")
    destination_node_id: int = Field(..., description="OSM destination node ID")


class KShortestPathRequest(RouteRequest):
    k: int = Field(3, ge=1, le=5, description="Number of alternative routes to return (1-5)")


class OriginGPSRequest(BaseModel):
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    accuracy: float | None = Field(default=None, ge=0)
    timestamp: datetime


class OriginResolveRequest(BaseModel):
    model_config = {"populate_by_name": True, "extra": "forbid"}
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    accuracy: float | None = Field(default=None, ge=0)


class CoordinateResolveRequest(BaseModel):
    model_config = {"populate_by_name": True, "extra": "forbid"}
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)


class SessionEndpointResolutionRequest(BaseModel):
    model_config = {"populate_by_name": True, "extra": "forbid"}
    label: str = Field(..., min_length=1, max_length=160)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    matched_node_id: int = Field(..., alias="matchedNodeId", gt=0)
    snap_distance_m: float | None = Field(default=None, alias="snapDistanceM", ge=0)
    resolution_method: Literal["NAMED_GATE", "MAP_COORDINATE", "DEVICE_GPS", "CATALOG_NODE"] = Field(..., alias="resolutionMethod")
    source_url: str | None = Field(default=None, alias="sourceUrl", max_length=2000)


class EnsureSessionRequest(BaseModel):
    model_config = {"populate_by_name": True, "extra": "forbid"}

    session_id: str = Field(..., alias="sessionId", min_length=1, max_length=20)
    origin_node_id: int = Field(..., alias="originNodeId", gt=0)
    destination_node_id: int = Field(..., alias="destinationNodeId", gt=0)
    od_version: int = Field(1, alias="odVersion", ge=1)
    scenario_id: str = Field(..., alias="scenarioId", min_length=1, max_length=20)
    vehicle_type: str | None = Field(default=None, alias="vehicleType", max_length=20)
    cargo_group: str | None = Field(default=None, alias="cargoGroup", max_length=20)
    origin_selection_method: Literal["DEVICE_GPS", "MAP_MANUAL"] = Field(..., alias="originSelectionMethod")
    origin_gps: OriginGPSRequest | None = Field(default=None, alias="originGps")
    origin_endpoint: SessionEndpointResolutionRequest | None = Field(default=None, alias="originEndpoint")
    destination_endpoint: SessionEndpointResolutionRequest | None = Field(default=None, alias="destinationEndpoint")
    dataset_version: str = Field(..., alias="datasetVersion", min_length=1, max_length=30)


class UpdateSessionODRequest(BaseModel):
    model_config = {"populate_by_name": True, "extra": "forbid"}

    session_id: str = Field(..., alias="sessionId", min_length=1, max_length=20)
    origin_node_id: int = Field(..., alias="originNodeId", gt=0)
    destination_node_id: int = Field(..., alias="destinationNodeId", gt=0)
    od_version: int = Field(..., alias="odVersion", ge=2)
    origin_selection_method: Literal["DEVICE_GPS", "MAP_MANUAL"] = Field(..., alias="originSelectionMethod")
    origin_gps: OriginGPSRequest | None = Field(default=None, alias="originGps")
    origin_endpoint: SessionEndpointResolutionRequest = Field(..., alias="originEndpoint")
    destination_endpoint: SessionEndpointResolutionRequest = Field(..., alias="destinationEndpoint")


class ResolveConfigRequest(BaseModel):
    model_config = {"populate_by_name": True, "extra": "forbid"}

    session_id: str = Field(..., alias="sessionId", min_length=1, max_length=20)
    requested_config: dict[str, object] = Field(default_factory=dict, alias="requestedConfig")
    dataset_version: str = Field(..., alias="datasetVersion", min_length=1, max_length=30)
    scenario_id: str = Field(..., alias="scenarioId", min_length=1, max_length=20)
    origin_node_id: int = Field(..., alias="originNodeId", gt=0)
    destination_node_id: int = Field(..., alias="destinationNodeId", gt=0)


class StartSessionTrackingRequest(BaseModel):
    model_config = {"populate_by_name": True, "extra": "forbid"}
    gps_source_type: Literal["DEVICE", "SIMULATED"] = Field(..., alias="gpsSourceType")


class GpsSamplePayload(BaseModel):
    model_config = {"populate_by_name": True, "extra": "allow"}
    step_no: int = Field(..., alias="Step_No", ge=1)
    source_type: Literal["DEVICE", "SIMULATED"] = Field(..., alias="Source_Type")
    sample_timestamp: datetime = Field(..., alias="Sample_Timestamp")
    latitude: float = Field(..., alias="Latitude", ge=-90, le=90)
    longitude: float = Field(..., alias="Longitude", ge=-180, le=180)
    accuracy_m: float | None = Field(default=None, alias="Accuracy_m", ge=0)
    received_at: datetime = Field(..., alias="Received_At")
    gps_sim_timestamp: datetime | None = Field(default=None, alias="GPS_Sim_Timestamp")
    gps_sim_lat: float | None = Field(default=None, alias="GPS_Sim_Lat", ge=-90, le=90)
    gps_sim_lon: float | None = Field(default=None, alias="GPS_Sim_Lon", ge=-180, le=180)


class MapMatchGpsRequest(BaseModel):
    model_config = {"populate_by_name": True, "extra": "forbid"}
    session_id: str = Field(..., alias="sessionId", min_length=1, max_length=20)
    active_route_id: str = Field(..., alias="activeRouteId", min_length=1, max_length=30)
    graph_version: str = Field(..., alias="graphVersion", min_length=1, max_length=30)
    config_version: str | None = Field(default=None, alias="configVersion", max_length=30)
    parameter_snapshot_id: str | None = Field(default=None, alias="parameterSnapshotId", max_length=30)
    sample: GpsSamplePayload
    config: dict[str, object] = Field(default_factory=dict)


class HistoricalExposureRequest(BaseModel):
    model_config = {"populate_by_name": True, "extra": "allow"}
    session_id: str = Field(..., alias="sessionId", min_length=1, max_length=20)
    route_id: str = Field(..., alias="routeId", min_length=1, max_length=30)
    graph_version: str = Field(..., alias="graphVersion", min_length=1, max_length=30)
    dataset_version: str = Field(..., alias="datasetVersion", min_length=1, max_length=30)


class HistoricalEvaluationRequest(BaseModel):
    model_config = {"populate_by_name": True, "extra": "allow"}
    session_id: str = Field(..., alias="sessionId", min_length=1, max_length=20)
    gps_sample_id: str = Field(..., alias="gpsSampleId", min_length=1, max_length=30)
    route_id: str = Field(..., alias="routeId", min_length=1, max_length=30)
    warning_distance: float = Field(..., alias="warningDistance", ge=0, le=10000)


class HistoricalEligibilityRequest(BaseModel):
    model_config = {"populate_by_name": True, "extra": "allow"}
    scenario_id: str = Field(..., alias="scenarioId", min_length=1, max_length=20)
    graph_version: str = Field(..., alias="graphVersion", min_length=1, max_length=30)
    dataset_version: str = Field(..., alias="datasetVersion", min_length=1, max_length=30)
    config_version: str = Field(..., alias="configVersion", min_length=1, max_length=30)
    map_match_rule_version: str = Field(..., alias="mapMatchRuleVersion", min_length=1, max_length=30)


class RerouteOptionsRequest(BaseModel):
    model_config = {"populate_by_name": True, "extra": "allow"}
    algorithm: Literal["YEN"] = "YEN"
    k: int = Field(3, ge=1, le=5)
    origin_current_position: dict[str, Any] = Field(..., alias="originCurrentPosition")
    destination_node_id: int = Field(..., alias="destinationNodeId", gt=0)
    graph_version: str = Field(..., alias="graphVersion", min_length=1, max_length=30)
    eligible_historical_edge_ids: list[str] = Field(default_factory=list, alias="eligibleHistoricalEdgeIds")
    avoidance_historical_edge_ids: list[str] = Field(default_factory=list, alias="avoidanceHistoricalEdgeIds")
    reroute_trigger_id: str | None = Field(default=None, alias="rerouteTriggerId", max_length=30)
    config_version: str = Field(..., alias="configVersion", min_length=1, max_length=30)
    config: dict[str, Any] = Field(default_factory=dict)


class RouteDecisionRequest(BaseModel):
    model_config = {"populate_by_name": True, "extra": "allow"}
    decision: Literal["KEEP", "SWITCH"]
    selected_route_id: str | None = Field(default=None, alias="selectedRouteId", max_length=30)
    active_route_id: str = Field(..., alias="activeRouteId", min_length=1, max_length=30)
    snapshot_id: str = Field(..., alias="snapshotId", min_length=1, max_length=30)
    source_gps_sample_id: str = Field(..., alias="sourceGpsSampleId", min_length=1, max_length=30)
    reroute_run_id: str = Field(..., alias="rerouteRunId", min_length=1, max_length=30)
    parameter_snapshot_id: str = Field(..., alias="parameterSnapshotId", min_length=1, max_length=30)
    config_version: str = Field(..., alias="configVersion", min_length=1, max_length=30)


class TransitionSessionRequest(BaseModel):
    model_config = {"populate_by_name": True, "extra": "forbid"}
    expected_previous_status: Literal["RUNNING", "PAUSED"] = Field(..., alias="expectedPreviousStatus")
    new_status: Literal["RUNNING", "PAUSED", "COMPLETED"] = Field(..., alias="newStatus")
    source_event: str = Field("SESSION_STATUS_CHANGED", alias="sourceEvent", min_length=1, max_length=60)
    reason: str | None = None
    gps_source_type: Literal["DEVICE", "SIMULATED"] | None = Field(default=None, alias="gpsSourceType")
    graph_version: str = Field(..., alias="graphVersion", min_length=1, max_length=30)
    config_version: str = Field(..., alias="configVersion", min_length=1, max_length=30)


@app.get("/")
def root():
    return {"service": APP_TITLE, "status": "running", "docs": "/docs"}


@app.get("/health")
def health():
    conn = get_connection()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT current_database(), current_schema()")
            db_name, schema_name = cur.fetchone()
        return {
            "status": "ok",
            "database": db_name,
            "schema": schema_name,
            "graph_version": GRAPH_VERSION,
        }
    finally:
        conn.close()


@app.post("/api/locations/resolve-origin")
def resolve_origin_from_gps(request: OriginResolveRequest):
    """Snap an initial GPS fix to one nearby OSM node; reject distant or ambiguous fixes."""
    require_fixed_graph()
    # A modest urban-GPS allowance: Android accuracy is a 68% confidence radius,
    # and urban map-matching research commonly evaluates envelopes around 70 m.
    # Keep this tighter than a broad road search to reduce parallel-road mis-snaps.
    max_snap_distance_m = 75.0
    latitude_delta = max_snap_distance_m / 110_574.0
    longitude_scale = max(0.2, abs(math.cos(math.radians(request.latitude))))
    longitude_delta = max_snap_distance_m / (111_320.0 * longitude_scale)
    point = f"SRID=4326;POINT({request.longitude} {request.latitude})"
    conn = get_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''SELECT n."Node_ID", n."Latitude", n."Longitude",
                          ST_Distance(
                              ST_SetSRID(ST_MakePoint(n."Longitude",n."Latitude"),4326)::geography,
                              ST_GeomFromEWKT(%s)::geography
                          ) AS distance_m
                   FROM public."OSM_NODE" n
                   WHERE n."Graph_Version"=%s
                     AND n."Latitude" BETWEEN %s AND %s
                     AND n."Longitude" BETWEEN %s AND %s
                     AND EXISTS (
                         SELECT 1 FROM public."OSM_EDGE" e
                         WHERE e."Graph_Version"=n."Graph_Version"
                           AND (e."From_Node_ID"=n."Node_ID" OR e."To_Node_ID"=n."Node_ID")
                     )
                   ORDER BY distance_m, n."Node_ID"
                   LIMIT 2''',
                (point, GRAPH_VERSION,
                 request.latitude-latitude_delta, request.latitude+latitude_delta,
                 request.longitude-longitude_delta, request.longitude+longitude_delta),
            )
            candidates = cur.fetchall()
        if not candidates or float(candidates[0][3]) > max_snap_distance_m:
            return {
                "verified": False, "unique": False, "nodeId": None,
                "snapDistanceM": float(candidates[0][3]) if candidates else None,
                "maxSnapDistanceM": max_snap_distance_m,
                "reason": "NO_OSM_NODE_WITHIN_50M",
            }
        unique = len(candidates) == 1 or float(candidates[1][3])-float(candidates[0][3]) > 1.0
        if not unique:
            return {
                "verified": False, "unique": False, "nodeId": None,
                "snapDistanceM": float(candidates[0][3]),
                "maxSnapDistanceM": max_snap_distance_m,
                "reason": "AMBIGUOUS_NEAREST_OSM_NODE",
            }
        node_id, _, _, distance_m = candidates[0]
        return {
            "verified": True, "unique": True, "nodeId": int(node_id),
            "label": f"OSM Node {node_id}", "area": "Bình Tân",
            "snapDistanceM": round(float(distance_m), 2),
            "gpsAccuracyM": request.accuracy,
            "maxSnapDistanceM": max_snap_distance_m,
            "graphVersion": GRAPH_VERSION,
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not resolve GPS origin against OSM_NODE ({type(exc).__name__}).")
    finally:
        conn.close()


@app.post("/api/locations/resolve-coordinate")
def resolve_coordinate_to_graph_node(request: CoordinateResolveRequest):
    """Resolve a user-picked map coordinate to a nearby routable OSM node."""
    require_fixed_graph()
    max_snap_distance_m = 50.0
    latitude_delta = max_snap_distance_m / 110_574.0
    longitude_scale = max(0.2, abs(math.cos(math.radians(request.latitude))))
    longitude_delta = max_snap_distance_m / (111_320.0 * longitude_scale)
    point = f"SRID=4326;POINT({request.longitude} {request.latitude})"
    conn = get_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''SELECT n."Node_ID", n."Latitude", n."Longitude",
                          ST_Distance(
                              ST_SetSRID(ST_MakePoint(n."Longitude",n."Latitude"),4326)::geography,
                              ST_GeomFromEWKT(%s)::geography
                          ) AS distance_m,
                          (SELECT COUNT(*) FROM public."OSM_EDGE" e
                           WHERE e."Graph_Version"=n."Graph_Version"
                             AND (e."From_Node_ID"=n."Node_ID" OR e."To_Node_ID"=n."Node_ID")) AS edge_degree
                   FROM public."OSM_NODE" n
                   WHERE n."Graph_Version"=%s
                     AND n."Latitude" BETWEEN %s AND %s
                     AND n."Longitude" BETWEEN %s AND %s
                   ORDER BY distance_m, n."Node_ID"
                   LIMIT 2''',
                (point, GRAPH_VERSION,
                 request.latitude-latitude_delta, request.latitude+latitude_delta,
                 request.longitude-longitude_delta, request.longitude+longitude_delta),
            )
            candidates = cur.fetchall()
        candidates = [row for row in candidates if int(row[4]) > 0]
        if not candidates or float(candidates[0][3]) > max_snap_distance_m:
            return {
                "verified": False, "unique": False, "nodeId": None,
                "snapDistanceM": float(candidates[0][3]) if candidates else None,
                "maxSnapDistanceM": max_snap_distance_m,
                "reason": "NO_ROUTABLE_OSM_NODE_WITHIN_50M",
            }
        unique = len(candidates) == 1 or float(candidates[1][3])-float(candidates[0][3]) > 1.0
        if not unique:
            return {
                "verified": False, "unique": False, "nodeId": None,
                "snapDistanceM": float(candidates[0][3]),
                "maxSnapDistanceM": max_snap_distance_m,
                "reason": "AMBIGUOUS_NEAREST_OSM_NODE",
            }
        node_id, node_lat, node_lon, distance_m, degree = candidates[0]
        return {
            "verified": True, "unique": True, "nodeId": int(node_id),
            "nodeLatitude": float(node_lat), "nodeLongitude": float(node_lon),
            "snapDistanceM": round(float(distance_m), 2),
            "maxSnapDistanceM": max_snap_distance_m,
            "edgeDegree": int(degree), "graphVersion": GRAPH_VERSION,
            "routingNote": "Route endpoints use the matched OSM node; the entered coordinate is an access-point approximation.",
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not resolve map coordinate against OSM_NODE ({type(exc).__name__}).")
    finally:
        conn.close()


@app.get("/api/locations/od-candidates")
def get_od_place_candidates():
    require_fixed_graph()
    conn = get_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''SELECT "Place_ID", "Catalog_Version", "Place_Name", "Access_Name",
                          "Latitude", "Longitude", "Graph_Version", "Matched_Node_ID",
                          "Snap_Distance_m", "Access_Mode", "Source_URL",
                          "Secondary_Source_URL", "Map_Review_Status", "Field_Verification_Status", "Review_Note"
                   FROM public."OD_PLACE_CANDIDATE"
                   WHERE "Routing_Enabled"=TRUE AND "Graph_Version"=%s
                   ORDER BY "Place_Name", "Place_ID"''',
                (GRAPH_VERSION,),
            )
            rows = cur.fetchall()
        items = [{
            "placeId": row[0], "catalogVersion": row[1], "name": row[2], "accessName": row[3],
            "latitude": float(row[4]), "longitude": float(row[5]), "graphVersion": row[6],
            "nodeId": str(row[7]), "snapDistanceM": float(row[8]), "accessMode": row[9],
            "sourceUrl": row[10], "secondarySourceUrl": row[11], "mapReviewStatus": row[12],
            "fieldVerificationStatus": row[13], "reviewNote": row[14],
        } for row in rows]
        return {"items": items, "count": len(items), "graphVersion": GRAPH_VERSION, "catalogVersion": "OD_CATALOG_V1"}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not read OD place catalog ({type(exc).__name__}).")
    finally:
        conn.close()


def validate_named_gate_access(cur, endpoint, endpoint_role: str, vehicle_type: str | None, graph_version: str):
    """Reject a named access point when its catalog access mode excludes this vehicle."""
    if endpoint is None or endpoint.resolution_method != "NAMED_GATE":
        return

    effective_vehicle = str(vehicle_type or "MOTORBIKE").strip().upper()
    cur.execute(
        '''SELECT "Place_Name", "Access_Name", "Access_Mode"
           FROM public."OD_PLACE_CANDIDATE"
           WHERE "Graph_Version"=%s AND "Matched_Node_ID"=%s AND "Source_URL"=%s
             AND "Routing_Enabled"=TRUE AND "Map_Review_Status"='MAP_SOURCE_REVIEWED'
           ORDER BY "Place_ID"
           LIMIT 1''',
        (graph_version, endpoint.matched_node_id, endpoint.source_url),
    )
    candidate = cur.fetchone()
    if not candidate:
        raise HTTPException(
            status_code=422,
            detail=f"{endpoint_role} named gate is not an enabled, map-reviewed access point in the active graph.",
        )

    place_name, access_name, raw_access_mode = candidate
    access_mode = str(raw_access_mode or "").strip().upper()
    if access_mode not in ("ALL", effective_vehicle):
        vehicle_names = {"MOTORBIKE": "xe máy", "CAR": "ô tô", "VAN": "xe van"}
        allowed_names = vehicle_names.get(access_mode, access_mode or "chưa xác định")
        requested_name = vehicle_names.get(effective_vehicle, effective_vehicle)
        raise HTTPException(
            status_code=422,
            detail=(f"Không thể dùng {place_name} · {access_name}: điểm này chỉ dành cho {allowed_names}, "
                    f"không phù hợp với {requested_name}. Hãy chọn điểm khác."),
        )


@app.get("/api/reference/session-options")
def get_session_reference_options():
    """Expose only active, database-backed session metadata supported by the Driver MVP."""
    conn = get_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''SELECT "Vehicle_Type_Code", "Vehicle_Type_Name"
                   FROM public."VEHICLE_TYPE"
                   WHERE "Is_Active"=TRUE AND "Vehicle_Type_Code"='MOTORBIKE'
                   ORDER BY "Vehicle_Type_Name", "Vehicle_Type_Code"'''
            )
            vehicle_types = [{"code": row[0], "label": row[1]} for row in cur.fetchall()]
            cur.execute(
                '''SELECT "Cargo_Group_Code", "Cargo_Group_Name"
                   FROM public."CARGO_GROUP"
                   WHERE "Is_Active"=TRUE
                   ORDER BY "Cargo_Group_Name", "Cargo_Group_Code"'''
            )
            cargo_groups = [{"code": row[0], "label": row[1]} for row in cur.fetchall()]
        return {"vehicleTypes": vehicle_types, "cargoGroups": cargo_groups}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not read session reference data ({type(exc).__name__}).")
    finally:
        conn.close()


@app.post("/api/sessions")
def ensure_session(request: EnsureSessionRequest):
    # Create-or-return is idempotent by Session_ID. A Session is NEW/PENDING
    # until the separate config-confirmation workflow transitions it to READY.
    if request.origin_node_id == request.destination_node_id:
        raise HTTPException(status_code=422, detail="Origin and destination must be different OSM nodes.")
    if bool(request.origin_endpoint) != bool(request.destination_endpoint):
        raise HTTPException(status_code=422, detail="Both originEndpoint and destinationEndpoint are required together.")
    if request.origin_endpoint and request.origin_endpoint.matched_node_id != request.origin_node_id:
        raise HTTPException(status_code=422, detail="originEndpoint.matchedNodeId must equal originNodeId.")
    if request.destination_endpoint and request.destination_endpoint.matched_node_id != request.destination_node_id:
        raise HTTPException(status_code=422, detail="destinationEndpoint.matchedNodeId must equal destinationNodeId.")
    for endpoint in (request.origin_endpoint, request.destination_endpoint):
        if endpoint and ((endpoint.latitude is None) != (endpoint.longitude is None)):
            raise HTTPException(status_code=422, detail="Endpoint latitude and longitude must both be supplied or both be null.")
        if endpoint and endpoint.resolution_method in ("NAMED_GATE", "MAP_COORDINATE", "DEVICE_GPS") and (endpoint.latitude is None or endpoint.snap_distance_m is None):
            raise HTTPException(status_code=422, detail="Named gates, map coordinates and DEVICE_GPS endpoints require their input coordinate and snap distance.")
        if endpoint and endpoint.resolution_method == "NAMED_GATE" and not endpoint.source_url:
            raise HTTPException(status_code=422, detail="NAMED_GATE endpoint requires its map source URL.")

    if request.origin_selection_method == "DEVICE_GPS":
        if request.origin_gps is None:
            raise HTTPException(status_code=422, detail="originGps is required when originSelectionMethod is DEVICE_GPS.")
        if request.origin_gps.timestamp.tzinfo is None:
            raise HTTPException(status_code=422, detail="originGps.timestamp must include a timezone.")
    elif request.origin_gps is not None:
        raise HTTPException(status_code=422, detail="originGps must be null when originSelectionMethod is MAP_MANUAL.")

    origin_gps = request.origin_gps
    gps_lat = origin_gps.latitude if origin_gps else None
    gps_lon = origin_gps.longitude if origin_gps else None
    gps_ts = origin_gps.timestamp.astimezone(timezone.utc) if origin_gps else None
    gps_accuracy = origin_gps.accuracy if origin_gps else None

    conn = get_connection()
    try:
        with conn:
            with conn.cursor() as cur:
                # DRAFT is permitted for Session creation only. Route execution
                # must be gated until graph QA promotes this graph to FIXED.
                cur.execute(
                    '''
                    SELECT "Status"
                    FROM public."GRAPH_VERSION"
                    WHERE "Graph_Version" = %s
                    ''',
                    (GRAPH_VERSION,),
                )
                graph_row = cur.fetchone()
                if not graph_row:
                    raise HTTPException(
                        status_code=409,
                        detail=f"Configured GRAPH_VERSION '{GRAPH_VERSION}' is not registered in PostgreSQL.",
                    )
                graph_status = graph_row[0]
                if graph_status not in ("DRAFT", "FIXED"):
                    raise HTTPException(
                        status_code=409,
                        detail=f"GRAPH_VERSION '{GRAPH_VERSION}' has unsupported status '{graph_status}'.",
                    )

                cur.execute(
                    '''
                    SELECT COUNT(*)
                    FROM public."OSM_NODE"
                    WHERE "Graph_Version" = %s
                      AND "Node_ID" IN (%s, %s)
                    ''',
                    (GRAPH_VERSION, request.origin_node_id, request.destination_node_id),
                )
                if cur.fetchone()[0] != 2:
                    raise HTTPException(
                        status_code=422,
                        detail="Origin_Node_ID and Destination_Node_ID must both exist in the configured Graph_Version.",
                    )

                cur.execute(
                    'SELECT 1 FROM public."DATASET_VERSION" WHERE "Dataset_Version" = %s',
                    (request.dataset_version,),
                )
                if not cur.fetchone():
                    cur.execute(
                        'SELECT "Dataset_Version" FROM public."DATASET_VERSION" ORDER BY "Dataset_Version"'
                    )
                    available = [row[0] for row in cur.fetchall()]
                    raise HTTPException(
                        status_code=409,
                        detail={
                            "code": "DATASET_VERSION_NOT_REGISTERED",
                            "received": request.dataset_version,
                            "available": available,
                            "message": "Frontend Dataset_Version does not match a DATASET_VERSION primary key. Align the version intentionally; the API will not silently map different dataset versions.",
                        },
                    )

                cur.execute(
                    'SELECT 1 FROM public."SCENARIO" WHERE "Scenario_ID" = %s',
                    (request.scenario_id,),
                )
                if not cur.fetchone():
                    raise HTTPException(status_code=422, detail=f"Unknown Scenario_ID '{request.scenario_id}'.")

                if request.vehicle_type:
                    cur.execute(
                        'SELECT 1 FROM public."VEHICLE_TYPE" WHERE "Vehicle_Type_Code" = %s',
                        (request.vehicle_type,),
                    )
                    if not cur.fetchone():
                        raise HTTPException(status_code=422, detail=f"Unknown Vehicle_Type '{request.vehicle_type}'.")

                if request.cargo_group:
                    cur.execute(
                        'SELECT 1 FROM public."CARGO_GROUP" WHERE "Cargo_Group_Code" = %s',
                        (request.cargo_group,),
                    )
                    if not cur.fetchone():
                        raise HTTPException(status_code=422, detail=f"Unknown Cargo_Group '{request.cargo_group}'.")

                cur.execute(
                    '''
                    SELECT "Config_Version", "Algorithm_Version"
                    FROM public."CONFIG_SET"
                    WHERE "Config_Version" = %s
                    ''',
                    (DEFAULT_CONFIG_VERSION,),
                )
                config_row = cur.fetchone()
                if not config_row:
                    raise HTTPException(
                        status_code=409,
                        detail=f"DEFAULT_CONFIG_VERSION '{DEFAULT_CONFIG_VERSION}' is not registered in CONFIG_SET.",
                    )
                config_version, algorithm_version = config_row

                cur.execute(
                    '''
                    SELECT 1
                    FROM public."MAPMATCH_RULE_VERSION"
                    WHERE "MapMatch_Rule_Version" = %s
                    ''',
                    (DEFAULT_MAPMATCH_RULE_VERSION,),
                )
                if not cur.fetchone():
                    raise HTTPException(
                        status_code=409,
                        detail=f"DEFAULT_MAPMATCH_RULE_VERSION '{DEFAULT_MAPMATCH_RULE_VERSION}' is not registered.",
                    )

                cur.execute(
                    '''
                    INSERT INTO public."DELIVERY_SESSION" (
                        "Session_ID", "Origin_Node_ID", "Destination_Node_ID",
                        "Graph_Version", "OD_Version", "Scenario_ID",
                        "Vehicle_Type", "Cargo_Group", "Session_Status",
                        "Confirmation_Status", "Created_At", "Confirmed_At",
                        "Dataset_Version", "MapMatch_Rule_Version",
                        "Algorithm_Version", "Config_Version",
                        "Baseline_Route_ID", "Active_Route_ID",
                        "Origin_Selection_Method", "Origin_GPS_Latitude",
                        "Origin_GPS_Longitude", "Origin_GPS_Timestamp",
                        "Origin_GPS_Accuracy_m", "GPS_Source_Type"
                    )
                    VALUES (
                        %s, %s, %s, %s, %s, %s, %s, %s,
                        'NEW', 'PENDING', CURRENT_TIMESTAMP, NULL,
                        %s, %s, %s, %s, NULL, NULL,
                        %s, %s, %s, %s, %s, NULL
                    )
                    ON CONFLICT ("Session_ID") DO NOTHING
                    RETURNING
                        "Session_ID", "Origin_Node_ID", "Destination_Node_ID",
                        "OD_Version", "Scenario_ID", "Vehicle_Type", "Cargo_Group",
                        "Session_Status", "Confirmation_Status", "Created_At",
                        "Dataset_Version", "Graph_Version", "Config_Version",
                        "Algorithm_Version", "MapMatch_Rule_Version",
                        "Origin_Selection_Method", "Origin_GPS_Latitude",
                        "Origin_GPS_Longitude", "Origin_GPS_Timestamp",
                        "Origin_GPS_Accuracy_m", "GPS_Source_Type"
                    ''',
                    (
                        request.session_id,
                        request.origin_node_id,
                        request.destination_node_id,
                        GRAPH_VERSION,
                        request.od_version,
                        request.scenario_id,
                        request.vehicle_type,
                        request.cargo_group,
                        request.dataset_version,
                        DEFAULT_MAPMATCH_RULE_VERSION,
                        algorithm_version,
                        config_version,
                        request.origin_selection_method,
                        gps_lat,
                        gps_lon,
                        gps_ts,
                        gps_accuracy,
                    ),
                )
                inserted = cur.fetchone()
                created = inserted is not None

                if created:
                    for endpoint_role, endpoint in (
                        ("ORIGIN", request.origin_endpoint),
                        ("DESTINATION", request.destination_endpoint),
                    ):
                        validate_named_gate_access(cur, endpoint, endpoint_role, request.vehicle_type, GRAPH_VERSION)

                    transition_id = "TRN-" + uuid.uuid4().hex[:20]
                    cur.execute(
                        '''
                        INSERT INTO public."SESSION_STATUS_TRANSITION_LOG" (
                            "Transition_ID", "Session_ID", "Previous_Status",
                            "New_Status", "Source_Event", "Reason",
                            "Event_Timestamp", "Elapsed_ms", "Graph_Version",
                            "Config_Version"
                        )
                        VALUES (%s, %s, NULL, 'NEW', 'SESSION_CREATED',
                                'Session created by Driver; awaiting configuration confirmation.',
                                CURRENT_TIMESTAMP, NULL, %s, %s)
                        ''',
                        (transition_id, request.session_id, GRAPH_VERSION, config_version),
                    )
                    endpoint_requests = (
                        ("ORIGIN", request.origin_endpoint, request.origin_node_id),
                        ("DESTINATION", request.destination_endpoint, request.destination_node_id),
                    )
                    for role, endpoint, node_id in endpoint_requests:
                        if endpoint is None:
                            continue
                        cur.execute(
                            '''INSERT INTO public."SESSION_ENDPOINT_RESOLUTION" (
                                   "Session_ID", "Endpoint_Role", "Endpoint_Label",
                                   "Input_Latitude", "Input_Longitude", "Matched_Node_ID",
                                   "Snap_Distance_m", "Resolution_Method", "Source_URL",
                                   "Graph_Version", "Dataset_Version"
                               ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)''',
                            (request.session_id, role, endpoint.label,
                             endpoint.latitude, endpoint.longitude, node_id,
                             endpoint.snap_distance_m, endpoint.resolution_method,
                             endpoint.source_url, GRAPH_VERSION, request.dataset_version),
                        )
                    row = inserted
                else:
                    cur.execute(
                        '''
                        SELECT
                            "Session_ID", "Origin_Node_ID", "Destination_Node_ID",
                            "OD_Version", "Scenario_ID", "Vehicle_Type", "Cargo_Group",
                            "Session_Status", "Confirmation_Status", "Created_At",
                            "Dataset_Version", "Graph_Version", "Config_Version",
                            "Algorithm_Version", "MapMatch_Rule_Version",
                            "Origin_Selection_Method", "Origin_GPS_Latitude",
                            "Origin_GPS_Longitude", "Origin_GPS_Timestamp",
                            "Origin_GPS_Accuracy_m", "GPS_Source_Type"
                        FROM public."DELIVERY_SESSION"
                        WHERE "Session_ID" = %s
                        FOR UPDATE
                        ''',
                        (request.session_id,),
                    )
                    row = cur.fetchone()
                    if not row:
                        raise HTTPException(status_code=409, detail="Session_ID conflict occurred but the existing row could not be loaded.")

                    existing = {
                        "Origin_Node_ID": row[1],
                        "Destination_Node_ID": row[2],
                        "OD_Version": row[3],
                        "Scenario_ID": row[4],
                        "Vehicle_Type": row[5],
                        "Cargo_Group": row[6],
                        "Dataset_Version": row[10],
                        "Graph_Version": row[11],
                        "Origin_Selection_Method": row[15],
                        "Origin_GPS_Latitude": row[16],
                        "Origin_GPS_Longitude": row[17],
                        "Origin_GPS_Timestamp": row[18],
                        "Origin_GPS_Accuracy_m": row[19],
                    }
                    same = (
                        existing["Origin_Node_ID"] == request.origin_node_id
                        and existing["Destination_Node_ID"] == request.destination_node_id
                        and existing["OD_Version"] == request.od_version
                        and existing["Scenario_ID"] == request.scenario_id
                        and existing["Vehicle_Type"] == request.vehicle_type
                        and existing["Cargo_Group"] == request.cargo_group
                        and existing["Dataset_Version"] == request.dataset_version
                        and existing["Graph_Version"] == GRAPH_VERSION
                        and existing["Origin_Selection_Method"] == request.origin_selection_method
                    )
                    if origin_gps:
                        saved_ts = existing["Origin_GPS_Timestamp"]
                        same = same and (
                            existing["Origin_GPS_Latitude"] is not None
                            and abs(float(existing["Origin_GPS_Latitude"]) - gps_lat) < 1e-7
                            and abs(float(existing["Origin_GPS_Longitude"]) - gps_lon) < 1e-7
                            and saved_ts is not None
                            and saved_ts.astimezone(timezone.utc) == gps_ts
                            and (
                                (existing["Origin_GPS_Accuracy_m"] is None and gps_accuracy is None)
                                or (
                                    existing["Origin_GPS_Accuracy_m"] is not None
                                    and gps_accuracy is not None
                                    and abs(float(existing["Origin_GPS_Accuracy_m"]) - gps_accuracy) < 1e-4
                                )
                            )
                        )
                    else:
                        same = same and (
                            existing["Origin_GPS_Latitude"] is None
                            and existing["Origin_GPS_Longitude"] is None
                            and existing["Origin_GPS_Timestamp"] is None
                            and existing["Origin_GPS_Accuracy_m"] is None
                        )
                    if not same:
                        raise HTTPException(
                            status_code=409,
                            detail="This Session_ID already exists with a different immutable creation payload. Use updateSessionOD for a deliberate OD change; ensureSession will not overwrite it.",
                        )
                    for role, endpoint, node_id in (
                        ("ORIGIN", request.origin_endpoint, request.origin_node_id),
                        ("DESTINATION", request.destination_endpoint, request.destination_node_id),
                    ):
                        if endpoint is None:
                            continue
                        cur.execute(
                            '''SELECT "Endpoint_Label", "Input_Latitude", "Input_Longitude",
                                      "Matched_Node_ID", "Snap_Distance_m", "Resolution_Method", "Source_URL"
                               FROM public."SESSION_ENDPOINT_RESOLUTION"
                               WHERE "Session_ID"=%s AND "Endpoint_Role"=%s''',
                            (request.session_id, role),
                        )
                        saved_endpoint = cur.fetchone()
                        expected = (endpoint.label, endpoint.latitude, endpoint.longitude,
                                    node_id, endpoint.snap_distance_m, endpoint.resolution_method,
                                    endpoint.source_url)
                        if saved_endpoint is None:
                            raise HTTPException(status_code=409, detail=f"Session endpoint {role} differs from the persisted endpoint resolution.")
                        same_endpoint = (
                            saved_endpoint[0] == expected[0]
                            and (saved_endpoint[1] is None and expected[1] is None or saved_endpoint[1] is not None and expected[1] is not None and abs(float(saved_endpoint[1])-float(expected[1])) < 1e-7)
                            and (saved_endpoint[2] is None and expected[2] is None or saved_endpoint[2] is not None and expected[2] is not None and abs(float(saved_endpoint[2])-float(expected[2])) < 1e-7)
                            and int(saved_endpoint[3]) == expected[3]
                            and (saved_endpoint[4] is None and expected[4] is None or saved_endpoint[4] is not None and expected[4] is not None and abs(float(saved_endpoint[4])-float(expected[4])) <= 0.01)
                            and saved_endpoint[5] == expected[5]
                            and saved_endpoint[6] == expected[6]
                        )
                        if not same_endpoint:
                            raise HTTPException(status_code=409, detail=f"Session endpoint {role} differs from the persisted endpoint resolution.")

                session = {
                    "Session_ID": row[0],
                    "Origin_Node_ID": int(row[1]),
                    "Destination_Node_ID": int(row[2]),
                    "OD_Version": int(row[3]),
                    "Scenario_ID": row[4],
                    "Vehicle_Type": row[5],
                    "Cargo_Group": row[6],
                    "Session_Status": row[7],
                    "Confirmation_Status": row[8],
                    "Created_At": row[9],
                    "Dataset_Version": row[10],
                    "Graph_Version": row[11],
                    "Config_Version": row[12],
                    "Algorithm_Version": row[13],
                    "MapMatch_Rule_Version": row[14],
                    "Origin_Selection_Method": row[15],
                    "Origin_GPS_Latitude": row[16],
                    "Origin_GPS_Longitude": row[17],
                    "Origin_GPS_Timestamp": row[18],
                    "Origin_GPS_Accuracy_m": row[19],
                    "GPS_Source_Type": row[20],
                }

        return {"accepted": True, "created": created, "idempotent": not created, "graph_status": graph_status, "session": session}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Could not persist DELIVERY_SESSION ({type(exc).__name__}). Check database constraints and server logs.",
        )
    finally:
        conn.close()


@app.put("/api/sessions/{session_id}/od")
def update_session_od(session_id: str, request: UpdateSessionODRequest):
    """Persist a deliberate endpoint change before GPS tracking has started."""
    if session_id != request.session_id:
        raise HTTPException(status_code=422, detail="Path Session_ID and body Session_ID do not match.")
    if request.origin_node_id == request.destination_node_id:
        raise HTTPException(status_code=422, detail="Origin and destination must be different OSM nodes.")
    if (request.origin_selection_method == "DEVICE_GPS") != (request.origin_gps is not None):
        raise HTTPException(status_code=422, detail="originGps is required only when originSelectionMethod is DEVICE_GPS.")
    if request.origin_gps and request.origin_gps.timestamp.tzinfo is None:
        raise HTTPException(status_code=422, detail="originGps.timestamp must include a timezone.")

    for role, endpoint, node_id in (
        ("ORIGIN", request.origin_endpoint, request.origin_node_id),
        ("DESTINATION", request.destination_endpoint, request.destination_node_id),
    ):
        if endpoint.matched_node_id != node_id:
            raise HTTPException(status_code=422, detail=f"{role.lower()}Endpoint.matchedNodeId must equal its Node_ID.")
        if (endpoint.latitude is None) != (endpoint.longitude is None):
            raise HTTPException(status_code=422, detail=f"{role.lower()}Endpoint coordinates must both be supplied or both be null.")
        if endpoint.resolution_method in ("NAMED_GATE", "MAP_COORDINATE", "DEVICE_GPS") and (endpoint.latitude is None or endpoint.snap_distance_m is None):
            raise HTTPException(status_code=422, detail=f"{role.lower()}Endpoint requires its input coordinate and snap distance.")
        if endpoint.resolution_method == "NAMED_GATE" and not endpoint.source_url:
            raise HTTPException(status_code=422, detail=f"{role.lower()}Endpoint requires its map source URL.")

    conn = get_connection()
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    '''SELECT "Origin_Node_ID", "Destination_Node_ID", "OD_Version",
                              "Session_Status", "Confirmation_Status", "Graph_Version",
                              "Dataset_Version", "Config_Version", "GPS_Source_Type",
                              "Origin_Selection_Method", "Vehicle_Type"
                       FROM public."DELIVERY_SESSION"
                       WHERE "Session_ID"=%s FOR UPDATE''',
                    (session_id,),
                )
                saved = cur.fetchone()
                if not saved:
                    raise HTTPException(status_code=404, detail="Session not found.")
                (old_origin, old_destination, old_od_version, old_status, old_confirmation,
                 graph_version, dataset_version, config_version, gps_source, old_selection_method,
                 vehicle_type) = saved
                if old_status not in ("NEW", "READY", "NO_ROUTE") or gps_source is not None:
                    raise HTTPException(status_code=409, detail="OD can only be changed before GPS tracking starts.")
                if old_confirmation not in ("PENDING", "CONFIRMED"):
                    raise HTTPException(status_code=409, detail="Session confirmation state does not allow an OD change.")
                if request.od_version != int(old_od_version) + 1:
                    raise HTTPException(status_code=409, detail="OD_Version must increment by exactly one.")
                cur.execute(
                    '''SELECT EXISTS (SELECT 1 FROM public."GPS_SAMPLE" WHERE "Session_ID"=%s)''',
                    (session_id,),
                )
                if cur.fetchone()[0]:
                    raise HTTPException(status_code=409, detail="OD cannot be changed after GPS samples have been recorded.")
                cur.execute(
                    '''SELECT COUNT(*) FROM public."OSM_NODE"
                       WHERE "Graph_Version"=%s AND "Node_ID" IN (%s,%s)''',
                    (graph_version, request.origin_node_id, request.destination_node_id),
                )
                if cur.fetchone()[0] != 2:
                    raise HTTPException(status_code=422, detail="Both endpoint nodes must exist in the Session graph.")

                for endpoint_role, endpoint in (
                    ("ORIGIN", request.origin_endpoint),
                    ("DESTINATION", request.destination_endpoint),
                ):
                    validate_named_gate_access(cur, endpoint, endpoint_role, vehicle_type, graph_version)

                origin_gps = request.origin_gps
                old_od_version_text = str(old_od_version)
                cur.execute(
                    '''UPDATE public."ROUTE"
                       SET "Route_Status"='INVALIDATED'
                       WHERE "Session_ID"=%s AND "OD_Version"=%s AND "Route_Status"='VALID'
                       RETURNING "Route_ID"''',
                    (session_id, old_od_version_text),
                )
                invalidated_route_ids = [row[0] for row in cur.fetchall()]
                if invalidated_route_ids:
                    # ROUTE has a live partial unique index permitting one
                    # BASELINE kind per Session_ID (regardless of OD_Version).
                    # Keep the old row and its ROUTE_EDGE history, but release
                    # the baseline slot for the newly confirmed OD.
                    cur.execute(
                        '''UPDATE public."ROUTE"
                           SET "Route_Kind"='CANDIDATE'
                           WHERE "Route_ID" = ANY(%s) AND "Route_Kind"='BASELINE' ''',
                        (invalidated_route_ids,),
                    )
                cur.execute(
                    '''UPDATE public."DELIVERY_SESSION"
                       SET "Origin_Node_ID"=%s, "Destination_Node_ID"=%s, "OD_Version"=%s,
                           "Session_Status"='NEW', "Confirmation_Status"='PENDING', "Confirmed_At"=NULL,
                           "Baseline_Route_ID"=NULL, "Active_Route_ID"=NULL,
                           "Origin_Selection_Method"=%s, "Origin_GPS_Latitude"=%s,
                           "Origin_GPS_Longitude"=%s, "Origin_GPS_Timestamp"=%s,
                           "Origin_GPS_Accuracy_m"=%s
                       WHERE "Session_ID"=%s
                       RETURNING "Session_ID", "Origin_Node_ID", "Destination_Node_ID", "OD_Version",
                                 "Session_Status", "Confirmation_Status", "Graph_Version", "Dataset_Version",
                                 "Config_Version", "Origin_Selection_Method", "Origin_GPS_Latitude",
                                 "Origin_GPS_Longitude", "Origin_GPS_Timestamp", "Origin_GPS_Accuracy_m"''',
                    (request.origin_node_id, request.destination_node_id, request.od_version,
                     request.origin_selection_method,
                     origin_gps.latitude if origin_gps else None,
                     origin_gps.longitude if origin_gps else None,
                     origin_gps.timestamp.astimezone(timezone.utc) if origin_gps else None,
                     origin_gps.accuracy if origin_gps else None, session_id),
                )
                updated = cur.fetchone()
                if not updated:
                    raise HTTPException(status_code=409, detail="Session changed concurrently; OD update was rolled back.")

                for role, endpoint, node_id in (
                    ("ORIGIN", request.origin_endpoint, request.origin_node_id),
                    ("DESTINATION", request.destination_endpoint, request.destination_node_id),
                ):
                    cur.execute(
                        '''INSERT INTO public."SESSION_ENDPOINT_RESOLUTION" (
                               "Session_ID", "Endpoint_Role", "Endpoint_Label", "Input_Latitude",
                               "Input_Longitude", "Matched_Node_ID", "Snap_Distance_m", "Resolution_Method",
                               "Source_URL", "Graph_Version", "Dataset_Version", "Resolved_At"
                           ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,CURRENT_TIMESTAMP)
                           ON CONFLICT ("Session_ID","Endpoint_Role") DO UPDATE SET
                               "Endpoint_Label"=EXCLUDED."Endpoint_Label",
                               "Input_Latitude"=EXCLUDED."Input_Latitude",
                               "Input_Longitude"=EXCLUDED."Input_Longitude",
                               "Matched_Node_ID"=EXCLUDED."Matched_Node_ID",
                               "Snap_Distance_m"=EXCLUDED."Snap_Distance_m",
                               "Resolution_Method"=EXCLUDED."Resolution_Method",
                               "Source_URL"=EXCLUDED."Source_URL",
                               "Graph_Version"=EXCLUDED."Graph_Version",
                               "Dataset_Version"=EXCLUDED."Dataset_Version",
                               "Resolved_At"=EXCLUDED."Resolved_At"''',
                        (session_id, role, endpoint.label, endpoint.latitude, endpoint.longitude,
                         node_id, endpoint.snap_distance_m, endpoint.resolution_method,
                         endpoint.source_url, graph_version, dataset_version),
                    )

                transition_id = "TRN-" + uuid.uuid4().hex[:20].upper()
                reason = (f"OD changed from {old_origin}->{old_destination} to "
                          f"{request.origin_node_id}->{request.destination_node_id}; prior routes invalidated.")
                cur.execute(
                    '''INSERT INTO public."SESSION_STATUS_TRANSITION_LOG" (
                           "Transition_ID","Session_ID","Previous_Status","New_Status","Source_Event",
                           "Reason","Event_Timestamp","Elapsed_ms","Graph_Version","Config_Version"
                       ) VALUES (%s,%s,%s,'NEW','SESSION_OD_UPDATED',%s,CURRENT_TIMESTAMP,NULL,%s,%s)
                       RETURNING "Transition_ID","Session_ID","Previous_Status","New_Status",
                                 "Source_Event","Reason","Event_Timestamp","Elapsed_ms","Graph_Version","Config_Version"''',
                    (transition_id, session_id, old_status, reason, graph_version, config_version),
                )
                transition = cur.fetchone()

                session = {
                    "Session_ID": updated[0], "Origin_Node_ID": int(updated[1]),
                    "Destination_Node_ID": int(updated[2]), "OD_Version": int(updated[3]),
                    "Session_Status": updated[4], "Confirmation_Status": updated[5],
                    "Graph_Version": updated[6], "Dataset_Version": updated[7],
                    "Config_Version": updated[8], "Origin_Selection_Method": updated[9],
                    "Origin_GPS_Latitude": updated[10], "Origin_GPS_Longitude": updated[11],
                    "Origin_GPS_Timestamp": updated[12], "Origin_GPS_Accuracy_m": updated[13],
                }
                transition_result = {
                    "Transition_ID": transition[0], "Session_ID": transition[1],
                    "Previous_Status": transition[2], "New_Status": transition[3],
                    "Source_Event": transition[4], "Reason": transition[5],
                    "Event_Timestamp": transition[6], "Elapsed_ms": transition[7],
                    "Graph_Version": transition[8], "Config_Version": transition[9],
                }
                return {"accepted": True, "session": session, "transition": transition_result,
                        "invalidatedRouteIds": invalidated_route_ids}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not update Session OD ({type(exc).__name__}). Transaction rolled back.")
    finally:
        conn.close()


@app.post("/api/sessions/resolve-config")
def resolve_session_config(request: ResolveConfigRequest):
    # CONFIG_SET in PostgreSQL is authoritative. The browser's requestedConfig
    # is advisory and is not allowed to override a versioned, persisted config.
    conn = get_connection()
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    '''
                    SELECT "Status"
                    FROM public."GRAPH_VERSION"
                    WHERE "Graph_Version" = %s
                    ''',
                    (GRAPH_VERSION,),
                )
                graph_row = cur.fetchone()
                if not graph_row:
                    raise HTTPException(status_code=409, detail=f"GRAPH_VERSION '{GRAPH_VERSION}' is not registered.")
                if graph_row[0] != "FIXED":
                    raise HTTPException(
                        status_code=409,
                        detail=f"Cannot move Session to READY: GRAPH_VERSION '{GRAPH_VERSION}' is '{graph_row[0]}', not FIXED.",
                    )

                cur.execute(
                    '''
                    SELECT
                        "Session_ID", "Origin_Node_ID", "Destination_Node_ID",
                        "Graph_Version", "OD_Version", "Scenario_ID",
                        "Session_Status", "Confirmation_Status", "Dataset_Version",
                        "MapMatch_Rule_Version", "Algorithm_Version", "Config_Version",
                        "GPS_Source_Type"
                    FROM public."DELIVERY_SESSION"
                    WHERE "Session_ID" = %s
                    FOR UPDATE
                    ''',
                    (request.session_id,),
                )
                session_row = cur.fetchone()
                if not session_row:
                    raise HTTPException(status_code=404, detail=f"Session_ID '{request.session_id}' does not exist.")

                (session_id, origin_node_id, destination_node_id, session_graph,
                 od_version, scenario_id, session_status, confirmation_status,
                 session_dataset, session_mapmatch, session_algorithm,
                 session_config, gps_source) = session_row

                if (
                    int(origin_node_id) != request.origin_node_id
                    or int(destination_node_id) != request.destination_node_id
                    or scenario_id != request.scenario_id
                    or session_graph != GRAPH_VERSION
                    or session_dataset != request.dataset_version
                ):
                    raise HTTPException(
                        status_code=409,
                        detail="resolveConfig payload does not match the persisted Session OD, Scenario, Graph_Version or Dataset_Version.",
                    )

                # Repeated confirm is safe: return the original immutable snapshot
                # and the original NEW -> READY audit row.
                if session_status == "READY" and confirmation_status == "CONFIRMED":
                    cur.execute(
                        '''
                        SELECT
                            "Parameter_Snapshot_ID", "Reference_Speed_Used",
                            "Simulation_Speed_kmh", "GPS_Update_Interval_s",
                            "Step_Distance_m", "Yen_K", "Jaccard_Threshold",
                            "Warning_Distance_m", "Debounce_s", "Cooldown_s",
                            "Scenario_ID", "Avoidance_Scope",
                            "Exposure_Evaluation_Scope", "Cost_Config_ID",
                            "Ranking_Rule_ID", "Avoidance_Policy_Version",
                            "Exposure_Rule_Version", "GPS_Accuracy_Threshold_m",
                            "GPS_Sample_Max_Age_s"
                        FROM public."PARAMETER_SNAPSHOT"
                        WHERE "Session_ID" = %s
                          AND "GPS_Sample_ID" IS NULL
                          AND "Reroute_Run_ID" IS NULL
                          AND "Reroute_Trigger_ID" IS NULL
                        ORDER BY "Snapshot_Timestamp" ASC
                        LIMIT 1
                        ''',
                        (request.session_id,),
                    )
                    snap = cur.fetchone()
                    cur.execute(
                        '''
                        SELECT
                            "Transition_ID", "Session_ID", "Previous_Status",
                            "New_Status", "Source_Event", "Reason",
                            "Event_Timestamp", "Elapsed_ms", "Graph_Version",
                            "Config_Version"
                        FROM public."SESSION_STATUS_TRANSITION_LOG"
                        WHERE "Session_ID" = %s
                          AND "Previous_Status" = 'NEW'
                          AND "New_Status" = 'READY'
                        ORDER BY "Event_Timestamp" ASC
                        LIMIT 1
                        ''',
                        (request.session_id,),
                    )
                    transition_row = cur.fetchone()
                    if not snap or not transition_row:
                        raise HTTPException(
                            status_code=409,
                            detail="Session is READY but its initial PARAMETER_SNAPSHOT or NEW->READY audit transition is missing.",
                        )
                    config_version = session_config
                    algorithm_version = session_algorithm
                    mapmatch_version = session_mapmatch
                    snapshot_id = snap[0]
                    reference_speeds = snap[1] or {}
                    config_snapshot = {
                        "Simulation_Speed_kmh": snap[2],
                        "GPS_Update_Interval_s": snap[3],
                        "Step_Distance_m": snap[4],
                        "Yen_K": snap[5],
                        "Jaccard_Threshold": snap[6],
                        "Warning_Distance_m": snap[7],
                        "Debounce_s": snap[8],
                        "Cooldown_s": snap[9],
                        "Scenario_ID": snap[10],
                        "Avoidance_Scope": snap[11],
                        "Exposure_Evaluation_Scope": snap[12],
                        "Cost_Config_ID": snap[13],
                        "Ranking_Rule_ID": snap[14],
                        "Avoidance_Policy_Version": snap[15],
                        "Exposure_Rule_Version": snap[16],
                        "GPS_Accuracy_Threshold_m": snap[17],
                        "GPS_Sample_Max_Age_s": snap[18],
                        "Reference_Speed_Used": reference_speeds,
                    }
                    transition = {
                        "Transition_ID": transition_row[0],
                        "Session_ID": transition_row[1],
                        "Previous_Status": transition_row[2],
                        "New_Status": transition_row[3],
                        "Source_Event": transition_row[4],
                        "Reason": transition_row[5],
                        "Event_Timestamp": transition_row[6],
                        "Elapsed_ms": transition_row[7],
                        "Graph_Version": transition_row[8],
                        "Config_Version": transition_row[9],
                    }
                    session = {
                        "Session_ID": session_id,
                        "Session_Status": session_status,
                        "Confirmation_Status": confirmation_status,
                        "Graph_Version": session_graph,
                        "Config_Version": session_config,
                        "GPS_Source_Type": gps_source,
                    }
                    return {
                        "configVersion": config_version,
                        "configSnapshot": config_snapshot,
                        "algorithmVersion": algorithm_version,
                        "mapMatchRuleVersion": mapmatch_version,
                        "graphVersion": session_graph,
                        "datasetVersion": session_dataset,
                        "parameterSnapshotId": snapshot_id,
                        "session": session,
                        "transition": transition,
                        "idempotent": True,
                    }

                if session_status != "NEW" or confirmation_status != "PENDING":
                    raise HTTPException(
                        status_code=409,
                        detail=f"Cannot confirm Session in state {session_status}/{confirmation_status}; expected NEW/PENDING.",
                    )
                if gps_source is not None:
                    raise HTTPException(status_code=409, detail="GPS_Source_Type must remain NULL until tracking starts.")

                # Resolve the exact, versioned configuration already linked to this Session.
                cur.execute(
                    '''
                    SELECT
                        "Config_Version", "Cost_Config_ID", "Ranking_Rule_ID",
                        "Algorithm_Version", "Simulation_Speed_kmh",
                        "GPS_Update_Interval_s", "Step_Distance_m",
                        "Warning_Distance_m", "Debounce_s", "Cooldown_s",
                        "Yen_K", "Jaccard_Threshold", "Avoidance_Scope",
                        "Exposure_Evaluation_Scope", "Avoidance_Policy_Version",
                        "Exposure_Rule_Version", "GPS_Accuracy_Threshold_m",
                        "GPS_Sample_Max_Age_s"
                    FROM public."CONFIG_SET"
                    WHERE "Config_Version" = %s
                    ''',
                    (session_config,),
                )
                config_row = cur.fetchone()
                if not config_row:
                    raise HTTPException(status_code=409, detail=f"Session Config_Version '{session_config}' is missing from CONFIG_SET.")

                (config_version, cost_config_id, ranking_rule_id, algorithm_version,
                 sim_speed, gps_interval, step_distance, warning_distance,
                 debounce, cooldown, yen_k, jaccard, avoidance_scope,
                 exposure_scope, avoidance_policy, exposure_rule,
                 gps_accuracy_threshold, gps_sample_max_age) = config_row

                if algorithm_version != session_algorithm:
                    raise HTTPException(status_code=409, detail="Session Algorithm_Version does not match its CONFIG_SET.")
                if not (0 <= float(gps_accuracy_threshold) and float(gps_sample_max_age) > 0
                        and float(warning_distance) > 0 and float(gps_interval) > 0
                        and float(step_distance) > 0 and 1 <= int(yen_k) <= 3
                        and 0 <= float(jaccard) <= 1):
                    raise HTTPException(status_code=409, detail="CONFIG_SET contains values outside the Driver Connected contract.")

                cur.execute(
                    '''
                    SELECT "Confidence_Threshold"
                    FROM public."MAPMATCH_RULE_VERSION"
                    WHERE "MapMatch_Rule_Version" = %s
                    ''',
                    (session_mapmatch,),
                )
                mapmatch_row = cur.fetchone()
                if not mapmatch_row:
                    raise HTTPException(status_code=409, detail=f"Session MapMatch_Rule_Version '{session_mapmatch}' is missing.")

                cur.execute(
                    '''
                    SELECT "Highway_Type", "Reference_Speed_kmh"
                    FROM public."REFERENCE_SPEED"
                    WHERE "Cost_Config_ID" = %s
                    ORDER BY "Highway_Type"
                    ''',
                    (cost_config_id,),
                )
                reference_speeds = {
                    highway_type: float(speed)
                    for highway_type, speed in cur.fetchall()
                }

                # No road-class speeds are fabricated. The current seed intentionally
                # contains no reference-speed rows, so the persisted JSON is {}.
                config_snapshot = {
                    "Simulation_Speed_kmh": float(sim_speed),
                    "GPS_Update_Interval_s": float(gps_interval),
                    "Step_Distance_m": float(step_distance),
                    "Yen_K": int(yen_k),
                    "Jaccard_Threshold": float(jaccard),
                    "Warning_Distance_m": float(warning_distance),
                    "Debounce_s": float(debounce),
                    "Cooldown_s": float(cooldown),
                    "Scenario_ID": scenario_id,
                    "Avoidance_Scope": avoidance_scope,
                    "Exposure_Evaluation_Scope": exposure_scope,
                    "Cost_Config_ID": cost_config_id,
                    "Ranking_Rule_ID": ranking_rule_id,
                    "Avoidance_Policy_Version": avoidance_policy,
                    "Exposure_Rule_Version": exposure_rule,
                    "GPS_Accuracy_Threshold_m": float(gps_accuracy_threshold),
                    "GPS_Sample_Max_Age_s": float(gps_sample_max_age),
                    "MapMatch_Confidence_Threshold": float(mapmatch_row[0]),
                    "Reference_Speed_Used": reference_speeds,
                }

                snapshot_id = "PS-" + uuid.uuid4().hex[:20]
                snapshot_timestamp = datetime.now(timezone.utc)
                snapshot_values = (
                    snapshot_id, request.session_id, None, None, None,
                    None, None, None, json.dumps(reference_speeds),
                    sim_speed, gps_interval, step_distance, yen_k, jaccard,
                    warning_distance, debounce, cooldown, scenario_id,
                    avoidance_scope, exposure_scope, cost_config_id,
                    ranking_rule_id, avoidance_policy, exposure_rule,
                    GRAPH_VERSION, request.dataset_version, session_mapmatch,
                    algorithm_version, config_version, snapshot_timestamp,
                    None, gps_accuracy_threshold, gps_sample_max_age,
                )
                cur.execute(
                    '''
                    INSERT INTO public."PARAMETER_SNAPSHOT" (
                        "Parameter_Snapshot_ID", "Session_ID", "Reroute_Run_ID",
                        "Reroute_Trigger_ID", "GPS_Sample_ID", "Trigger_Lat",
                        "Trigger_Lon", "Trigger_Timestamp", "Reference_Speed_Used",
                        "Simulation_Speed_kmh", "GPS_Update_Interval_s",
                        "Step_Distance_m", "Yen_K", "Jaccard_Threshold",
                        "Warning_Distance_m", "Debounce_s", "Cooldown_s",
                        "Scenario_ID", "Avoidance_Scope", "Exposure_Evaluation_Scope",
                        "Cost_Config_ID", "Ranking_Rule_ID", "Avoidance_Policy_Version",
                        "Exposure_Rule_Version", "Graph_Version", "Dataset_Version",
                        "MapMatch_Rule_Version", "Algorithm_Version", "Config_Version",
                        "Snapshot_Timestamp", "GPS_Source_Type",
                        "GPS_Accuracy_Threshold_m", "GPS_Sample_Max_Age_s"
                    )
                    VALUES (
                        %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb,
                        %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                        %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s
                    )
                    ''',
                    snapshot_values,
                )

                cur.execute(
                    '''
                    UPDATE public."DELIVERY_SESSION"
                    SET "Session_Status" = 'READY',
                        "Confirmation_Status" = 'CONFIRMED',
                        "Confirmed_At" = CURRENT_TIMESTAMP,
                        "Config_Version" = %s,
                        "Algorithm_Version" = %s,
                        "MapMatch_Rule_Version" = %s,
                        "Dataset_Version" = %s
                    WHERE "Session_ID" = %s
                      AND "Session_Status" = 'NEW'
                      AND "Confirmation_Status" = 'PENDING'
                    RETURNING "Session_ID", "Session_Status", "Confirmation_Status",
                              "Graph_Version", "Config_Version", "GPS_Source_Type"
                    ''',
                    (config_version, algorithm_version, session_mapmatch, request.dataset_version, request.session_id),
                )
                updated = cur.fetchone()
                if not updated:
                    raise HTTPException(status_code=409, detail="Session state changed while resolving configuration; transaction rolled back.")

                transition_id = "TRN-" + uuid.uuid4().hex[:20]
                cur.execute(
                    '''
                    INSERT INTO public."SESSION_STATUS_TRANSITION_LOG" (
                        "Transition_ID", "Session_ID", "Previous_Status",
                        "New_Status", "Source_Event", "Reason",
                        "Event_Timestamp", "Elapsed_ms", "Graph_Version",
                        "Config_Version"
                    )
                    VALUES (%s, %s, 'NEW', 'READY', 'CONFIG_CONFIRMED',
                            'Versioned CONFIG_SET resolved; PARAMETER_SNAPSHOT persisted.',
                            CURRENT_TIMESTAMP, NULL, %s, %s)
                    RETURNING
                        "Transition_ID", "Session_ID", "Previous_Status",
                        "New_Status", "Source_Event", "Reason",
                        "Event_Timestamp", "Elapsed_ms", "Graph_Version",
                        "Config_Version"
                    ''',
                    (transition_id, request.session_id, GRAPH_VERSION, config_version),
                )
                transition_row = cur.fetchone()
                transition = {
                    "Transition_ID": transition_row[0],
                    "Session_ID": transition_row[1],
                    "Previous_Status": transition_row[2],
                    "New_Status": transition_row[3],
                    "Source_Event": transition_row[4],
                    "Reason": transition_row[5],
                    "Event_Timestamp": transition_row[6],
                    "Elapsed_ms": transition_row[7],
                    "Graph_Version": transition_row[8],
                    "Config_Version": transition_row[9],
                }
                session = {
                    "Session_ID": updated[0],
                    "Session_Status": updated[1],
                    "Confirmation_Status": updated[2],
                    "Graph_Version": updated[3],
                    "Config_Version": updated[4],
                    "GPS_Source_Type": updated[5],
                }

        return {
            "configVersion": config_version,
            "configSnapshot": config_snapshot,
            "algorithmVersion": algorithm_version,
            "mapMatchRuleVersion": session_mapmatch,
            "graphVersion": GRAPH_VERSION,
            "datasetVersion": request.dataset_version,
            "parameterSnapshotId": snapshot_id,
            "session": session,
            "transition": transition,
            "idempotent": False,
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Could not resolve Session configuration ({type(exc).__name__}). Check database constraints and server logs.",
        )
    finally:
        conn.close()





class PersistBaselineRouteRequest(BaseModel):
    model_config = {"populate_by_name": True, "extra": "forbid"}
    session_id: str = Field(..., alias="sessionId", min_length=1, max_length=20)
    origin_node_id: int = Field(..., alias="originNodeId", gt=0)
    destination_node_id: int = Field(..., alias="destinationNodeId", gt=0)
    parameter_snapshot_id: str = Field(..., alias="parameterSnapshotId", min_length=1, max_length=30)


@app.post("/api/sessions/{session_id}/routes/baseline")
def persist_baseline_route(session_id: str, request: PersistBaselineRouteRequest):
    'Calculate Dijkstra and persist ROUTE + ROUTE_EDGE atomically.'
    if session_id != request.session_id:
        raise HTTPException(status_code=422, detail="Path Session_ID and body Session_ID do not match.")
    require_fixed_graph()
    conn = get_connection()
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    '''
                    SELECT "Session_ID", "Origin_Node_ID", "Destination_Node_ID",
                           "OD_Version", "Session_Status", "Confirmation_Status",
                           "Graph_Version", "Algorithm_Version", "Config_Version",
                           "Dataset_Version", "MapMatch_Rule_Version", "Baseline_Route_ID"
                    FROM public."DELIVERY_SESSION"
                    WHERE "Session_ID" = %s
                    FOR UPDATE
                    ''',
                    (session_id,),
                )
                row = cur.fetchone()
                if not row:
                    raise HTTPException(status_code=404, detail="Session not found.")
                (sid, origin, destination, od_version, status, confirmation,
                 graph_version, algorithm_version, config_version,
                 dataset_version, mapmatch_version, baseline_route_id) = row

                if status not in ("READY", "RUNNING", "PAUSED"):
                    raise HTTPException(status_code=409, detail=f"Cannot calculate route for Session_Status={status}.")
                if confirmation != "CONFIRMED":
                    raise HTTPException(status_code=409, detail="Session must be CONFIRMED before route calculation.")
                if int(origin) != request.origin_node_id or int(destination) != request.destination_node_id:
                    raise HTTPException(status_code=409, detail="Route OD does not match persisted Session OD.")
                if graph_version != GRAPH_VERSION:
                    raise HTTPException(status_code=409, detail="Session Graph_Version does not match backend Graph_Version.")

                # Recover a baseline row whose DELIVERY_SESSION pointer was
                # lost. The live schema has a partial unique index allowing
                # only one BASELINE ROUTE per Session_ID, so blindly inserting
                # here would raise UniqueViolation even though a valid route
                # already exists for this OD.
                if not baseline_route_id:
                    cur.execute(
                        '''SELECT "Route_ID"
                           FROM public."ROUTE"
                           WHERE "Session_ID"=%s AND "Route_Kind"='BASELINE'
                             AND "Route_Status"='VALID' AND "OD_Version"=%s
                             AND "Graph_Version"=%s
                           ORDER BY "Created_At" DESC LIMIT 1''',
                        (session_id, str(od_version), graph_version),
                    )
                    orphan_baseline = cur.fetchone()
                    if orphan_baseline:
                        baseline_route_id = orphan_baseline[0]
                        cur.execute(
                            '''UPDATE public."DELIVERY_SESSION"
                               SET "Baseline_Route_ID"=%s,
                                   "Active_Route_ID"=COALESCE("Active_Route_ID",%s)
                               WHERE "Session_ID"=%s''',
                            (baseline_route_id, baseline_route_id, session_id),
                        )

                if baseline_route_id:
                    cur.execute(
                        '''
                        SELECT "Route_ID", "Distance_km", "Estimated_Minutes",
                               ST_AsGeoJSON("Route_Geometry"), "Algorithm_Version", "Graph_Version"
                        FROM public."ROUTE" WHERE "Route_ID" = %s
                        ''',
                        (baseline_route_id,),
                    )
                    existing = cur.fetchone()
                    if existing:
                        cur.execute(
                            '''SELECT "Edge_ID" FROM public."ROUTE_EDGE"
                               WHERE "Route_ID"=%s ORDER BY "Sequence_No"''',
                            (baseline_route_id,),
                        )
                        edge_ids = [x[0] for x in cur.fetchall()]
                        cur.execute(
                            '''SELECT "From_Node_ID" FROM public."ROUTE_EDGE" re
                               JOIN public."OSM_EDGE" oe
                                 ON oe."Graph_Version"=re."Graph_Version" AND oe."Edge_ID"=re."Edge_ID"
                               WHERE re."Route_ID"=%s ORDER BY re."Sequence_No"''',
                            (baseline_route_id,),
                        )
                        node_ids = [int(x[0]) for x in cur.fetchall()]
                        cur.execute(
                            '''SELECT "To_Node_ID" FROM public."ROUTE_EDGE" re
                               JOIN public."OSM_EDGE" oe
                                 ON oe."Graph_Version"=re."Graph_Version" AND oe."Edge_ID"=re."Edge_ID"
                               WHERE re."Route_ID"=%s ORDER BY re."Sequence_No" DESC LIMIT 1''',
                            (baseline_route_id,),
                        )
                        last_node = cur.fetchone()
                        if last_node:
                            node_ids.append(int(last_node[0]))
                        return {
                            "route": {
                                "routeId": existing[0], "distanceKm": float(existing[1]),
                                "durationMinutes": float(existing[2]), "geometry": json.loads(existing[3])["coordinates"],
                                "edgeIds": edge_ids, "nodeIds": node_ids,
                                "originType": "NODE", "originNodeId": int(origin),
                                "destinationNodeId": int(destination),
                            },
                            "graphVersion": existing[5], "algorithmVersion": existing[4],
                            "configVersion": config_version, "datasetVersion": dataset_version,
                            "mapMatchRuleVersion": mapmatch_version,
                            "parameterSnapshotId": request.parameter_snapshot_id,
                            "idempotent": True,
                        }

                cur.execute(
                    '''
                    SELECT "Simulation_Speed_kmh", "Cost_Config_ID"
                    FROM public."PARAMETER_SNAPSHOT"
                    WHERE "Parameter_Snapshot_ID"=%s AND "Session_ID"=%s
                      AND "GPS_Sample_ID" IS NULL AND "Reroute_Run_ID" IS NULL
                    ''',
                    (request.parameter_snapshot_id, session_id),
                )
                snap = cur.fetchone()
                if not snap:
                    raise HTTPException(status_code=409, detail="Initial Parameter Snapshot not found for this Session.")
                speed_kmh, cost_config_id = float(snap[0]), snap[1]
                if speed_kmh <= 0:
                    raise HTTPException(status_code=409, detail="Simulation_Speed_kmh must be positive.")

                graph, _, edge_weights = load_graph()
                path = run_dijkstra(graph, int(origin), int(destination))
                if path is None:
                    raise HTTPException(status_code=404, detail="No directed path exists for this OD.")
                if not path["edges"]:
                    raise HTTPException(status_code=422, detail="A zero-edge route is not valid for this Session.")

                node_ids, edge_ids = path["nodes"], path["edges"]
                distance_m = float(path["distance_m"])
                distance_km = distance_m / 1000.0
                estimated_minutes = distance_km / speed_kmh * 60.0
                route_id = "RT-" + uuid.uuid4().hex[:20].upper()
                now = datetime.now(timezone.utc)

                cur.execute(
                    '''
                    SELECT n."Longitude", n."Latitude"
                    FROM public."OSM_NODE" n
                    JOIN unnest(%s::bigint[]) WITH ORDINALITY AS p(node_id, ord)
                      ON n."Node_ID" = p.node_id
                    WHERE n."Graph_Version" = %s
                    ORDER BY p.ord
                    ''',
                    (node_ids, graph_version),
                )
                coords = cur.fetchall()
                if len(coords) != len(node_ids):
                    raise HTTPException(status_code=409, detail="Could not resolve all route nodes to OSM_NODE coordinates.")
                wkt = "LINESTRING(" + ",".join(f"{float(x[0])} {float(x[1])}" for x in coords) + ")"

                cur.execute(
                    '''
                    INSERT INTO public."ROUTE" (
                        "Route_ID","Session_ID","Route_Kind","Route_Status",
                        "OD_Version","Origin_Type","Graph_Version","Origin_Node_ID",
                        "Origin_Virtual_Origin_ID","Destination_Node_ID","Cost_Config_ID",
                        "Algorithm_Version","Distance_km","Estimated_Minutes","Total_Cost",
                        "Route_Geometry","Created_At"
                    )
                    VALUES (%s,%s,'BASELINE','VALID',%s,'NODE',%s,%s,NULL,%s,%s,%s,
                            %s,%s,%s,ST_GeomFromText(%s,4326),%s)
                    ''',
                    (route_id, session_id, str(od_version), graph_version, origin,
                     destination, cost_config_id, algorithm_version, distance_km,
                     estimated_minutes, distance_m, wkt, now),
                )

                for seq, edge_id in enumerate(edge_ids, start=1):
                    length_m = edge_weights[edge_id]
                    segment_minutes = (length_m / 1000.0) / speed_kmh * 60.0
                    cur.execute(
                        '''
                        INSERT INTO public."ROUTE_EDGE" (
                            "Route_ID","Sequence_No","Graph_Version","Edge_ID",
                            "Is_Residual_Segment","Original_Edge_ID",
                            "Segment_Length_m","Segment_Cost_Min"
                        ) VALUES (%s,%s,%s,%s,FALSE,NULL,%s,%s)
                        ''',
                        (route_id, seq, graph_version, edge_id, length_m, segment_minutes),
                    )

                cur.execute(
                    '''
                    UPDATE public."DELIVERY_SESSION"
                    SET "Baseline_Route_ID"=%s,
                        "Active_Route_ID"=COALESCE("Active_Route_ID",%s)
                    WHERE "Session_ID"=%s
                    ''',
                    (route_id, route_id, session_id),
                )
                cur.execute(
                    '''SELECT ST_AsGeoJSON("Route_Geometry")
                       FROM public."ROUTE" WHERE "Route_ID"=%s''',
                    (route_id,),
                )
                geometry = json.loads(cur.fetchone()[0])["coordinates"]
                return {
                    "route": {
                        "routeId": route_id, "distanceKm": distance_km,
                        "durationMinutes": estimated_minutes, "geometry": geometry,
                        "nodeIds": node_ids, "edgeIds": edge_ids,
                        "originType": "NODE", "originNodeId": int(origin),
                        "destinationNodeId": int(destination),
                    },
                    "graphVersion": graph_version, "algorithmVersion": algorithm_version,
                    "configVersion": config_version, "datasetVersion": dataset_version,
                    "mapMatchRuleVersion": mapmatch_version,
                    "parameterSnapshotId": request.parameter_snapshot_id,
                    "idempotent": False,
                }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Could not persist baseline ROUTE/ROUTE_EDGE ({type(exc).__name__}). Transaction rolled back.",
        )
    finally:
        conn.close()



@app.post("/api/sessions/{session_id}/start-tracking")
def start_session_tracking(session_id: str, request: StartSessionTrackingRequest):
    """Atomically lock the GPS source, move READY -> RUNNING and write the audit log."""
    if len(session_id) > 20:
        raise HTTPException(status_code=422, detail="Session_ID exceeds 20 characters.")

    conn = get_connection()
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    '''
                    SELECT "Session_Status", "Confirmation_Status", "GPS_Source_Type",
                           "Graph_Version", "Config_Version"
                    FROM public."DELIVERY_SESSION"
                    WHERE "Session_ID" = %s
                    FOR UPDATE
                    ''',
                    (session_id,),
                )
                row = cur.fetchone()
                if not row:
                    raise HTTPException(status_code=404, detail=f"Session_ID '{session_id}' does not exist.")

                status, confirmation, locked_source, graph_version, config_version = row
                if status == "RUNNING":
                    if locked_source != request.gps_source_type:
                        raise HTTPException(status_code=409, detail=f"GPS source is already locked to {locked_source}; source switching is not allowed.")
                    cur.execute(
                        '''
                        SELECT "Transition_ID", "Session_ID", "Previous_Status", "New_Status",
                               "Source_Event", "Reason", "Event_Timestamp", "Elapsed_ms",
                               "Graph_Version", "Config_Version"
                        FROM public."SESSION_STATUS_TRANSITION_LOG"
                        WHERE "Session_ID" = %s AND "New_Status" = 'RUNNING'
                        ORDER BY "Event_Timestamp" DESC
                        LIMIT 1
                        ''',
                        (session_id,),
                    )
                    tr = cur.fetchone()
                    if not tr:
                        raise HTTPException(status_code=409, detail="Session is RUNNING but its READY->RUNNING audit transition is missing.")
                    return {
                        "accepted": True, "idempotent": True,
                        "session": {"Session_ID": session_id, "Session_Status": status,
                                    "Confirmation_Status": confirmation, "GPS_Source_Type": locked_source,
                                    "Graph_Version": graph_version, "Config_Version": config_version},
                        "transition": {"Transition_ID": tr[0], "Session_ID": tr[1],
                                       "Previous_Status": tr[2], "New_Status": tr[3],
                                       "Source_Event": tr[4], "Reason": tr[5],
                                       "Event_Timestamp": tr[6], "Elapsed_ms": tr[7],
                                       "Graph_Version": tr[8], "Config_Version": tr[9]},
                    }

                if status != "READY" or confirmation != "CONFIRMED":
                    raise HTTPException(status_code=409, detail=f"Cannot start tracking from {status}/{confirmation}; expected READY/CONFIRMED.")
                if locked_source is not None:
                    raise HTTPException(status_code=409, detail=f"GPS source is unexpectedly already locked to {locked_source}.")
                if not graph_version or not config_version:
                    raise HTTPException(status_code=409, detail="Session Graph_Version or Config_Version is missing.")

                cur.execute(
                    '''
                    UPDATE public."DELIVERY_SESSION"
                    SET "GPS_Source_Type" = %s, "Session_Status" = 'RUNNING'
                    WHERE "Session_ID" = %s AND "Session_Status" = 'READY'
                      AND "Confirmation_Status" = 'CONFIRMED' AND "GPS_Source_Type" IS NULL
                    RETURNING "Session_ID", "Session_Status", "Confirmation_Status",
                              "GPS_Source_Type", "Graph_Version", "Config_Version"
                    ''',
                    (request.gps_source_type, session_id),
                )
                updated = cur.fetchone()
                if not updated:
                    raise HTTPException(status_code=409, detail="Session state changed while starting tracking; transaction rolled back.")

                transition_id = "TRN-" + uuid.uuid4().hex[:20]
                cur.execute(
                    '''
                    INSERT INTO public."SESSION_STATUS_TRANSITION_LOG" (
                        "Transition_ID", "Session_ID", "Previous_Status", "New_Status",
                        "Source_Event", "Reason", "Event_Timestamp", "Elapsed_ms",
                        "Graph_Version", "Config_Version"
                    ) VALUES (%s, %s, 'READY', 'RUNNING', 'TRACKING_STARTED', %s,
                              CURRENT_TIMESTAMP, NULL, %s, %s)
                    RETURNING "Transition_ID", "Session_ID", "Previous_Status", "New_Status",
                              "Source_Event", "Reason", "Event_Timestamp", "Elapsed_ms",
                              "Graph_Version", "Config_Version"
                    ''',
                    (transition_id, session_id,
                     f"Tracking started with locked GPS source {request.gps_source_type}.",
                     graph_version, config_version),
                )
                tr = cur.fetchone()
                return {
                    "accepted": True, "idempotent": False,
                    "session": {"Session_ID": updated[0], "Session_Status": updated[1],
                                "Confirmation_Status": updated[2], "GPS_Source_Type": updated[3],
                                "Graph_Version": updated[4], "Config_Version": updated[5]},
                    "transition": {"Transition_ID": tr[0], "Session_ID": tr[1],
                                   "Previous_Status": tr[2], "New_Status": tr[3],
                                   "Source_Event": tr[4], "Reason": tr[5],
                                   "Event_Timestamp": tr[6], "Elapsed_ms": tr[7],
                                   "Graph_Version": tr[8], "Config_Version": tr[9]},
                }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not start Session tracking ({type(exc).__name__}). Transaction rolled back.")
    finally:
        conn.close()


@app.post("/api/sessions/{session_id}/gps-samples")
def map_match_and_persist_gps_sample(session_id: str, request: MapMatchGpsRequest):
    # Nearest directed OSM_EDGE on the active ROUTE using PostGIS; 50 m is an MVP heuristic, not calibrated.
    if session_id != request.session_id:
        raise HTTPException(status_code=422, detail="Path Session_ID and body Session_ID do not match.")
    if request.graph_version != GRAPH_VERSION:
        raise HTTPException(status_code=409, detail="GPS sample Graph_Version does not match the backend graph.")
    sample = request.sample
    if sample.source_type == "SIMULATED":
        if sample.gps_sim_timestamp is None or sample.gps_sim_lat is None or sample.gps_sim_lon is None:
            raise HTTPException(status_code=422, detail="SIMULATED samples require GPS_Sim_Timestamp, GPS_Sim_Lat and GPS_Sim_Lon.")
    elif any(x is not None for x in (sample.gps_sim_timestamp, sample.gps_sim_lat, sample.gps_sim_lon)):
        raise HTTPException(status_code=422, detail="DEVICE samples must keep legacy GPS_Sim_* fields NULL.")

    conn = get_connection()
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    '''SELECT "Session_Status", "GPS_Source_Type", "Graph_Version",
                              "MapMatch_Rule_Version", "Active_Route_ID", "Origin_Node_ID"
                       FROM public."DELIVERY_SESSION"
                       WHERE "Session_ID"=%s FOR UPDATE''',
                    (session_id,),
                )
                session = cur.fetchone()
                if not session:
                    raise HTTPException(status_code=404, detail="Session not found.")
                status, locked_source, graph_version, mapmatch_version, persisted_active_route, origin_node_id = session
                if status != "RUNNING":
                    raise HTTPException(status_code=409, detail=f"GPS samples require Session_Status=RUNNING; found {status}.")
                if locked_source != sample.source_type:
                    raise HTTPException(status_code=409, detail=f"GPS source is locked to {locked_source}; received {sample.source_type}.")
                if graph_version != request.graph_version:
                    raise HTTPException(status_code=409, detail="Session Graph_Version does not match sample Graph_Version.")
                if persisted_active_route != request.active_route_id:
                    raise HTTPException(status_code=409, detail="activeRouteId does not match DELIVERY_SESSION.Active_Route_ID.")

                # Idempotency: retries for the same Session + Step_No return the original row.
                cur.execute(
                    '''SELECT "GPS_Sample_ID", "Session_ID", "Step_No", "Route_ID", "Graph_Version",
                              "GPS_Sim_Timestamp", "GPS_Sim_Lat", "GPS_Sim_Lon", "Current_Origin_Type",
                              "Matched_Node_ID", "Current_Edge_ID", "Direction", "Offset_m", "Progress",
                              "Along_Route_Distance_m", "MapMatch_Confidence", "GPS_MapMatch_Status",
                              "MapMatch_Rule_Version", "Source_Type", "Sample_Timestamp", "Latitude",
                              "Longitude", "Accuracy_m", "Received_At"
                       FROM public."GPS_SAMPLE" WHERE "Session_ID"=%s AND "Step_No"=%s''',
                    (session_id, sample.step_no),
                )
                existing = cur.fetchone()
                if existing:
                    cur.execute(
                        '''SELECT "Virtual_Origin_ID","GPS_Sample_ID","Graph_Version","Original_Edge_ID",
                                  "Projected_Lat","Projected_Lon","Offset_m","Progress","Direction","Remaining_Length_m"
                           FROM public."VIRTUAL_ORIGIN" WHERE "GPS_Sample_ID"=%s''',
                        (existing[0],),
                    )
                    virtual_row = cur.fetchone()
                    return {"accepted": True, "idempotent": True, "gpsSample": _gps_sample_dict(existing),
                            "virtualOrigin": _virtual_origin_dict(virtual_row) if virtual_row else None}

                cur.execute(
                    '''SELECT COALESCE(MAX("Step_No"),0) FROM public."GPS_SAMPLE" WHERE "Session_ID"=%s''',
                    (session_id,),
                )
                max_step = int(cur.fetchone()[0])
                if sample.step_no != max_step + 1:
                    raise HTTPException(status_code=409, detail=f"Expected GPS Step_No {max_step + 1}; received {sample.step_no}.")

                cur.execute(
                    '''SELECT "Confidence_Threshold"
                       FROM public."MAPMATCH_RULE_VERSION"
                       WHERE "MapMatch_Rule_Version"=%s''',
                    (mapmatch_version,),
                )
                rule = cur.fetchone()
                if not rule:
                    raise HTTPException(status_code=409, detail=f"MapMatch rule {mapmatch_version} is not registered.")
                confidence_threshold = float(rule[0])

                # The first connected fix belongs to the persisted route's start
                # node when it is physically close to that node. This lets the
                # historical advisory fire before the driver enters the first edge.
                origin_node_distance_m = None
                if sample.step_no == 1 and origin_node_id is not None:
                    cur.execute(
                        '''SELECT ST_Distance(
                                   ST_SetSRID(ST_MakePoint(%s,%s),4326)::geography,
                                   ST_SetSRID(ST_MakePoint(n."Longitude",n."Latitude"),4326)::geography
                               ),
                               EXISTS (
                                   SELECT 1
                                   FROM public."ROUTE_EDGE" re
                                   JOIN public."OSM_EDGE" oe
                                     ON oe."Graph_Version"=re."Graph_Version" AND oe."Edge_ID"=re."Edge_ID"
                                   WHERE re."Route_ID"=%s AND re."Graph_Version"=%s
                                     AND re."Sequence_No"=1 AND oe."From_Node_ID"=n."Node_ID"
                               )
                           FROM public."OSM_NODE" n
                           WHERE n."Graph_Version"=%s AND n."Node_ID"=%s''',
                        (sample.longitude, sample.latitude, request.active_route_id,
                         graph_version, graph_version, origin_node_id),
                    )
                    origin_node_row = cur.fetchone()
                    if origin_node_row and origin_node_row[1]:
                        origin_node_distance_m = float(origin_node_row[0])

                # Restrict matching to edges that belong to this exact persisted route.
                cur.execute(
                    '''WITH route_edges AS (
                           SELECT re."Sequence_No", re."Edge_ID", re."Segment_Length_m",
                                  re."Is_Residual_Segment",
                                  COALESCE(CASE WHEN re."Is_Residual_Segment" THEN vo."Offset_m" ELSE 0 END,0) AS origin_edge_offset_m,
                                  oe."From_Node_ID", oe."To_Node_ID", oe."Length_m", oe."Geometry",
                                  COALESCE(SUM(re."Segment_Length_m") OVER (
                                      ORDER BY re."Sequence_No" ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
                                  ),0) AS distance_before_m
                           FROM public."ROUTE_EDGE" re
                           JOIN public."OSM_EDGE" oe
                             ON oe."Graph_Version"=re."Graph_Version" AND oe."Edge_ID"=re."Edge_ID"
                           JOIN public."ROUTE" rt ON rt."Route_ID"=re."Route_ID"
                           LEFT JOIN public."VIRTUAL_ORIGIN" vo ON vo."Virtual_Origin_ID"=rt."Origin_Virtual_Origin_ID"
                           WHERE re."Route_ID"=%s AND re."Graph_Version"=%s
                       ), point AS (
                           SELECT ST_SetSRID(ST_MakePoint(%s,%s),4326) AS geom
                       ), candidates AS (
                            SELECT r.*, ST_LineLocatePoint(r."Geometry", p.geom) AS fraction,
                                  ST_Distance(r."Geometry"::geography,p.geom::geography) AS distance_m
                           FROM route_edges r CROSS JOIN point p
                       )
                        SELECT "Sequence_No", "Edge_ID", "From_Node_ID", "To_Node_ID", "Length_m",
                              fraction, distance_m, distance_before_m, "Is_Residual_Segment", origin_edge_offset_m,
                              ST_X(ST_LineInterpolatePoint("Geometry",fraction)),
                              ST_Y(ST_LineInterpolatePoint("Geometry",fraction))
                       FROM candidates
                       ORDER BY distance_m, "Sequence_No"
                       LIMIT 1''',
                    (request.active_route_id, request.graph_version, sample.longitude, sample.latitude),
                )
                match = cur.fetchone()
                if not match:
                    raise HTTPException(status_code=409, detail="Active route has no ROUTE_EDGE rows to map-match against.")

                (sequence_no, edge_id, from_node, to_node, edge_length, fraction, distance_m, before_m,
                 is_residual_segment, origin_edge_offset_m, projected_lon, projected_lat) = match
                distance_m = float(distance_m)
                node_snap = (
                    sample.step_no == 1
                    and origin_node_distance_m is not None
                    and origin_node_distance_m <= 15.0
                )
                effective_distance_m = origin_node_distance_m if node_snap else distance_m
                fraction = max(0.0, min(1.0, float(fraction)))
                edge_length = float(edge_length)
                offset_m = round(fraction * edge_length, 2)
                route_edge_offset_m = max(0.0, offset_m-float(origin_edge_offset_m)) if is_residual_segment else offset_m
                along_m = round(float(before_m) + route_edge_offset_m, 2)
                # Explicit MVP heuristic: confidence decays linearly over a 50 m envelope.
                confidence = round(max(0.0, min(1.0, 1.0 - effective_distance_m / 50.0)), 3)
                if effective_distance_m > 50.0:
                    match_status = "UNMATCHED"
                    origin_type = matched_node = current_edge = direction = offset_value = progress_value = along_value = None
                elif node_snap:
                    match_status = "VERIFIED" if confidence >= confidence_threshold else "LOW_CONFIDENCE"
                    origin_type = "NODE"
                    matched_node = int(origin_node_id)
                    current_edge = direction = offset_value = progress_value = None
                    along_m = 0.0
                    along_value = 0.0
                else:
                    match_status = "VERIFIED" if confidence >= confidence_threshold else "LOW_CONFIDENCE"
                    origin_type = "MID_EDGE"
                    matched_node = None
                    current_edge = edge_id
                    direction = "FORWARD"
                    offset_value = offset_m
                    progress_value = round(fraction, 5)
                    along_value = along_m

                gps_sample_id = "GPS-" + uuid.uuid4().hex[:20].upper()
                cur.execute(
                    '''INSERT INTO public."GPS_SAMPLE" (
                           "GPS_Sample_ID","Session_ID","Step_No","Route_ID","Graph_Version",
                           "GPS_Sim_Timestamp","GPS_Sim_Lat","GPS_Sim_Lon","Current_Origin_Type",
                           "Matched_Node_ID","Current_Edge_ID","Direction","Offset_m","Progress",
                           "Along_Route_Distance_m","MapMatch_Confidence","GPS_MapMatch_Status",
                           "MapMatch_Rule_Version","Source_Type","Sample_Timestamp","Latitude",
                           "Longitude","Accuracy_m","Received_At"
                       ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)''',
                    (gps_sample_id, session_id, sample.step_no, request.active_route_id, request.graph_version,
                     sample.gps_sim_timestamp, sample.gps_sim_lat, sample.gps_sim_lon, origin_type,
                     matched_node, current_edge, direction, offset_value, progress_value, along_value,
                     confidence, match_status, mapmatch_version, sample.source_type,
                     sample.sample_timestamp, sample.latitude, sample.longitude, sample.accuracy_m, sample.received_at),
                )
                virtual_origin = None
                if match_status == "VERIFIED" and origin_type == "MID_EDGE":
                    virtual_origin_id = "VO-" + uuid.uuid4().hex[:20].upper()
                    remaining_m = max(0.0, edge_length - offset_m)
                    cur.execute(
                        '''INSERT INTO public."VIRTUAL_ORIGIN" (
                               "Virtual_Origin_ID","GPS_Sample_ID","Graph_Version","Original_Edge_ID",
                               "Projected_Lat","Projected_Lon","Offset_m","Progress","Direction","Remaining_Length_m"
                           ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                           RETURNING "Virtual_Origin_ID","GPS_Sample_ID","Graph_Version","Original_Edge_ID",
                                     "Projected_Lat","Projected_Lon","Offset_m","Progress","Direction","Remaining_Length_m"''',
                        (virtual_origin_id, gps_sample_id, graph_version, edge_id, projected_lat,
                         projected_lon, offset_m, fraction, direction, remaining_m),
                    )
                    virtual_origin = _virtual_origin_dict(cur.fetchone())
                cur.execute(
                    '''SELECT "Distance_km" FROM public."ROUTE" WHERE "Session_ID"=%s AND "Route_ID"=%s''',
                    (session_id, request.active_route_id),
                )
                route_row = cur.fetchone()
                route_length_m = float(route_row[0]) * 1000.0 if route_row else 0.0
                reached_destination = bool(match_status == "VERIFIED" and route_length_m > 0 and along_m >= route_length_m - 5.0)
                cur.execute(
                    '''SELECT "GPS_Sample_ID", "Session_ID", "Step_No", "Route_ID", "Graph_Version",
                              "GPS_Sim_Timestamp", "GPS_Sim_Lat", "GPS_Sim_Lon", "Current_Origin_Type",
                              "Matched_Node_ID", "Current_Edge_ID", "Direction", "Offset_m", "Progress",
                              "Along_Route_Distance_m", "MapMatch_Confidence", "GPS_MapMatch_Status",
                              "MapMatch_Rule_Version", "Source_Type", "Sample_Timestamp", "Latitude",
                              "Longitude", "Accuracy_m", "Received_At"
                       FROM public."GPS_SAMPLE" WHERE "GPS_Sample_ID"=%s''',
                    (gps_sample_id,),
                )
                saved = cur.fetchone()
                return {"accepted": True, "idempotent": False,
                        "gpsSample": _gps_sample_dict(saved), "virtualOrigin": virtual_origin,
                        "reachedDestination": reached_destination,
                        "matchDistance_m": round(effective_distance_m, 2), "confidenceThreshold": confidence_threshold}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not map-match and persist GPS_SAMPLE ({type(exc).__name__}). Transaction rolled back.")
    finally:
        conn.close()


def _gps_sample_dict(row):
    keys = ["GPS_Sample_ID", "Session_ID", "Step_No", "Route_ID", "Graph_Version",
            "GPS_Sim_Timestamp", "GPS_Sim_Lat", "GPS_Sim_Lon", "Current_Origin_Type",
            "Matched_Node_ID", "Current_Edge_ID", "Direction", "Offset_m", "Progress",
            "Along_Route_Distance_m", "MapMatch_Confidence", "GPS_MapMatch_Status",
            "MapMatch_Rule_Version", "Source_Type", "Sample_Timestamp", "Latitude",
            "Longitude", "Accuracy_m", "Received_At"]
    result = dict(zip(keys, row))
    for key in ("Offset_m", "Progress", "Along_Route_Distance_m", "MapMatch_Confidence", "Accuracy_m"):
        if result[key] is not None:
            result[key] = float(result[key])
    return result


def _virtual_origin_dict(row):
    if not row:
        return None
    keys = ["Virtual_Origin_ID", "GPS_Sample_ID", "Graph_Version", "Original_Edge_ID",
            "Projected_Lat", "Projected_Lon", "Offset_m", "Progress", "Direction", "Remaining_Length_m"]
    result = dict(zip(keys, row))
    for key in ("Projected_Lat", "Projected_Lon", "Offset_m", "Progress", "Remaining_Length_m"):
        if result[key] is not None:
            result[key] = float(result[key])
    return result


@app.post("/api/sessions/{session_id}/routes/historical-exposure")
def evaluate_route_historical_exposure(session_id: str, request: HistoricalExposureRequest):
    """Return sourced historical candidate edges that intersect this persisted route."""
    if session_id != request.session_id:
        raise HTTPException(status_code=422, detail="Path Session_ID and body Session_ID do not match.")
    conn = get_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''SELECT "Scenario_ID", "Graph_Version", "Dataset_Version", "MapMatch_Rule_Version"
                   FROM public."DELIVERY_SESSION" WHERE "Session_ID"=%s''',
                (session_id,),
            )
            session = cur.fetchone()
            if not session:
                raise HTTPException(status_code=404, detail="Session not found.")
            scenario_id, graph_version, dataset_version, mapmatch_version = session
            if graph_version != request.graph_version or dataset_version != request.dataset_version:
                raise HTTPException(status_code=409, detail="Historical exposure versions do not match the persisted Session.")
            cur.execute(
                '''SELECT 1 FROM public."ROUTE"
                   WHERE "Route_ID"=%s AND "Session_ID"=%s AND "Graph_Version"=%s''',
                (request.route_id, session_id, graph_version),
            )
            if not cur.fetchone():
                raise HTTPException(status_code=404, detail="Persisted route not found for this Session and graph.")
            cur.execute(
                '''WITH route_edges AS (
                       SELECT re."Sequence_No", re."Edge_ID", re."Segment_Length_m",
                              COALESCE(SUM(re."Segment_Length_m") OVER (
                                  ORDER BY re."Sequence_No" ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
                              ),0) AS distance_before_m,
                              SUM(re."Segment_Length_m") OVER () AS route_length_m
                       FROM public."ROUTE_EDGE" re
                       WHERE re."Route_ID"=%s AND re."Graph_Version"=%s
                   )
                   SELECT hm."Mapping_ID", hm."Location_ID", hm."Scenario_ID", hm."Edge_ID",
                          hm."Confidence", hm."Mapping_Review_Status", hm."Field_Verification_Status",
                          hm."Historical_Advisory_Flag", hm."Flagged_For_Historical_Alert",
                          hm."Role", hm."Mapping_Note", re."Segment_Length_m",
                          (re.distance_before_m + re."Segment_Length_m"/2.0) /
                              NULLIF(re.route_length_m,0) AS route_progress,
                          ST_Y(ST_LineInterpolatePoint(oe."Geometry",0.5)) AS latitude,
                          ST_X(ST_LineInterpolatePoint(oe."Geometry",0.5)) AS longitude
                   FROM route_edges re
                   JOIN public."HISTORICAL_MAPPING" hm
                     ON hm."Graph_Version"=%s AND hm."Edge_ID"=re."Edge_ID"
                    AND hm."Dataset_Version"=%s
                    AND hm."Mapping_Scope"='LOCATION_SCENARIO_EDGE'
                    AND hm."Graph_Check_Status"='PASS'
                    AND hm."Mapping_Review_Status"='CANDIDATE'
                    AND hm."MapMatch_Rule_Version"=%s
                    AND hm."Historical_Advisory_Flag"='HISTORICAL_ADVISORY'
                    AND hm."Flagged_For_Historical_Alert"='YES'
                    AND hm."Field_Verification_Status" IN ('OPEN','PENDING','VERIFIED')
                   JOIN public."OSM_EDGE" oe
                     ON oe."Graph_Version"=hm."Graph_Version" AND oe."Edge_ID"=hm."Edge_ID"
                   ORDER BY re."Sequence_No", hm."Mapping_ID"''',
                (request.route_id, graph_version, graph_version, dataset_version, mapmatch_version),
            )
            edges = [
                {
                    "mappingId": row[0], "locationId": row[1], "scenarioId": row[2],
                    "edgeId": row[3], "confidence": row[4], "reviewStatus": row[5],
                    "fieldVerificationStatus": row[6], "advisoryFlag": row[7],
                    "alertFlag": row[8], "role": row[9], "note": row[10],
                    "lengthM": float(row[11]), "routeProgress": float(row[12]),
                    "latitude": float(row[13]), "longitude": float(row[14]),
                    "candidateOnly": row[6] != "VERIFIED",
                }
                for row in cur.fetchall()
            ]
        return {
            "evaluationStatus": "EVALUATED", "sessionId": session_id,
            "routeId": request.route_id, "graphVersion": graph_version,
                "datasetVersion": dataset_version, "mapMatchRuleVersion": mapmatch_version, "scenarioId": scenario_id,
            "matchingScope": "ALL_ELIGIBLE_HISTORICAL_SCENARIOS",
            "historicalEdges": edges, "historicalExposureCount": len(edges),
            "sourceStatus": "CANDIDATE_MAPPING; CURRENT_FIELD_STATUS_UNVERIFIED",
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not evaluate route historical exposure ({type(exc).__name__}).")
    finally:
        conn.close()


@app.post("/api/sessions/{session_id}/historical-evaluation")
def evaluate_historical_sample(session_id: str, request: HistoricalEvaluationRequest):
    """Persist a historical advisory evaluation for each accepted GPS_SAMPLE."""
    if session_id != request.session_id:
        raise HTTPException(status_code=422, detail="Path Session_ID and body Session_ID do not match.")
    conn = get_connection()
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    '''SELECT ds."Scenario_ID", ds."Graph_Version", ds."Dataset_Version", ds."MapMatch_Rule_Version",
                              gs."Route_ID", gs."Current_Origin_Type", gs."Current_Edge_ID", gs."Along_Route_Distance_m",
                              gs."GPS_MapMatch_Status", gs."GPS_Sample_ID"
                       FROM public."DELIVERY_SESSION" ds
                       JOIN public."GPS_SAMPLE" gs ON gs."Session_ID"=ds."Session_ID"
                       WHERE ds."Session_ID"=%s AND gs."GPS_Sample_ID"=%s''',
                    (session_id, request.gps_sample_id),
                )
                sample = cur.fetchone()
                if not sample:
                    raise HTTPException(status_code=404, detail="Persisted GPS_SAMPLE not found for this Session.")
                (scenario_id, graph_version, dataset_version, mapmatch_version, sample_route_id,
                 current_origin_type, current_edge, along_m, map_status, sample_id) = sample
                if sample_route_id != request.route_id:
                    raise HTTPException(status_code=409, detail="GPS_SAMPLE Route_ID differs from the requested route.")
                cur.execute(
                    '''SELECT "Alert_Log_ID", "Session_ID", "GPS_Sample_ID", "Alert_Cycle_ID",
                              "Alert_Key", "Alert_Evaluation_Status", "Alert_State", "Alert_Type",
                              "Alert_Delivery_Status", "Alert_Subject_Type", "Alert_Subject_ID",
                              "Mapping_ID", "Historical_Event_ID", "Graph_Version", "Edge_ID",
                              "GPS_MapMatch_Status", "Alert_Distance_m", "Warning_Distance_m_Used",
                              "Alert_Text", "Review_Message", "Source_Date", "Created_At"
                       FROM public."ALERT_LOG" WHERE "Session_ID"=%s AND "GPS_Sample_ID"=%s
                       ORDER BY "Created_At" DESC LIMIT 1''',
                    (session_id, sample_id),
                )
                existing = cur.fetchone()
                if existing:
                    cur.execute(
                        '''SELECT "Reroute_Trigger_ID" FROM public."REROUTE_TRIGGER"
                           WHERE "Alert_Log_ID"=%s LIMIT 1''',
                        (existing[0],),
                    )
                    trigger = cur.fetchone()
                    return {"evaluationStatus": existing[5], "alertLog": _alert_log_dict(existing),
                            "rerouteTriggerId": trigger[0] if trigger else None}

                mapping = None
                alert_state = None
                alert_type = None
                delivery = "NOT_SENT"
                evaluation_status = "EVALUATED"
                review_message = None
                alert_distance = None
                alert_key = f"EVAL:{sample_id}"
                cycle_id = f"AC-{sample_id}"
                subject_type = subject_id = mapping_id = edge_id = None
                if (map_status != "VERIFIED" or along_m is None
                        or current_origin_type not in ("NODE", "MID_EDGE")
                        or (current_origin_type == "MID_EDGE" and current_edge is None)):
                    evaluation_status = "NOT_EVALUATED"
                    review_message = f"GPS map-match status is {map_status}; a VERIFIED route match is required for historical advisory evaluation."
                else:
                    cur.execute(
                        '''WITH route_edges AS (
                               SELECT re."Sequence_No", re."Edge_ID", re."Segment_Length_m",
                                      COALESCE(SUM(re."Segment_Length_m") OVER (
                                          ORDER BY re."Sequence_No" ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
                                      ),0) AS distance_before_m
                               FROM public."ROUTE_EDGE" re
                               WHERE re."Route_ID"=%s AND re."Graph_Version"=%s
                           ), eligible AS (
                               SELECT hm."Mapping_ID", hm."Location_ID", hm."Edge_ID", hm."Confidence",
                                      hm."Field_Verification_Status", hm."Mapping_Note",
                                      re.distance_before_m, re."Segment_Length_m",
                                      GREATEST(re.distance_before_m-%s,
                                          %s-(re.distance_before_m+re."Segment_Length_m"),0) AS distance_m
                               FROM route_edges re
                               JOIN public."HISTORICAL_MAPPING" hm
                                 ON hm."Graph_Version"=%s AND hm."Edge_ID"=re."Edge_ID"
                                AND hm."Dataset_Version"=%s
                                AND hm."Mapping_Scope"='LOCATION_SCENARIO_EDGE'
                                AND hm."Graph_Check_Status"='PASS'
                                AND hm."Mapping_Review_Status"='CANDIDATE'
                                AND hm."MapMatch_Rule_Version"=%s
                                AND hm."Historical_Advisory_Flag"='HISTORICAL_ADVISORY'
                                AND hm."Flagged_For_Historical_Alert"='YES'
                                AND hm."Field_Verification_Status" IN ('OPEN','PENDING','VERIFIED')
                           )
                           SELECT "Mapping_ID", "Location_ID", "Edge_ID", "Confidence",
                                  "Field_Verification_Status", "Mapping_Note", distance_m,
                                  distance_before_m, "Segment_Length_m"
                           FROM eligible WHERE distance_m<=%s
                           ORDER BY distance_m, "Mapping_ID" LIMIT 1''',
                        (sample_route_id, graph_version, float(along_m), float(along_m), graph_version,
                         dataset_version, mapmatch_version, request.warning_distance),
                    )
                    mapping = cur.fetchone()
                    if mapping:
                        mapping_id, location_id, edge_id, confidence, field_status, mapping_note, alert_distance, edge_before, edge_length = mapping
                        # A NODE fix at the beginning of a historical edge is an
                        # approach warning. Only a MID_EDGE fix can mean the
                        # vehicle has entered the mapped segment.
                        on_edge = current_origin_type == "MID_EDGE" and (
                            current_edge == edge_id
                            or float(edge_before) <= float(along_m) <= float(edge_before + edge_length)
                        )
                        alert_state = "ON_HISTORICAL_EDGE" if on_edge else "APPROACHING_HISTORICAL_EDGE"
                        alert_type = "HISTORICAL"
                        subject_type = "LOCATION_SCENARIO"
                        subject_id = mapping_id
                        alert_distance = round(float(alert_distance), 2)
                        alert_key = f"HIST:{mapping_id}:{sample_id}"
                        cycle_hash = uuid.uuid5(uuid.NAMESPACE_URL, f"{session_id}:{mapping_id}").hex[:24].upper()
                        cycle_id = f"AC-{cycle_hash}"
                        cur.execute(
                            '''SELECT 1 FROM public."ALERT_LOG"
                               WHERE "Session_ID"=%s AND "Mapping_ID"=%s
                                 AND "Alert_Evaluation_Status"='EVALUATED'
                                 AND "Alert_State" IN ('APPROACHING_HISTORICAL_EDGE','ON_HISTORICAL_EDGE')
                                 AND "Alert_Delivery_Status"='SENT' LIMIT 1''',
                            (session_id, mapping_id),
                        )
                        delivery = "SUPPRESSED_DUPLICATE" if cur.fetchone() else "SENT"
                        verification_text = "chưa xác minh thực địa" if field_status != "VERIFIED" else "đã xác minh thực địa"
                        alert_text = (
                            "Vị trí này từng ghi nhận ngập – hiện trạng hiện tại chưa xác minh. "
                            f"Mapping {mapping_id} là ứng viên lịch sử ({verification_text}); không biểu thị tình trạng đường hiện tại."
                        )
                    else:
                        alert_state = "NO_ALERT"
                        alert_text = None

                if evaluation_status == "NOT_EVALUATED":
                    alert_text = None
                alert_log_id = "AL-" + uuid.uuid4().hex[:20].upper()
                cur.execute(
                    '''INSERT INTO public."ALERT_LOG" (
                           "Alert_Log_ID","Session_ID","GPS_Sample_ID","Alert_Cycle_ID","Alert_Key",
                           "Alert_Evaluation_Status","Alert_State","Alert_Type","Alert_Delivery_Status",
                           "Alert_Subject_Type","Alert_Subject_ID","Mapping_ID","Historical_Event_ID",
                           "Graph_Version","Edge_ID","GPS_MapMatch_Status","Alert_Distance_m",
                           "Warning_Distance_m_Used","Alert_Text","Review_Message","Source_Date","Created_At"
                       ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,NULL,%s,%s,%s,%s,%s,%s,%s,NULL,CURRENT_TIMESTAMP)
                       RETURNING "Alert_Log_ID", "Session_ID", "GPS_Sample_ID", "Alert_Cycle_ID",
                                 "Alert_Key", "Alert_Evaluation_Status", "Alert_State", "Alert_Type",
                                 "Alert_Delivery_Status", "Alert_Subject_Type", "Alert_Subject_ID",
                                 "Mapping_ID", "Historical_Event_ID", "Graph_Version", "Edge_ID",
                                 "GPS_MapMatch_Status", "Alert_Distance_m", "Warning_Distance_m_Used",
                                 "Alert_Text", "Review_Message", "Source_Date", "Created_At"''',
                    (alert_log_id, session_id, sample_id, cycle_id, alert_key, evaluation_status,
                     alert_state, alert_type, delivery, subject_type, subject_id, mapping_id,
                     graph_version, edge_id, map_status, alert_distance, request.warning_distance,
                     alert_text, review_message),
                )
                saved = cur.fetchone()
                reroute_trigger_id = None
                if (evaluation_status == "EVALUATED" and alert_state in
                        ("APPROACHING_HISTORICAL_EDGE", "ON_HISTORICAL_EDGE") and delivery == "SENT"):
                    reroute_trigger_id = "TRG-" + uuid.uuid4().hex[:20].upper()
                    cur.execute(
                        '''INSERT INTO public."REROUTE_TRIGGER" (
                               "Reroute_Trigger_ID","Session_ID","GPS_Sample_ID","Alert_Log_ID",
                               "Alert_State","Trigger_Status","Created_At"
                           ) VALUES (%s,%s,%s,%s,%s,'SENT',CURRENT_TIMESTAMP)''',
                        (reroute_trigger_id, session_id, sample_id, saved[0], alert_state),
                    )
                return {"evaluationStatus": evaluation_status, "alertLog": _alert_log_dict(saved),
                        "rerouteTriggerId": reroute_trigger_id}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not evaluate and persist historical advisory ({type(exc).__name__}). Transaction rolled back.")
    finally:
        conn.close()


def _alert_log_dict(row):
    keys = ["Alert_Log_ID", "Session_ID", "GPS_Sample_ID", "Alert_Cycle_ID", "Alert_Key",
            "Alert_Evaluation_Status", "Alert_State", "Alert_Type", "Alert_Delivery_Status",
            "Alert_Subject_Type", "Alert_Subject_ID", "Mapping_ID", "Historical_Event_ID",
            "Graph_Version", "Edge_ID", "GPS_MapMatch_Status", "Alert_Distance_m",
            "Warning_Distance_m_Used", "Alert_Text", "Review_Message", "Source_Date", "Created_At"]
    result = dict(zip(keys, row))
    for key in ("Alert_Distance_m", "Warning_Distance_m_Used"):
        if result[key] is not None:
            result[key] = float(result[key])
    return result


@app.post("/api/sessions/{session_id}/transition")
def transition_session_status(session_id: str, request: TransitionSessionRequest):
    # Persist pause/resume/completion and append its audit transition atomically.
    conn = get_connection()
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    '''SELECT "Session_Status", "GPS_Source_Type", "Graph_Version", "Config_Version"
                       FROM public."DELIVERY_SESSION" WHERE "Session_ID"=%s FOR UPDATE''',
                    (session_id,),
                )
                row = cur.fetchone()
                if not row:
                    raise HTTPException(status_code=404, detail="Session not found.")
                old_status, locked_source, graph_version, config_version = row
                if old_status != request.expected_previous_status:
                    raise HTTPException(status_code=409, detail=f"Expected Session_Status={request.expected_previous_status}; found {old_status}.")
                if request.graph_version != graph_version or request.config_version != config_version:
                    raise HTTPException(status_code=409, detail="Graph_Version or Config_Version does not match the persisted Session.")
                if request.gps_source_type != locked_source:
                    raise HTTPException(status_code=409, detail="GPS_Source_Type does not match the locked Session source.")
                allowed = {("RUNNING", "PAUSED"), ("PAUSED", "RUNNING"),
                           ("RUNNING", "COMPLETED"), ("PAUSED", "COMPLETED")}
                if (old_status, request.new_status) not in allowed:
                    raise HTTPException(status_code=409, detail=f"Transition {old_status} -> {request.new_status} is not allowed by this MVP endpoint.")
                cur.execute(
                    '''UPDATE public."DELIVERY_SESSION" SET "Session_Status"=%s
                       WHERE "Session_ID"=%s AND "Session_Status"=%s
                       RETURNING "Session_ID", "Session_Status", "GPS_Source_Type", "Graph_Version", "Config_Version"''',
                    (request.new_status, session_id, old_status),
                )
                updated = cur.fetchone()
                if not updated:
                    raise HTTPException(status_code=409, detail="Session state changed concurrently; transaction rolled back.")
                transition_id = "TRN-" + uuid.uuid4().hex[:20].upper()
                cur.execute(
                    '''INSERT INTO public."SESSION_STATUS_TRANSITION_LOG" (
                           "Transition_ID","Session_ID","Previous_Status","New_Status",
                           "Source_Event","Reason","Event_Timestamp","Elapsed_ms","Graph_Version","Config_Version"
                       ) VALUES (%s,%s,%s,%s,%s,%s,CURRENT_TIMESTAMP,NULL,%s,%s)
                       RETURNING "Transition_ID","Session_ID","Previous_Status","New_Status",
                                 "Source_Event","Reason","Event_Timestamp","Elapsed_ms","Graph_Version","Config_Version"''',
                    (transition_id, session_id, old_status, request.new_status, request.source_event,
                     request.reason, graph_version, config_version),
                )
                tr = cur.fetchone()
                return {
                    "accepted": True,
                    "session": {"Session_ID": updated[0], "Session_Status": updated[1],
                                "GPS_Source_Type": updated[2], "Graph_Version": updated[3], "Config_Version": updated[4]},
                    "transition": {"Transition_ID": tr[0], "Session_ID": tr[1],
                                   "Previous_Status": tr[2], "New_Status": tr[3],
                                   "Source_Event": tr[4], "Reason": tr[5], "Event_Timestamp": tr[6],
                                   "Elapsed_ms": tr[7], "Graph_Version": tr[8], "Config_Version": tr[9]},
                }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not persist Session transition ({type(exc).__name__}). Transaction rolled back.")
    finally:
        conn.close()


@app.get("/api/admin/sessions")
def admin_list_sessions(limit: int = 200):
    """Read persisted Driver sessions for Admin. No demo/seed records are returned."""
    limit = max(1, min(limit, 500))
    conn = get_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT
                    "Session_ID", "Session_Status", "Confirmation_Status",
                    "Created_At",
                    "Origin_Node_ID", "Destination_Node_ID",
                    "Origin_Selection_Method", "GPS_Source_Type",
                    "Baseline_Route_ID", "Active_Route_ID",
                    "Graph_Version", "Dataset_Version", "Config_Version",
                    "Algorithm_Version", "MapMatch_Rule_Version",
                    (SELECT ps."Parameter_Snapshot_ID"
                     FROM public."PARAMETER_SNAPSHOT" ps
                     WHERE ps."Session_ID" = ds."Session_ID"
                     ORDER BY ps."Parameter_Snapshot_ID" DESC
                     LIMIT 1),
                    (SELECT COUNT(*) FROM public."GPS_SAMPLE" gs
                     WHERE gs."Session_ID" = ds."Session_ID"),
                    (SELECT COUNT(*) FROM public."ROUTE" r
                     WHERE r."Session_ID" = ds."Session_ID"),
                    (SELECT array_agg(r."Route_ID" ORDER BY r."Created_At")
                     FROM public."ROUTE" r
                     WHERE r."Session_ID" = ds."Session_ID"),
                    (SELECT MIN(st."Event_Timestamp")
                     FROM public."SESSION_STATUS_TRANSITION_LOG" st
                     WHERE st."Session_ID"=ds."Session_ID" AND st."New_Status"='RUNNING'),
                    (SELECT ST_AsGeoJSON(r."Route_Geometry")
                     FROM public."ROUTE" r
                     WHERE r."Session_ID"=ds."Session_ID" AND r."Route_ID"=ds."Active_Route_ID"),
                    (SELECT COALESCE(json_agg(json_build_object(
                                'id', a."Alert_Log_ID", 'time', a."Created_At",
                                'message', COALESCE(a."Alert_Text", a."Review_Message", a."Alert_State"),
                                'state', a."Alert_State", 'delivery', a."Alert_Delivery_Status",
                                'note', COALESCE(a."Review_Message", a."Mapping_ID", a."Edge_ID", ''))
                            ORDER BY a."Created_At" DESC), '[]'::json)
                     FROM (
                         SELECT al."Alert_Log_ID", al."Created_At", al."Alert_Text", al."Review_Message",
                                al."Alert_State", al."Alert_Delivery_Status", al."Mapping_ID", al."Edge_ID"
                         FROM public."ALERT_LOG" al
                         WHERE al."Session_ID"=ds."Session_ID"
                         ORDER BY al."Created_At" DESC LIMIT 100
                     ) a),
                    (SELECT COALESCE(json_agg(json_build_object(
                                'id', d."Decision_Log_ID", 'time', d."Decision_Timestamp",
                                'decision', d."Decision", 'status', d."Decision_Status",
                                'commit', d."Commit_Status", 'selected', d."Selected_Route_ID",
                                'active', d."Active_Route_ID", 'snapshot', d."Snapshot_ID",
                                'rejectionReason', d."Rejection_Reason")
                            ORDER BY d."Decision_Timestamp" DESC), '[]'::json)
                     FROM (
                         SELECT dl."Decision_Log_ID", dl."Decision_Timestamp", dl."Decision",
                                dl."Decision_Status", dl."Commit_Status", dl."Selected_Route_ID",
                                dl."Active_Route_ID", dl."Snapshot_ID", dl."Rejection_Reason"
                         FROM public."ROUTE_DECISION_LOG" dl
                         WHERE dl."Session_ID"=ds."Session_ID"
                         ORDER BY dl."Decision_Timestamp" DESC LIMIT 100
                     ) d),
                    (SELECT json_agg(json_build_object(
                                'mappingId', hm."Mapping_ID", 'edgeId', hm."Edge_ID",
                                'longitude', ST_X(ST_LineInterpolatePoint(oe."Geometry",0.5)),
                                'latitude', ST_Y(ST_LineInterpolatePoint(oe."Geometry",0.5)))
                     )
                     FROM public."ROUTE_EDGE" re
                     JOIN public."HISTORICAL_MAPPING" hm
                       ON hm."Graph_Version"=re."Graph_Version" AND hm."Edge_ID"=re."Edge_ID"
                     JOIN public."OSM_EDGE" oe
                       ON oe."Graph_Version"=hm."Graph_Version" AND oe."Edge_ID"=hm."Edge_ID"
                     WHERE re."Route_ID"=ds."Active_Route_ID"
                       AND hm."Scenario_ID"=ds."Scenario_ID"
                       AND hm."Dataset_Version"=ds."Dataset_Version"
                       AND hm."MapMatch_Rule_Version"=ds."MapMatch_Rule_Version"
                       AND hm."Mapping_Scope"='LOCATION_SCENARIO_EDGE'
                       AND hm."Graph_Check_Status"='PASS'
                       AND hm."Mapping_Review_Status"='CANDIDATE'
                       AND hm."Historical_Advisory_Flag"='HISTORICAL_ADVISORY'
                       AND hm."Flagged_For_Historical_Alert"='YES'
                       AND hm."Field_Verification_Status" IN ('OPEN','PENDING','VERIFIED')),
                    (SELECT al."Alert_Evaluation_Status"
                     FROM public."ALERT_LOG" al WHERE al."Session_ID"=ds."Session_ID"
                     ORDER BY al."Created_At" DESC LIMIT 1),
                    (SELECT al."Alert_State"
                     FROM public."ALERT_LOG" al WHERE al."Session_ID"=ds."Session_ID"
                     ORDER BY al."Created_At" DESC LIMIT 1),
                    (SELECT COUNT(*) FROM public."ALERT_LOG" al WHERE al."Session_ID"=ds."Session_ID"),
                    (SELECT COUNT(*) FROM public."ROUTE_DECISION_LOG" dl WHERE dl."Session_ID"=ds."Session_ID"),
                    (SELECT COUNT(*) FROM public."ALERT_LOG" al WHERE al."Session_ID"=ds."Session_ID" AND al."Alert_Delivery_Status"='SENT'),
                    (SELECT COUNT(*) FROM public."ROUTE_DECISION_LOG" dl WHERE dl."Session_ID"=ds."Session_ID" AND dl."Decision"='SWITCH' AND dl."Decision_Status"='ACCEPTED' AND dl."Commit_Status"='SUCCESS')
                FROM public."DELIVERY_SESSION" ds
                ORDER BY "Created_At" DESC
                LIMIT %s
                """,
                (limit,),
            )
            rows = cur.fetchall()
            sessions = []
            for row in rows:
                cur.execute(
                    """
                    SELECT "Transition_ID", "Previous_Status", "New_Status",
                           "Source_Event", "Reason", "Event_Timestamp"
                    FROM public."SESSION_STATUS_TRANSITION_LOG"
                    WHERE "Session_ID" = %s
                    ORDER BY "Event_Timestamp" ASC
                    """,
                    (row[0],),
                )
                transitions = [
                    {
                        "Transition_ID": t[0],
                        "Previous_Status": t[1],
                        "New_Status": t[2],
                        "Source_Event": t[3],
                        "Reason": t[4],
                        "Event_Timestamp": t[5].isoformat() if t[5] else None,
                    }
                    for t in cur.fetchall()
                ]
                cur.execute(
                    '''SELECT "Endpoint_Role", "Endpoint_Label", "Input_Latitude",
                              "Input_Longitude", "Matched_Node_ID", "Snap_Distance_m",
                              "Resolution_Method", "Source_URL"
                       FROM public."SESSION_ENDPOINT_RESOLUTION"
                       WHERE "Session_ID"=%s''',
                    (row[0],),
                )
                endpoint_rows = cur.fetchall()
                endpoints = {e[0]: {
                    "Endpoint_Label": e[1],
                    "Input_Latitude": e[2], "Input_Longitude": e[3],
                    "Matched_Node_ID": int(e[4]), "Snap_Distance_m": float(e[5]) if e[5] is not None else None,
                    "Resolution_Method": e[6], "Source_URL": e[7],
                } for e in endpoint_rows}
                sessions.append({
                    "Session_ID": row[0],
                    "Session_Status": row[1],
                    "Confirmation_Status": row[2],
                    "Created_At": row[3].isoformat() if row[3] else None,
                    "Started_At": None,
                    "Origin_Node_ID": int(row[4]) if row[4] is not None else None,
                    "Destination_Node_ID": int(row[5]) if row[5] is not None else None,
                    "Origin_Name": endpoints.get("ORIGIN", {}).get("Endpoint_Label") or (f"OSM Node {row[4]}" if row[4] is not None else "Chưa xác định"),
                    "Destination_Name": endpoints.get("DESTINATION", {}).get("Endpoint_Label") or (f"OSM Node {row[5]}" if row[5] is not None else "Chưa xác định"),
                    "Endpoint_Resolutions": endpoints,
                    "Origin_Selection_Method": row[6],
                    "GPS_Source_Type": row[7],
                    "Baseline_Route_ID": row[8],
                    "Active_Route_ID": row[9],
                    "Graph_Version": row[10],
                    "Dataset_Version": row[11],
                    "Config_Version": row[12],
                    "Algorithm_Version": row[13],
                    "MapMatch_Rule_Version": row[14],
                    "Parameter_Snapshot_ID": row[15],
                    "GPS_Samples": int(row[16] or 0),
                    "Route_Count": int(row[17] or 0),
                    "Route_IDs": row[18] or [],
                    "Route_Geometry": json.loads(row[20])["coordinates"] if row[20] else [],
                    "Alerts": row[21] or [],
                    "Decisions": row[22] or [],
                    "Historical_Edges": row[23] or [],
                    "Alert_Evaluation_Status": row[24] or "NOT_EVALUATED",
                    "Alert_State": row[25],
                    "Alert_Record_Count": int(row[26] or 0),
                    "Decision_Record_Count": int(row[27] or 0),
                    "Alert_Sent_Count": int(row[28] or 0),
                    "Successful_Switch_Count": int(row[29] or 0),
                    "Started_At": row[19].isoformat() if row[19] else None,
                    "Transitions": [
                        {
                            "time": t["Event_Timestamp"],
                            "from": t["Previous_Status"] or "—",
                            "to": t["New_Status"],
                            "reason": t["Reason"] or t["Source_Event"] or "",
                        }
                        for t in transitions
                    ],
                })
        return {"items": sessions, "count": len(sessions), "source": "postgresql"}
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Could not load Admin sessions from PostgreSQL ({type(exc).__name__}).",
        )
    finally:
        conn.close()


@app.get("/api/admin/sessions/{session_id}")
def admin_session_detail(session_id: str):
    """Return one persisted Session and its status transition audit."""
    result = admin_list_sessions(limit=500)
    for item in result["items"]:
        if item["Session_ID"] == session_id:
            return item
    raise HTTPException(status_code=404, detail="Session not found.")


@app.get("/api/admin/historical-mappings")
def admin_historical_mapping_summary():
    """Read mapping totals from the reviewed database table; never infer mappings."""
    conn = get_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''SELECT COUNT(*), COUNT(DISTINCT "Edge_ID"),
                          COUNT(*) FILTER (WHERE "Flagged_For_Historical_Alert" = 'YES')
                   FROM public."HISTORICAL_MAPPING"'''
            )
            total, unique_edges, alert_flagged = cur.fetchone()
            cur.execute(
                '''SELECT "Mapping_Scope", "Mapping_Review_Status", "Graph_Check_Status",
                          "Field_Verification_Status", "Flagged_For_Historical_Alert", COUNT(*)
                   FROM public."HISTORICAL_MAPPING"
                   GROUP BY 1,2,3,4,5 ORDER BY 1,2,3,4,5'''
            )
            groups = [
                {"mappingScope": row[0], "reviewStatus": row[1], "graphCheckStatus": row[2],
                 "fieldVerificationStatus": row[3], "alertFlag": row[4], "count": row[5]}
                for row in cur.fetchall()
            ]
        return {
            "source": "postgresql",
            "total_mapping": total,
            "unique_edges": unique_edges,
            "alert_flagged": alert_flagged,
            "groups": groups,
            "evaluation_status": "NOT_EVALUATED",
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not read historical mappings ({type(exc).__name__}).")
    finally:
        conn.close()


@app.get("/api/sessions/active")
def active_sessions():
    """Return persisted active sessions so a connected Driver can recover after reload."""
    conn = get_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''SELECT ds."Session_ID", ds."Session_Status", ds."Confirmation_Status",
                          ds."GPS_Source_Type", ds."Origin_Node_ID", ds."Destination_Node_ID",
                          ds."Graph_Version", ds."Dataset_Version", ds."Config_Version",
                          ds."Algorithm_Version", ds."MapMatch_Rule_Version", ds."Scenario_ID",
                          ds."Active_Route_ID", r."Distance_km", ST_AsGeoJSON(r."Route_Geometry"),
                          (SELECT COUNT(*) FROM public."GPS_SAMPLE" gs WHERE gs."Session_ID"=ds."Session_ID"),
                          (SELECT json_build_object(
                              'GPS_Sample_ID', gs."GPS_Sample_ID", 'Step_No', gs."Step_No",
                              'Latitude', gs."Latitude", 'Longitude', gs."Longitude",
                              'Accuracy_m', gs."Accuracy_m", 'Sample_Timestamp', gs."Sample_Timestamp",
                              'Received_At', gs."Received_At", 'Along_Route_Distance_m', gs."Along_Route_Distance_m",
                              'GPS_MapMatch_Status', gs."GPS_MapMatch_Status")
                           FROM public."GPS_SAMPLE" gs WHERE gs."Session_ID"=ds."Session_ID"
                           ORDER BY gs."Step_No" DESC LIMIT 1)
                          ,(SELECT COALESCE(json_agg(json_build_object(
                              'Endpoint_Role', se."Endpoint_Role", 'Endpoint_Label', se."Endpoint_Label",
                              'Input_Latitude', se."Input_Latitude", 'Input_Longitude', se."Input_Longitude",
                              'Matched_Node_ID', se."Matched_Node_ID", 'Snap_Distance_m', se."Snap_Distance_m",
                              'Resolution_Method', se."Resolution_Method", 'Source_URL', se."Source_URL")), '[]'::json)
                           FROM public."SESSION_ENDPOINT_RESOLUTION" se WHERE se."Session_ID"=ds."Session_ID"),
                          (SELECT json_build_object(
                              'Transition_ID', st."Transition_ID", 'Session_ID', st."Session_ID",
                              'Previous_Status', st."Previous_Status", 'New_Status', st."New_Status",
                              'Source_Event', st."Source_Event", 'Reason', st."Reason",
                              'Event_Timestamp', st."Event_Timestamp", 'Elapsed_ms', st."Elapsed_ms",
                              'Graph_Version', st."Graph_Version", 'Config_Version', st."Config_Version")
                           FROM public."SESSION_STATUS_TRANSITION_LOG" st
                           WHERE st."Session_ID"=ds."Session_ID"
                           ORDER BY st."Event_Timestamp" DESC, st."Transition_ID" DESC LIMIT 1)
                   FROM public."DELIVERY_SESSION" ds
                   LEFT JOIN public."ROUTE" r ON r."Session_ID"=ds."Session_ID"
                                                AND r."Route_ID"=ds."Active_Route_ID"
                   WHERE ds."Session_Status" IN ('RUNNING','PAUSED')
                   ORDER BY ds."Created_At" DESC'''
            )
            rows = cur.fetchall()
        items = []
        for row in rows:
            geometry = json.loads(row[14])["coordinates"] if row[14] else []
            items.append({
                "sessionId": row[0], "sessionStatus": row[1], "confirmationStatus": row[2],
                "gpsSourceType": row[3], "originNodeId": int(row[4]), "destinationNodeId": int(row[5]),
                "graphVersion": row[6], "datasetVersion": row[7], "configVersion": row[8],
                "algorithmVersion": row[9], "mapMatchRuleVersion": row[10], "scenarioId": row[11],
                "activeRouteId": row[12], "routeDistanceKm": float(row[13]) if row[13] is not None else None,
                "routeGeometry": geometry, "gpsSamples": int(row[15] or 0), "latestGpsSample": row[16],
                "endpointResolutions": row[17] or [], "latestStatusTransition": row[18],
            })
        return {"items": items, "count": len(items), "source": "postgresql"}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not recover active Sessions ({type(exc).__name__}).")
    finally:
        conn.close()


@app.post("/api/routes/shortest-path")
def shortest_path(request: RouteRequest):
    require_fixed_graph()
    # Keep the existing Dijkstra endpoint and response contract unchanged.
    if request.origin_node_id == request.destination_node_id:
        return {
            "found": True,
            "graph_version": GRAPH_VERSION,
            "distance_m": 0,
            "nodes": [request.origin_node_id],
            "edges": [],
            "node_count": 1,
            "edge_count": 0,
        }

    graph, edge_count, _ = load_graph()
    result = run_dijkstra(graph, request.origin_node_id, request.destination_node_id)

    if result is None:
        return {
            "found": False,
            "graph_version": GRAPH_VERSION,
            "loaded_edge_count": edge_count,
            "origin_node_id": request.origin_node_id,
            "destination_node_id": request.destination_node_id,
            "message": "No directed path found.",
        }

    return {
        "found": True,
        "graph_version": GRAPH_VERSION,
        "loaded_edge_count": edge_count,
        "origin_node_id": request.origin_node_id,
        "destination_node_id": request.destination_node_id,
        **{**result, "distance_m": round(result["distance_m"], 2)},
        "node_count": len(result["nodes"]),
        "edge_count": len(result["edges"]),
    }


@app.post("/api/routes/k-shortest-paths")
def k_shortest_paths(request: KShortestPathRequest):
    """Return up to k loopless shortest directed paths using Yen's algorithm."""
    require_fixed_graph()
    if request.origin_node_id == request.destination_node_id:
        return {
            "found": True,
            "algorithm": "Yen K-shortest paths",
            "graph_version": GRAPH_VERSION,
            "loaded_edge_count": 0,
            "origin_node_id": request.origin_node_id,
            "destination_node_id": request.destination_node_id,
            "requested_k": request.k,
            "returned_count": 1,
            "routes": [{
                "rank": 1,
                "distance_m": 0,
                "nodes": [request.origin_node_id],
                "edges": [],
                "node_count": 1,
                "edge_count": 0,
            }],
            "message": "Origin and destination are the same node.",
        }

    graph, edge_count, edge_weights = load_graph()
    routes = run_yen(
        graph,
        edge_weights,
        request.origin_node_id,
        request.destination_node_id,
        request.k,
    )

    if not routes:
        return {
            "found": False,
            "algorithm": "Yen K-shortest paths",
            "graph_version": GRAPH_VERSION,
            "loaded_edge_count": edge_count,
            "origin_node_id": request.origin_node_id,
            "destination_node_id": request.destination_node_id,
            "requested_k": request.k,
            "returned_count": 0,
            "routes": [],
            "message": "No directed path found.",
        }

    formatted_routes = []
    for rank, route in enumerate(routes, start=1):
        formatted_routes.append({
            "rank": rank,
            **{**route, "distance_m": round(route["distance_m"], 2)},
            "node_count": len(route["nodes"]),
            "edge_count": len(route["edges"]),
        })

    return {
        "found": True,
        "algorithm": "Yen K-shortest paths",
        "graph_version": GRAPH_VERSION,
        "loaded_edge_count": edge_count,
        "origin_node_id": request.origin_node_id,
        "destination_node_id": request.destination_node_id,
        "requested_k": request.k,
        "returned_count": len(formatted_routes),
        "routes": formatted_routes,
        "message": "Fewer than requested routes may be returned when the directed graph has no more loopless alternatives.",
    }


@app.post("/api/historical-mappings/eligible")
def get_eligible_historical_edges(request: HistoricalEligibilityRequest):
    """Return source-backed candidate edges for exposure and scenario-scoped planning avoidance."""
    conn = get_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''SELECT COUNT(*) FROM public."DATASET_VERSION" WHERE "Dataset_Version"=%s''',
                (request.dataset_version,),
            )
            if not cur.fetchone()[0]:
                raise HTTPException(status_code=404, detail="Dataset version is not registered.")
            cur.execute(
                '''SELECT 1 FROM public."CONFIG_SET" WHERE "Config_Version"=%s''',
                (request.config_version,),
            )
            if not cur.fetchone():
                raise HTTPException(status_code=404, detail="Config version is not registered.")
            cur.execute(
                '''SELECT DISTINCT hm."Edge_ID"
                   FROM public."HISTORICAL_MAPPING" hm
                   JOIN public."OSM_EDGE" oe
                     ON oe."Graph_Version"=hm."Graph_Version" AND oe."Edge_ID"=hm."Edge_ID"
                   WHERE hm."Graph_Version"=%s AND hm."Dataset_Version"=%s
                     AND hm."MapMatch_Rule_Version"=%s
                     AND hm."Mapping_Scope"='LOCATION_SCENARIO_EDGE' AND hm."Graph_Check_Status"='PASS'
                     AND hm."Mapping_Review_Status"='CANDIDATE' AND hm."Historical_Advisory_Flag"='HISTORICAL_ADVISORY'
                     AND hm."Flagged_For_Historical_Alert"='YES' AND hm."Field_Verification_Status" IN ('OPEN','PENDING','VERIFIED')
                   ORDER BY hm."Edge_ID"''',
                (request.graph_version, request.dataset_version, request.map_match_rule_version),
            )
            edges = [row[0] for row in cur.fetchall()]
        return {
            "evaluationStatus": "EVALUATED", "scenarioId": request.scenario_id,
            "graphVersion": request.graph_version, "datasetVersion": request.dataset_version,
            "mapMatchRuleVersion": request.map_match_rule_version,
            "matchingScope": "ALL_ELIGIBLE_HISTORICAL_SCENARIOS",
            "edgeIds": sorted(set(edges)), "avoidanceEdgeIds": [],
            "eligibilityStatus": "HISTORICAL_CANDIDATES; AVOIDANCE_SEGMENT_DERIVED_FROM_SENT_ALERT",
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not load historical candidate edges ({type(exc).__name__}).")
    finally:
        conn.close()


@app.post("/api/sessions/{session_id}/reroute-options")
def create_reroute_options(session_id: str, request: RerouteOptionsRequest):
    """Persist a Yen comparison from the exact, verified GPS origin and return real OSM routes."""
    position = request.origin_current_position
    sample_id = str(position.get("GPS_Sample_ID") or "")
    if not sample_id or session_id == "":
        raise HTTPException(status_code=422, detail="A persisted source GPS_SAMPLE is required.")
    conn = get_connection()
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    '''SELECT "Session_Status","Confirmation_Status","Active_Route_ID","Origin_Node_ID",
                              "Destination_Node_ID","OD_Version","Graph_Version","Dataset_Version",
                              "MapMatch_Rule_Version","Algorithm_Version","Config_Version","Scenario_ID","GPS_Source_Type"
                       FROM public."DELIVERY_SESSION" WHERE "Session_ID"=%s FOR UPDATE''',
                    (session_id,),
                )
                session = cur.fetchone()
                if not session:
                    raise HTTPException(status_code=404, detail="Session not found.")
                (session_status, confirmation, active_route_id, origin_node, destination_node, od_version,
                 graph_version, dataset_version, mapmatch_version, algorithm_version, config_version,
                 scenario_id, gps_source) = session
                if session_status not in ("RUNNING", "PAUSED") or confirmation != "CONFIRMED":
                    raise HTTPException(status_code=409, detail="Yen options require a confirmed RUNNING or PAUSED Session.")
                if not active_route_id or request.graph_version != graph_version or request.destination_node_id != int(destination_node):
                    raise HTTPException(status_code=409, detail="Route request does not match the active Session graph/destination.")
                if request.config_version != config_version:
                    raise HTTPException(status_code=409, detail="Route request Config_Version does not match Session.")
                cur.execute(
                    '''SELECT gs."Route_ID",gs."Current_Origin_Type",gs."Matched_Node_ID",gs."Current_Edge_ID",
                              gs."Direction",gs."Offset_m",gs."Progress",gs."GPS_MapMatch_Status",
                              gs."Latitude",gs."Longitude",gs."Sample_Timestamp",gs."Received_At",
                              gs."Along_Route_Distance_m",gs."Step_No"
                       FROM public."GPS_SAMPLE" gs
                       WHERE gs."Session_ID"=%s AND gs."GPS_Sample_ID"=%s''',
                    (session_id, sample_id),
                )
                gps = cur.fetchone()
                if not gps or gps[7] != "VERIFIED" or gps[0] != active_route_id:
                    raise HTTPException(status_code=409, detail="Source GPS_SAMPLE is not VERIFIED on the active route.")
                (sample_route_id, origin_type, matched_node, current_edge, direction, offset_m, edge_progress,
                 map_status, gps_lat, gps_lon, sample_timestamp, received_at, along_m, step_no) = gps
                cur.execute(
                    '''SELECT "GPS_Sample_Max_Age_s" FROM public."CONFIG_SET" WHERE "Config_Version"=%s''',
                    (config_version,),
                )
                config_age_row = cur.fetchone()
                if not config_age_row:
                    raise HTTPException(status_code=409, detail="Session CONFIG_SET is missing.")
                max_age = float(config_age_row[0])
                cur.execute('SELECT EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP-%s))', (received_at,))
                if float(cur.fetchone()[0]) > max_age:
                    raise HTTPException(status_code=409, detail="Source GPS_SAMPLE is stale; collect a fresh verified fix before Yen.")
                if origin_type not in ("NODE", "MID_EDGE"):
                    raise HTTPException(status_code=409, detail="GPS_SAMPLE does not provide a routable NODE/MID_EDGE origin.")
                trigger_mapping_id = None
                trigger_edge_id = None
                if request.reroute_trigger_id:
                    cur.execute(
                        '''SELECT al."Mapping_ID",al."Edge_ID"
                           FROM public."REROUTE_TRIGGER" rt
                           JOIN public."ALERT_LOG" al ON al."Alert_Log_ID"=rt."Alert_Log_ID"
                           WHERE rt."Session_ID"=%s AND rt."Reroute_Trigger_ID"=%s
                             AND rt."Trigger_Status" IN ('SENT','COMPLETED')
                             AND al."Alert_Delivery_Status"='SENT'
                             AND al."Alert_State" IN ('APPROACHING_HISTORICAL_EDGE','ON_HISTORICAL_EDGE')''',
                        (session_id, request.reroute_trigger_id),
                    )
                    trigger_row = cur.fetchone()
                    if not trigger_row or not trigger_row[0] or not trigger_row[1]:
                        raise HTTPException(status_code=409, detail="Reroute trigger is not linked to a sent historical alert for this Session.")
                    trigger_mapping_id, trigger_edge_id = trigger_row
                else:
                    raise HTTPException(status_code=409, detail="No sent historical alert trigger is linked to this sample.")

                virtual = None
                from_node = to_node = None
                residual_m = 0.0
                if origin_type == "MID_EDGE":
                    cur.execute(
                        '''SELECT vo."Virtual_Origin_ID",vo."Original_Edge_ID",vo."Projected_Lat",vo."Projected_Lon",
                                  vo."Offset_m",vo."Progress",vo."Direction",vo."Remaining_Length_m",
                                  oe."From_Node_ID",oe."To_Node_ID"
                           FROM public."VIRTUAL_ORIGIN" vo
                           JOIN public."OSM_EDGE" oe ON oe."Graph_Version"=vo."Graph_Version" AND oe."Edge_ID"=vo."Original_Edge_ID"
                           WHERE vo."GPS_Sample_ID"=%s AND vo."Graph_Version"=%s''',
                        (sample_id, graph_version),
                    )
                    virtual = cur.fetchone()
                    if not virtual or virtual[1] != current_edge:
                        raise HTTPException(status_code=409, detail="Verified MID_EDGE sample has no matching persisted VIRTUAL_ORIGIN. Restart tracking to collect one with the corrected backend.")
                    virtual_id, current_edge, virtual_lat, virtual_lon, offset_m, edge_progress, direction, residual_m, from_node, to_node = virtual
                    residual_m = float(residual_m)
                    start_node = int(to_node) if direction == "FORWARD" else int(from_node)
                else:
                    virtual_id = None
                    start_node = int(matched_node)

                cur.execute(
                    '''SELECT "Parameter_Snapshot_ID","Reference_Speed_Used","Simulation_Speed_kmh",
                              "GPS_Update_Interval_s","Step_Distance_m","Yen_K","Jaccard_Threshold",
                              "Warning_Distance_m","Debounce_s","Cooldown_s","Scenario_ID","Avoidance_Scope",
                              "Exposure_Evaluation_Scope","Cost_Config_ID","Ranking_Rule_ID",
                              "Avoidance_Policy_Version","Exposure_Rule_Version","Graph_Version",
                              "Dataset_Version","MapMatch_Rule_Version","Algorithm_Version","Config_Version",
                              "GPS_Accuracy_Threshold_m","GPS_Sample_Max_Age_s"
                       FROM public."PARAMETER_SNAPSHOT"
                       WHERE "Session_ID"=%s AND "GPS_Sample_ID" IS NULL AND "Reroute_Run_ID" IS NULL
                       ORDER BY "Snapshot_Timestamp" DESC LIMIT 1''',
                    (session_id,),
                )
                base_parameters = cur.fetchone()
                if not base_parameters:
                    raise HTTPException(status_code=409, detail="Initial PARAMETER_SNAPSHOT is missing.")
                (base_ps_id, reference_speed, speed_kmh, gps_interval, step_distance, yen_k, jaccard,
                 warning_distance, debounce, cooldown, ps_scenario, avoidance_scope, exposure_scope,
                 cost_config, ranking_rule, avoidance_policy, exposure_rule, ps_graph, ps_dataset,
                 ps_mapmatch, ps_algorithm, ps_config, gps_accuracy, gps_max_age) = base_parameters
                if ps_scenario != scenario_id or ps_graph != graph_version or ps_dataset != dataset_version or ps_mapmatch != mapmatch_version:
                    raise HTTPException(status_code=409, detail="Initial parameter snapshot versions do not match Session.")

                cur.execute(
                    '''SELECT hm."Mapping_ID",hm."Edge_ID",hm."Location_ID",hm."Confidence",
                              hm."Field_Verification_Status",hm."Mapping_Note",
                              ST_Y(ST_LineInterpolatePoint(oe."Geometry",0.5)),
                              ST_X(ST_LineInterpolatePoint(oe."Geometry",0.5)),hm."Physical_Segment_ID"
                       FROM public."HISTORICAL_MAPPING" hm
                       JOIN public."OSM_EDGE" oe ON oe."Graph_Version"=hm."Graph_Version" AND oe."Edge_ID"=hm."Edge_ID"
                       WHERE hm."Graph_Version"=%s AND hm."Dataset_Version"=%s
                         AND hm."MapMatch_Rule_Version"=%s AND hm."Mapping_Scope"='LOCATION_SCENARIO_EDGE'
                         AND hm."Graph_Check_Status"='PASS' AND hm."Mapping_Review_Status"='CANDIDATE'
                         AND hm."Historical_Advisory_Flag"='HISTORICAL_ADVISORY'
                         AND hm."Flagged_For_Historical_Alert"='YES'
                         AND hm."Field_Verification_Status" IN ('OPEN','PENDING','VERIFIED')''',
                    (graph_version, dataset_version, mapmatch_version),
                )
                mappings = cur.fetchall()
                mappings_by_edge = defaultdict(list)
                for mapping in mappings:
                    mappings_by_edge[mapping[1]].append(mapping)
                mapping_ids = {row[0] for row in mappings}
                eligible_edge_set = {row[1] for row in mappings}
                requested_eligible = set(request.eligible_historical_edge_ids)
                if not requested_eligible.issubset(eligible_edge_set):
                    raise HTTPException(status_code=409, detail="Historical candidate edge list does not match the database eligibility set.")
                triggered_mapping = next((row for row in mappings if row[0] == trigger_mapping_id and row[1] == trigger_edge_id), None)
                if not triggered_mapping:
                    raise HTTPException(status_code=409, detail="The sent alert's historical mapping is not eligible for this graph and dataset.")
                triggered_segment_id = triggered_mapping[8]
                selected_avoid_edges = {
                    row[1] for row in mappings
                    if row[1] == trigger_edge_id or (triggered_segment_id and row[8] == triggered_segment_id)
                }
                if not selected_avoid_edges:
                    raise HTTPException(status_code=409, detail="The sent alert does not resolve to an eligible historical edge to avoid.")

                cur.execute(
                    '''SELECT oe."Edge_ID",oe."From_Node_ID",oe."To_Node_ID",oe."Length_m"
                       FROM public."OSM_EDGE" oe WHERE oe."Graph_Version"=%s ORDER BY oe."Edge_ID"''',
                    (graph_version,),
                )
                graph_rows = cur.fetchall()
                graph = defaultdict(list)
                weights = {}
                endpoints = {}
                for edge_id, edge_from, edge_to, length_m in graph_rows:
                    weight = float(length_m)
                    if weight > 0:
                        graph[int(edge_from)].append((int(edge_to), weight, edge_id))
                        weights[edge_id] = weight
                        endpoints[edge_id] = (int(edge_from), int(edge_to))
                yen_graph = defaultdict(list)
                for node_id, outgoing in graph.items():
                    yen_graph[node_id] = [arc for arc in outgoing if arc[2] not in selected_avoid_edges]

                # Yen is used to find loopless shortest paths, then we retain a
                # small pool so duplicate-looking alternatives can be filtered.
                # Commercial routers similarly cap route sharing; 0.60 follows
                # the conservative default share factor documented by GraphHopper.
                candidate_pool_size = max(10, min(15, request.k * 5))
                max_shared_distance_ratio = 0.60
                residual_prefix = [current_edge] if origin_type == "MID_EDGE" else []
                current_path = None
                alternative_paths = []
                if origin_type == "MID_EDGE":
                    cur.execute(
                        '''SELECT re."Sequence_No",re."Edge_ID",re."Segment_Length_m"
                           FROM public."ROUTE_EDGE" re WHERE re."Route_ID"=%s ORDER BY re."Sequence_No"''',
                        (sample_route_id,),
                    )
                    active_edges = cur.fetchall()
                    current_index = next((i for i,row in enumerate(active_edges) if row[1] == current_edge), None)
                    if current_index is None:
                        raise HTTPException(status_code=409, detail="Current GPS edge is not part of the active persisted route.")
                    tail = [row[1] for row in active_edges[current_index+1:]]
                    current_nodes = [int(from_node), int(to_node)]
                    for edge_id in tail:
                        edge_ends = endpoints.get(edge_id)
                        if not edge_ends or current_nodes[-1] != edge_ends[0]:
                            raise HTTPException(status_code=409, detail="Active route edge continuity failed after the current GPS position.")
                        current_nodes.append(edge_ends[1])
                    current_distance = residual_m + sum(weights[edge_id] for edge_id in tail)
                    current_path = {"nodes": current_nodes, "edges": residual_prefix + tail,
                                    "distance_m": current_distance, "residual_length_m": residual_m}
                    yen_paths = run_yen(yen_graph, weights, start_node, int(destination_node), candidate_pool_size)
                    for path in yen_paths:
                        combined = residual_prefix + path["edges"]
                        if combined == current_path["edges"]:
                            continue
                        alternative_paths.append({"nodes": [int(from_node)] + path["nodes"],
                                                  "edges": combined, "distance_m": residual_m + path["distance_m"],
                                                  "residual_length_m": residual_m})
                else:
                    cur.execute(
                        '''SELECT re."Sequence_No",re."Edge_ID",oe."From_Node_ID",oe."To_Node_ID",re."Segment_Length_m"
                           FROM public."ROUTE_EDGE" re
                           JOIN public."OSM_EDGE" oe ON oe."Graph_Version"=re."Graph_Version" AND oe."Edge_ID"=re."Edge_ID"
                           WHERE re."Route_ID"=%s ORDER BY re."Sequence_No"''',
                        (sample_route_id,),
                    )
                    active_edges = cur.fetchall()
                    current_index = next((i for i,row in enumerate(active_edges) if int(row[2]) == int(matched_node)), None)
                    if current_index is None:
                        raise HTTPException(status_code=409, detail="Current GPS node is not on the active persisted route.")
                    tail = active_edges[current_index:]
                    current_nodes = [int(matched_node)]
                    for _,edge_id,edge_from,edge_to,_ in tail:
                        if int(edge_from) != current_nodes[-1]:
                            raise HTTPException(status_code=409, detail="Active route continuity failed after the current GPS node.")
                        current_nodes.append(int(edge_to))
                    current_path = {
                        "nodes": current_nodes, "edges": [row[1] for row in tail],
                        "distance_m": sum(float(row[4]) for row in tail), "residual_length_m": 0.0,
                    }
                    yen_paths = run_yen(yen_graph, weights, start_node, int(destination_node), candidate_pool_size)
                    alternative_paths = [
                        dict(path, residual_length_m=0.0)
                        for path in yen_paths if path["edges"] != current_path["edges"]
                    ]
                if not current_path or not current_path["edges"]:
                    raise HTTPException(status_code=404, detail="No valid remaining route exists from the verified GPS origin.")

                # Reject near-copies of the pinned current route and of one
                # another. Edge Jaccard uses the versioned config threshold;
                # shared-distance filtering catches long common corridors that
                # Jaccard understates when one route has extra detour edges.
                raw_alternative_count = len(alternative_paths)
                diverse_alternatives = []
                duplicate_alternative_count = 0
                jaccard_cutoff = float(jaccard) if jaccard is not None else 0.8
                for candidate in sorted(alternative_paths, key=lambda item: (float(item["distance_m"]), path_signature(item))):
                    too_similar = False
                    for comparison in [current_path, *diverse_alternatives]:
                        overlap = path_overlap_metrics(candidate, comparison, weights)
                        if (overlap["jaccard"] >= jaccard_cutoff
                                or overlap["shared_distance_ratio"] > max_shared_distance_ratio):
                            too_similar = True
                            break
                    if too_similar:
                        duplicate_alternative_count += 1
                        continue
                    diverse_alternatives.append(candidate)
                    if len(diverse_alternatives) >= min(2, request.k):
                        break
                alternative_paths = diverse_alternatives

                reroute_run_id = "RR-" + uuid.uuid4().hex[:20].upper()
                parameter_snapshot_id = "PS-" + uuid.uuid4().hex[:20].upper()
                snapshot_id = "CS-" + uuid.uuid4().hex[:20].upper()
                now = datetime.now(timezone.utc)
                cur.execute(
                    '''INSERT INTO public."REROUTE_RUN" ("Reroute_Run_ID","Session_ID","Reroute_Trigger_ID","GPS_Sample_ID","Run_Status","Started_At")
                       VALUES (%s,%s,%s,%s,'STARTED',%s)''',
                    (reroute_run_id, session_id, request.reroute_trigger_id, sample_id, now),
                )
                parameter_values = [parameter_snapshot_id, session_id, reroute_run_id, request.reroute_trigger_id,
                    sample_id, float(gps_lat), float(gps_lon), sample_timestamp,
                    Json(reference_speed) if reference_speed is not None else None, speed_kmh,
                    gps_interval, step_distance, min(5, request.k), jaccard, warning_distance, debounce,
                    cooldown, scenario_id, avoidance_scope, exposure_scope, cost_config, ranking_rule,
                    avoidance_policy, exposure_rule, graph_version, dataset_version, mapmatch_version,
                    algorithm_version, config_version, now, gps_source, gps_accuracy, gps_max_age]
                parameter_columns = ["Parameter_Snapshot_ID","Session_ID","Reroute_Run_ID","Reroute_Trigger_ID","GPS_Sample_ID",
                    "Trigger_Lat","Trigger_Lon","Trigger_Timestamp","Reference_Speed_Used","Simulation_Speed_kmh",
                    "GPS_Update_Interval_s","Step_Distance_m","Yen_K","Jaccard_Threshold","Warning_Distance_m",
                    "Debounce_s","Cooldown_s","Scenario_ID","Avoidance_Scope","Exposure_Evaluation_Scope",
                    "Cost_Config_ID","Ranking_Rule_ID","Avoidance_Policy_Version","Exposure_Rule_Version",
                    "Graph_Version","Dataset_Version","MapMatch_Rule_Version","Algorithm_Version","Config_Version",
                    "Snapshot_Timestamp","GPS_Source_Type","GPS_Accuracy_Threshold_m","GPS_Sample_Max_Age_s"]
                cur.execute(
                    f'''INSERT INTO public."PARAMETER_SNAPSHOT" ({','.join('"'+c+'"' for c in parameter_columns)})
                        VALUES ({','.join(['%s']*len(parameter_columns))})''', tuple(parameter_values),
                )

                route_rows = []
                route_ids = []
                path_specs = [(current_path, "CURRENT", 0)] + [(path, "ALTERNATIVE", rank) for rank,path in enumerate(alternative_paths, start=1)]
                for path, route_type, rank in path_specs:
                    overlap_with_current = path_overlap_metrics(path, current_path, weights)
                    route_difference_percent = round((1.0 - overlap_with_current["shared_distance_ratio"]) * 100.0, 1)
                    route_id = "RT-" + uuid.uuid4().hex[:20].upper()
                    route_ids.append(route_id)
                    edge_ids = path["edges"]
                    if len(path["nodes"]) != len(edge_ids)+1:
                        raise HTTPException(status_code=500, detail="Yen result node/edge sequence is inconsistent.")
                    geometry_node_ids = path["nodes"][1:] if origin_type == "MID_EDGE" else path["nodes"]
                    cur.execute(
                        '''SELECT n."Node_ID",n."Longitude",n."Latitude"
                           FROM unnest(%s::bigint[]) WITH ORDINALITY AS p(node_id,ord)
                           JOIN public."OSM_NODE" n ON n."Node_ID"=p.node_id AND n."Graph_Version"=%s
                           ORDER BY p.ord''',
                        (geometry_node_ids, graph_version),
                    )
                    node_coords = cur.fetchall()
                    if len(node_coords) != len(geometry_node_ids):
                        raise HTTPException(status_code=409, detail="Could not resolve route option nodes in OSM_NODE.")
                    coordinates = ([[float(virtual[3]),float(virtual[2])] if origin_type == "MID_EDGE" else
                                    [float(node_coords[0][1]),float(node_coords[0][2])]])
                    coordinates.extend([[float(row[1]),float(row[2])] for row in node_coords] if origin_type == "MID_EDGE"
                                        else [[float(row[1]),float(row[2])] for row in node_coords[1:]])
                    if len(coordinates) < 2:
                        raise HTTPException(status_code=409, detail="Route option has insufficient coordinates for a LineString.")
                    total_m = float(path["distance_m"])
                    distance_km = total_m / 1000.0
                    duration_minutes = distance_km / float(speed_kmh) * 60.0
                    wkt = "LINESTRING(" + ",".join(f"{lon} {lat}" for lon,lat in coordinates) + ")"
                    cur.execute(
                        '''INSERT INTO public."ROUTE" (
                               "Route_ID","Session_ID","Route_Kind","Route_Status","OD_Version","Origin_Type",
                               "Graph_Version","Origin_Node_ID","Origin_Virtual_Origin_ID","Destination_Node_ID",
                               "Cost_Config_ID","Algorithm_Version","Distance_km","Estimated_Minutes","Total_Cost","Route_Geometry","Created_At"
                           ) VALUES (%s,%s,'CANDIDATE','VALID',%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,ST_GeomFromText(%s,4326),%s)''',
                        (route_id, session_id, str(od_version), origin_type, graph_version,
                         int(path["nodes"][0]) if origin_type == "NODE" else None, virtual_id,
                         int(destination_node), cost_config, algorithm_version, distance_km,
                         duration_minutes, total_m, wkt, now),
                    )
                    segment_rows = []
                    for seq, edge_id in enumerate(edge_ids, start=1):
                        is_residual = origin_type == "MID_EDGE" and seq == 1
                        segment_length = float(path["residual_length_m"]) if is_residual else weights[edge_id]
                        segment_rows.append((route_id, seq, graph_version, edge_id, is_residual,
                                             edge_id if is_residual else None, segment_length,
                                             (segment_length/1000.0)/float(speed_kmh)*60.0))
                    cur.executemany(
                        '''INSERT INTO public."ROUTE_EDGE" (
                               "Route_ID","Sequence_No","Graph_Version","Edge_ID","Is_Residual_Segment",
                               "Original_Edge_ID","Segment_Length_m","Segment_Cost_Min"
                           ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s)''', segment_rows,
                    )
                    edge_before = 0.0
                    historic_details = []
                    exposure_m = 0.0
                    historic_edge_set = set()
                    for edge_seq, edge_id in enumerate(edge_ids, start=1):
                        segment_m = float(path["residual_length_m"]) if origin_type == "MID_EDGE" and edge_seq == 1 else weights[edge_id]
                        for maprow in mappings_by_edge.get(edge_id, []):
                            historic_details.append({
                                "mappingId": maprow[0], "edgeId": edge_id, "locationId": maprow[2],
                                "confidence": maprow[3], "fieldVerificationStatus": maprow[4],
                                "note": maprow[5], "latitude": float(maprow[6]), "longitude": float(maprow[7]),
                                "lengthM": segment_m, "routeProgress": (edge_before + segment_m/2.0)/total_m,
                                "alertFlag": "YES", "candidateOnly": maprow[4] != "VERIFIED",
                            })
                            historic_edge_set.add(edge_id)
                        edge_before += segment_m
                    exposure_m = sum(float(path["residual_length_m"]) if origin_type == "MID_EDGE" and seq == 1 else weights[edge_id]
                                     for seq,edge_id in enumerate(edge_ids, start=1) if edge_id in historic_edge_set)
                    exposure_ratio = min(1.0, max(0.0, exposure_m / total_m)) if total_m > 0 else 0.0
                    current_edge_is_selected_hazard = origin_type == "MID_EDGE" and current_edge in selected_avoid_edges
                    route_avoid_edges = historic_edge_set & selected_avoid_edges
                    other_historical_edges = historic_edge_set - selected_avoid_edges
                    if current_edge_is_selected_hazard:
                        avoid_status = (
                            "STILL_CONTAINS_SELECTED_HISTORICAL_EDGES"
                            if route_avoid_edges - {current_edge}
                            else "PARTIAL_CURRENT_EDGE"
                        )
                    elif route_avoid_edges:
                        avoid_status = "STILL_CONTAINS_SELECTED_HISTORICAL_EDGES"
                    else:
                        avoid_status = "AVOIDS_SELECTED_HISTORICAL_EDGES"
                    if current_edge_is_selected_hazard and route_type == "ALTERNATIVE":
                        route_note = (
                            f"Bạn đang ở trên cạnh vừa cảnh báo; còn {residual_m:.1f} m đến nút rẽ nên đoạn ngắn này không thể tránh từ vị trí hiện tại. "
                            "Sau nút đó, tuyến thay thế đã bỏ cạnh vừa cảnh báo. Hiện trạng lịch sử chưa được xác minh."
                        )
                    elif current_edge_is_selected_hazard and route_type == "CURRENT":
                        route_note = (
                            f"Bạn đang ở trên cạnh vừa cảnh báo; còn {residual_m:.1f} m đến nút kế tiếp. "
                            "Tuyến hiện tại tiếp tục theo lộ trình cũ. Hiện trạng lịch sử chưa được xác minh."
                        )
                    elif route_avoid_edges:
                        route_note = f"Tuyến hiện tại vẫn đi qua {len(route_avoid_edges)} cạnh lịch sử vừa kích hoạt cảnh báo. Hiện trạng chưa được xác minh."
                    elif selected_avoid_edges and route_type == "ALTERNATIVE" and other_historical_edges:
                        route_note = (
                            f"Tuyến đã né cạnh vừa kích hoạt cảnh báo nhưng vẫn đi qua {len(other_historical_edges)} cạnh lịch sử ứng viên khác. "
                            "Không có dữ liệu xác nhận các cạnh này đang ngập."
                        )
                    elif selected_avoid_edges:
                        route_note = "Tuyến thay thế né cạnh vừa kích hoạt cảnh báo; không còn cạnh lịch sử ứng viên khác trên tuyến này. Mapping lịch sử chưa xác minh tình trạng hiện tại."
                    elif historic_edge_set:
                        route_note = f"Tuyến có {len(historic_edge_set)} cạnh lịch sử ứng viên; hiện trạng chưa xác minh."
                    else:
                        route_note = "Không khớp cạnh lịch sử ứng viên trong kịch bản; không đánh giá tình trạng đường hiện tại."
                    if route_type == "ALTERNATIVE" and current_edge_is_selected_hazard and other_historical_edges:
                        route_note += f" Ngoài đoạn hiện tại không thể tránh ({residual_m:.1f} m), tuyến còn {len(other_historical_edges)} cạnh lịch sử ứng viên khác."
                    if route_type == "ALTERNATIVE":
                        route_note += f" Khác khoảng {route_difference_percent:.0f}% quãng đường với tuyến hiện tại."
                    route_rows.append({
                        "routeId": route_id, "name": "Tuyến hiện tại còn lại" if route_type == "CURRENT" else f"Tuyến thay thế {rank}",
                        "routeType": route_type, "rank": rank, "originType": origin_type,
                        "originNodeId": int(path["nodes"][0]) if origin_type == "NODE" else None,
                        "originVirtualOriginId": virtual_id, "destinationNodeId": int(destination_node),
                        "geometry": coordinates, "nodeIds": [int(x) for x in path["nodes"]],
                        "edgeIds": edge_ids, "distanceKm": distance_km, "durationMinutes": duration_minutes,
                        "historicalEdges": historic_details, "historicalExposureCount": len(historic_edge_set),
                        "unavoidableCurrentHistoricalLengthM": round(residual_m, 1) if current_edge_is_selected_hazard else 0.0,
                        "avoidanceStatus": avoid_status,
                        "exposureStatus": "MATCHED_HISTORICAL_RECORD" if historic_edge_set else "NO_MATCHING_HISTORICAL_RECORD",
                        "Exposure_Count": len(historic_edge_set), "Exposure_Status": "MATCHED_HISTORICAL_RECORD" if historic_edge_set else "NO_MATCHING_HISTORICAL_RECORD",
                        "Avoidance_Status": avoid_status,
                        "sharedRouteDistanceRatio": round(overlap_with_current["shared_distance_ratio"], 4),
                        "routeDifferencePercent": route_difference_percent,
                        "note": route_note,
                        "_exposure_m": exposure_m, "_exposure_ratio": exposure_ratio,
                    })

                current_route_row = route_rows[0]
                ranked_alternatives = sorted(route_rows[1:], key=lambda candidate: (candidate["distanceKm"],candidate["routeId"]))
                for rank, candidate in enumerate(ranked_alternatives, start=1):
                    candidate["rank"] = rank
                    candidate["name"] = f"Tuyến thay thế {rank}"
                route_rows = [current_route_row, *ranked_alternatives]

                avoid_search_result = "NO_AVOID_EDGE_SELECTED" if not selected_avoid_edges else ("AVOID_ROUTE_FOUND" if ranked_alternatives else "NO_AVOID_ROUTE_FOUND")
                if ranked_alternatives:
                    avoid_reason = (
                        f"Yen loại {len(selected_avoid_edges)} cạnh vừa kích hoạt cảnh báo; đã bỏ {duplicate_alternative_count} tuyến trùng/đi chung quá 60% quãng đường. "
                        "Các cạnh lịch sử khác vẫn được báo riêng nếu còn trên phương án; lịch sử không xác nhận tình trạng đường hiện tại."
                    )
                elif selected_avoid_edges and raw_alternative_count:
                    avoid_reason = (
                        f"Có {raw_alternative_count} đường tránh cạnh vừa cảnh báo trong đồ thị, nhưng tất cả quá giống tuyến hiện tại "
                        f"(trùng quá 60% quãng đường hoặc Jaccard đạt {jaccard_cutoff:.2f}); không hiển thị chúng như phương án độc lập."
                    )
                elif selected_avoid_edges:
                    avoid_reason = "Đã loại cạnh lịch sử vừa kích hoạt cảnh báo nhưng đồ thị không có đường thay thế tới điểm đến."
                else:
                    avoid_reason = "Không có cạnh lịch sử đủ điều kiện để đưa vào tập tránh của kịch bản này."
                cur.execute(
                    '''INSERT INTO public."CANDIDATE_SNAPSHOT" (
                           "Snapshot_ID","Session_ID","Reroute_Run_ID","GPS_Sample_ID","Reroute_Trigger_ID",
                           "Current_Origin_Type","Current_Origin_Node_ID","Graph_Version","Destination_Node_ID",
                           "Dataset_Version","MapMatch_Rule_Version","Algorithm_Version","Cost_Config_ID",
                           "Config_Version","Parameter_Snapshot_ID","Ranking_Rule_ID","Active_Route_ID_At_Generation",
                           "Scenario_ID","Avoidance_Scope","Exposure_Evaluation_Scope","Avoidance_Policy_Version",
                           "Avoid_Search_Result","Avoid_Search_Reason","Created_At","Current_Origin_Virtual_Origin_ID"
                       ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,
                                 %s,%s,%s,%s)''',
                    (snapshot_id, session_id, reroute_run_id, sample_id, request.reroute_trigger_id,
                     origin_type, int(matched_node) if origin_type == "NODE" else None, graph_version,
                     int(destination_node), dataset_version, mapmatch_version, algorithm_version,
                     cost_config, config_version, parameter_snapshot_id, ranking_rule, active_route_id,
                     scenario_id, avoidance_scope, exposure_scope, avoidance_policy, avoid_search_result, avoid_reason, now, virtual_id),
                )
                if mapping_ids:
                    cur.executemany(
                        '''INSERT INTO public."SNAPSHOT_MAPPING_REF" ("Snapshot_ID","Mapping_ID") VALUES (%s,%s)''',
                        [(snapshot_id, mapping_id) for mapping_id in sorted(mapping_ids)],
                    )
                audit_id = "AVD-" + uuid.uuid4().hex[:20].upper()
                cur.execute(
                    '''INSERT INTO public."AVOID_EDGE_SET_AUDIT" (
                           "Audit_ID","Session_ID","Reroute_Trigger_ID","Reroute_Run_ID","Scenario_ID",
                           "Graph_Version","Avoidance_Scope","Avoidance_Policy_Version","Avoid_Edge_Count","Created_At"
                       ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)''',
                    (audit_id, session_id, request.reroute_trigger_id, reroute_run_id, scenario_id,
                     graph_version, avoidance_scope, avoidance_policy, len(selected_avoid_edges), now),
                )
                avoidance_item_rows = [
                    (audit_id, graph_version, edge_id, sorted(mappings_by_edge[edge_id], key=lambda item:item[0])[0][0])
                    for edge_id in sorted(selected_avoid_edges)
                ]
                if avoidance_item_rows:
                    cur.executemany(
                        '''INSERT INTO public."AVOID_EDGE_SET_ITEM" ("Audit_ID","Graph_Version","Edge_ID","Mapping_ID")
                           VALUES (%s,%s,%s,%s)''', avoidance_item_rows,
                    )
                current_edge_set = set(route_rows[0]["edgeIds"])
                for candidate in route_rows:
                    candidate_id = "CR-" + uuid.uuid4().hex[:20].upper()
                    union = current_edge_set | set(candidate["edgeIds"])
                    similarity = len(current_edge_set & set(candidate["edgeIds"])) / len(union) if union else 1.0
                    cur.execute(
                        '''INSERT INTO public."CANDIDATE_ROUTE" (
                               "Candidate_ID","Snapshot_ID","Route_ID","Candidate_Source","Route_Type",
                               "Avoidance_Status","Exposure_Status","Exposure_Length_m","Exposure_Ratio",
                               "Evaluated_Edge_Count","Jaccard_Similarity","Is_Duplicate_Filtered","Is_Visible","Rank","Route_Label"
                           ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,FALSE,TRUE,%s,%s)''',
                        (candidate_id, snapshot_id, candidate["routeId"],
                         "CURRENT_PINNED" if candidate["routeType"] == "CURRENT" else "YEN",
                         candidate["routeType"], candidate["avoidanceStatus"], candidate["exposureStatus"],
                         candidate["_exposure_m"], candidate["_exposure_ratio"], len(candidate["edgeIds"]),
                         similarity, candidate["rank"], candidate["name"]),
                    )
                    candidate["candidateId"] = candidate_id
                cur.execute(
                    '''UPDATE public."REROUTE_RUN" SET "Run_Status"='COMPLETED',"Finished_At"=%s
                       WHERE "Reroute_Run_ID"=%s AND "Session_ID"=%s''',
                    (datetime.now(timezone.utc), reroute_run_id, session_id),
                )
                cur.execute(
                    '''UPDATE public."REROUTE_TRIGGER" SET "Trigger_Status"='COMPLETED'
                       WHERE "Session_ID"=%s AND "Reroute_Trigger_ID"=%s AND "Trigger_Status"='SENT' ''',
                    (session_id, request.reroute_trigger_id),
                )
                return {
                    "currentRoute": route_rows[0], "routes": route_rows[1:],
                    "rerouteRunId": reroute_run_id, "parameterSnapshotId": parameter_snapshot_id,
                    "snapshotId": snapshot_id, "sourceGpsSampleId": sample_id,
                    "avoidanceEdgeIds": sorted(selected_avoid_edges),
                    "candidateFresh": True, "rankingRuleVersion": ranking_rule,
                    "avoidSearchResult": avoid_search_result, "avoidSearchReason": avoid_reason,
                }
    except HTTPException:
        raise
    except Exception as exc:
        logging.getLogger(__name__).exception("Could not persist Yen route options for Session %s", session_id)
        raise HTTPException(status_code=500, detail=f"Could not persist Yen route options ({type(exc).__name__}). Transaction rolled back.")
    finally:
        conn.close()


@app.post("/api/sessions/{session_id}/route-decisions")
def commit_route_decision(session_id: str, request: RouteDecisionRequest):
    """Persist KEEP/SWITCH; switching changes Active_Route_ID only after a valid candidate selection."""
    conn = get_connection()
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    '''SELECT "Session_Status","Active_Route_ID","Config_Version"
                       FROM public."DELIVERY_SESSION" WHERE "Session_ID"=%s FOR UPDATE''',
                    (session_id,),
                )
                session = cur.fetchone()
                if not session:
                    raise HTTPException(status_code=404, detail="Session not found.")
                session_status, active_route, config_version = session
                if session_status not in ("RUNNING", "PAUSED") or active_route != request.active_route_id or config_version != request.config_version:
                    raise HTTPException(status_code=409, detail="Session route/status/config changed; regenerate route options before deciding.")
                cur.execute(
                    '''SELECT cs."GPS_Sample_ID",cs."Reroute_Run_ID",cs."Parameter_Snapshot_ID"
                       FROM public."CANDIDATE_SNAPSHOT" cs
                       WHERE cs."Snapshot_ID"=%s AND cs."Session_ID"=%s AND cs."Config_Version"=%s''',
                    (request.snapshot_id, session_id, config_version),
                )
                snapshot = cur.fetchone()
                if not snapshot or snapshot[0] != request.source_gps_sample_id or snapshot[1] != request.reroute_run_id or snapshot[2] != request.parameter_snapshot_id:
                    raise HTTPException(status_code=409, detail="Snapshot GPS/Reroute/Parameter lineage does not match this decision.")
                cur.execute(
                    '''SELECT gs."GPS_MapMatch_Status",gs."Step_No"
                       FROM public."GPS_SAMPLE" gs WHERE gs."Session_ID"=%s AND gs."GPS_Sample_ID"=%s''',
                    (session_id, request.source_gps_sample_id),
                )
                sample = cur.fetchone()
                if not sample or sample[0] != "VERIFIED":
                    raise HTTPException(status_code=409, detail="Decision source GPS_SAMPLE is no longer VERIFIED.")
                cur.execute(
                    '''SELECT 1 FROM public."GPS_SAMPLE"
                       WHERE "Session_ID"=%s AND "GPS_MapMatch_Status"='VERIFIED' AND "Step_No">%s
                       LIMIT 1''',
                    (session_id, sample[1]),
                )
                if cur.fetchone():
                    raise HTTPException(status_code=409, detail="A newer verified GPS_SAMPLE exists. Generate route options from the latest position before deciding.")

                selected_candidate = None
                selected_route_id = None
                commit_status = "NOT_REQUIRED"
                if request.decision == "SWITCH":
                    if not request.selected_route_id:
                        raise HTTPException(status_code=422, detail="SWITCH requires selectedRouteId.")
                    cur.execute(
                        '''SELECT cr."Candidate_ID",cr."Route_ID" FROM public."CANDIDATE_ROUTE" cr
                           WHERE cr."Snapshot_ID"=%s AND cr."Route_ID"=%s AND cr."Route_Type"='ALTERNATIVE'
                             AND cr."Is_Visible" IS TRUE''',
                        (request.snapshot_id, request.selected_route_id),
                    )
                    selected_candidate = cur.fetchone()
                    if not selected_candidate:
                        raise HTTPException(status_code=409, detail="Selected route is not a visible alternative in this snapshot.")
                    selected_route_id = selected_candidate[1]
                    commit_status = "SUCCESS"

                decision_log_id = "DL-" + uuid.uuid4().hex[:20].upper()
                effective_active_route = selected_route_id or active_route
                cur.execute(
                    '''INSERT INTO public."ROUTE_DECISION_LOG" (
                           "Decision_Log_ID","Session_ID","Snapshot_ID","Decision","Selected_Route_ID",
                           "Active_Route_ID","Decision_Status","Commit_Status","Rejection_Reason","Decision_Timestamp"
                       ) VALUES (%s,%s,%s,%s,%s,%s,'ACCEPTED',%s,NULL,CURRENT_TIMESTAMP)
                       RETURNING "Decision_Log_ID","Session_ID","Snapshot_ID","Decision","Selected_Route_ID",
                                 "Active_Route_ID","Decision_Status","Commit_Status","Rejection_Reason","Decision_Timestamp"''',
                    (decision_log_id, session_id, request.snapshot_id, request.decision,
                     selected_route_id, effective_active_route, commit_status),
                )
                decision_row = cur.fetchone()
                if request.decision == "SWITCH":
                    cur.execute(
                        '''UPDATE public."DELIVERY_SESSION" SET "Active_Route_ID"=%s
                           WHERE "Session_ID"=%s AND "Active_Route_ID"=%s''',
                        (selected_route_id, session_id, active_route),
                    )
                    if cur.rowcount != 1:
                        raise HTTPException(status_code=409, detail="Active route changed while committing the switch.")
                    selected_record_id = "SR-" + uuid.uuid4().hex[:20].upper()
                    cur.execute(
                        '''INSERT INTO public."SELECTED_ROUTE_RECORD" (
                               "Selected_Record_ID","Session_ID","Decision_Log_ID","Candidate_ID",
                               "Selected_Route_ID","Previous_Active_Route_ID","Selected_At"
                           ) VALUES (%s,%s,%s,%s,%s,%s,CURRENT_TIMESTAMP)''',
                        (selected_record_id, session_id, decision_log_id, selected_candidate[0], selected_route_id, active_route),
                    )
                keys = ["Decision_Log_ID","Session_ID","Snapshot_ID","Decision","Selected_Route_ID",
                        "Active_Route_ID","Decision_Status","Commit_Status","Rejection_Reason","Decision_Timestamp"]
                decision_log = dict(zip(keys, decision_row))
                if decision_log["Decision_Timestamp"]:
                    decision_log["Decision_Timestamp"] = decision_log["Decision_Timestamp"].isoformat()
                return {
                    "accepted": True,
                    "decisionLog": decision_log,
                    "result": {"accepted": True, "activeRouteId": selected_route_id or active_route},
                }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not commit route decision ({type(exc).__name__}). Transaction rolled back.")
    finally:
        conn.close()
