# Frontend Startup Digest
- **approved_contract_sha:** `null` (sync `.agents/packages/api-client/` to this SHA)
- **latest_codegen_sha:** `null`
- **Unreviewed Changes:** `0/3` (4th forces `AWAITING_REVIEW`)

## Assigned Tasks
- `T-014` [ready] (`frontend/spaceports-3d-earth-tab`): Add Spaceports (Cosmoports) tab with Trajectory API integration and interactive 3D Earth globe
  - Target / Integrate: `index.html`
  - Target / Integrate: `src/style.css`
  - Target / Integrate: `src/main.js`
  - Target / Integrate: `src/interaction/uiController.js`
  - Target / Integrate: `src/interaction/missionPanel.js`
  - Target / Integrate: `src/interaction/spaceportsPanel.js`
  - Target / Integrate: `src/interaction/spaceportsPanel.css`
  - Target / Integrate: `src/scene/earthSpaceportViewer.js`
  - Target / Integrate: `src/lunar-horizon/client/index.html`
  - Target / Integrate: `src/core/earthBuilder.js`
  - Target / Integrate: `src/api/trajectory.js`
  - Acceptance: Add a `Spaceports` (`data-rail-tab='spaceports'`) rail button in the exact same shared order (`missions`, `sites`, `spaceports`, `layers`, `info`, `ai`, `dashboard`) in both `index.html` and `src/lunar-horizon/client/index.html`, wired via `lh:open-main-tool` in `src/main.js`.
  - Acceptance: Create `src/interaction/spaceportsPanel.js` (and `spaceportsPanel.css`) mounted in `#panel-spaceports`, fetching live cosmoports & rockets from `getTrajectoryCatalog()` (`GET /api/trajectory/catalog`), supporting search/country filter, `Auto (Compare All)`, cosmoport metadata (pads, lat/lon, azimuth/inclination limits, compatible rockets), and 'Use for Mission' / 'Apply & Recalculate Trajectory' actions integrated with `missionPanel`.
  - Acceptance: Create `src/scene/earthSpaceportViewer.js` reusing `EarthBuilder.build()` (`src/core/earthBuilder.js`) + Three.js `OrbitControls` in `#spaceports-earth-viewport` (to the right of the left dock when `spaceports` tab is active), plotting every cosmoport on the 3D Earth surface at `(lat_deg, lon_deg)` aligned with Earth UV mapping, with bidirectional click-to-select and camera fly-to sync.
  - Acceptance: Pause/cleanup animation loop when switching away from `spaceports` tab; match SpaceX Flight-Deck design tokens (`--hud-bg`, `--hud-border`, `--sx-blue`, `--font-sans`, `--font-mono`, `tabular-nums`) and verify `npm run build` succeeds.

## Flagged Changes (Fix Required)
- None

## Backend Dispute Responses
- None

## Active Architect Rulings
- None

## Correction Requests Targeting Frontend
- None
