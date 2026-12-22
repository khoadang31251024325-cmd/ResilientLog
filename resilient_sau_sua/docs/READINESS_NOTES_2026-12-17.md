# RESILIENTLOG readiness snapshot — 2026-12-17

User requested end-to-end pre-demo/field-test inspection. No trip/session was created during this inspection.

## Observed live checks
- Frontend `http://127.0.0.1:3000/driver`: HTTP 200.
- Backend `http://127.0.0.1:8000/health`: HTTP 200; reports database `resilientlog`, schema `public`, graph `OSM_BinhTan_20261207`.
- Backend `/openapi.json`: HTTP 200. Available paths include `/api/locations/resolve-origin`, `/api/locations/od-candidates`, `/api/reference/session-options`, session create/OD/baseline/tracking/GPS samples/historical evaluation/reroute/decision APIs, admin session APIs, shortest path, k-shortest paths and historical mapping eligibility.
- `GET /api/system/session-readiness` returned 404 in earlier check; this endpoint is not present in the currently running OpenAPI path list.
- Tailscale CLI/status and `https://desktop-nm87bms.tailc3fe8d.ts.net/driver` could not be verified from this session. Windows denied local tailscaled named-pipe access; HTTPS probe failed SSL.
- No DB writes, session creation or GPS samples were performed.

## Current conclusion
Frontend and backend are responding. Database connectivity is confirmed by backend health. Full demo/phone/field readiness is not established until Tailscale HTTPS and the live end-to-end driver flow are checked. Continue next with Tailscale confirmation, read-only options/origin/route checks, then a clearly identified demo session only if needed and inspect persistence in Admin/DB.

## Follow-up checks (same turn)
- Elevated read-only Tailscale checks succeeded: desktop `100.120.58.48 desktop-nm87bms` and Android `100.121.237.24 a36-ca-khoa` are listed; Serve maps `https://desktop-nm87bms.tailc3fe8d.ts.net` to `http://127.0.0.1:3000` (tailnet only).
- HTTPS probe from this machine still fails with authentication/SSL handshake error. Mobile browser must be tested directly; CLI tailnet status alone does not prove app interaction.
- `/api/reference/session-options` responds 200 but both `vehicleTypes` and `cargoGroups` are empty. This is a demo-blocking issue for the configured Driver flow; do not create fabricated DB options. Existing DB records include completed sessions and real sample/route geometries.
- `/api/locations/od-candidates` responds 200 with 3 entries (AEON, Bến xe Miền Tây, Co.opmart); all `fieldVerificationStatus` values are OPEN. AEON is accessMode CAR; Bến xe and Co.opmart are ALL. Treat field access caveats as unverified.
- Read-only shortest path for Bến xe Miền Tây (5797843759) → Co.opmart Bình Tân (366391313) returned found=true, 1,966.62 m, 34,443 loaded edges, graph OSM_BinhTan_20261207.
- No new trip was created because the Driver's live reference options are empty; an end-to-end create-and-track demo cannot be truthfully completed under this live configuration without first correcting its source-backed options. No data was changed.
