# Frontend Startup Digest
- **approved_contract_sha:** `null` (sync `.agents/packages/api-client/` to this SHA)
- **latest_codegen_sha:** `null`
- **Unreviewed Changes:** `0/3` (4th forces `AWAITING_REVIEW`)

## Assigned Tasks
- `T-023` [ready] (`frontend/cleanup-unused-logic-and-buttons`): Remove unused legacy shims, dead functions, and redundant/dead UI buttons
  - Target / Integrate: `index.html`
  - Target / Integrate: `src/style.css`
  - Target / Integrate: `src/interaction/uiController.js`
  - Target / Integrate: `src/interaction/landingSitesMenu.js`
  - Target / Integrate: `src/interaction/landingSitesMenu.css`
  - Target / Integrate: `src/scene/surfaceViewport.js`
  - Target / Integrate: `src/api/client.js`
  - Target / Integrate: `src/api/trajectory.js`
  - Target / Integrate: `src/api/index.js`
  - Target / Integrate: `src/data/reportServiceClient.js`
  - Target / Integrate: `src/data/trajectoryServiceClient.js`
  - Target / Integrate: `src/lunar-horizon/imagery.js`
  - Target / Integrate: `src/lunar-horizon/math.js`
  - Acceptance: Delete the 7 unused legacy re-export shim files: `src/datatable/vitePlugin.mjs`, `src/gdrive/vitePlugin.mjs`, `src/lunar-horizon/vitePlugin.mjs`, `src/report/vitePlugin.mjs`, `src/trajectory/vitePlugin.mjs`, `src/report/reportWorker.mjs`, and `src/trajectory/service.mjs`.
  - Acceptance: Remove dead helper functions/exports: `imageryBlendWeight` in `src/lunar-horizon/imagery.js`, `unproject` in `src/lunar-horizon/math.js`, `getOpenApiSpec` in `src/api/client.js`, `clearTrajectoryApiCache` and `fetchTrajectoryAsset` in `src/api/trajectory.js` (and their re-exports in `src/api/index.js`), `fetchReportServiceHealth` in `src/data/reportServiceClient.js`, and `fetchTrajectoryJobStatus` in `src/data/trajectoryServiceClient.js`.
  - Acceptance: Wire `src/scene/surfaceViewport.js` to use `getLunarHorizonEphemeris`, `getLunarHorizonTerrainDetail`, and `getLunarHorizonImagery` from `src/api/lunarHorizon.js` (or `src/api/index.js`) instead of raw `fetch('/api/lunar-horizon/...')` calls.
  - Acceptance: In `src/interaction/landingSitesMenu.js` and `landingSitesMenu.css`, remove the dead floating-mode header/`data-action='close'` button and unreachable floating-mode `close()` branches since `LandingSitesMenu` is always embedded in `#sites-drawer-slot`.
  - Acceptance: In `index.html`, `src/interaction/uiController.js`, and `src/style.css`, deduplicate redundant toolbar buttons: keep `#quick-solar-btn`, `#home-view-btn`, `#ruler-toggle-btn`, and `#right-info-toggle-btn` in `#right-toolbar` (alongside Layers & Quick Menu overlays), and remove the duplicate `#rail-ruler-btn` from `#left-rail` and `#bts-home-btn`, `#bts-solar-btn`, `#bts-info-btn` from `.bts-actions` in `#bottom-dock` (and clean up any dead references in `uiController.js` and `main.js` if any).
  - Acceptance: Verify `npm run build` and `node --test server/gateway.test.mjs` succeed with zero errors.

## Flagged Changes (Fix Required)
- None

## Backend Dispute Responses
- None

## Active Architect Rulings
- None

## Correction Requests Targeting Frontend
- None
