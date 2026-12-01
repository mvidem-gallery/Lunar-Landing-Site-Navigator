# Frontend Startup Digest
- **approved_contract_sha:** `null` (sync `.agents/packages/api-client/` to this SHA)
- **latest_codegen_sha:** `null`
- **Unreviewed Changes:** `2/3` (4th forces `AWAITING_REVIEW`)

## Assigned Tasks
- `T-019` [ready] (`frontend/restore-surface-toolbar-and-timeline`): Restore vertical Surface right-toolbar, bottom-dock CAM LIFT, and Surface SUN/EARTH visibility timeline in Main UI
  - Target / Integrate: `index.html`
  - Target / Integrate: `src/style.css`
  - Target / Integrate: `src/scene/surfaceViewport.js`
  - Target / Integrate: `src/main.js`
  - Acceptance: Restructure `.surface-viewport-toolbar` in `src/scene/surfaceViewport.js` and `src/style.css` into the vertical `#right-toolbar` layout (collapse arrow, circular compass + `N · 000°` heading pill, and vertical `.right-btn-stack` with Sun/Earth/North SVG icons and `LND`, `IMG`, `LIT`, `WIR`, `×3`, `EL°` buttons).
  - Acceptance: Move `CAM LIFT` (`#surface-cam-lift-widget`: slider, `0 m` readout, `NADIR`, `RESET`) and DEM/imagery loading progress pills into `.bottom-top-row` of `#bottom-dock` in `index.html` (shown when `body.surface-mode` is active).
  - Acceptance: Add `#surface-timeline-mount` (`sceneConsole` with Play/Pause, speed selector `1 hr/s` / `6 hr/s` / `1 d/s`, mission duration pill, UTC readout, `[Landing .. Mission end]` scrubber, `SUN` & `EARTH` visibility interval track canvases, totals, and live time marker) into `#bottom-dock` (shown in `body.surface-mode` while `#timeline-mount` remains for Lunar/Cislunar) and wire `SurfaceViewport` to drive it.
  - Acceptance: Verify `npm run build` succeeds with zero errors.

## Flagged Changes (Fix Required)
- None

## Backend Dispute Responses
- None

## Active Architect Rulings
- None

## Correction Requests Targeting Frontend
- None
