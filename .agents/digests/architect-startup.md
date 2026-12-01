# Architect Startup Digest
- **Prompt Integration Branch:** `prompt/fix-report-trajectory-ui-overlap` (active)
- **approved_contract_sha:** `null`
- **latest_codegen_sha:** `null`
- **Unreviewed Cap Status:** Backend `1/3` | Frontend `3/3`

## Last Sub-Run Exit Signals
- `backend`: **DONE** (task `T-002`) — Built unified Node.js API gateway (server/index.mjs) and service modules (server/services/assets, lunar-horizon, trajectory, report, datatable), integrated with vite.config.js via createGatewayVitePlugins(), defined OpenAPI 3.0.3 contract at .agents/contracts/openapi.yaml, resolved COR-OPS-001..005 service paths with thin legacy re-exports, and verified 9/9 gateway tests plus Vite production build.
- `frontend`: **DONE** (task `T-005`) — Removed surface loading window, fixed mode-switch layout bugs (activeSurface reset on exit, ai-tab-active width scoping, left-collapsed sync), and integrated surface quick-point & telemetry HUD into main UI top-floating-bar.
- `architect-ops`: **DONE** (task `T-001`) — Consolidated services/ (report, trajectory, lunar-horizon, datatable, moon-3d), updated .gitmodules, .gitignore, vite.config.js, package.json, and scripts/gdrive_upload.mjs, moved docs to docs/, removed unused files, and logged backend path corrections in corrections.yaml.

## Active Dispatch Board (`.agents/architect/tasks.yaml`)
- None

## Ready to Launch in Parallel
- None

## Review SLA Queue (Backend)
- `CHG-BE-001` [big] (`backend/unified-api-gateway`): Build unified Node.js API gateway (server/), OpenAPI 3.0.3 contract, Vite integration, and resolve COR-OPS-001..005 service paths

## Review SLA Queue (Frontend)
- `CHG-FE-001` [big] (`frontend/unified-ui-shell`): Rebuild unified UI shell (src/shell/) and API client layer (src/api/) preserving 3D Moon design, integrated with index.html, src/main.js, and src/style.css
- `CHG-FE-002` [big] (`frontend/direct-surface-mode`): Remove Point mode and launch Surface mode directly inside the main UI across constants, sceneManager, uiController, missionPanel, surfaceContextMenu, lunarHorizonModal, lunar-horizon/client, and shell
- `CHG-FE-003` [big] (`frontend/fix-surface-ui-integration`): Remove surface loading window, fix mode-switch layout bugs (shellSurface reset, ai-tab-active, left-collapsed sync), and integrate surface HUD into main UI top-floating-bar

## Draft Questions & Proposals to Promote
- No draft questions
- No draft proposals

## Open Human Questions
- None

## Active Disputes Requiring Attention
- None

## Correction Requests Targeting Architect
- None
