# OD selection and historical avoidance MVP

## Current behavior

The Driver routes between directed `OSM_NODE` IDs in graph version `OSM_BinhTan_20261207`. A named place can sit between graph vertices, so the routing endpoint is the nearest screened node. A selected coordinate must be within 50 m of a node that participates in at least one `OSM_EDGE`; equally close candidates are rejected. The displayed snap distance makes the approximation visible.

`DELIVERY_SESSION` keeps its existing `Origin_Node_ID` and `Destination_Node_ID`. `SESSION_ENDPOINT_RESOLUTION` adds the user-facing label, entered WGS84 coordinate when supplied, matched node, snap distance, resolution method and map source. Admin reads the endpoint labels from this audit table. Historical location records remain in `LOCATION` and `HISTORICAL_MAPPING`; named destinations are kept in `OD_PLACE_CANDIDATE`.

The historical mapping rows are currently registered under `RL_DATASET_V1_6`. This change versions only the separate origin/destination catalog as `OD_CATALOG_V1`; it does not relabel or clone historical flood evidence under a new dataset version.

The three initial catalog points are source-backed access locations. The source identifies the gate or passenger drop-off point; the OSM vertex is an approximation for routing. `Field_Verification_Status=OPEN` means no field survey has been recorded. The app must not claim the route goes inside the facility or that a historical candidate is currently flooded.

## Baseline route audit

The full 156-direction permutation audit and route-diversity results are recorded in [OD_PAIR_PERMUTATION_AUDIT.md](OD_PAIR_PERMUTATION_AUDIT.md) and [OD_PAIR_PERMUTATION_AUDIT.csv](OD_PAIR_PERMUTATION_AUDIT.csv).

The following directed pairs were calculated against PostgreSQL's actual OSM graph and the 81 directed historical-candidate edges currently eligible for screening. Distances are shortest-path lengths from Dijkstra. “Avoid” excludes every one of those historical-candidate edge IDs. It is a graph screening result, not live traffic guidance.

| Origin | Destination | Shortest path | Candidate edges on path | Path avoiding candidate edges |
|---|---|---:|---:|---:|
| Bến xe Miền Tây, Gate 2 | AEON Mall, Gate 7 D5 | 1,590 m | 0 | 1,590 m |
| Bến xe Miền Tây, Gate 2 | Co.opmart, passenger entrance Street 19 | 1,967 m | 0 | 1,967 m |
| AEON Mall, Gate 7 D5 | Bến xe Miền Tây, Gate 2 | 1,545 m | 8 | 1,705 m (+10.4%) |
| AEON Mall, Gate 7 D5 | Co.opmart, passenger entrance Street 19 | 1,862 m | 8 | 2,017 m (+8.3%) |
| Co.opmart, passenger entrance Street 19 | Bến xe Miền Tây, Gate 2 | 1,985 m | 0 | 1,985 m |
| Co.opmart, passenger entrance Street 19 | AEON Mall, Gate 7 D5 | 1,954 m | 0 | 1,954 m |

The two exposed shortest paths can be avoided in the directed graph. The path from AEON to the bus station uses D5, 17A, Tên Lửa, 17, 16 and Đỗ Năng Tế before reaching the Kinh Dương Vương side. The candidate-avoiding path uses D5, 17A, D5, Đỗ Năng Tế, Tên Lửa and Kinh Dương Vương. The path from AEON to Co.opmart uses D5, 17A, Tên Lửa and Street 19. The candidate-avoiding path uses the local 34, 17B, 30 and 1 streets before rejoining Tên Lửa and Street 19.

Historical route exposure, GPS alerts and Yen edge eligibility now scan every eligible historical scenario in the active dataset. The Session's `Scenario_ID` remains as session context and must not hide a mapped edge from another scenario when it is on the route. The current historical rows are `CANDIDATE`, `HISTORICAL_ADVISORY`, and field verification is open. These routes are therefore alternatives around a historical advisory footprint, not a response to a confirmed live flood.

## Functional requirement additions

