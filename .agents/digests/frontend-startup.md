# Frontend Startup Digest
- **approved_contract_sha:** `null` (sync `.agents/packages/api-client/` to this SHA)
- **latest_codegen_sha:** `null`
- **Unreviewed Changes:** `0/3` (4th forces `AWAITING_REVIEW`)

## Assigned Tasks
- `T-020` [ready] (`frontend/fix-moon-polar-surface-maps`): Fix Moon polar surface distortion with Polar Stereographic NASA LRO WAC caps
  - Target / Integrate: `src/core/moonPolarCap.js`
  - Target / Integrate: `src/core/quadtreeTileManager.js`
  - Target / Integrate: `src/lunar-horizon/imagery.js`
  - Acceptance: Create `src/core/moonPolarCap.js` (integrated into `QuadtreeTileManager` in `src/core/quadtreeTileManager.js`) rendering North (`+74°..+90°`) and South (`-74°..-90°`) Polar Stereographic spherical cap meshes with planar stereographic `(x, y)` UVs so there is zero equirectangular pole pinch/starburst.
  - Acceptance: Reuse `imageryCoordinates` / `imageryPlan` projection math from `src/lunar-horizon/imagery.js` to fetch real `NP` and `SP` Polar Stereographic tiles (`LRO_WAC_Mosaic_NPole60_100m_v02` and `SPole60_100m_v02`) from `/api/lunar-horizon/imagery` and composite high-resolution polar textures (upgrading zoom when the camera is close to a pole).
  - Acceptance: Share `sharedUniforms` (solar lighting, bump relief, Earthshine, illumination heatmap, coordinate grid) with smooth radial alpha feathering across `74°–77°` into the equirectangular quadtree, and verify `npm run build` succeeds.

## Flagged Changes (Fix Required)
- None

## Backend Dispute Responses
- None

## Active Architect Rulings
- None

## Correction Requests Targeting Frontend
- None
