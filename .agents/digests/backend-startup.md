# Backend Startup Digest
- **approved_contract_sha:** `null`
- **latest_codegen_sha:** `null`
- **Unreviewed Changes:** `1/3` (4th forces `AWAITING_REVIEW`)

## Assigned Tasks
- `T-016` [ready] (`backend/lunar-horizon-api-only`): Remove standalone Lunar Horizon client HTML serving and update gateway tests
  - Target / Integrate: `server/services/lunar-horizon/middleware.mjs`
  - Target / Integrate: `server/gateway.test.mjs`
  - Acceptance: Update `server/services/lunar-horizon/middleware.mjs` to remove `STATIC_CLIENT_FILES` and `client/index.html` serving while preserving `/api/lunar-horizon/*` (`ephemeris`, `terrain-detail`, `imagery`) and data/asset endpoints (`/lunar-horizon/global-dem.bin`, `/lunar-horizon/terrain.packed`, `/lunar-horizon/far.packed`, `/lunar-horizon/earth-blue-marble.webp`, `/lunar-horizon/stars-hyg.bin`).
  - Acceptance: Update `server/gateway.test.mjs` to test `/lunar-horizon/stars-hyg.bin` or `/api/lunar-horizon/ephemeris` instead of `index.html`, and verify `node --test server/gateway.test.mjs` passes.

## Flagged Changes (Fix Required)
- None

## Open Frontend Disputes (Respond Same Session)
- None

## Active Architect Rulings
- None

## Correction Requests Targeting Backend
- `COR-OPS-001` from `architect-ops` on `src/datatable/vitePlugin.mjs`: DATATABLE_DIR still points to Datatable/Datatable after T-001 consolidation -> Datatable assets now live at services/datatable/
- `COR-OPS-002` from `architect-ops` on `src/lunar-horizon/vitePlugin.mjs`: DATA_DIR, ASSETS_DIR, and Drive logical path prefixes still reference lunar-horizon-latest/lunar-horizon/ -> Lunar Horizon service now lives at services/lunar-horizon/
- `COR-OPS-003` from `architect-ops` on `src/lunar-horizon/server.js`: LWP_LDEM64_LOGICAL_PATH and LWP_LDEM64_LOCAL_PATH still reference trajectory/Lunar-Window-Navigator/ -> Trajectory submodule now lives at services/trajectory/Lunar-Window-Navigator/
- `COR-OPS-004` from `architect-ops` on `src/report/vitePlugin.mjs`: DEFAULT_REPORT_ROOT still points to report/lunar-report-dss (and src/report/reportWorker.mjs REPORT_DATA_LOGICAL_PREFIX) -> Report submodule now lives at services/report/lunar-report-dss/
- `COR-OPS-005` from `architect-ops` on `src/trajectory/service.mjs`: LWP_DIR still points to trajectory/Lunar-Window-Navigator/launch-window-prediction -> Trajectory submodule now lives at services/trajectory/Lunar-Window-Navigator/
