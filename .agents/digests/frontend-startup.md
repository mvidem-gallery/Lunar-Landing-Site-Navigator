# Frontend Startup Digest
- **approved_contract_sha:** `null` (sync `.agents/packages/api-client/` to this SHA)
- **latest_codegen_sha:** `null`
- **Unreviewed Changes:** `0/3` (4th forces `AWAITING_REVIEW`)

## Assigned Tasks
- `T-007` [ready] (`frontend/fix-ui-overlap`): Fix Surface HUD overlap in embedded lunar-horizon and responsive header width in main UI
  - Target / Integrate: `src/lunar-horizon/client/index.html`
  - Target / Integrate: `src/lunar-horizon/client/style.css`
  - Target / Integrate: `src/lunar-horizon/client/app.js`
  - Target / Integrate: `src/style.css`
  - Acceptance: In `src/lunar-horizon/client/index.html`, synchronously add `lh-embedded` to `<body>` (or `<html>`) before first paint whenever `location.search` contains `embed=1` or `window.self !== window.top`, and bump cache-busting query params (`?v=flightdeck-v4`) on `style.css` and `app.js` so the iframe's `#top-floating-bar` never renders or overlaps `#surface-top-hud` in the parent shell.
  - Acceptance: In `src/style.css`, remove/adjust the rigid `width: 392px` on `.top-floating-bar` (use flexible `width: auto; max-width: ...` or wrapping) so `.brand-row`, `API 6 SVC`, `.view-mode-switcher`, and `#surface-top-hud` never clip or overlap on narrower viewports when the left dock is open.
  - Acceptance: Verify `npm run build` succeeds with zero errors.

## Flagged Changes (Fix Required)
- None

## Backend Dispute Responses
- None

## Active Architect Rulings
- None

## Correction Requests Targeting Frontend
- None
