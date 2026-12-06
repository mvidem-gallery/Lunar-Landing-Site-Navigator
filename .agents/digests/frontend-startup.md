# Frontend Startup Digest
- **approved_contract_sha:** `null` (sync `.agents/packages/api-client/` to this SHA)
- **latest_codegen_sha:** `null`
- **Unreviewed Changes:** `0/3` (4th forces `AWAITING_REVIEW`)

## Assigned Tasks
- `T-024` [ready] (`frontend/spaceports-dedicated-ui`): Replace 3D Moon UI with dedicated Spaceports UI and exit button in Cosmoports mode
  - Target / Integrate: `index.html`
  - Target / Integrate: `src/style.css`
  - Target / Integrate: `src/scene/earthSpaceportViewer.js`
  - Target / Integrate: `src/interaction/spaceportsPanel.js`
  - Target / Integrate: `src/interaction/uiController.js`
  - Target / Integrate: `src/main.js`
  - Acceptance: In `src/style.css`, when `body.spaceports-tab-active:not(.surface-mode)` is active, hide all standard 3D Moon UI controls: Moon `#top-floating-bar` (or its Moon controls `.view-mode-switch`, `.global-search-box`, `#hamburger-menu-btn`, `#quick-menu-popover`, `#top-bar-collapse-btn`), `#right-toolbar`, `#right-info-drawer`, `#ruler-panel`, `#bottom-dock` (Moon telemetry strip, `#scale-bar-container`, `#timeline-mount`), and `.spaceports-earth-hud` if replaced by the dedicated bottom strip so nothing overlaps.
  - Acceptance: Add a dedicated Spaceports UI (styled with SpaceX Flight-Deck tokens matching `style.css`, visible only under `body.spaceports-tab-active:not(.surface-mode)`): (1) a Spaceports top bar (`#spaceports-top-bar`) with `EARTH // LAUNCH SITES` branding, active mission/spaceport pill, quick spaceport search input synced with `SpaceportsPanel` and `EarthSpaceportViewer`, and a prominent `EXIT SPACEPORTS` button to quit Spaceports mode; (2) a Spaceports right toolbar (`#spaceports-right-toolbar`) with Reset Earth View, Focus Active Spaceport, Auto-Rotate Globe toggle, and Earth Day/Night Lighting toggle; (3) a Spaceports bottom telemetry strip (`#spaceports-bottom-bar`) displaying the currently selected or hovered spaceport's name, country, lat/lon, azimuth/inclination launch limits, compatible rockets count, and a quick `SET FOR MISSION` action button.
  - Acceptance: Extend `EarthSpaceportViewer` (`src/scene/earthSpaceportViewer.js`) with `resetView()`, `setAutoRotate(enabled)`, `setLightingEnabled(enabled)` (controlling Earth sun/day-night shading), and `onHoverSpaceport` / `getSelectedSpaceport()` support so the Spaceports toolbar and bottom telemetry strip stay live and interactive.
  - Acceptance: Wire `exitSpaceports()` in `UIController` (`src/interaction/uiController.js`) and `src/main.js` so clicking `EXIT SPACEPORTS` (or pressing `Escape` when no modal/input is focused in Spaceports mode) cleanly exits Spaceports mode back to the previous/default 3D Moon tab (`missions`), deactivating `EarthSpaceportViewer`.
  - Acceptance: Verify `npm run build` succeeds with zero errors.

## Flagged Changes (Fix Required)
- None

## Backend Dispute Responses
- None

## Active Architect Rulings
- None

## Correction Requests Targeting Frontend
- None
