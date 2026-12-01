# Moon 3D Illumination Service (`moon-3d`)

The primary 3D lunar surface explorer and illumination visualization application (`moon-3d-illumination`), served from the repository root (`index.html`, `src/`, `public/`, `vite.config.js`, `package.json`).

## Entry Points & Modules
- `index.html` / `src/main.js`: Main Vite web application entrypoint.
- `src/core/`, `src/astronomy/`, `src/interaction/`, `src/data/`, `src/config/`: Three.js scene, lunar terrain/tile rendering, solar/ephemeris math, and mission UI.
- `src/gdrive/vitePlugin.mjs`: Serves and caches Google Drive-backed binary assets (`drive-manifest.json`).
- `src/lunar-horizon/vitePlugin.mjs`: Integrates `services/lunar-horizon/`.
- `src/trajectory/vitePlugin.mjs`: Integrates `services/trajectory/Lunar-Window-Navigator/`.
- `src/report/vitePlugin.mjs`: Integrates `services/report/lunar-report-dss/`.
- `src/datatable/vitePlugin.mjs`: Integrates `services/datatable/` at `/datatable/`.

## Commands
- `npm run dev` — Start Vite dev server with all integrated service plugins and proxies.
- `npm run build` — Build production bundle.
- `npm run preview` — Preview production build.
