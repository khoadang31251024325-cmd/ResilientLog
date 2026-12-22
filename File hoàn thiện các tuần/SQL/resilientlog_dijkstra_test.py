#!/usr/bin/env python3
"""
ResilientLog - 06F.6 Dijkstra CSV smoke test
Input CSV columns:
    Edge_ID, From_Node_ID, To_Node_ID, Length_m

Run:
    python resilientlog_dijkstra_test.py "check1(20261208-160719).csv"

The script treats every CSV row as one directed edge.
It DOES NOT create reverse edges.
"""
import csv
import heapq
import sys
from collections import defaultdict
from pathlib import Path

GRAPH_VERSION = "OSM_BinhTan_20261207"

TESTS = [
    ("TEST-01", 5797843855, 4550471205),
    ("TEST-02", 4550471205, 5797843855),
    ("TEST-03", 6727634678, 4550471205),
    ("TEST-04", 4550471205, 6727634678),
]


def load_graph(csv_path):
    graph = defaultdict(list)
    edge_count = 0
    seen_edge_ids = set()

    with open(csv_path, "r", newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        required = {"Edge_ID", "From_Node_ID", "To_Node_ID", "Length_m"}
        if not reader.fieldnames or not required.issubset(reader.fieldnames):
            raise ValueError(
                f"CSV must contain columns: {', '.join(sorted(required))}"
            )

        for row_number, row in enumerate(reader, start=2):
            edge_id = row["Edge_ID"]
            if edge_id in seen_edge_ids:
                raise ValueError(f"Duplicate Edge_ID at CSV row {row_number}: {edge_id}")
            seen_edge_ids.add(edge_id)

            u = int(row["From_Node_ID"])
            v = int(row["To_Node_ID"])
            weight = float(row["Length_m"])

            if weight <= 0:
                raise ValueError(f"Non-positive Length_m at CSV row {row_number}")
            if u == v:
                raise ValueError(f"Self-loop at CSV row {row_number}: {edge_id}")

            # One CSV row = one directed edge. Do not add a reverse edge.
            graph[u].append((v, weight, edge_id))
            edge_count += 1

    return graph, edge_count


def dijkstra(graph, start, target):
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
                previous[next_node] = (current_node, edge_id, weight)
                heapq.heappush(queue, (candidate, next_node))

    if target not in distances:
        return None

    nodes = [target]
    edges = []
    current = target

    while current != start:
        if current not in previous:
            raise RuntimeError("Broken predecessor chain")
        parent, edge_id, weight = previous[current]
        edges.append((edge_id, weight))
        nodes.append(parent)
        current = parent

    nodes.reverse()
    edges.reverse()

    # Independent consistency check: sum the reconstructed edge weights.
    reconstructed_distance = sum(weight for _, weight in edges)
    if abs(reconstructed_distance - distances[target]) > 0.001:
        raise AssertionError("Reconstructed path distance does not match Dijkstra distance")

    if len(edges) != len(nodes) - 1:
        raise AssertionError("Path continuity count check failed")

    return {
        "distance_m": distances[target],
        "nodes": nodes,
        "edges": edges,
    }


def main():
    if len(sys.argv) != 2:
        print('Usage: python resilientlog_dijkstra_test.py "path/to/export.csv"')
        raise SystemExit(2)

    csv_path = Path(sys.argv[1])
    if not csv_path.is_file():
        raise FileNotFoundError(csv_path)

    graph, edge_count = load_graph(csv_path)
    print(f"Graph version: {GRAPH_VERSION}")
    print(f"CSV edges loaded: {edge_count}")
    print("Direction policy: one CSV row = one directed edge; no reverse edges generated.")
    print()

    all_passed = True
    for test_id, origin, destination in TESTS:
        result = dijkstra(graph, origin, destination)
        print(test_id, f"{origin} -> {destination}")

        if result is None:
            all_passed = False
            print("  STATUS: NO PATH")
            continue

        print("  STATUS: PATH FOUND")
        print(f"  Distance: {result['distance_m']:.2f} m")
        print(f"  Nodes: {len(result['nodes'])}")
        print(f"  Edges: {len(result['edges'])}")
        print(f"  Start/end verified: {result['nodes'][0] == origin and result['nodes'][-1] == destination}")
        print(f"  Distance sum verified: {sum(w for _, w in result['edges']):.2f} m")
        print()

    print("OVERALL:", "PASS" if all_passed else "CHECK REQUIRED")


if __name__ == "__main__":
    main()
