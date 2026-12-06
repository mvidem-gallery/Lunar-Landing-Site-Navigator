# Architect-Ops Startup Digest
- **approved_contract_sha:** `null`

## Assigned Tasks
- `T-026` [pending] (`architect-ops/github-readme-and-prep`): Create root README.md and prepare repository for GitHub push
  - Target / Integrate: `README.md`
  - Acceptance: Create a comprehensive root `README.md` for `Lunar-Landing-Site-Navigator` (`moon-3d-illumination`) documenting: (1) project overview (3D Moon illumination explorer, native Surface Horizon & Sky simulator, Spaceports 3D Earth globe & trajectory solver, AI Mission Report DSS, LWP Mission Datatable); (2) architecture & directory layout (`index.html`, `src/`, `server/index.mjs` + `server/services/*`, `services/moon-3d/`, `services/lunar-horizon/`, `services/datatable/`, `services/report/lunar-report-dss/` submodule, `services/trajectory/Lunar-Window-Navigator/` submodule, `scripts/`, `docs/`); (3) prerequisites (Node.js 22+, Git `--recurse-submodules`, optional Rust/Cargo for `launch-window-prediction`, optional Python for DEM generation); (4) setup & run commands (`npm install`, `services/report/lunar-report-dss` install, `npm run dev`, `npm run build`, `npm run preview`, `node server/index.mjs`); (5) API gateway endpoints (`/api/trajectory/*`, `/api/mission-report/*`, `/api/lunar-horizon/*`, `/datatable/`, `/api/opm-tiles/*`, `/api/horizons/*`); (6) testing (`node --test server/gateway.test.mjs`, `npm run test:lunar-horizon`) and Google Drive heavy-asset sync (`drive-manifest.json`, `npm run gdrive:sync`).
  - Acceptance: Audit GitHub push readiness without modifying `.gitignore` for `.idea/`, `.worktrees/`, `lunar-horizon-latest/`, `report/`, or `trajectory/`: verify no secrets/credentials (`.env`, `.gdrive-token.json`, `credentials.json`, etc.) or files >50 MB are tracked in git, and inspect `services/trajectory/Lunar-Window-Navigator` submodule status.
  - Acceptance: Run `npm run build`, `node --test server/gateway.test.mjs`, and `npm run test:lunar-horizon` and report results in `exit.json`.

## Active Architect Rulings
- None

## Correction Requests Targeting Architect-Ops
- None
