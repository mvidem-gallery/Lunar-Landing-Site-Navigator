# Frontend Startup Digest
- **approved_contract_sha:** `null` (sync `.agents/packages/api-client/` to this SHA)
- **latest_codegen_sha:** `null`
- **Unreviewed Changes:** `3/3` (4th forces `AWAITING_REVIEW`)

## Assigned Tasks
- `T-013` [ready] (`frontend/main-info-3d-moon-trajectory`): Extend Main UI Info tab (#panel-info) with 3D Moon viewport and Trajectory flight telemetry
  - Target / Integrate: `index.html`
  - Target / Integrate: `src/style.css`
  - Target / Integrate: `src/interaction/uiController.js`
  - Target / Integrate: `src/main.js`
  - Acceptance: In `index.html` `#panel-info` and `src/style.css`, add a 3D Moon & Viewport card (View Mode `LUNAR_VIEW`/`CISLUNAR_VIEW`, active Base Map Layer & LOD, Camera/Orbit Altitude, Ground Resolution, and active overlays: Solar Lighting, Earth Disk, Heatmap) and a Trajectory & Flight card (Spaceport, Rocket & Spacecraft, Transfer Type, Launch & Landing UTC, Transit Duration, Total ΔV, and live Flight Phase / Elapsed Time / Earth–Moon Distance).
  - Acceptance: In `src/interaction/uiController.js` and `src/main.js`, populate and live-update these fields from `updateInfoPanelMission(mission)`, `updateSolarInfo(...)`, `onPhysicalStateChange(...)`, view mode changes, and layer/overlay changes without duplicating existing telemetry logic.
  - Acceptance: Verify `npm run build` succeeds with zero errors.

## Flagged Changes (Fix Required)
- None

## Backend Dispute Responses
- None

## Active Architect Rulings
- None

## Correction Requests Targeting Frontend
- None
