# OD permutation routing audit

## Scope and method

Audited all 156 ordered origin/destination pairs across the 13 OSM nodes currently selectable in Driver. Routing used the PostgreSQL graph `OSM_BinhTan_20261207` (34,443 directed edges), dataset `RL_DATASET_V1_6`, and the same eligibility rules as the API's historical-edge lookup. The database was read only; no Session or GPS sample was created.

For each pair, Dijkstra produced the shortest baseline. For paths that intersected eligible historical candidates, Yen searched a pool of 15 paths while excluding every eligible historical edge on that baseline. The existing diversity rule was then applied: reject a route with edge Jaccard >= 0.8 or shared route distance > 60%, and retain at most two options. The CSV records distances, detours, counts and candidate-edge IDs for every direction. A second check reports Yen paths after excluding all 81 eligible historical edges in the graph.

## Live graph rerun

Reran this audit read-only against PostgreSQL on 2026-12-11 before changing the OD-edit API. The graph was `FIXED` with 17,993 nodes and 34,443 directed edges; 81 historical edges passed the same API eligibility filter. All 156 directed pairs were recomputed. Every pair exists once in the CSV, all endpoints have a baseline path, and shortest-path distances, historical-edge counts, route status, and displayed alternative counts match the recorded row for every pair (0 mismatches). Results remain 59 clear routes, 59 with a diverse route-specific option, 23 with no avoiding path, and 15 whose candidates are all too similar. No Session or GPS_SAMPLE was created or changed during this rerun.

This is a reproducible graph audit, not a live GPS reroute request. Runtime rerouting starts at the persisted GPS match and excludes the historical physical segment that triggered the alert; routes can therefore differ from these whole-trip pair calculations.

## Results

| Outcome | Directed pairs |
|---|---:|
| Baseline has no eligible historical edge | 59 |
| Baseline intersects history and has at least one diverse route-specific option | 59 |
| Baseline intersects history; no Yen path remains after excluding its historical edges | 23 |
| Yen paths exist, but all are rejected as too similar by the current diversity filter | 15 |

Among the 59 pairs with a diverse route-specific option, 9 best options still intersect a different eligible historical candidate elsewhere in the graph. Those must remain visibly advisory; they are not fully history-free routes. A strict graph-wide exclusion finds a history-free path for 63 of the 97 exposed pairs and no path for 34. This confirms that a blanket “avoid every historical edge” rule cannot serve every current endpoint pair.

## AEON comparison

| Directed pair | Baseline | Historical edges on baseline | Distinct option(s) | Result |
|---|---:|---:|---:|---|
| AEON D5 -> Co.opmart Street 19 | 1,862 m | 8 | 2,017 m (+8.3%), 2,039 m (+9.5%) | Both avoid all 8 baseline candidate edges and have no other eligible historical edge |
| AEON D5 -> Bến xe Miền Tây Gate 2 | 1,545 m | 8 | 1,705 m (+10.4%) | Avoids all 8 baseline candidate edges and has no other eligible historical edge |
| Co.opmart Street 19 -> AEON D5 | 1,954 m | 0 | None required | Baseline is clear |

These are currently the clearest MVP demonstrations among the catalog destinations. The other exposed pairs are mixed: some have real detours, some have no alternate topology, and some have only near-copy routes that the UI correctly filters out.

## Operational conclusion

Do not rewrite endpoint nodes or mark historical candidate rows as current flooding to force a route choice. Several legacy LOC nodes sit directly on the candidate corridor; a no-route result is a property of those directed endpoints and graph connectivity. Keep the current advisory disclosure and use AEON -> Co.opmart (or AEON -> Bến xe Miền Tây) for the repeatable reroute demonstration. For a live Session, a full verification still requires a real persisted GPS sample and alert trigger; this audit deliberately did not create one.

Full pair-by-pair results: [OD_PAIR_PERMUTATION_AUDIT.csv](OD_PAIR_PERMUTATION_AUDIT.csv).
