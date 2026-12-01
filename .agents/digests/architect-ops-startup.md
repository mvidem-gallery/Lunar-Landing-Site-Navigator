# Architect-Ops Startup Digest
- **approved_contract_sha:** `null`

## Assigned Tasks
- `T-006` [ready] (`architect-ops/init-submodules-and-lwp`): Initialize report & trajectory git submodules and build launch-window-prediction release binary
  - Target / Integrate: `services/report/lunar-report-dss`
  - Target / Integrate: `services/trajectory/Lunar-Window-Navigator/launch-window-prediction`
  - Acceptance: Run `git submodule update --init --recursive` in the main repository (`C:/Users/kolya/code/other/projects/nasa`) and in `.worktrees/backend` / `.worktrees/architect` so `services/report/lunar-report-dss/src/lib/lunarTelemetryExtractor.ts`, `lunarMissionReport.ts`, and `services/trajectory/Lunar-Window-Navigator/launch-window-prediction/Cargo.toml` are present on disk.
  - Acceptance: Install any missing Node dependencies inside `services/report/lunar-report-dss` (if it has its own `package.json` and missing `node_modules`).
  - Acceptance: Build `launch-window-prediction` in release mode (`cargo build --release` inside `services/trajectory/Lunar-Window-Navigator/launch-window-prediction`) in the main repo and ensure `target/release/launch-window-prediction.exe` exists and responds to `--help` or `api --help`.
  - Acceptance: Verify `npm run build` succeeds.

## Active Architect Rulings
- None

## Correction Requests Targeting Architect-Ops
- None
