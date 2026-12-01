# Frontend Startup Digest
- **approved_contract_sha:** `null` (sync `.agents/packages/api-client/` to this SHA)
- **latest_codegen_sha:** `null`
- **Unreviewed Changes:** `0/3` (4th forces `AWAITING_REVIEW`)

## Assigned Tasks
- `T-021` [ready] (`frontend/optimize-moon-polar-performance`): Optimize Moon polar visualization performance (prune EQ quadtree under opaque polar cap + optimize MoonPolarCap compositing)
  - Target / Integrate: `src/core/moonPolarCap.js`
  - Target / Integrate: `src/core/quadtreeTileManager.js`
  - Acceptance: In `src/core/quadtreeTileManager.js`, when North or South `MoonPolarCap` is `isBaseReady && mesh.visible`, stop subdividing `EQ` `QuadNode`s beyond `z = 3` (and prune/merge existing `z > 3` children) for nodes completely inside `|lat| >= 77.5°` so pinched high-zoom `EQ` tiles aren't loaded or rendered underneath the opaque polar cap.
  - Acceptance: In `src/core/moonPolarCap.js`: remove unnecessary `this.mesh.material.needsUpdate = true` calls, set `DETAIL_CANVAS_SIZE = 1024`, `RADIAL_SEGMENTS = 16`, `ANGULAR_SEGMENTS = 72`, `anisotropy = 4`, replace unbounded per-tile `<canvas>` map with a bounded LRU cache (max 64 entries) of `ImageBitmap`s (properly closed on eviction/dispose) or compressed entries, skip `_compositeDetailCanvas()` when no new tiles were added, and throttle/debounce `_requestDetail()` (~180ms) while panning.
  - Acceptance: Verify `npm run build` succeeds with zero errors.

## Flagged Changes (Fix Required)
- None

## Backend Dispute Responses
- None

## Active Architect Rulings
- None

## Correction Requests Targeting Frontend
- None
