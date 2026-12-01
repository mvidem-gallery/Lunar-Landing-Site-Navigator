# Architect Startup Digest
- **Prompt Integration Branch:** `prompt/native-surface-in-main-ui` (active)
- **approved_contract_sha:** `null`
- **latest_codegen_sha:** `null`
- **Unreviewed Cap Status:** Backend `1/3` | Frontend `0/3`

## Last Sub-Run Exit Signals
- `backend`: **DONE** (task `T-016`) — Removed standalone Lunar Horizon client HTML/static file serving from server/services/lunar-horizon/middleware.mjs while preserving /api/lunar-horizon/* and data/asset endpoints; updated server/gateway.test.mjs and verified all 12 tests pass and npm run build succeeds.
- `frontend`: **AWAITING_REVIEW** (task `T-014`) — Implemented Spaceports (Cosmoports) rail tab, SpaceportsPanel with GET /api/trajectory/catalog integration, and EarthSpaceportViewer 3D Earth globe with bidirectional selection and MissionPanel trajectory recalculation (CHG-FE-009, npm run build passed).
- `architect-ops`: **DONE** (task `T-006`) — Initialized report (lunar-report-dss) and trajectory (Lunar-Window-Navigator) git submodules across main repo and .worktrees/{architect-ops,backend,architect}, installed lunar-report-dss Node dependencies, built launch-window-prediction release binary (target/release/launch-window-prediction.exe), and verified npm run build passes.

## Active Dispatch Board (`.agents/architect/tasks.yaml`)
- `T-015` (`frontend`, **ready**): Delete independent Surface iframe frontend and rebuild Surface mode natively inside Main UI
- `T-016` (`backend`, **ready**): Remove standalone Lunar Horizon client HTML serving and update gateway tests

## Ready to Launch in Parallel
- `frontend` -> `T-015`: Delete independent Surface iframe frontend and rebuild Surface mode natively inside Main UI
- `backend` -> `T-016`: Remove standalone Lunar Horizon client HTML serving and update gateway tests
- **Action:** Launch all 2 roles in parallel in the same turn (`dispatch.py --auto --prepare --json` or `dispatch.py --auto`).

## Review SLA Queue (Backend)
- `CHG-BE-003` [medium] (`backend/lunar-horizon-api-only`): Non-breaking/non-structural removal of standalone Lunar Horizon client HTML serving while preserving all /api/lunar-horizon/* and data/asset endpoints (T-016)

## Review SLA Queue (Frontend)
- None

## Draft Questions & Proposals to Promote
- No draft questions
- No draft proposals

## Open Human Questions
- None

## Active Disputes Requiring Attention
- None

## Correction Requests Targeting Architect
- None
