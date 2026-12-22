# ResilientLog 06D – OSM Graph Import

## Files
- `ResilientLog_06D_Import_OSM_Graph.psql.sql` – psql script; creates temporary staging tables, imports normalized CSVs, validates, then inserts into `GRAPH_VERSION`, `OSM_NODE`, `OSM_EDGE`.
- `ResilientLog_06D_OSM_NODE_Import.csv` – 17,993 normalized nodes.
- `ResilientLog_06D_OSM_EDGE_Import.csv` – 34,443 normalized directed edges.
- `OSM_BinhTan_20261207.graphml` – original uploaded GraphML; include it in the archive for provenance.

## Run
1. Back up database `resilientlog`.
2. Confirm Scripts 01–05 already completed and PostGIS is enabled.
3. Put all four files in `/mnt/data` on the computer where `psql` runs, or edit the two `\\copy` paths in the SQL file.
4. Run from a terminal:

```bash
psql -h localhost -p 5432 -U postgres -d resilientlog -v ON_ERROR_STOP=1 -f "ResilientLog_06D_Import_OSM_Graph.psql.sql"
```

5. The script aborts and rolls back if the version already exists or any preflight / post-insert check fails.

## Important
- Import is append-only; no UPDATE/DELETE and no overwrite of existing Graph_Version.
- Geometry comes from the full-precision `Edge_List.csv.geometry` WKT column and is stored as `geometry(LineString,4326)`.
- Graph version: `OSM_BinhTan_20261207`
- Nodes: 17,993; directed edges: 34,443
- GraphML SHA-256: `5d538c68593c4c2428adf3e37f6c60069be43f95209e4520f52f361e3dc3e126`
- Bounds (west, south, east, north): 106.5743592, 10.6969469, 106.6408718, 10.7674940
- `OSM_Way_ID` is populated from scalar OSM `osmid`; the supplied CSV contains no list-valued osmid entries.
- This does not import the 20 OD candidates or change Dataset / scenarios / algorithms.
- The SQL is designed for `psql`, not pgAdmin Query Tool, because `\\copy` is a psql client command.
