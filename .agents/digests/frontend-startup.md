# Frontend Startup Digest
- **approved_contract_sha:** `null` (sync `.agents/packages/api-client/` to this SHA)
- **latest_codegen_sha:** `null`
- **Unreviewed Changes:** `0/3` (4th forces `AWAITING_REVIEW`)

## Assigned Tasks
- `T-025` [ready] (`frontend/fix-spaceports-tdz-crash`): Fix ReferenceError TDZ crash on spTopMissionNameEl during bootstrap in src/main.js
  - Target / Integrate: `src/main.js`
  - Acceptance: In `src/main.js`, move the Spaceports DOM element `const` declarations (`spTopMissionNameEl`, `spExitBtn`, `spTopSearchInput`, `spTopSearchClear`, `spTool*`, `spBar*`, `hoveredSpaceport`, `currentBottomSpaceport`) and `function syncSpaceportsChrome()` above `missionPanel = new MissionPanel(...)` (because `new MissionPanel` synchronously invokes `_notifyMissionChange()` -> `onActiveMissionChange` -> `syncSpaceportsChrome()`, which previously threw `ReferenceError: Cannot access 'spTopMissionNameEl' before initialization` and aborted `bootstrap()` before `SpaceportsPanel`, `TimelineController`, and `animate()` could run).
  - Acceptance: Verify `npm run build` succeeds with zero errors and there are no TDZ references in `onActiveMissionChange`.

## Flagged Changes (Fix Required)
- None

## Backend Dispute Responses
- None

## Active Architect Rulings
- None

## Correction Requests Targeting Frontend
- None
