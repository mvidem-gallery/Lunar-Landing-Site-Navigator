# Frontend Startup Digest
- **approved_contract_sha:** `null` (sync `.agents/packages/api-client/` to this SHA)
- **latest_codegen_sha:** `null`
- **Unreviewed Changes:** `1/3` (4th forces `AWAITING_REVIEW`)

## Assigned Tasks
- `T-022` [ready] (`frontend/revert-moon-polar-caps`): Remove MoonPolarCap polar surface changes (T-020/T-021) and restore QuadtreeTileManager & imagery.js to pre-T-020 state
  - Target / Integrate: `src/core/moonPolarCap.js`
  - Target / Integrate: `src/core/quadtreeTileManager.js`
  - Target / Integrate: `src/lunar-horizon/imagery.js`
  - Acceptance: Delete `src/core/moonPolarCap.js`.
  - Acceptance: Restore `src/core/quadtreeTileManager.js` and `src/lunar-horizon/imagery.js` to their exact pre-`T-020` state (`2b68e3070fbf845651ff680742a3d47d1bbcbf23`) without affecting SurfaceViewport or any earlier features.
  - Acceptance: Verify `npm run build` succeeds with zero errors.

## Flagged Changes (Fix Required)
- None

## Backend Dispute Responses
- None

## Active Architect Rulings
- None

## Correction Requests Targeting Frontend
- None
