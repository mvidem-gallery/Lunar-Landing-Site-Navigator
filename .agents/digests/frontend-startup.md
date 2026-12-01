# Frontend Startup Digest
- **approved_contract_sha:** `null` (sync `.agents/packages/api-client/` to this SHA)
- **latest_codegen_sha:** `null`
- **Unreviewed Changes:** `2/3` (4th forces `AWAITING_REVIEW`)

## Assigned Tasks
- `T-012` [ready] (`frontend/unify-rail-tab-order`): Unify shared rail tab order across Main UI and Surface mode and move custom Surface tabs to bottom
  - Target / Integrate: `src/lunar-horizon/client/index.html`
  - Target / Integrate: `src/lunar-horizon/client/style.css`
  - Target / Integrate: `index.html`
  - Acceptance: Keep the shared top `.rail-group` button order identical across Main UI (`index.html`) and Surface (`src/lunar-horizon/client/index.html`): Missions (`missions`), Landing Sites (`sites`), Layers (`layers`), Info (`info` / `metadata`), AI Report (`ai`), and Dashboard (`dashboard`).
  - Acceptance: Move Surface-specific custom tabs (such as `data-rail-tab='params'` / Simulation Parameters) to the bottom `.rail-group` of `#left-rail` in `src/lunar-horizon/client/index.html` (above `#about` and `#left-collapse-btn`), removing the mid-list `.rail-divider`.
  - Acceptance: Verify `npm run build` succeeds with zero errors.

## Flagged Changes (Fix Required)
- None

## Backend Dispute Responses
- None

## Active Architect Rulings
- None

## Correction Requests Targeting Frontend
- None
