import { defineConfig } from 'vite';
import { PROXY_CONFIG } from './src/config/constants.js';
import { createGatewayVitePlugins } from './server/index.mjs';

const sharedProxy = {
  [PROXY_CONFIG.OPM_TILES_PATH]: {
    target: PROXY_CONFIG.OPM_TILES_TARGET,
    changeOrigin: true,
    rewrite: (path) => path.replace(new RegExp(`^${PROXY_CONFIG.OPM_TILES_PATH}`), ''),
  },
  [PROXY_CONFIG.HORIZONS_API_PATH]: {
    target: PROXY_CONFIG.HORIZONS_API_TARGET,
    changeOrigin: true,
    rewrite: (path) =>
      path.replace(
        new RegExp(`^${PROXY_CONFIG.HORIZONS_API_PATH}`),
        PROXY_CONFIG.HORIZONS_API_REWRITE_PATH
      ),
  },
};

export default defineConfig({
  base: process.env.VITE_BASE || './',
  plugins: createGatewayVitePlugins(),
  build: {
    copyPublicDir: process.env.GDRIVE_PREFER_LOCAL === '1',
  },
  server: {
    watch: {
      // Виключаємо десятки тисяч локальних тайлів, сирі архіви DEM і папки задач генератора траєкторій із file-watcher Vite
      ignored: [
        '**/public/tiles/**',
        '**/tiles/**',
        '**/services/lunar-horizon/**',
        '**/services/trajectory/**/jobs/**',
        '**/cache/**',
        '**/services/report/**/.next/**',
      ],
    },
    proxy: sharedProxy,
  },
  preview: {
    allowedHosts: true,
    proxy: sharedProxy,
  },
});