- **FR51 — Named access point selection:** Driver can search and select enabled map-reviewed Bình Tân places and access points from `OD_PLACE_CANDIDATE`; the selected point's `Access_Mode` must allow the current vehicle. The Driver currently supports `MOTORBIKE`, so `ALL` and `MOTORBIKE` points are selectable while `CAR`-only points are excluded and rejected by the backend.
- **FR52 — Coordinate resolution:** Driver can enter a WGS84 coordinate for an origin or destination. Backend resolves only to an OSM node within 50 m that has an incident graph edge. It rejects missing or ambiguous matches and reports the snap distance.
- **FR53 — Endpoint audit:** On Session creation, save endpoint label, input coordinate when available, matched node, snap distance, resolution method, graph/dataset versions and source URL in `SESSION_ENDPOINT_RESOLUTION` in the same transaction as the Session.
- **FR54 — Directed route and advisory choice:** Dijkstra calculates the baseline. Route, GPS and Yen checks include all eligible historical candidate scenarios in the active dataset. When the current route intersects any such edge, Yen returns graph-valid alternatives that avoid those edges where possible. Driver can keep or switch; the selected path must be drawn on the map after a successful switch.

## Non-functional requirement additions

- **NFR21 — Endpoint traceability:** Every new Connected Session created through the current Driver records both endpoint resolutions. Endpoint node IDs must exactly match the Session's origin/destination IDs. Idempotent retries must match the persisted endpoint payload.
- **NFR22 — Safe snapping:** Do not snap beyond 50 m or silently choose between candidates separated by 1 m or less. Report that the route starts/ends at the snapped graph node.
- **NFR23 — Graph correctness:** Use the selected fixed graph's directed edges. Do not synthesize reverse edges. An alternative is valid only if it reaches the same destination and avoids the requested candidate edge IDs.
- **NFR24 — Evidence status:** Keep historical evidence advisory while field verification is open. Do not represent the candidate as current flood state.
- **NFR25 — Source distinction:** `OD_PLACE_CANDIDATE` is an access-point catalog; `LOCATION` remains the historical event/location register.
- **NFR26 — Scenario-independent matching:** Keep `Scenario_ID` as session metadata, but never use it to suppress an otherwise eligible historical mapping edge on the persisted route.

## Data flow

```mermaid
flowchart LR
  D[Driver selects a named gate or coordinate] --> R[FastAPI resolves a nearby graph node]
  R -->|within 50 m, unique| N[(OSM_NODE)]
  R -->|no or ambiguous match| X[Reject and ask for another point]
  C[(OD_PLACE_CANDIDATE)] --> D
  N --> S[(DELIVERY_SESSION: origin/destination node IDs)]
  D --> A[(SESSION_ENDPOINT_RESOLUTION: label, coordinate, snap, source)]
  S --> A
  S --> B[Dijkstra baseline on directed OSM_EDGE]
  B --> G[GPS samples and map matching]
  G --> H[Historical advisory evaluation]
  H -->|candidate edge on route| Y[Yen avoidance candidates]
  Y --> U[Driver chooses KEEP or SWITCH]
  U --> M[Map draws the active route]
```

## Endpoint audit relations

```mermaid
erDiagram
  DELIVERY_SESSION ||--o{ SESSION_ENDPOINT_RESOLUTION : records
  GRAPH_VERSION ||--o{ OSM_NODE : contains
  GRAPH_VERSION ||--o{ OSM_EDGE : contains
  OSM_NODE ||--o{ SESSION_ENDPOINT_RESOLUTION : resolves_to
  GRAPH_VERSION ||--o{ OD_PLACE_CANDIDATE : screens
  OSM_NODE ||--o{ OD_PLACE_CANDIDATE : routes_from
```

## Sources

- Bến xe Miền Tây Gate 2 is listed on Kinh Dương Vương by [Vietmap Live Map](https://tools.vietmap.vn/live/ban-do-3d/ho-chi-minh/ben-xe-mien-tay).
- AEON's car parking directions list Gate 7 on D5; see [AEON Mall Bình Tân parking directions](https://aeonmall-binhtan.com.vn/tin-tuc/bai-gui-xe-aeon-mall-binh-tan) and [AEON Vietnam's mall directions](https://corp.aeon.com.vn/aeon-mall-binh-tan/).
- Vietmap lists the Co.opmart passenger pick-up/drop-off gate on Street 19 at [Co.opmart Bình Tân map](https://tools.vietmap.vn/live/ban-do-3d/ho-chi-minh/co-opmart-binh-tan); Saigon Co.op confirms its 158 Street 19 address on the [official store page](https://co-opmart.com.vn/he-thong-sieu-thi/co-opmart-binh-tan).
- OSM graph geometry and edge direction come from the project's fixed PostgreSQL graph. Map tile/source attribution remains OpenStreetMap contributors.
