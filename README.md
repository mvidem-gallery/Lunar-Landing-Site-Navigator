# Lunar Landing Site Navigator (`moon-3d-illumination`)

Interactive 3D lunar landing site explorer, illumination & surface horizon simulator, Earth–Moon trajectory solver, and AI Mission Report Decision Support System (DSS) unified behind a single Vite + Node.js API gateway.

---

## 1. Project Overview

- **3D Moon Illumination Explorer (`src/`, `index.html`)** — Real-time Three.js lunar globe with multi-zoom LRO WAC / Kaguya TC tile LOD, JPL Horizons ephemeris alignment, solar illumination & polar shadow visualization, and cislunar Earth–Moon playback.
- **Native Surface Horizon & Sky Simulator (`services/lunar-horizon/`)** — High-precision lunar surface horizon profile, sun/Earth visibility, and starfield/sky simulation integrated natively into the Surface mode and `/api/lunar-horizon/*`.
- **Spaceports 3D Earth Globe & Trajectory Solver (`services/trajectory/Lunar-Window-Navigator/`)** — Interactive 3D Earth spaceports view and Rust-powered `launch-window-prediction` solver (`lwp-trajectory/1`) for Earth–Moon transfer windows, delta-v budgets, and landing-site trajectories.
- **AI Mission Report DSS (`services/report/lunar-report-dss/`)** — Landing site risk assessment, illumination/terrain scoring, and automated mission report generation.
- **LWP Mission Datatable (`services/datatable/`)** — Standalone tabular explorer for launch window prediction runs and trajectory datasets, mounted at `/datatable/`.

---

## 2. Architecture & Directory Layout

```text
.
├── index.html                          # Main Vite web application entrypoint
├── vite.config.js                      # Vite config with unified gateway plugins & proxies
├── drive-manifest.json                 # Google Drive manifest for heavy binary assets & tile bundles
├── src/                                # Core 3D Moon/Earth/Trajectory frontend & Vite service plugins
│   ├── api/                            # Frontend API clients
│   ├── astronomy/                      # Solar, lunar, and ephemeris calculations
│   ├── config/                         # Constants, tile layers, Earth/Moon/trajectory configs
│   ├── core/                           # Three.js scene, camera, lighting, and LOD engine
│   ├── data/                           # Data loaders and trajectory parsers
│   ├── datatable/                      # Datatable Vite plugin integration
│   ├── gdrive/                         # Google Drive asset serving & caching Vite plugin
│   ├── interaction/                    # Raycasting, controls, and user interaction handlers
│   ├── lunar-horizon/                  # Lunar Horizon Vite plugin integration
│   ├── report/                         # Mission Report Vite plugin integration
│   ├── scene/                          # 3D Earth, Moon, starfield, and trajectory scene builders
│   ├── shell/                          # Unified UI shell, navigation rails, and panels
│   └── trajectory/                     # Trajectory Vite plugin integration
├── server/                             # Standalone Node.js HTTP API gateway
│   ├── index.mjs                       # Gateway HTTP server & Vite plugin aggregator
│   ├── gateway.test.mjs                # Gateway integration test suite
│   └── services/                       # Backend service middlewares
│       ├── assets/                     # Google Drive asset streaming & local cache middleware
│       ├── datatable/                  # Datatable static/API middleware
│       ├── lunar-horizon/              # Lunar Horizon API & static middleware
│       ├── report/                     # Mission Report DSS esbuild bridge & worker middleware
│       └── trajectory/                 # LWP trajectory solver runner & job management middleware
├── services/
│   ├── moon-3d/                        # Documentation for the core 3D Moon Vite app
│   ├── lunar-horizon/                  # Lunar Horizon simulator source, scripts, and tests
│   ├── datatable/                      # LWP Mission Datatable standalone web UI
│   ├── report/lunar-report-dss/        # Git submodule: AI Mission Report DSS (Next.js/TS)
│   └── trajectory/Lunar-Window-Navigator/ # Git submodule: Rust LWP trajectory solver
├── scripts/                            # Asset downloaders & Google Drive sync/upload utilities
└── docs/                               # Architecture & format documentation (trajectory-format.md, etc.)
```

---

## 3. Prerequisites

- **Node.js 22+** (with npm)
- **Git** with `--recurse-submodules` support
- **Rust / Cargo** *(optional)* — Required only if building the native `launch-window-prediction` trajectory solver from source in `services/trajectory/Lunar-Window-Navigator/launch-window-prediction/`.
- **Python 3** *(optional)* — Required only for DEM generation/processing scripts in `services/lunar-horizon/scripts/`.

---

## 4. Setup & Run Commands

### Clone & Install

```bash
# Clone repository with submodules
git clone --recurse-submodules <repository-url>
cd Lunar-Landing-Site-Navigator

# If already cloned without submodules:
git submodule update --init --recursive

# Install root dependencies
npm install

# Install Mission Report DSS submodule dependencies
npm --prefix services/report/lunar-report-dss install
```

### Optional: Build Native Trajectory Solver (Rust)

```bash
cargo build --release --manifest-path services/trajectory/Lunar-Window-Navigator/launch-window-prediction/Cargo.toml
```

### Development & Production

```bash
# Start Vite dev server with all integrated service plugins and API proxies
npm run dev

# Build production frontend bundle (outputs to dist/)
npm run build

# Preview production build via Vite
npm run preview

# Run standalone Node.js API gateway (serves APIs + dist/ static bundle; default http://127.0.0.1:3001)
node server/index.mjs
```

---

## 5. API Gateway Endpoints

Both `npm run dev` (via Vite plugins) and `node server/index.mjs` expose the unified gateway routes:

| Route | Description |
| :--- | :--- |
| `GET /api/health` | Gateway health check and active service list |
| `GET /api/openapi.yaml` | OpenAPI 3.0.3 service contract |
| `/api/trajectory/*` | Spaceport/rocket/spacecraft catalog, trajectory files, and LWP solver jobs |
| `/api/mission-report/*` | AI Mission Report DSS generation and worker health |
| `/api/lunar-horizon/*` | Lunar Horizon surface/sky simulation API (plus `/lunar-horizon/*` static assets) |
| `/datatable/` | LWP Mission Datatable web UI and data endpoints |
| `/api/opm-tiles/*` | Reverse proxy to OpenPlanetaryMap lunar tiles |
| `/api/horizons/*` | Reverse proxy to NASA JPL Horizons ephemeris API |

---

## 6. Testing & Heavy-Asset Sync

### Running Tests

```bash
# Unified API gateway integration tests
node --test server/gateway.test.mjs

# Lunar Horizon unit tests (requires heavy assets synced via `npm run gdrive:sync`)
npm run test:lunar-horizon
```

### Google Drive Heavy-Asset Sync

Large binary assets (lunar DEMs, SPICE kernels, Earth/starfield textures, and LRO WAC tile bundles) are tracked in `drive-manifest.json` rather than Git.

```bash
# Sync required heavy binary assets from Google Drive
npm run gdrive:sync
```

Additional asset helper scripts in `package.json`:
- `npm run download:starmap` / `npm run download:earth` / `npm run download:dem` — Direct upstream asset downloaders.
- `npm run gdrive:auth` / `npm run gdrive:pack` / `npm run gdrive:upload` — Maintainer utilities for authenticating and uploading asset bundles to Google Drive.
- Set `GDRIVE_PREFER_LOCAL=1` during `npm run build` to copy `public/` assets into `dist/` instead of relying on on-demand Google Drive streaming.
