# Architect Startup Digest
- **Prompt Integration Branch:** `prompt/fix-spaceports-tdz-crash` (active)
- **approved_contract_sha:** `null`
- **latest_codegen_sha:** `null`
- **Unreviewed Cap Status:** Backend `0/3` | Frontend `0/3`

## Last Sub-Run Exit Signals
- `backend`: **DONE** (task `T-016`) — Removed standalone Lunar Horizon client HTML/static file serving from server/services/lunar-horizon/middleware.mjs while preserving /api/lunar-horizon/* and data/asset endpoints; updated server/gateway.test.mjs and verified all 12 tests pass and npm run build succeeds.
- `frontend`: **AWAITING_REVIEW** (task `T-023`) — Completed T-023 cleanup: deleted 7 unused legacy shim files, removed dead helpers in imagery/math/api/data clients, wired SurfaceViewport to lunarHorizon API client, removed floating-mode LandingSitesMenu branches, and deduplicated redundant left-rail and bottom-dock toolbar buttons. Registered CHG-FE-017 (big) and verified npm run build passes (10/12 gateway tests pass; 2 report tests fail in worktree due to uninitialized services/report/lunar-report-dss submodule).
- `architect-ops`: **DONE** (task `T-006`) — Initialized report (lunar-report-dss) and trajectory (Lunar-Window-Navigator) git submodules across main repo and .worktrees/{architect-ops,backend,architect}, installed lunar-report-dss Node dependencies, built launch-window-prediction release binary (target/release/launch-window-prediction.exe), and verified npm run build passes.

## Active Dispatch Board (`.agents/architect/tasks.yaml`)
- `T-025` (`frontend`, **ready**): Fix ReferenceError TDZ crash on spTopMissionNameEl during bootstrap in src/main.js

## Ready to Launch in Parallel
- `frontend` -> `T-025`: Fix ReferenceError TDZ crash on spTopMissionNameEl during bootstrap in src/main.js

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
