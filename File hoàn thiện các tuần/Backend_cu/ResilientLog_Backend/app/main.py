import os
import heapq
from collections import defaultdict

import psycopg2
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from dotenv import load_dotenv

load_dotenv()

APP_TITLE = "ResilientLog API"
GRAPH_VERSION = os.getenv("GRAPH_VERSION", "OSM_BinhTan_20261207")

app = FastAPI(title=APP_TITLE, version="0.1.0")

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


def load_graph():
    # Every OSM_EDGE row is one directed edge. Do not synthesize reverse edges.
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
    for edge_id, from_node, to_node, length in rows:
        weight = float(length)
        if weight > 0:
            graph[int(from_node)].append((int(to_node), weight, edge_id))
    return graph, len(rows)


def run_dijkstra(graph, start, target):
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
        "distance_m": round(distances[target], 2),
        "nodes": nodes,
        "edges": edges,
    }


class RouteRequest(BaseModel):
    origin_node_id: int = Field(..., description="OSM origin node ID")
    destination_node_id: int = Field(..., description="OSM destination node ID")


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


@app.post("/api/routes/shortest-path")
def shortest_path(request: RouteRequest):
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

    graph, edge_count = load_graph()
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
        **result,
        "node_count": len(result["nodes"]),
        "edge_count": len(result["edges"]),
    }
