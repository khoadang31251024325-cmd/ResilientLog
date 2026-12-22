# ResilientLog — Session Persistence Milestone v1

> **Tài liệu mốc phát triển cũ, không phải hướng dẫn trạng thái hiện hành.** Nội dung bên dưới ghi lại một giai đoạn triển khai Session và có các ghi chú/gates đã được cập nhật ở những bước sau. Dùng [README gốc](../README.md), `docs/` và mã nguồn hiện tại trong `ResilientLog_Backend/` cùng `resilientlog-frontend/` làm tài liệu chạy demo.

Current OD catalog, source reviews, route-pair audit, added FR/NFR and data-flow/ERD diagrams are documented in [OD_MVP_CATALOG_AND_REQUIREMENTS.md](docs/OD_MVP_CATALOG_AND_REQUIREMENTS.md). Candidate place rows are in [OD_PLACE_CANDIDATE_V1.csv](docs/OD_PLACE_CANDIDATE_V1.csv). Apply backend SQL migrations in filename order before starting FastAPI.

## Scope of this patch

This patch implements the first real PostgreSQL-backed Driver lifecycle steps:

1. `POST /api/sessions`: create or return `DELIVERY_SESSION` in `NEW/PENDING`.
2. Idempotency by `Session_ID`: the same immutable creation payload returns the existing row; a different payload for the same ID returns HTTP 409.
3. The initial `NULL -> NEW` audit event is appended to `SESSION_STATUS_TRANSITION_LOG`.
4. `POST /api/sessions/resolve-config`: read the versioned `CONFIG_SET`, create the initial immutable `PARAMETER_SNAPSHOT`, atomically update the Session to `READY/CONFIRMED`, and append `NEW -> READY`.
5. The browser adapter installs `window.ResilientLogAPI.ensureSession` and `resolveConfig`.
6. Dijkstra and Yen endpoints reject any graph whose `GRAPH_VERSION.Status` is not `FIXED`.

The canonical backend entry point remains `app.main:app`. `main_cu.py` is intentionally unchanged.

## Files to copy into the existing project

- `ResilientLog_Backend/app/main.py` → replace the existing backend `app/main.py`.
- `ResilientLog_Backend/.env.example` → safe template; copy to `.env` and fill local credentials.
- `resilientlog-frontend/src/app/driver/page.js` → replace the existing Driver page.
- `resilientlog-frontend/src/lib/resilientlog-api.js` → add this new adapter module.
- `resilientlog-frontend/.env.local.example` → copy to `.env.local`.

Do not copy a real `.env` into a shared ZIP or repository. The uploaded project archive contained a populated `.env`; keep the password private and rotate it if it was exposed beyond a trusted workspace.

## Environment

Backend `.env`:

```env
DB_HOST=localhost
DB_PORT=5432
DB_NAME=resilientlog
DB_USER=postgres
DB_PASSWORD=your_local_password
GRAPH_VERSION=OSM_BinhTan_20261207
DEFAULT_CONFIG_VERSION=RL_CONFIG_MVP_1
DEFAULT_MAPMATCH_RULE_VERSION=RL_MAPMATCH_MVP_1
CORS_ORIGINS=http://localhost:3000
```

Run backend:

```bash
cd ResilientLog_Backend
pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Frontend `.env.local` (optional; this is the server-to-server API address used by the Next.js proxy):

```env
RESILIENTLOG_API_INTERNAL_URL=http://127.0.0.1:8000
```

The browser uses the same-origin `/api/...` path and Next.js forwards it to FastAPI. Do not set `NEXT_PUBLIC_RESILIENTLOG_API_URL` for the phone test; an address such as `localhost:8000` would point to the phone itself.

Run frontend:

```bash
cd resilientlog-frontend
npm install
npm run dev
```

For a private HTTPS phone test, follow [docs/PHONE_GPS_TEST.md](docs/PHONE_GPS_TEST.md).

## Two schema/data gates must be resolved before the Driver can reach READY

### 1. Dataset version mismatch

The current Driver source sends `DATASET_VERSION = "1.5"`.
The SQL reference seed in `SQLzip.zip` inserts the key `RL_DATASET_V1_6` into `DATASET_VERSION`.

Those are not interchangeable identifiers by default. The API checks the exact FK value and returns HTTP 409 with the registered keys; it does not silently map `1.5` to `RL_DATASET_V1_6`.

Choose the canonical version only after checking which dataset actually supplies the Driver's ten OD anchors and scenario content:
- insert a genuine `1.5` `DATASET_VERSION` master row if that content is a separate version; or
- update the Driver's version reference only if the Driver content really corresponds to the registered `RL_DATASET_V1_6` dataset.

### 2. Graph status

The OSM import script creates `GRAPH_VERSION.Status = 'DRAFT'`. This patch permits creating a `NEW/PENDING` Session against that registered graph, but:
- `resolve-config` refuses to move it to `READY` while graph status is `DRAFT`;
- Dijkstra and Yen refuse to calculate against a graph that is not `FIXED`.

Only mark the graph `FIXED` after the graph/data readiness and reconciliation checks have passed. Do not bypass this gate merely to make the UI proceed.

## Optional master data

The SQL files supplied in `SQLzip.zip` define `VEHICLE_TYPE` and `CARGO_GROUP`, but do not include INSERT seed rows for these tables. They are nullable on `DELIVERY_SESSION`; leave the Driver selectors blank unless the corresponding master rows have been deliberately seeded. A selected code not present in PostgreSQL is rejected rather than persisted as an orphan.

The current config seed does not invent road-class reference speeds. The initial `PARAMETER_SNAPSHOT.Reference_Speed_Used` therefore stores `{}` until validated speed rows exist.

## Validation performed for this patch

- Python AST and bytecode compilation: passed.
- Driver JSX and adapter JavaScript syntax transpilation: passed.
- `ensureSession` create + repeated-call behavior: exercised with a mocked database connection; first call creates one `NEW/PENDING` Session and one initial transition, second call returns idempotently.
- `resolveConfig`: exercised with a mocked database connection; verified 33 PARAMETER_SNAPSHOT insert parameters and a `READY/CONFIRMED` response.
- The runtime used for patch validation did not have `psycopg2` or the project `node_modules` installed. No connection was made to the user's PostgreSQL database, and no full Next.js production build or real DB integration test is claimed.

## Not included yet

`routeBaseDijkstra`, route persistence (`ROUTE`/`ROUTE_EDGE`), GPS ingest/map matching, historical exposure evaluation, reroute decisions, and live Admin reads are still not implemented by this patch. The existing Admin page remains a preview/seed screen until its DB read path is built.
