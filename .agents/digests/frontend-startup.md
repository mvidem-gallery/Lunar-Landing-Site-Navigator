# Frontend Startup Digest
- **approved_contract_sha:** `null` (sync `.agents/packages/api-client/` to this SHA)
- **latest_codegen_sha:** `null`
- **Unreviewed Changes:** `1/3` (4th forces `AWAITING_REVIEW`)

## Assigned Tasks
- `T-017` [ready] (`frontend/surface-mission-controls-placement`): Match Surface mode mission controls and collapsible right toolbar placement in Main UI
  - Target / Integrate: `src/scene/surfaceViewport.js`
  - Target / Integrate: `src/style.css`
  - Target / Integrate: `src/main.js`
  - Target / Integrate: `src/interaction/missionPanel.js`
  - Acceptance: Add a collapsible header arrow button (matching `#right-toolbar-collapse-btn`) to `.surface-viewport-toolbar` in `src/scene/surfaceViewport.js` and `src/style.css` so the 4-row Surface toolbar (`Compass`, `LND/SUN/EARTH/N`, `RELIEF/IMG/WIRE/×3/EL°`, `ALT/NADIR/RST`) collapses/expands cleanly just like before.
  - Acceptance: When entering `VIEW_MODES.SURFACE` in `src/main.js`, automatically switch `missionPanel.setDetailTab('surface')` (if an active mission exists) so the Missions drawer opens directly on Surface points & mission controls instead of defaulting to `FLIGHT`.
  - Acceptance: In `src/interaction/missionPanel.js` `SURFACE` subtab, include a quick 'SURFACE SIM PARAMETERS' button (when in Surface mode) that switches to `surface-params` (`#panel-surface-params`), and verify `npm run build` succeeds.

## Flagged Changes (Fix Required)
- None

## Backend Dispute Responses
- None

## Active Architect Rulings
- None

## Correction Requests Targeting Frontend
- None
