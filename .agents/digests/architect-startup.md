# Architect Startup Digest
- **Prompt Integration Branch:** `prompt/surface-mission-controls-placement` (active)
- **approved_contract_sha:** `null`
- **latest_codegen_sha:** `null`
- **Unreviewed Cap Status:** Backend `0/3` | Frontend `0/3`

## Last Sub-Run Exit Signals
- `backend`: **DONE** (task `T-016`) — Removed standalone Lunar Horizon client HTML/static file serving from server/services/lunar-horizon/middleware.mjs while preserving /api/lunar-horizon/* and data/asset endpoints; updated server/gateway.test.mjs and verified all 12 tests pass and npm run build succeeds.
- `frontend`: **AWAITING_REVIEW** (task `T-015`) — Deleted standalone Surface iframe frontend and rebuilt Surface mode natively inside Main UI (CHG-FE-010). Vite transformed all 72 modules; writeBundle awaits Backend T-016 removal of STATIC_CLIENT_FILES copy in server/services/lunar-horizon/middleware.mjs.
- `architect-ops`: **DONE** (task `T-006`) — Initialized report (lunar-report-dss) and trajectory (Lunar-Window-Navigator) git submodules across main repo and .worktrees/{architect-ops,backend,architect}, installed lunar-report-dss Node dependencies, built launch-window-prediction release binary (target/release/launch-window-prediction.exe), and verified npm run build passes.

## Active Dispatch Board (`.agents/architect/tasks.yaml`)
- `T-017` (`frontend`, **ready**): Match Surface mode mission controls and collapsible right toolbar placement in Main UI

## Ready to Launch in Parallel
- `frontend` -> `T-017`: Match Surface mode mission controls and collapsible right toolbar placement in Main UI

## Review SLA Queue (Backend)
- None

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
