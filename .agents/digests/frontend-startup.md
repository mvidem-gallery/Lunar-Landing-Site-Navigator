# Frontend Startup Digest
- **approved_contract_sha:** `null` (sync `.agents/packages/api-client/` to this SHA)
- **latest_codegen_sha:** `null`
- **Unreviewed Changes:** `0/3` (4th forces `AWAITING_REVIEW`)

## Assigned Tasks
- `T-015` [ready] (`frontend/native-surface-in-main-ui`): Delete independent Surface iframe frontend and rebuild Surface mode natively inside Main UI
  - Target / Integrate: `index.html`
  - Target / Integrate: `src/style.css`
  - Target / Integrate: `src/main.js`
  - Target / Integrate: `src/interaction/uiController.js`
  - Target / Integrate: `src/interaction/missionPanel.js`
  - Target / Integrate: `src/scene/surfaceViewport.js`
  - Target / Integrate: `src/lunar-horizon/`
  - Acceptance: Delete the standalone iframe frontend (`src/lunar-horizon/client/index.html`, `style.css`, `app.js`, `missions.js`, `src/lunar-horizon/lunarHorizonModal.js`, `lunarHorizonModal.css`) and remove all `postMessage` / `lh:*` iframe bridges from `src/main.js` and `src/interaction/uiController.js`.
  - Acceptance: Move/refactor the reusable 3D/math/terrain modules (`dem.js`, `imagery.js`, `lander.js`, `math.js`, `mission.js`, `sky-render.js`, `sky.js`, `terrain-mesh.js`, `terrain-worker.js`) into `src/lunar-horizon/` importing `three` from the project's `three` package and fetching `/lunar-horizon/*` assets & `/api/lunar-horizon/*` APIs.
  - Acceptance: Create `src/scene/surfaceViewport.js` rendering into `#surface-viewport` inside the Main UI when `VIEW_MODES.SURFACE` is active (pausing/hiding when in `LUNAR`, `CISLUNAR`, or `spaceports`), with drag-look, wheel FOV, lander/overview camera toggle, camera lift, relief lighting, Sun/Earth/Lander focus, and quick-switch mission points in `#surface-top-hud`.
  - Acceptance: Keep the shared left rail order identical (`missions`, `sites`, `spaceports`, `layers`, `info`, `ai`, `dashboard`) and place a Surface-mode `Surface Controls` (`surface-params`) rail tab at the bottom of the left rail (visible in `SURFACE` mode) for observer height, start/end window, dark limit, and horizon suitability.
  - Acceptance: Sync surface time/telemetry with `TimelineController` and `#panel-info` / `#telemetry-panel`; verify `npm run build` succeeds with zero errors.

## Flagged Changes (Fix Required)
- None

## Backend Dispute Responses
- None

## Active Architect Rulings
- None

## Correction Requests Targeting Frontend
- None
