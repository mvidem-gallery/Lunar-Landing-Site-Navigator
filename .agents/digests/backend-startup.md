# Backend Startup Digest
- **approved_contract_sha:** `null`
- **latest_codegen_sha:** `null`
- **Unreviewed Changes:** `0/3` (4th forces `AWAITING_REVIEW`)

## Assigned Tasks
- `T-008` [pending] (`backend/verify-report-and-trajectory`): Verify report esbuild bridge and trajectory solver runner against initialized submodules [waiting on: T-006]
  - Target / Integrate: `server/services/report/worker.mjs`
  - Target / Integrate: `server/services/report/middleware.mjs`
  - Target / Integrate: `server/services/trajectory/service.mjs`
  - Target / Integrate: `server/gateway.test.mjs`
  - Acceptance: Verify `server/services/report/worker.mjs` `getReportCore()` successfully bundles `./src/lib/lunarTelemetryExtractor.ts` and `./src/lib/lunarMissionReport.ts` via `esbuild` without resolution errors.
  - Acceptance: Verify `server/services/trajectory/service.mjs` `resolveLwpRunner()` resolves the built `launch-window-prediction.exe` (or `LWP_BIN`) cleanly, and ensure clear fallback/diagnostic behavior if submodules are uninitialized.
  - Acceptance: Run `node --test server/gateway.test.mjs` and confirm all tests pass.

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
