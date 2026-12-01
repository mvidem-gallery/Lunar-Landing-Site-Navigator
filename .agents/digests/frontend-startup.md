# Frontend Startup Digest
- **approved_contract_sha:** `null` (sync `.agents/packages/api-client/` to this SHA)
- **latest_codegen_sha:** `null`
- **Unreviewed Changes:** `2/3` (4th forces `AWAITING_REVIEW`)

## Assigned Tasks
- `T-011` [ready] (`frontend/surface-rail-and-main-info-tab`): Add Main UI tool buttons (AI Report, Sites, Layers, Dashboard) to Surface rail and add Info tab from Surface to Main UI
  - Target / Integrate: `index.html`
  - Target / Integrate: `src/style.css`
  - Target / Integrate: `src/main.js`
  - Target / Integrate: `src/interaction/uiController.js`
  - Target / Integrate: `src/lunar-horizon/client/index.html`
  - Target / Integrate: `src/lunar-horizon/client/app.js`
  - Target / Integrate: `src/lunar-horizon/client/style.css`
  - Acceptance: In `src/lunar-horizon/client/index.html` and `src/lunar-horizon/client/app.js` (and `src/lunar-horizon/client/style.css`), add rail buttons for Landing Sites (`sites`), Layers (`layers`), AI Report (`ai`), and Data Table/Dashboard (`dashboard`) when embedded (`body.lh-embedded`), posting `{ type: 'lh:open-main-tool', tool }` to `window.parent` on click.
  - Acceptance: In `src/main.js`, handle `lh:open-main-tool` so `dashboard` opens `dashboardModal` directly and `sites`/`layers`/`ai` exit Surface mode into the main 3D Lunar view and activate that drawer tab.
  - Acceptance: In `index.html`, `src/interaction/uiController.js`, `src/style.css`, and `src/main.js`, add an `Info` (`data-rail-tab='info'`) rail button and `#panel-info` drawer pane matching Surface's `metadata` tab (Elevation Model NASA/LOLA, live Sun & Earth ephemeris telemetry, active site/mission summary, and Reference Frame / Data Sources: `MOON_ME`, `NASA / JPL Horizons`), styled with SpaceX Flight-Deck tokens.
  - Acceptance: Verify `npm run build` succeeds with zero errors.

## Flagged Changes (Fix Required)
- None

## Backend Dispute Responses
- None

## Active Architect Rulings
- None

## Correction Requests Targeting Frontend
- None
