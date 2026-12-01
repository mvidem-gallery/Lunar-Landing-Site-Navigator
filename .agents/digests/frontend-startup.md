# Frontend Startup Digest
- **approved_contract_sha:** `null` (sync `.agents/packages/api-client/` to this SHA)
- **latest_codegen_sha:** `null`
- **Unreviewed Changes:** `2/3` (4th forces `AWAITING_REVIEW`)

## Assigned Tasks
- `T-018` [ready] (`frontend/upgrade-earth-model-quality`): Upgrade Earth 3D model quality across Trajectory (Cislunar) and Cosmoport (Spaceports) modes
  - Target / Integrate: `src/config/constants.js`
  - Target / Integrate: `src/core/earthBuilder.js`
  - Target / Integrate: `src/scene/earthSpaceportViewer.js`
  - Target / Integrate: `src/core/celestialEnvironment.js`
  - Acceptance: Increase `EARTH_CONFIG.SEGMENTS` in `src/config/constants.js` (e.g. `144`, and `160` in `EarthSpaceportViewer`) and atmosphere shell tessellation (`128x96`) in `src/core/earthBuilder.js` for smooth close-up silhouettes.
  - Acceptance: Upgrade `src/core/earthBuilder.js`: increase texture anisotropy (`16`), cache/share loaded Earth textures across `EarthBuilder.build()` calls, sharpen continental normal-map relief and Fresnel ocean sun-glint, enhance warm-gold night city lights and cloud micro-detail/rim lighting, and refine the outer Rayleigh/sunset atmospheric halo shader.
  - Acceptance: In `src/scene/earthSpaceportViewer.js`, add a crisp subtle starfield backdrop matching the Trajectory/Lunar scene and polish cosmoport surface pins/rings and camera fly-to smoothness.
  - Acceptance: Verify `npm run build` succeeds with zero errors.

## Flagged Changes (Fix Required)
- None

## Backend Dispute Responses
- None

## Active Architect Rulings
- None

## Correction Requests Targeting Frontend
- None
